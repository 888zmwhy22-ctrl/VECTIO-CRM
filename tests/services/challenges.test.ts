/**
 * =============================================================================
 *  Challenge (lot 10g)
 * =============================================================================
 *  Deux moitiés : les fonctions PURES de `src/lib/challenges.ts` (classement,
 *  ex æquo, barème), et le service, sur une vraie base — droits, périmètre,
 *  masquage financier, clôture idempotente.
 * =============================================================================
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  agregerEquipe,
  baremeValide,
  classerAvecExAequo,
  evolutionDesPlaces,
  totalPoints,
  type ScorePourClassement,
} from "@/lib/challenges";
import { cleFacture } from "@/lib/finance/source";
import * as challenges from "@/lib/services/challenges";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDuCode,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
} from "../outils";

const jour = (texte: string) => new Date(`${texte}T00:00:00`);

// -----------------------------------------------------------------------------
//  Fonctions pures
// -----------------------------------------------------------------------------

describe("classerAvecExAequo", () => {
  it("donne le même rang à deux scores égaux, et saute le rang suivant", () => {
    const scores: ScorePourClassement[] = [
      { cibleId: "a", cibleType: "UTILISATEUR", cibleNom: "A", valeur: 10, detail: {} },
      { cibleId: "b", cibleType: "UTILISATEUR", cibleNom: "B", valeur: 10, detail: {} },
      { cibleId: "c", cibleType: "UTILISATEUR", cibleNom: "C", valeur: 5, detail: {} },
    ];
    const classement = classerAvecExAequo(scores);
    expect(classement.find((l) => l.cibleId === "a")?.rang).toBe(1);
    expect(classement.find((l) => l.cibleId === "b")?.rang).toBe(1);
    // Le rang 2 est sauté : C est 3e, pas 2e.
    expect(classement.find((l) => l.cibleId === "c")?.rang).toBe(3);
  });
});

describe("totalPoints", () => {
  it("combine plusieurs indicateurs selon leur barème", () => {
    const bareme = [
      { indicateur: "P_PLUS" as const, points: 2, prospectsSeulement: false },
      { indicateur: "RT" as const, points: 3, prospectsSeulement: false },
    ];
    expect(totalPoints({ P_PLUS: 2, RT: 1 }, bareme)).toBe(2 * 2 + 1 * 3);
    expect(totalPoints({ P_PLUS: 0, RT: 0 }, bareme)).toBe(0);
  });
});

describe("baremeValide", () => {
  it("refuse de combiner un indicateur financier avec un autre", () => {
    const resultat = baremeValide([
      { indicateur: "CA", points: 1, prospectsSeulement: false },
      { indicateur: "RT", points: 1, prospectsSeulement: false },
    ]);
    expect(resultat.valide).toBe(false);
  });

  it("accepte un seul indicateur financier", () => {
    expect(baremeValide([{ indicateur: "MARGE", points: 1, prospectsSeulement: false }]).valide).toBe(true);
  });

  it("refuse un indicateur choisi deux fois", () => {
    const resultat = baremeValide([
      { indicateur: "RT", points: 1, prospectsSeulement: false },
      { indicateur: "RT", points: 2, prospectsSeulement: false },
    ]);
    expect(resultat.valide).toBe(false);
  });
});

describe("agregerEquipe", () => {
  it("additionne en TOTAL, moyenne en MOYENNE", () => {
    expect(agregerEquipe([10, 20, 30], "TOTAL")).toBe(60);
    expect(agregerEquipe([10, 20, 30], "MOYENNE")).toBe(20);
  });
});

describe("evolutionDesPlaces", () => {
  it("rend l'écart de rang, et null pour une cible absente du classement précédent", () => {
    const avant = classerAvecExAequo([
      { cibleId: "a", cibleType: "UTILISATEUR", cibleNom: "A", valeur: 5, detail: {} },
      { cibleId: "b", cibleType: "UTILISATEUR", cibleNom: "B", valeur: 10, detail: {} },
    ]);
    const maintenant = classerAvecExAequo([
      { cibleId: "a", cibleType: "UTILISATEUR", cibleNom: "A", valeur: 20, detail: {} },
      { cibleId: "b", cibleType: "UTILISATEUR", cibleNom: "B", valeur: 10, detail: {} },
      { cibleId: "c", cibleType: "UTILISATEUR", cibleNom: "C", valeur: 1, detail: {} },
    ]);
    const ecarts = evolutionDesPlaces(maintenant, avant);
    // A était 2e, il est 1er : progression de 1.
    expect(ecarts.get("a")).toBe(1);
    // B était 1er, il est 2e : régression de -1.
    expect(ecarts.get("b")).toBe(-1);
    // C est nouveau.
    expect(ecarts.get("c")).toBeNull();
  });
});

// -----------------------------------------------------------------------------
//  Le service, sur une vraie base
// -----------------------------------------------------------------------------

/** Le créateur : toutes les permissions, dont GERER_CHALLENGES. */
async function unFondateur() {
  const fondateur = await creerUtilisateur("COSMIC_FOUNDER", { prenom: "Louis" });
  return { fondateur, contexte: contexteDe(fondateur.id) };
}

