/**
 * =============================================================================
 *  Consultants — parcours, intercontrat, et la donnée réservée
 * =============================================================================
 *  DEUX CLOISONNEMENTS QUI NE SE RESSEMBLENT PAS, et c'est ce que vérifient
 *  ces tests :
 *
 *    · L'OCCUPATION est partagée — savoir qu'un consultant est pris n'est pas
 *      une information commerciale, c'est ce qui empêche de le proposer deux
 *      fois ;
 *    · le DÉTAIL COMMERCIAL (client, TJM, marge) suit le périmètre ;
 *    · le SALAIRE n'est visible que de qui porte la permission des coûts, à l'écran
 *      ET dans le journal des modifications.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { calculerIntercontrats, estOccupeLe } from "@/lib/missions";
import * as consultants from "@/lib/services/consultants";
import { lireJournal } from "@/lib/services/journal";
import {
  attendreEchec,
  attendreReussite,
  contexteDe,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerUtilisateur,
} from "../outils";

const LE = (texte: string) => new Date(`${texte}T00:00:00`);

// -----------------------------------------------------------------------------
//  Le calcul, sans base de données
// -----------------------------------------------------------------------------

describe("calcul de l'intercontrat", () => {
  const aujourdhui = LE("2027-01-15");

  it("trouve le trou entre deux missions", () => {
    const trous = calculerIntercontrats(
      [
        { debut: LE("2026-01-05"), fin: LE("2026-06-30") },
        { debut: LE("2026-09-01"), fin: LE("2027-06-30") },
      ],
      aujourdhui,
    );

    expect(trous).toHaveLength(1);
    expect(trous[0].debut).toEqual(LE("2026-06-30"));
    expect(trous[0].fin).toEqual(LE("2026-09-01"));
    expect(trous[0].jours).toBe(63);
  });

  it("ne compte aucun trou entre deux missions qui se chevauchent", () => {
    // Un consultant à mi-temps sur deux clients, ou qui démarre la suivante
    // avant d'avoir fini : un intercontrat affiché ici serait inexplicable.
    const trous = calculerIntercontrats(
      [
        { debut: LE("2026-01-05"), fin: LE("2026-09-30") },
        { debut: LE("2026-06-01"), fin: LE("2027-06-30") },
      ],
      aujourdhui,
    );

    expect(trous).toEqual([]);
  });

  it("signale l'intercontrat EN COURS, sans date de fin", () => {
    const trous = calculerIntercontrats([{ debut: LE("2026-01-05"), fin: LE("2026-12-31") }], aujourdhui);

    expect(trous).toHaveLength(1);
    expect(trous[0].fin).toBeNull();
    expect(trous[0].jours).toBe(15);
  });

  it("ne voit aucun intercontrat quand la mission court toujours", () => {
    expect(calculerIntercontrats([{ debut: LE("2026-01-05"), fin: null }], aujourdhui)).toEqual([]);
  });

  it("n'invente pas d'intercontrat avant la première mission", () => {
    // Avant son premier placement, la personne n'était pas consultante : la
    // compter en intercontrat gonflerait le taux de toute l'agence.
    const trous = calculerIntercontrats([{ debut: LE("2026-06-01"), fin: null }], aujourdhui);

    expect(trous).toEqual([]);
  });

  it("sait dire si quelqu'un est occupé à une date", () => {
    const occupations = [{ debut: LE("2026-01-05"), fin: LE("2026-06-30") }];

    expect(estOccupeLe(occupations, LE("2026-03-01"))).toBe(true);
    expect(estOccupeLe(occupations, LE("2026-07-01"))).toBe(false);
    // La date de fin libère : elle n'est pas un jour travaillé de plus.
    expect(estOccupeLe(occupations, LE("2026-06-30"))).toBe(false);
  });
});

// -----------------------------------------------------------------------------
//  Le service
// -----------------------------------------------------------------------------

/** Un consultant placé par `porteur`, avec une mission aux dates voulues. */
async function consultantAvecMission(
  porteur: { id: string },
  dates: {
    demarrageReelLe?: Date;
    finReelleLe?: Date | null;
    finPrevueLe?: Date | null;
    statut?: string;
    /** Qui suit le consultant lui-même (vide par défaut). */
    suiviPar?: string;
  } = {},
) {
  const compte = await creerCompte();
  const [candidat, besoin] = await Promise.all([
    creerCandidatEnBase({ statut: "CONSULTANT", proprietaireId: dates.suiviPar }),
    creerBesoinEnBase({ compteId: compte.id, proprietaireId: porteur.id }),
  ]);
  const mission = await db.mission.create({
    data: {
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: porteur.id,
      tjmVendu: 600,
      coutJournalier: 400,
      demarragePrevuLe: dates.demarrageReelLe ?? LE("2026-01-05"),
      demarrageReelLe: dates.demarrageReelLe ?? LE("2026-01-05"),
      finPrevueLe: dates.finPrevueLe === undefined ? LE("2026-06-30") : dates.finPrevueLe,
      finReelleLe: dates.finReelleLe ?? null,
      statut: dates.statut ?? "EN_COURS",
    },
  });
  return { candidat, mission, compte, besoin };
}


