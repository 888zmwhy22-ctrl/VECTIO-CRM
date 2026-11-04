/**
 * =============================================================================
 *  L'annonce d'ouverture de compte (lot 9b)
 * =============================================================================
 *  Trois choses à tenir, et ce sont elles qui sont vérifiées ici :
 *
 *   · l'annonce part UNE SEULE FOIS par compte, et après le commit ;
 *   · le rattrapage d'une reconnexion rejoue ce qui a été manqué, et RIEN
 *     quand on arrive sans repère ;
 *   · le bus ne garde pas d'auditeur derrière lui quand un écran se ferme.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as missions from "@/lib/services/missions";
import * as positionnements from "@/lib/services/positionnements";
import {
  lireOuverture,
  listerOuvertures,
  ouverturesDepuis,
} from "@/lib/services/ouvertures";
import {
  diffuserAnnonce,
  ecouterLesAnnonces,
  nombreDAuditeurs,
  type AnnonceDiffusee,
} from "@/lib/annonces";
import {
  attendreReussite,
  candidatPretPourEc1,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
} from "../outils";

/** Une mission prête à démarrer chez un compte encore prospect. */
async function pretPourLeDPlus(prenom = "Louis") {
  const porteur = await creerUtilisateur("MANAGER", { prenom });
  const compte = await creerCompte(`Nova-${Date.now()}-${Math.random()}`);
  const [candidat, besoin] = await Promise.all([
    candidatPretPourEc1(),
    creerBesoinEnBase({
      compteId: compte.id,
      proprietaireId: porteur.id,
      statut: "PROPOSITION",
    }),
  ]);

  const contexte = contexteDUn(porteur);
  const positionnement = attendreReussite(
    await positionnements.positionnerCandidat(
      { besoinId: besoin.id, candidatId: candidat.id },
      contexte,
    ),
  );
  attendreReussite(
    await positionnements.changerEtapePositionnement(
      positionnement.id,
      { etape: "R_PLUS", tjmVendu: 620, demarragePrevuLe: "2026-12-01" },
      contexte,
    ),
  );
  const mission = await db.mission.findUniqueOrThrow({
    where: { positionnementId: positionnement.id },
  });
  await db.candidat.update({ where: { id: candidat.id }, data: { etape: "RH_PLUS" } });
  await joindreDocument(candidat.id, "ORDRE_MISSION", mission.id);

  return { porteur, compte, mission, contexte };
}

/** Écoute le bus pendant l'appel, et rend ce qui a été diffusé. */
async function annoncesPendant(action: () => Promise<unknown>): Promise<AnnonceDiffusee[]> {
  const recues: AnnonceDiffusee[] = [];
  const arreter = ecouterLesAnnonces((annonce) => recues.push(annonce));
  try {
    await action();
  } finally {
    arreter();
  }
  return recues;
}

describe("la diffusion de l'annonce", () => {
  it("diffuse une annonce au premier D+, et une seule", async () => {
    const scene = await pretPourLeDPlus();

    const recues = await annoncesPendant(() =>
      missions.demarrerMission(
        scene.mission.id,
        { demarrageReelLe: "2026-12-07" },
        scene.contexte,
      ),
    );

    expect(recues).toHaveLength(1);
    const ouverture = attendreReussite(await lireOuverture(recues[0].ouvertureId));
    expect(ouverture.compteNom).toBe(scene.compte.nom);
    // Le PRÉNOM seul : « Louis a ouvert le compte » se lit comme une nouvelle
    // qu'un collègue annonce.
    expect(ouverture.parQui).toBe("Louis");
  });

  it("ne diffuse RIEN quand le D+ échoue", async () => {
    const scene = await pretPourLeDPlus();
    // Sans ordre de mission, le D+ est refusé : rien ne doit partir, sinon on
    // annoncerait une ouverture qui n'a pas eu lieu.
    await db.document.deleteMany({ where: { missionId: scene.mission.id } });

    const recues = await annoncesPendant(() =>
      missions.demarrerMission(
        scene.mission.id,
        { demarrageReelLe: "2026-12-07" },
        scene.contexte,
      ),
    );

    expect(recues).toHaveLength(0);
    expect(await db.ouvertureDeCompte.count({ where: { compteId: scene.compte.id } })).toBe(0);
  });

  it("ne garde aucun auditeur quand un écran se ferme", async () => {
    const avant = nombreDAuditeurs();
    const arreter = ecouterLesAnnonces(() => {});
    expect(nombreDAuditeurs()).toBe(avant + 1);
    arreter();
    // Sans cela, chaque onglet fermé laisserait un auditeur derrière lui.
    expect(nombreDAuditeurs()).toBe(avant);
  });

  it("un auditeur qui lève n'empêche pas les autres de recevoir", async () => {
    const recues: string[] = [];
    const arreterCasse = ecouterLesAnnonces(() => {
      throw new Error("connexion déjà fermée");
    });
    const arreterSain = ecouterLesAnnonces(({ ouvertureId }) => recues.push(ouvertureId));

    diffuserAnnonce({ ouvertureId: "abc" });

    arreterCasse();
    arreterSain();
    expect(recues).toEqual(["abc"]);
  });
});