describe("creerChallenge", () => {
  it("refuse une personne dans deux équipes du même challenge", async () => {
    const { contexte } = await unFondateur();
    const bm1 = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const bm2 = await creerUtilisateur("MANAGER", { prenom: "Nora" });

    const resultat = await challenges.creerChallenge(
      {
        nom: "Rush",
        visibilite: "PRIVE",
        mode: "EQUIPE",
        calculEquipe: "TOTAL",
        periodeType: "DEPUIS_DEBUT",
        periodeDebut: "2026-01-01",
        bareme: [{ indicateur: "RT", points: 1, prospectsSeulement: false }],
        equipes: [
          { nom: "Équipe A", utilisateurIds: [bm1.id, bm2.id] },
          { nom: "Équipe B", utilisateurIds: [bm2.id] },
        ],
      },
      contexte,
    );

    expect(resultat.succes).toBe(false);
    if (!resultat.succes) expect(resultat.message).toContain("deux équipes");
  });

  it("refuse un challenge financier combiné à un autre indicateur", async () => {
    const { contexte } = await unFondateur();
    const bm1 = await creerUtilisateur("MANAGER");

    const resultat = await challenges.creerChallenge(
      {
        nom: "Rush",
        visibilite: "PRIVE",
        mode: "INDIVIDUEL",
        periodeType: "DEPUIS_DEBUT",
        periodeDebut: "2026-01-01",
        bareme: [
          { indicateur: "CA", points: 1, prospectsSeulement: false },
          { indicateur: "RT", points: 1, prospectsSeulement: false },
        ],
        utilisateurIds: [bm1.id],
      },
      contexte,
    );

    expect(resultat.succes).toBe(false);
  });

  it("refuse le CA sans source financière branchée (règle 26) — jamais un calcul approximatif", async () => {
    const { contexte } = await unFondateur();
    const bm1 = await creerUtilisateur("MANAGER");
    const avant = process.env.FINANCE_FACTURATION;
    delete process.env.FINANCE_FACTURATION;

    const resultat = await challenges.creerChallenge(
      {
        nom: "Rush CA",
        visibilite: "PRIVE",
        mode: "INDIVIDUEL",
        periodeType: "DEPUIS_DEBUT",
        periodeDebut: "2026-01-01",
        bareme: [{ indicateur: "CA", points: 1, prospectsSeulement: false }],
        utilisateurIds: [bm1.id],
      },
      contexte,
    );

    process.env.FINANCE_FACTURATION = avant;
    expect(resultat.succes).toBe(false);
    if (!resultat.succes) expect(resultat.message).toContain("branchées");
  });

  it("refuse des participants hors du périmètre du créateur", async () => {
    const createur = await creerUtilisateur("RECRUTEUR");
    const etranger = await creerUtilisateur("MANAGER");

    const resultat = await challenges.creerChallenge(
      {
        nom: "Rush",
        visibilite: "PRIVE",
        mode: "INDIVIDUEL",
        periodeType: "DEPUIS_DEBUT",
        periodeDebut: "2026-01-01",
        bareme: [{ indicateur: "RT", points: 1, prospectsSeulement: false }],
        utilisateurIds: [etranger.id],
      },
      contexteDe(createur.id, { ...contexteDuCode("RECRUTEUR") }),
    );

    expect(resultat.succes).toBe(false);
  });
});

