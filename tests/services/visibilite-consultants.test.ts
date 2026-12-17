/**
 * =============================================================================
 *  Visibilité des consultants (lot « Visibilité consultants », 17/12/2026)
 * =============================================================================
 *  Un consultant DISPONIBLE (intercontrat, sans mission) reste au vivier
 *  commun : tout le monde le voit. EN MISSION, il ne se voit plus que de ceux
 *  qui le SUIVENT — son porteur, le porteur de sa mission, leur ligne
 *  hiérarchique — et des Founders. Un BM hors de ce périmètre ne le voit plus
 *  du tout : ni sur la liste Consultants, ni sur sa fiche, ni son occupation.
 *
 *  Une seule règle, écrite deux fois (`filtreVivier` en SQL, `personneVisible`
 *  en mémoire) : un test les confronte sur les mêmes données.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { filtreVivier } from "@/lib/perimetre";
import { lireEffectifConsultants, listerConsultants, lireFicheConsultant, lireNomConsultant } from "@/lib/services/consultants";
import { MOTIFS_ANNULATION_MISSION } from "@/lib/referentiels";
import { schemaAnnulationMission } from "@/lib/validations";
import { perimetreDe } from "@/lib/services/perimetre";
import { ficheFinanciereDe, personneVisible, visibiliteFinanciereDe } from "@/lib/services/visibilite";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerMissionEnBase,
  creerUtilisateur,
} from "../outils";

/**
 * Deux équipes qui ne se voient pas, chacune avec son chef, plus un tiers et
 * un Founder :
 *
 *   chefA ─ bmA          chefB ─ bmB          tiers          founder
 */
async function organisation() {
  const chefA = await creerUtilisateur("MANAGER", { prenom: "Sabine" });
  const bmA = await creerUtilisateur("MANAGER", { prenom: "Camille", responsableId: chefA.id });
  const chefB = await creerUtilisateur("MANAGER", { prenom: "Hélène" });
  const bmB = await creerUtilisateur("MANAGER", { prenom: "Yanis", responsableId: chefB.id });
  const tiers = await creerUtilisateur("MANAGER", { prenom: "Théo" });
  const founder = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  return { chefA, bmA, chefB, bmB, tiers, founder };
}

async function consultant(proprietaireId: string | undefined, nom: string) {
  return creerCandidatEnBase({ nom, proprietaireId, statut: "CONSULTANT", typeContrat: "CDI" });
}

async function mettreEnMission(candidatId: string, porteurId: string, statut = "EN_COURS") {
  const compte = await creerCompte(`Client ${candidatId.slice(-6)}`);
  const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteurId });
  return creerMissionEnBase({
    candidatId,
    compteId: compte.id,
    besoinId: besoin.id,
    proprietaireId: porteurId,
    statut,
    demarragePrevuLe: new Date("2026-11-02T00:00:00"),
    finPrevueLe: new Date("2027-11-02T00:00:00"),
  });
}

const MAINTENANT = new Date("2026-12-17T10:00:00");

async function idsVusPar(utilisateur: { id: string; code: string }) {
  return (await listerConsultants({}, contexteDUn(utilisateur), MAINTENANT)).map((ligne) => ligne.id);
}

