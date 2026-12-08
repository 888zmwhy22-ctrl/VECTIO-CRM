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
  lireOuvertureDeLaMission,
  listerOuvertures,
  ouverturesDepuis,
  ouverturesDepuisLe,
  recoitLOuverture,
} from "@/lib/services/ouvertures";
import {
  diffuserAnnonce,
  ecouterLesAnnonces,
  nombreDAuditeurs,
  type AnnonceDiffusee,
} from "@/lib/annonces";
import {
  enProduction,
  attendreReussite,
  candidatPretPourEc1,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCompte,
  creerUtilisateur,
  joindreDocument,
  societesDe,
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
      statut: "SHOOTE",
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
  // Le contrat signé est exigé au D+ (décision 1 de la simplification).
  await joindreDocument(candidat.id, "CONTRAT");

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
    const ouverture = attendreReussite(await lireOuverture((recues[0] as { ouvertureId: string }).ouvertureId, contexteDe(null)));
    expect(ouverture.compteNom).toBe(scene.compte.nom);
    // Le PRÉNOM seul : « Louis a ouvert le compte » se lit comme une nouvelle
    // qu'un collègue annonce.
    expect(ouverture.parQui).toBe("Louis");
  });

  it("nomme le BM et le consultant, et l'auteur retrouve l'ouverture de sa mission", async () => {
    const scene = await pretPourLeDPlus();
    attendreReussite(
      await missions.demarrerMission(scene.mission.id, { demarrageReelLe: "2026-12-07" }, scene.contexte),
    );

    // Corrections terrain V1 : c'est par là que le panneau du D+ montre
    // l'annonce à son auteur, sans dépendre du flux en direct.
    const ouverture = await lireOuvertureDeLaMission(scene.mission.id, scene.contexte);
    expect(ouverture?.porteur).toBe(`Louis ${scene.porteur.nom}`);
    expect(ouverture?.consultant).not.toBeNull();
    expect(ouverture?.demarreLe?.toISOString()).toBe(new Date("2026-12-07T00:00:00").toISOString());
  });

  it("ne nomme pas le consultant à qui ne voit pas la mission (règle 17, le vivier)", async () => {
    const scene = await pretPourLeDPlus();
    attendreReussite(
      await missions.demarrerMission(scene.mission.id, { demarrageReelLe: "2026-12-07" }, scene.contexte),
    );
    const voisin = await creerUtilisateur("MANAGER", { prenom: "Voisin" });

    const vue = await lireOuvertureDeLaMission(scene.mission.id, contexteDUn(voisin));
    // Il reçoit l'annonce — c'est une nouvelle d'équipe —, mais pas le nom de
    // la personne en mission, qu'il ne pourrait pas ouvrir.
    expect(vue?.compteNom).toBe(scene.compte.nom);
    expect(vue?.porteur).not.toBeNull();
    expect(vue?.consultant).toBeNull();
  });

  it("annonce aussi le premier D+ d'un compte « déjà client avant le CRM »", async () => {
    const scene = await pretPourLeDPlus();
    await db.compte.update({ where: { id: scene.compte.id }, data: { dejaClientAvantCrm: true } });

    const recues = await annoncesPendant(() =>
      missions.demarrerMission(scene.mission.id, { demarrageReelLe: "2026-12-07" }, scene.contexte),
    );
    expect(recues).toHaveLength(1);
  });

  it("ne diffuse RIEN quand le D+ échoue", async () => {
    const scene = await pretPourLeDPlus();
    // Sans ordre de mission, le D+ est refusé : rien ne doit partir, sinon on
    // annoncerait une ouverture qui n'a pas eu lieu.
    await db.document.deleteMany({ where: { missionId: scene.mission.id } });

    // Règle éteinte (production) : allumée, l'ordre de mission n'est qu'un rappel.
    const recues = await annoncesPendant(() =>
      enProduction(() =>
        missions.demarrerMission(
          scene.mission.id,
          { demarrageReelLe: "2026-12-07" },
          scene.contexte,
        ),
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
    const arreterSain = ecouterLesAnnonces((annonce) => {
      if ("ouvertureId" in annonce) recues.push(annonce.ouvertureId);
    });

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

    const manquees = await ouverturesDepuis(repere.id, contexteDe(null));

    // Azure coupe un flux silencieux, `EventSource` se reconnecte, et c'est
    // ceci qui évite de perdre l'ouverture tombée dans l'intervalle.
    expect(manquees.map((ouverture) => ouverture.compteNom)).toEqual([second.compte.nom]);
  });

  it("au curseur « t: » (sortie de veille), rejoue ce qui est venu après, pas avant", async () => {
    const avant = await pretPourLeDPlus("Inès");
    attendreReussite(
      await missions.demarrerMission(avant.mission.id, { demarrageReelLe: "2026-12-07" }, avant.contexte),
    );
    const curseur = new Date();
    const apres = await pretPourLeDPlus("Hugo");
    attendreReussite(
      await missions.demarrerMission(apres.mission.id, { demarrageReelLe: "2026-12-08" }, apres.contexte),
    );
    const noms = (await ouverturesDepuisLe(curseur, contexteDe(null), 500)).map((o) => o.compteNom);
    expect(noms).toContain(apres.compte.nom);
    expect(noms).not.toContain(avant.compte.nom);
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
    expect(await ouverturesDepuis(null, contexteDe(null))).toEqual([]);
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

    expect(await ouverturesDepuis("identifiant-qui-n-existe-pas", contexteDe(null))).toEqual([]);
  });
});