describe("visibilité", () => {
  it("un challenge privé est invisible pour qui ne gère pas les challenges, même participant", async () => {
    const { contexte } = await unFondateur();
    const lecteur = await creerUtilisateur("RECRUTEUR");

    const cree = attendreReussite(
      await challenges.creerChallenge(
        {
          nom: "Secret",
          visibilite: "PRIVE",
          mode: "INDIVIDUEL",
          periodeType: "DEPUIS_DEBUT",
          periodeDebut: "2026-01-01",
          bareme: [{ indicateur: "RT", points: 1, prospectsSeulement: false }],
          utilisateurIds: [lecteur.id],
        },
        contexte,
      ),
    );

    const lu = await challenges.lireClassementChallenge(
      cree.id,
      contexteDe(lecteur.id, { ...contexteDuCode("RECRUTEUR") }),
    );
    attendreEchec(lu);
  });

  it("n'apparaît dans aucune liste pour qui n'y a pas accès", async () => {
    const { contexte } = await unFondateur();
    const dehors = await creerUtilisateur("RECRUTEUR");

    attendreReussite(
      await challenges.creerChallenge(
        {
          nom: "Secret",
          visibilite: "PRIVE",
          mode: "INDIVIDUEL",
          periodeType: "DEPUIS_DEBUT",
          periodeDebut: "2026-01-01",
          bareme: [{ indicateur: "RT", points: 1, prospectsSeulement: false }],
          utilisateurIds: [dehors.id],
        },
        contexte,
      ),
    );

    const visibles = await challenges.lireChallengesVisibles(
      contexteDe(dehors.id, { ...contexteDuCode("RECRUTEUR") }),
    );
    expect(visibles).toEqual([]);
  });
});

describe("classement non financier", () => {
  it("calcule le bon total avec un barème multi-indicateurs, et garde un participant désactivé", async () => {
    const { contexte } = await unFondateur();
    const bm1 = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const bm2 = await creerUtilisateur("MANAGER", { prenom: "Nora" });
    const bm3 = await creerUtilisateur("MANAGER", { prenom: "Hugo" });
    const compte = await creerCompte();

    // bm1 et bm2 : 1 P+ (2 pts) + 1 RT (3 pts) = 5 pts chacun → ex æquo.
    for (const bm of [bm1, bm2]) {
      const besoin = await creerBesoinEnBase({ compteId: compte.id });
      const candidat = await creerCandidatEnBase({ nom: `Candidat-${bm.id}` });
      await db.activite.create({
        data: {
          type: "RDV",
          sujet: "RDV",
          etapeBusiness: "P_PLUS",
          rendezVousPrisLe: jour("2026-11-05"),
          natureCompte: "CLIENT",
          auteurId: bm.id,
        },
      });
      await db.positionnement.create({
        data: { besoinId: besoin.id, candidatId: candidat.id, proprietaireId: bm.id, rtLe: jour("2026-11-06") },
      });
    }
    // bm3 : rien — 3e, et désactivé après coup (règle 31 : reste au classement).
    await db.utilisateur.update({ where: { id: bm3.id }, data: { actif: false } });

    const cree = attendreReussite(
      await challenges.creerChallenge(
        {
          nom: "Rush",
          visibilite: "PUBLIC",
          mode: "INDIVIDUEL",
          periodeType: "ENTRE_DEUX_DATES",
          periodeDebut: "2026-11-01",
          periodeFin: "2026-11-30",
          bareme: [
            { indicateur: "P_PLUS", points: 2, prospectsSeulement: false },
            { indicateur: "RT", points: 3, prospectsSeulement: false },
          ],
          utilisateurIds: [bm1.id, bm2.id, bm3.id],
        },
        contexte,
      ),
    );

    const lu = attendreReussite(
      await challenges.lireClassementChallenge(cree.id, contexte, jour("2026-11-15")),
    );

    expect(lu.financier).toBe(false);
    const parId = new Map(lu.classement.map((l) => [l.cibleId, l]));
    expect(parId.get(bm1.id)?.valeur).toBe(5);
    expect(parId.get(bm1.id)?.detail).toEqual({ P_PLUS: 1, RT: 1 });
    expect(parId.get(bm1.id)?.rang).toBe(1);
    expect(parId.get(bm2.id)?.rang).toBe(1);
    // Rang 2 sauté : bm3 (désactivé, mais toujours présent) est 3e.
    expect(parId.get(bm3.id)?.rang).toBe(3);
    expect(parId.get(bm3.id)?.valeur).toBe(0);
  });
});