describe("la liste Consultants suit la visibilité du vivier", () => {
  it("un consultant en intercontrat se voit d'un BM d'une autre équipe", async () => {
    const { bmA, tiers } = await organisation();
    const libre = await consultant(bmA.id, "Libre");

    expect(await idsVusPar(tiers)).toContain(libre.id);
    attendreReussite(await lireFicheConsultant(libre.id, contexteDUn(tiers), MAINTENANT));
  });

  it("un consultant en mission ne se voit pas d'un BM hors périmètre, ni sa fiche ni son occupation", async () => {
    const { bmA, bmB, tiers } = await organisation();
    const pris = await consultant(bmA.id, "Pris");
    await mettreEnMission(pris.id, bmB.id);

    expect(await idsVusPar(tiers)).not.toContain(pris.id);
    const refus = attendreEchec(await lireFicheConsultant(pris.id, contexteDUn(tiers), MAINTENANT));
    expect(refus.code).toBe("PERIMETRE");
    // Le refus ne dit ni le client, ni la date de fin : l'occupation ne sort pas.
    expect(refus.message).not.toMatch(/Client|2027/);
  });

  it("une mission seulement prévue (« à démarrer ») le cloisonne aussi", async () => {
    const { bmA, tiers } = await organisation();
    const prevu = await consultant(bmA.id, "Prevu");
    await mettreEnMission(prevu.id, bmA.id, "A_DEMARRER");

    expect(await idsVusPar(tiers)).not.toContain(prevu.id);
  });

  it("il reste visible de son porteur, du porteur de sa mission, de leur hiérarchie et des Founders", async () => {
    const { chefA, bmA, chefB, bmB, founder } = await organisation();
    const pris = await consultant(bmA.id, "Suivi");
    await mettreEnMission(pris.id, bmB.id);

    for (const qui of [bmA, chefA, bmB, chefB, founder]) {
      expect(await idsVusPar(qui), qui.prenom).toContain(pris.id);
      attendreReussite(await lireFicheConsultant(pris.id, contexteDUn(qui), MAINTENANT));
    }
  });

  it("une mission terminée le rend au vivier commun", async () => {
    const { bmA, tiers } = await organisation();
    const revenu = await consultant(bmA.id, "Revenu");
    await mettreEnMission(revenu.id, bmA.id, "TERMINEE");

    expect(await idsVusPar(tiers)).toContain(revenu.id);
  });
});

describe("le masque financier et le décompte ne changent pas", () => {
  it("pour un consultant VISIBLE, la fiche annonce ses missions hors périmètre et garde le masque du salaire", async () => {
    const { bmA, bmB } = await organisation();
    const pris = await consultant(bmA.id, "Masque");
    await db.candidat.update({ where: { id: pris.id }, data: { salaireAnnuelCentimes: 4_800_000 } });
    await mettreEnMission(pris.id, bmB.id);

    for (const qui of [bmA, bmB]) {
      const contexte = contexteDUn(qui);
      const fiche = attendreReussite(await lireFicheConsultant(pris.id, contexte, MAINTENANT));
      const attendu = (await visibiliteFinanciereDe(contexte)).pour(await ficheFinanciereDe(pris));
      expect(fiche.salaireVisible, qui.prenom).toBe(attendu);
      expect(fiche.consultant.salaireAnnuelCentimes, qui.prenom).toBe(attendu ? 4_800_000 : null);
    }

    // Le porteur du consultant voit la personne, pas la mission de l'autre équipe :
    // elle est comptée, comme avant.
    const parBmA = attendreReussite(await lireFicheConsultant(pris.id, contexteDUn(bmA), MAINTENANT));
    expect(parBmA.missionsHorsPerimetre).toBe(1);
    expect(parBmA.missions.enCours).toHaveLength(0);
  });
});

describe("à qui est rattaché un consultant", () => {
  it("la liste et la fiche disent qui le suit et son manager", async () => {
    const { chefA, bmA, tiers } = await organisation();
    const libre = await consultant(bmA.id, "Rattache");

    const ligne = (await listerConsultants({}, contexteDUn(tiers), MAINTENANT)).find((l) => l.id === libre.id);
    expect(ligne?.rattachement).toEqual({ suiviPar: "Camille Martin", manager: "Sabine Martin" });

    const fiche = attendreReussite(await lireFicheConsultant(libre.id, contexteDUn(tiers), MAINTENANT));
    expect(fiche.rattachement).toEqual({ suiviPar: "Camille Martin", manager: "Sabine Martin" });
    expect(chefA.id).toBeTruthy();
  });

  it("sans porteur, ou porteur sans manager, la case reste vide", async () => {
    const { tiers } = await organisation();
    const sansPorteur = await consultant(undefined, "Orphelin");
    const ligne = (await listerConsultants({}, contexteDUn(tiers), MAINTENANT)).find((l) => l.id === sansPorteur.id);
    expect(ligne?.rattachement).toEqual({ suiviPar: null, manager: null });
  });
});