// 17/12/2026 (décision de Louis) : l'occupation ne se partage plus avec
// l'extérieur. Un consultant EN MISSION ne se voit que de ceux qui le suivent
// (tests/services/visibilite-consultants.test.ts) ; pour eux, l'occupation
// se calcule toujours sur TOUTES ses missions, et le détail reste cloisonné.
describe("l'occupation se calcule sur tout, le détail commercial reste cloisonné", () => {
  it("la liste montre un consultant en mission à qui le suit, pas à une autre équipe", async () => {
    const [moi, autre] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    await consultantAvecMission(autre, { finPrevueLe: LE("2027-12-31") });

    const liste = await consultants.listerConsultants({}, contexteDUn(autre), LE("2026-06-01"));
    expect(liste).toHaveLength(1);
    expect(liste[0].occupe).toBe(true);
    expect(await consultants.listerConsultants({}, contexteDUn(moi), LE("2026-06-01"))).toEqual([]);
  });

  it("son porteur voit la fiche, mais pas le détail de la mission d'une autre équipe", async () => {
    const [moi, autre] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const { candidat } = await consultantAvecMission(autre, { finPrevueLe: LE("2027-12-31"), suiviPar: moi.id });

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(moi), LE("2026-06-01")),
    );

    expect(fiche.missions.enCours).toEqual([]);
    // Le nombre est annoncé : un trou inexpliqué dans un parcours est pire
    // qu'une ligne « 1 mission hors de votre périmètre ».
    expect(fiche.missionsHorsPerimetre).toBe(1);
    // Et l'occupation reste juste.
    expect(fiche.occupe).toBe(true);
  });

  it("le porteur, lui, voit tout le détail — la marge s'il est Founder", async () => {
    const porteur = await creerUtilisateur("FOUNDER");
    const { candidat } = await consultantAvecMission(porteur, { finPrevueLe: LE("2027-12-31") });

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(porteur), LE("2026-06-01")),
    );

    expect(fiche.missions.enCours).toHaveLength(1);
    expect(fiche.missions.enCours[0].marge?.parJour).toBe(200);
    expect(fiche.missionsHorsPerimetre).toBe(0);
  });

  it("dans l'autre sens : un Business Manager porteur voit le TJM vendu, ni la marge ni le coût calculé", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { candidat } = await consultantAvecMission(porteur, { finPrevueLe: LE("2027-12-31") });

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(porteur), LE("2026-06-01")),
    );

    expect(fiche.missions.enCours[0].tjmVendu).not.toBeNull();
    expect(fiche.missions.enCours[0].marge).toBeNull();
    expect(fiche.coutJournalier).toBeNull();
    expect(fiche.coutsSaisis).toEqual([]);
  });

  it("l'intercontrat tient compte des missions qu'on ne voit pas", async () => {
    const [moi, autre] = await Promise.all([
      creerUtilisateur("MANAGER"),
      creerUtilisateur("MANAGER"),
    ]);
    const { candidat } = await consultantAvecMission(autre, {
      finReelleLe: LE("2026-06-30"),
      statut: "TERMINEE",
    });

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(moi), LE("2026-08-01")),
    );

    // Sinon le taux d'intercontrat dépendrait de qui regarde, ce qui n'a
    // aucun sens pour une information RH.
    expect(fiche.occupe).toBe(false);
    expect(fiche.intercontrats).toHaveLength(1);
    expect(fiche.intercontrats[0].jours).toBe(32);
  });

  it("une mission ANNULÉE n'a occupé personne", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { candidat } = await consultantAvecMission(porteur, {
      statut: "ANNULEE_AVANT_DEMARRAGE",
      finPrevueLe: LE("2027-12-31"),
    });

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(porteur), LE("2026-06-01")),
    );

    // La compter inventerait une indisponibilité, et ferait disparaître un
    // intercontrat qui a bien eu lieu.
    expect(fiche.occupe).toBe(false);
  });

  it("une mission « à démarrer » occupe déjà pour l'avenir", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    const { candidat } = await consultantAvecMission(porteur, {
      statut: "A_DEMARRER",
      demarrageReelLe: LE("2026-03-01"),
      finPrevueLe: LE("2027-03-01"),
    });

    const liste = await consultants.listerConsultants({}, contexteDe(null), LE("2026-06-01"));

    // C'est bien pour cela qu'on ne le propose plus ailleurs.
    expect(liste[0].occupe).toBe(true);
    expect(candidat.id).toBe(liste[0].id);
  });

  it("le filtre « intercontrat » ne garde que les disponibles", async () => {
    const porteur = await creerUtilisateur("MANAGER");
    await consultantAvecMission(porteur, { finPrevueLe: LE("2027-12-31") });
    const { candidat: libre } = await consultantAvecMission(porteur, {
      finReelleLe: LE("2026-02-28"),
      statut: "TERMINEE",
    });

    const liste = await consultants.listerConsultants(
      { intercontratSeulement: true },
      contexteDe(null),
      LE("2026-06-01"),
    );

    expect(liste.map((consultant) => consultant.id)).toEqual([libre.id]);
  });
});