describe("classement financier — masquage", () => {
  // Les deux connecteurs doivent être « branchés » pour que la création d'un
  // challenge CA ou MARGE soit acceptée (règle 26) — `lireChiffresFinanciers`
  // lit les miroirs directement, sans appeler le connecteur lui-même ; seule
  // la vérification de disponibilité à la création regarde ces variables.
  const AVANT = { FINANCE_FACTURATION: process.env.FINANCE_FACTURATION, FINANCE_PAIE: process.env.FINANCE_PAIE };
  beforeEach(() => {
    process.env.FINANCE_FACTURATION = "fichier";
    process.env.FINANCE_PAIE = "fichier";
  });
  afterEach(() => {
    process.env.FINANCE_FACTURATION = AVANT.FINANCE_FACTURATION;
    process.env.FINANCE_PAIE = AVANT.FINANCE_PAIE;
  });

  /** bm1 et bm2, chacun avec une facture et un coût réel connus. */
  async function unChallengeFinancier(indicateur: "CA" | "MARGE") {
    const { fondateur, contexte } = await unFondateur();
    const lecteur = await creerUtilisateur("RECRUTEUR", { prenom: "Zoé" });
    const bm1 = await creerUtilisateur("MANAGER", { prenom: "Camille", responsableId: lecteur.id });
    const bm2 = await creerUtilisateur("MANAGER", { prenom: "Nora" });

    for (const [bm, montant, cout] of [
      [bm1, 1_000_00, 400_00],
      [bm2, 2_000_00, 600_00],
    ] as const) {
      const compte = await creerCompte(`Compte de ${bm.prenom}`);
      const consultant = await creerCandidatEnBase({ nom: `Conseil-${bm.id}`, statut: "CONSULTANT" });
      const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: bm.id });
      const positionnement = await db.positionnement.create({
        data: { besoinId: besoin.id, candidatId: consultant.id, proprietaireId: bm.id, etape: "D_PLUS" },
      });
      const mission = await db.mission.create({
        data: {
          candidatId: consultant.id,
          compteId: compte.id,
          besoinId: besoin.id,
          proprietaireId: bm.id,
          positionnementId: positionnement.id,
          tjmVendu: 600,
          coutJournalier: 400,
          demarragePrevuLe: jour("2026-01-05"),
          demarrageReelLe: jour("2026-01-05"),
          finPrevueLe: jour("2027-01-05"),
          statut: "EN_COURS",
        },
      });
      await db.craMensuel.create({
        data: {
          sourceExterne: "PAYFIT",
          sourceExterneId: `PAYFIT:cra:${bm.id}:2026-09`,
          synchroniseLe: jour("2026-10-01"),
          salarieExterneId: bm.id,
          candidatId: consultant.id,
          mois: "2026-09",
          quantiteCentiemes: 2000,
          statut: "VALIDE",
        },
      });
      await db.coutConsultant.create({
        data: {
          sourceExterne: "PAYFIT",
          sourceExterneId: `PAYFIT:cout:${bm.id}:2026-09`,
          synchroniseLe: jour("2026-10-01"),
          salarieExterneId: bm.id,
          candidatId: consultant.id,
          mois: "2026-09",
          coutCentimes: cout,
        },
      });
      await db.factureClient.create({
        data: {
          sourceExterne: "QONTO",
          sourceExterneId: cleFacture("QONTO", `F-${bm.id}`),
          synchroniseLe: jour("2026-10-05"),
          numero: `F-${bm.id}`,
          compteId: compte.id,
          missionId: mission.id,
          emiseLe: jour("2026-10-01"),
          echeanceLe: jour("2026-10-31"),
          montantHtCentimes: montant,
          montantTvaCentimes: 0,
          montantTtcCentimes: montant,
        },
      });
    }

    const cree = attendreReussite(
      await challenges.creerChallenge(
        {
          nom: `Rush ${indicateur}`,
          visibilite: "PUBLIC",
          mode: "INDIVIDUEL",
          periodeType: "ENTRE_DEUX_DATES",
          periodeDebut: "2026-01-01",
          periodeFin: "2026-12-31",
          bareme: [{ indicateur, points: 1, prospectsSeulement: false }],
          // `lecteur` participe aussi : un challenge PUBLIC n'est visible que
          // de ses participants (règle du lot) — il n'est ni son créateur, ni
          // porteur de GERER_CHALLENGES, seulement le responsable de bm1.
          utilisateurIds: [bm1.id, bm2.id, lecteur.id],
        },
        contexte,
      ),
    );

    return { fondateur, lecteur, bm1, bm2, challengeId: cree.id };
  }

  it("le CA n'est masqué que par le périmètre, jamais par un droit", async () => {
    const { fondateur, lecteur, bm1, bm2, challengeId } = await unChallengeFinancier("CA");

    // RECRUTEUR n'a pas FINANCE_VOIR_COUTS, mais le CA ne dépend d'aucun
    // droit (règle 21 : les tableaux de bord financiers sont ouverts à tous).
    const vueLecteur = attendreReussite(
      await challenges.lireClassementChallenge(
        challengeId,
        contexteDe(lecteur.id, { ...contexteDuCode("RECRUTEUR") }),
        jour("2026-12-15"),
      ),
    );
    const vueFondateur = attendreReussite(
      await challenges.lireClassementChallenge(challengeId, fondateurContexte(fondateur), jour("2026-12-15")),
    );

    const parIdLecteur = new Map(vueLecteur.classement.map((l) => [l.cibleId, l]));
    const parIdFondateur = new Map(vueFondateur.classement.map((l) => [l.cibleId, l]));

    // bm1 est dans le périmètre du lecteur (son responsable), bm2 non.
    expect(parIdLecteur.get(bm1.id)?.valeur).toBe(1_000_00);
    expect(parIdLecteur.get(bm2.id)?.valeur).toBeNull();
    // Le fondateur, périmètre total, voit les deux.
    expect(parIdFondateur.get(bm1.id)?.valeur).toBe(1_000_00);
    expect(parIdFondateur.get(bm2.id)?.valeur).toBe(2_000_00);

    // LE CLASSEMENT EST LE MÊME POUR TOUS : même rang, même barre relative.
    for (const id of [bm1.id, bm2.id]) {
      expect(parIdLecteur.get(id)?.rang).toBe(parIdFondateur.get(id)?.rang);
      expect(parIdLecteur.get(id)?.pct).toBe(parIdFondateur.get(id)?.pct);
    }
  });

  it("la marge reste masquée dans son propre périmètre sans FINANCE_VOIR_COUTS", async () => {
    const { lecteur, bm1, challengeId } = await unChallengeFinancier("MARGE");

    const vue = attendreReussite(
      await challenges.lireClassementChallenge(
        challengeId,
        contexteDe(lecteur.id, { ...contexteDuCode("RECRUTEUR") }),
        jour("2026-12-15"),
      ),
    );
    const ligne = vue.classement.find((l) => l.cibleId === bm1.id);
    expect(ligne?.valeur).toBeNull();
    // Mais le rang et la position relative restent visibles.
    expect(ligne?.rang).toBeDefined();
  });

  function fondateurContexte(fondateur: { id: string }) {
    return contexteDe(fondateur.id);
  }
});