describe("le rattrapage d'une reconnexion", () => {
  it("rejoue ce qui est arrivé depuis la dernière annonce reçue", async () => {
    const premier = await pretPourLeDPlus("Sofia");
    attendreReussite(
      await missions.demarrerMission(
        premier.mission.id,
        { demarrageReelLe: "2026-12-07" },
        premier.contexte,
      ),
    );
    const repere = await db.ouvertureDeCompte.findUniqueOrThrow({
      where: { compteId: premier.compte.id },
    });

    const second = await pretPourLeDPlus("Marc");
    attendreReussite(
      await missions.demarrerMission(
        second.mission.id,
        { demarrageReelLe: "2026-12-08" },
        second.contexte,
      ),
    );

    const manquees = await ouverturesDepuis(repere.id);

    // Azure coupe un flux silencieux, `EventSource` se reconnecte, et c'est
    // ceci qui évite de perdre l'ouverture tombée dans l'intervalle.
    expect(manquees.map((ouverture) => ouverture.compteNom)).toEqual([second.compte.nom]);
  });

  it("ne rejoue RIEN à qui arrive sans repère", async () => {
    const scene = await pretPourLeDPlus();
    attendreReussite(
      await missions.demarrerMission(
        scene.mission.id,
        { demarrageReelLe: "2026-12-07" },
        scene.contexte,
      ),
    );

    // Quelqu'un qui ouvre le CRM ce matin n'a pas à recevoir les annonces
    // d'hier soir en rafale : le direct commence à la connexion.
    expect(await ouverturesDepuis(null)).toEqual([]);
  });

  it("ne rejoue rien non plus sur un repère inconnu", async () => {
    const scene = await pretPourLeDPlus();
    attendreReussite(
      await missions.demarrerMission(
        scene.mission.id,
        { demarrageReelLe: "2026-12-07" },
        scene.contexte,
      ),
    );

    expect(await ouverturesDepuis("identifiant-qui-n-existe-pas")).toEqual([]);
  });
});

describe("l'historique des ouvertures", () => {
  it("se lit du plus récent au plus ancien, sans cloisonnement", async () => {
    const premier = await pretPourLeDPlus("Sofia");
    attendreReussite(
      await missions.demarrerMission(
        premier.mission.id,
        { demarrageReelLe: "2026-12-07" },
        premier.contexte,
      ),
    );
    const second = await pretPourLeDPlus("Marc");
    attendreReussite(
      await missions.demarrerMission(
        second.mission.id,
        { demarrageReelLe: "2026-12-08" },
        second.contexte,
      ),
    );

    // Un ALTERNANT, portée « ses propres fiches », ne porte aucune de ces deux
    // affaires : il voit quand même les deux ouvertures. C'est voulu — une
    // ouverture de compte est une nouvelle du GROUPE, et le nom d'un compte
    // est partagé par tout le monde (règle 17).
    const curieux = await creerUtilisateur("ALTERNANT", { prenom: "Inès" });
    const { lignes, total } = await listerOuvertures({}, contexteDUn(curieux));

    expect(total).toBe(2);
    expect(lignes.map((ouverture) => ouverture.compteNom)).toEqual([
      second.compte.nom,
      premier.compte.nom,
    ]);
  });

  it("garde l'ouverture même quand l'auteur a disparu du nom", async () => {
    const scene = await pretPourLeDPlus();
    attendreReussite(
      await missions.demarrerMission(
        scene.mission.id,
        { demarrageReelLe: "2026-12-07" },
        scene.contexte,
      ),
    );

    // `SetNull` : la fiche de la personne s'en va, le FAIT demeure.
    await db.ouvertureDeCompte.updateMany({
      where: { compteId: scene.compte.id },
      data: { ouvertParId: null },
    });

    const { lignes } = await listerOuvertures({}, contexteDe(null));
    expect(lignes[0].parQui).toBeNull();
    expect(lignes[0].compteNom).toBe(scene.compte.nom);
  });
});