// -----------------------------------------------------------------------------
//  Le salaire : la seule donnée réservée
// -----------------------------------------------------------------------------

describe("une rémunération ne se voit que dans son périmètre", () => {
  // CE QUI A CHANGÉ AU LOT 8. La rémunération n'est plus réservée à deux
  // rôles : elle suit la PERMISSION « voir les salaires et les TJM d'achat »
  // ET le périmètre de qui regarde. Un responsable voit les coûts de son
  // équipe, jamais ceux de l'agence voisine — et un recruteur, aucun.
  // `disponible` : en mission, le consultant ne s'ouvrirait plus du tout hors
  // de ceux qui le suivent (17/12/2026) ; le MASQUE s'éprouve donc sur un
  // consultant redevenu disponible, que tout le monde voit.
  async function consultantRemunere(disponible = false) {
    const direction = await creerUtilisateur("DIRECTEUR");
    const { candidat } = await consultantAvecMission(
      direction,
      disponible ? { finReelleLe: LE("2026-06-30"), statut: "TERMINEE" } : { finPrevueLe: LE("2027-12-31") },
    );
    attendreReussite(
      await consultants.renseignerSalaire(
        candidat.id,
        { salaireAnnuelCentimes: 5_200_000 },
        contexteDUn(direction),
      ),
    );
    return { candidat, direction };
  }

  it("la direction voit le montant", async () => {
    const { candidat, direction } = await consultantRemunere();

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(direction)),
    );

    expect(fiche.salaireVisible).toBe(true);
    expect(fiche.consultant.salaireAnnuelCentimes).toBe(5_200_000);
  });

  it("un responsable d'une AUTRE équipe ne le voit pas, malgré la permission", async () => {
    // LE CŒUR DE LA RÈGLE : la permission ouvre la porte, le périmètre dit
    // quelle pièce. Deux responsables d'agences différentes portent la même
    // habilitation et ne voient pas les mêmes montants.
    const { candidat } = await consultantRemunere(true);
    const ailleurs = await creerUtilisateur("RESPONSABLE");

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(ailleurs)),
    );

    expect(fiche.salaireVisible).toBe(false);
    expect(fiche.consultant.salaireAnnuelCentimes).toBeNull();
  });

  it("un recruteur ne le voit pas : il n'a pas la permission", async () => {
    const { candidat } = await consultantRemunere(true);
    const commercial = await creerUtilisateur("RECRUTEUR");

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(commercial)),
    );

    // Le masque est posé dans le SERVICE : au lot 6, l'API et l'assistant IA
    // liront la même fiche, sans passer par un écran.
    expect(fiche.salaireVisible).toBe(false);
    expect(fiche.consultant.salaireAnnuelCentimes).toBeNull();
  });

  it("un alternant non plus", async () => {
    const { candidat } = await consultantRemunere(true);
    const responsable = await creerUtilisateur("RESPONSABLE");

    const fiche = attendreReussite(
      await consultants.lireFicheConsultant(candidat.id, contexteDUn(responsable)),
    );

    expect(fiche.consultant.salaireAnnuelCentimes).toBeNull();
  });

  it("et il ne peut pas en écrire un", async () => {
    const { candidat } = await consultantRemunere();
    const commercial = await creerUtilisateur("RECRUTEUR");

    const refus = attendreEchec(
      await consultants.renseignerSalaire(
        candidat.id,
        { salaireAnnuelCentimes: 9_000_000 },
        contexteDUn(commercial),
      ),
    );

    expect(refus.message).toContain("saisir les coûts");
  });

  it("le JOURNAL masque les montants, sans cacher le changement", async () => {
    const { candidat } = await consultantRemunere();
    const commercial = await creerUtilisateur("RECRUTEUR");

    const { evenements } = await lireJournal("CANDIDAT", candidat.id, contexteDUn(commercial));
    const ligne = evenements
      .flatMap((evenement) => evenement.changements)
      .find((changement) => changement.champ === "salaireAnnuelCentimes");

    // Sans ce masque, il suffirait d'ouvrir l'historique pour lire
    // « Rémunération : vide → 52 », et le masque de la fiche ne protégerait rien.
    expect(ligne).toBeDefined();
    expect(ligne?.apres).not.toContain("52");
    expect(ligne?.apres).toBe("— réservé");
  });

  it("la direction lit les montants dans le journal", async () => {
    const { candidat, direction } = await consultantRemunere();

    const { evenements } = await lireJournal("CANDIDAT", candidat.id, contexteDUn(direction));
    const ligne = evenements
      .flatMap((evenement) => evenement.changements)
      .find((changement) => changement.champ === "salaireAnnuelCentimes");

    expect(ligne?.apres).toMatch(/^52\s000\s€$/u);
  });

  it("sans contexte, le journal masque : en cas de doute, on n'accorde rien", async () => {
    const { candidat } = await consultantRemunere();

    const { evenements } = await lireJournal("CANDIDAT", candidat.id);
    const ligne = evenements
      .flatMap((evenement) => evenement.changements)
      .find((changement) => changement.champ === "salaireAnnuelCentimes");

    expect(ligne?.apres).toBe("— réservé");
  });
});