describe("clôture", () => {
  it("fige le classement une seule fois même sur deux lectures simultanées", async () => {
    const { contexte } = await unFondateur();
    const bm1 = await creerUtilisateur("MANAGER", { prenom: "Camille" });
    const bm2 = await creerUtilisateur("MANAGER", { prenom: "Nora" });

    const cree = attendreReussite(
      await challenges.creerChallenge(
        {
          nom: "Challenge clos",
          visibilite: "PUBLIC",
          mode: "INDIVIDUEL",
          periodeType: "ENTRE_DEUX_DATES",
          periodeDebut: "2026-01-01",
          // Déjà échu au moment du test.
          periodeFin: "2026-01-31",
          bareme: [{ indicateur: "RT", points: 1, prospectsSeulement: false }],
          utilisateurIds: [bm1.id, bm2.id],
        },
        contexte,
      ),
    );

    const maintenant = jour("2026-02-15");
    await Promise.all([
      challenges.figerChallengeSiEcheance(cree.id, maintenant),
      challenges.figerChallengeSiEcheance(cree.id, maintenant),
    ]);

    const lignes = await db.challengeClassementFige.findMany({ where: { challengeId: cree.id } });
    expect(lignes).toHaveLength(2);

    const challenge = await db.challenge.findUniqueOrThrow({ where: { id: cree.id } });
    expect(challenge.clotureLe).not.toBeNull();

    // Et une lecture après coup rend le classement figé, stable.
    const lu1 = attendreReussite(await challenges.lireClassementChallenge(cree.id, contexte, maintenant));
    const lu2 = attendreReussite(await challenges.lireClassementChallenge(cree.id, contexte, maintenant));
    expect(lu1.challenge.clos).toBe(true);
    expect(lu1.classement).toEqual(lu2.classement);
  });
});