describe("une seule règle : la clause SQL et le verdict en mémoire disent la même chose", () => {
  it("sur chaque lecteur, y compris une direction à portée groupe hors du Groupe", async () => {
    const { chefA, bmA, chefB, bmB, tiers, founder } = await organisation();
    const directrice = await creerUtilisateur("DIRECTEUR", { prenom: "Inès" });

    const personnes = [
      await consultant(bmA.id, "Libre"),
      await consultant(bmA.id, "ChezA"),
      await consultant(bmA.id, "PorteAMissionB"),
      await consultant(undefined, "OrphelinEnMission"),
      await consultant(undefined, "OrphelinLibre"),
    ];
    await mettreEnMission(personnes[1].id, bmA.id);
    await mettreEnMission(personnes[2].id, bmB.id);
    await mettreEnMission(personnes[3].id, bmB.id);

    const lecteurs = [
      contexteDUn(bmA),
      contexteDUn(chefA),
      contexteDUn(bmB),
      contexteDUn(chefB),
      contexteDUn(tiers),
      contexteDUn(founder),
      // Portée groupe, rattachée à une seule société : pas de périmètre total,
      // mais les fiches sans porteur (« orphelins ») lui reviennent.
      contexteDUn(directrice, { societes: { codes: ["consulting"], toutLeGroupe: false } }),
    ];

    for (const contexte of lecteurs) {
      const perimetre = await perimetreDe(contexte);
      const parLaClause = new Set(
        (await db.candidat.findMany({ where: filtreVivier(perimetre), select: { id: true } })).map((l) => l.id),
      );
      for (const personne of personnes) {
        const missions = await db.mission.findMany({
          where: { candidatId: personne.id, statut: { in: ["A_DEMARRER", "EN_COURS"] } },
          select: { proprietaireId: true, entite: true, compteId: true },
        });
        expect(
          personneVisible(contexte, perimetre, personne, missions),
          `${contexte.utilisateurId} → ${personne.nom}`,
        ).toBe(parLaClause.has(personne.id));
      }
    }
  });
});

describe("le titre de la page ne nomme pas un consultant qu'on ne voit pas", () => {
  it("le nom sort pour qui le suit, pas pour une autre équipe", async () => {
    const { bmA, bmB, tiers } = await organisation();
    const pris = await consultant(bmA.id, "Secret");
    await mettreEnMission(pris.id, bmB.id);

    expect(await lireNomConsultant(pris.id, contexteDUn(bmA))).toContain("Secret");
    expect(await lireNomConsultant(pris.id, contexteDUn(tiers))).toBeNull();
  });
});

/**
 * AJUSTEMENT DU 17/12/2026 (décision de Louis) : les LIGNES suivent la
 * visibilité, les CHIFFRES de la page (consultants, en mission, intercontrat,
 * taux) se calculent sur tout le groupe — un BM ne lit pas un taux faussé par
 * ce qu'on lui cache.
 */
describe("les chiffres de la page Consultants ne dépendent pas de qui regarde", () => {
  it("un BM et un Founder lisent le même effectif et le même taux, la liste du BM restant cloisonnée", async () => {
    const { bmA, tiers, founder } = await organisation();
    const pris = await consultant(bmA.id, "PrisEffectif");
    const mission = await mettreEnMission(pris.id, bmA.id);
    // « En mission » seulement après le D+ (26/11/2026) : la date réelle compte.
    await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: new Date("2026-11-02T00:00:00") } });
    const libre = await consultant(bmA.id, "LibreEffectif");

    const pourLeBm = await lireEffectifConsultants({}, contexteDUn(tiers), MAINTENANT);
    const pourLeFounder = await lireEffectifConsultants({}, contexteDUn(founder), MAINTENANT);
    expect(pourLeBm).toEqual(pourLeFounder);
    expect(pourLeBm.consultants).toBeGreaterThanOrEqual(2);
    expect(pourLeBm.enMission).toBeGreaterThanOrEqual(1);

    const vus = await idsVusPar(tiers);
    expect(vus).toContain(libre.id);
    expect(vus).not.toContain(pris.id);
    // Ce que le BM voit ne suffit pas à refaire ces chiffres : c'est voulu.
    expect(vus.length).toBeLessThan(pourLeBm.consultants);
  });
});

describe("le retour arrière d'un mauvais clic a son motif", () => {
  it("« Erreur de saisie » est proposé et accepté comme motif d'annulation", () => {
    const motif = MOTIFS_ANNULATION_MISSION.find((entree) => entree.libelle === "Erreur de saisie");
    expect(motif?.valeur).toBe("ERREUR_SAISIE");
    expect(schemaAnnulationMission.safeParse({ motifAnnulation: "ERREUR_SAISIE" }).success).toBe(true);
  });
});