describe("l'historique des ouvertures", () => {
  it("se lit du plus récent au plus ancien, sans cloisonnement de pyramide", async () => {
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
    // affaires : il voit quand même les deux ouvertures de SA société. Une
    // ouverture est une nouvelle de la société, pas de l'équipe ; seule la
    // frontière entre sociétés la borne (voir plus bas).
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

describe("l'annonce suit la société du compte (audit du 16/11/2026)", () => {
  /** Deux ouvertures déjà consignées : une chez Mistral, une chez Consulting. */
  async function deuxOuvertures() {
    const repere = await db.ouvertureDeCompte.create({
      data: { compte: { create: { nom: `Repère-${Math.random()}`, entite: "mistral" } }, ouvertLe: new Date(2000, 0, 1) },
    });
    const chezMistral = await db.ouvertureDeCompte.create({
      data: { compte: { create: { nom: `Nova-Mistral-${Math.random()}`, entite: "mistral" } } },
    });
    const chezConsulting = await db.ouvertureDeCompte.create({
      data: { compte: { create: { nom: `Atlas-Consulting-${Math.random()}`, entite: "consulting" } } },
    });
    return { repere, chezMistral, chezConsulting };
  }

  const deMistral = contexteDe(null, { societes: societesDe("mistral") });
  const deConsulting = contexteDe(null, { societes: societesDe("consulting") });
  const duGroupe = contexteDe(null, { societes: { codes: [], toutLeGroupe: true } });

  async function reglerAnnonceAuGroupe(valeur: boolean) {
    await db.parametresPilotage.upsert({
      where: { id: "GENERAL" },
      create: { id: "GENERAL", annoncerOuverturesAuGroupe: valeur },
      update: { annoncerOuverturesAuGroupe: valeur },
    });
  }

  it("la règle, pure : sa société, le Groupe, ou tout le monde sur réglage", () => {
    expect(recoitLOuverture(deMistral, "mistral", false)).toBe(true);
    expect(recoitLOuverture(deMistral, "consulting", false)).toBe(false);
    expect(recoitLOuverture(duGroupe, "consulting", false)).toBe(true);
    expect(recoitLOuverture(deMistral, "consulting", true)).toBe(true);
  });

  it("le direct, le rattrapage et l'historique la suivent tous les trois", async () => {
    await reglerAnnonceAuGroupe(false);
    const { repere, chezMistral, chezConsulting } = await deuxOuvertures();

    // Le direct.
    attendreReussite(await lireOuverture(chezMistral.id, deMistral));
    expect((await lireOuverture(chezConsulting.id, deMistral)).succes).toBe(false);
    attendreReussite(await lireOuverture(chezConsulting.id, deConsulting));
    attendreReussite(await lireOuverture(chezConsulting.id, duGroupe));

    // Le rattrapage d'une reconnexion ne rejoue pas ce que le direct a tu.
    const manquees = (await ouverturesDepuis(repere.id, deMistral, 1000)).map((ouverture) => ouverture.id);
    expect(manquees).toContain(chezMistral.id);
    expect(manquees).not.toContain(chezConsulting.id);

    // L'historique non plus.
    const historique = (await listerOuvertures({ parPage: 1000 }, deMistral)).lignes.map((ouverture) => ouverture.id);
    expect(historique).toContain(chezMistral.id);
    expect(historique).not.toContain(chezConsulting.id);
  });

  it("« annoncer à tout le groupe » rend l'annonce à chacun", async () => {
    const { chezConsulting } = await deuxOuvertures();
    await reglerAnnonceAuGroupe(true);
    try {
      attendreReussite(await lireOuverture(chezConsulting.id, deMistral));
      const historique = (await listerOuvertures({ parPage: 1000 }, deMistral)).lignes.map((ouverture) => ouverture.id);
      expect(historique).toContain(chezConsulting.id);
    } finally {
      await reglerAnnonceAuGroupe(false);
    }
  });

  it("le réglage est faux par défaut", async () => {
    expect((await db.parametresPilotage.findUnique({ where: { id: "GENERAL" } }))?.annoncerOuverturesAuGroupe ?? false).toBe(
      false,
    );
  });
});
