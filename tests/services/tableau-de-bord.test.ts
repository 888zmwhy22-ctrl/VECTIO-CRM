/**
 * =============================================================================
 *  Ma journée et tableau de bord (lot 10b)
 * =============================================================================
 *  Les chiffres justes pour un Founder, un Directeur, un Manager et un
 *  Alternant ; aucune donnée hors périmètre — ni dans les lignes de la
 *  grille, ni dans le détail d'une case demandé à la main ; la part de chacun
 *  telle que le lot 10a la définit ; et le signal en direct, émis après le
 *  commit seulement.
 * =============================================================================
 */

import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clePeriode } from "@/lib/periodes";
import { ecouterActivite } from "@/lib/signaux-activite";
import * as activites from "@/lib/services/activites";
import * as maJournee from "@/lib/services/ma-journee";
import * as missions from "@/lib/services/missions";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import {
  attendreEchec,
  attendreReussite,
  contexteDUn,
  creerBesoinEnBase,
  creerCandidatEnBase,
  creerCompte,
  creerContact,
  creerMissionEnBase,
  creerUtilisateur,
  objectifSurPeriode,
} from "../outils";
import type { PeriodiciteObjectif } from "@/lib/referentiels";

/** Un jeudi : la semaine du 9 au 15 novembre 2026 est aux quatre cinquièmes. */
const MAINTENANT = new Date(2026, 10, 12, 18, 0);
const SEMAINE = clePeriode(MAINTENANT, "SEMAINE");
const MOIS = clePeriode(MAINTENANT, "MOIS");

/** Founder → Directeur → Manager → Alternant ; un autre Directeur et son Manager à côté. */
async function pyramide() {
  const founder = await creerUtilisateur("FOUNDER", { prenom: "Fanny" });
  const directeur = await creerUtilisateur("DIRECTEUR", { responsableId: founder.id, prenom: "Dora" });
  const autreDirecteur = await creerUtilisateur("DIRECTEUR", { responsableId: founder.id, prenom: "Didier" });
  const manager = await creerUtilisateur("MANAGER", { responsableId: directeur.id, prenom: "Camille" });
  const alternant = await creerUtilisateur("ALTERNANT", { responsableId: manager.id, prenom: "Antoine" });
  const collegue = await creerUtilisateur("MANAGER", { responsableId: autreDirecteur.id, prenom: "Colin" });
  return { founder, directeur, autreDirecteur, manager, alternant, collegue };
}

async function coldCalls(auteurId: string, nombre: number, date: Date, compteId?: string) {
  for (let i = 0; i < nombre; i += 1) {
    await db.activite.create({
      data: { type: "APPEL", sujet: "Cold call", dateActivite: date, etapeBusiness: "COLD_CALL", auteurId, compteId },
    });
  }
}

async function rendezVousPris(auteurId: string, le: Date, compteId: string, nature = "PROSPECT") {
  return db.activite.create({
    data: {
      type: "RDV",
      sujet: "Premier rendez-vous",
      dateActivite: le,
      etapeBusiness: "P_PLUS",
      etatRendezVous: "PRIS",
      rendezVousPrisLe: new Date(2026, 10, 10, 9),
      natureCompte: nature,
      auteurId,
      compteId,
    },
  });
}

async function objectifEnBase(
  utilisateurId: string,
  fixeParId: string,
  indicateur: string,
  cible: number,
  periodicite: PeriodiciteObjectif = "MOIS",
  debutPeriode = MOIS,
) {
  return objectifSurPeriode({ utilisateurId, fixeParId, periodicite, debutPeriode, indicateur, cible });
}

/**
 * La PART PERSO d'une personne qui a une équipe : son périmètre sur
 * l'entonnoir en est la somme avec ses N-1 (23/12/2026), il ne se tape plus.
 */
async function partPersoEnBase(utilisateurId: string, fixeParId: string, indicateur: string, part: number) {
  return objectifSurPeriode({ utilisateurId, fixeParId, periodicite: "MOIS", debutPeriode: MOIS, indicateur, cible: part, partPerso: part });
}

const lire = async (
  personne: { id: string; code: string },
  entree: Record<string, unknown> = { periodicite: "SEMAINE" },
) => attendreReussite(await tableauDeBord.lireTableauDeBord(entree, contexteDUn(personne), MAINTENANT))!;

const ligne = (
  tableau: Awaited<ReturnType<typeof lire>>,
  personneId: string,
  indicateur: string,
) => tableau.grille.personnes.find((p) => p.id === personneId)?.lignes.find((l) => l.indicateur === indicateur);

const indexSemaine = (tableau: Awaited<ReturnType<typeof lire>>, cle: string) =>
  tableau.grille.semaines.findIndex((s) => s.cle === cle);

describe("qui apparaît dans le tableau de bord", () => {
  it("chacun voit sa cascade — ni au-dessus, ni à côté ; un BM sans équipe ne voit que lui", async () => {
    const { founder, directeur, autreDirecteur, manager, alternant, collegue } = await pyramide();

    const ids = async (personne: { id: string; code: string }) =>
      (await lire(personne)).grille.personnes.map((p) => p.id).sort();

    expect(await ids(founder)).toEqual(
      [founder, directeur, autreDirecteur, manager, alternant, collegue].map((p) => p.id).sort(),
    );
    expect(await ids(directeur)).toEqual([directeur, manager, alternant].map((p) => p.id).sort());
    expect(await ids(manager)).toEqual([manager, alternant].map((p) => p.id).sort());
    expect(await ids(alternant)).toEqual([alternant.id]);

    const pourAlternant = await lire(alternant);
    expect(pourAlternant.options.equipes.map((e) => e.valeur)).toEqual(["equipe"]);
    expect(pourAlternant.enEquipe).toBe(false);
  });

  it("l'équipe d'un collègue ne s'ouvre pas en tapant son identifiant — ni celle de son responsable", async () => {
    const { manager, collegue, directeur } = await pyramide();

    const refus = attendreEchec(
      await tableauDeBord.lireTableauDeBord({ equipe: collegue.id }, contexteDUn(manager), MAINTENANT),
    );
    expect(refus.code).toBe("DROIT");
    // Ni la personne seule (« Mon équipe »), ni son propre responsable.
    attendreEchec(await tableauDeBord.lireTableauDeBord({ equipe: `seul-${collegue.id}` }, contexteDUn(manager), MAINTENANT));
    attendreEchec(await tableauDeBord.lireTableauDeBord({ equipe: directeur.id }, contexteDUn(manager), MAINTENANT));
  });

  it("une portée « groupe » (Founder) ouvre le tableau de bord de chacun, seul ou avec son équipe", async () => {
    const { founder, collegue, alternant } = await pyramide();
    const seul = await lire(founder, { periodicite: "MOIS", equipe: `seul-${collegue.id}` });
    expect(seul).toMatchObject({ seul: true, racine: { id: collegue.id }, tailleEquipe: 1 });
    expect(seul.options.equipes.map((e) => e.valeur)).toContain(`seul-${collegue.id}`);
    const avecEquipe = await lire(founder, { periodicite: "MOIS", equipe: alternant.id });
    expect(avecEquipe.racine.id).toBe(alternant.id);
  });

  // Sans portée « groupe » : un Directeur (portée groupe) ouvre, lui, la case
  // de tout le monde, comme son tableau (correctif du 22/12/2026,
  // tests/services/detail-portee-groupe.test.ts).
  it("le détail d'une case hors de son équipe est refusé, même demandé à la main", async () => {
    const { manager, collegue } = await pyramide();
    const compte = await creerCompte();
    await coldCalls(collegue.id, 3, new Date(2026, 10, 10, 10), compte.id);

    const refus = attendreEchec(
      await tableauDeBord.lireCaseTableauDeBord(
        { personneId: collegue.id, indicateur: "COLD_CALL", semaine: SEMAINE },
        contexteDUn(manager),
        MAINTENANT,
      ),
    );
    expect(refus.code).toBe("DROIT");
  });
});

describe("les chiffres de la grille", () => {
  it("compte chaque personne à sa semaine, et le détail compte la même chose", async () => {
    const { directeur, manager, alternant } = await pyramide();
    const compte = await creerCompte("Nova Retail");
    await coldCalls(manager.id, 4, new Date(2026, 10, 10, 10), compte.id);
    await coldCalls(manager.id, 2, new Date(2026, 10, 3, 10), compte.id);
    await coldCalls(alternant.id, 1, new Date(2026, 10, 11, 10), compte.id);

    const tableau = await lire(directeur);
    const courante = indexSemaine(tableau, SEMAINE);
    expect(ligne(tableau, manager.id, "COLD_CALL")?.cases[courante].valeur).toBe(4);
    expect(ligne(tableau, manager.id, "COLD_CALL")?.cases[courante - 1].valeur).toBe(2);
    expect(ligne(tableau, alternant.id, "COLD_CALL")?.cases[courante].valeur).toBe(1);

    const detail = attendreReussite(
      await tableauDeBord.lireCaseTableauDeBord(
        { personneId: manager.id, indicateur: "COLD_CALL", semaine: SEMAINE },
        contexteDUn(directeur),
        MAINTENANT,
      ),
    );
    expect(detail.lignes).toHaveLength(4);
    expect(detail.lignes[0].compte).toBe("Nova Retail");
  });

  it("les semaines à venir montrent les rendez-vous déjà pris et les démarrages prévus", async () => {
    const { manager, alternant } = await pyramide();
    const compte = await creerCompte();
    await rendezVousPris(alternant.id, new Date(2026, 10, 18, 10), compte.id);
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: manager.id, statut: "R_PLUS" });
    const candidat = await creerCandidatEnBase();
    await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: manager.id,
      statut: "A_DEMARRER",
      demarragePrevuLe: new Date(2026, 11, 1),
    });

    const tableau = await lire(manager);
    const suivante = indexSemaine(tableau, clePeriode(new Date(2026, 10, 18), "SEMAINE"));
    const decembre = indexSemaine(tableau, clePeriode(new Date(2026, 11, 1), "SEMAINE"));
    expect(ligne(tableau, alternant.id, "RDV_PLANIFIE")?.cases[suivante]).toMatchObject({ valeur: 1, etat: "PLANIFIE" });
    // L'avenir est sur la ligne « planifiés », jamais sur « effectués ».
    expect(ligne(tableau, alternant.id, "RDV")?.cases[suivante].valeur).toBeNull();
    expect(ligne(tableau, manager.id, "D_PLUS")?.cases[decembre]).toMatchObject({ valeur: 1, etat: "PLANIFIE" });
    // Un P+ se date à sa prise : il n'a pas d'avenir.
    expect(ligne(tableau, alternant.id, "P_PLUS")?.cases[suivante].valeur).toBeNull();
  });

  it("deux lignes de rendez-vous : planifiés (toute issue) et effectués, d'où le taux", async () => {
    const { manager } = await pyramide();
    const compte = await creerCompte();
    const lundi = new Date(2026, 10, 9, 10);
    const issue = async (etat: string) =>
      db.activite.create({
        data: {
          type: "RDV",
          sujet: "Rendez-vous",
          dateActivite: lundi,
          etapeBusiness: "P_PLUS",
          etatRendezVous: etat,
          rendezVousPrisLe: new Date(2026, 10, 2, 9),
          natureCompte: "PROSPECT",
          auteurId: manager.id,
          compteId: compte.id,
        },
      });
    await issue("REALISE");
    await issue("REALISE");
    await issue("ANNULE");
    await issue("NON_HONORE");

    const tableau = await lire(manager);
    const courante = indexSemaine(tableau, SEMAINE);
    expect(ligne(tableau, manager.id, "RDV_PLANIFIE")?.cases[courante].valeur).toBe(4);
    expect(ligne(tableau, manager.id, "RDV")?.cases[courante]).toMatchObject({ valeur: 2, tauxTransformation: 0.5 });
    // Sans rendez-vous planifié, pas de taux : 0 sur 0 n'est pas 0 %.
    expect(ligne(tableau, manager.id, "RDV")?.cases[courante - 1].tauxTransformation).toBeNull();
  });

  it("lot C : la semaine propose le mois ÷ ses semaines, et la case se juge dessus", async () => {
    const { directeur, manager } = await pyramide();
    const compte = await creerCompte();
    await partPersoEnBase(manager.id, directeur.id, "COLD_CALL", 10);
    await coldCalls(manager.id, 4, new Date(2026, 10, 10, 10), compte.id);

    const tableau = await lire(directeur);
    expect(ligne(tableau, manager.id, "COLD_CALL")?.cases[indexSemaine(tableau, SEMAINE)]).toMatchObject({
      valeur: 4,
      // 10 en novembre, quatre semaines : 3 proposés, « dérivé ».
      objectif: 3,
      objectifDerive: true,
      etat: "ATTEINT",
    });
  });

  it("filtrer une société retire les cold calls passés pour l'autre", async () => {
    const { manager } = await pyramide();
    const mistral = await db.compte.create({ data: { nom: "Client Mistral", entite: "mistral" } });
    const consulting = await db.compte.create({ data: { nom: "Client Consulting", entite: "consulting" } });
    await coldCalls(manager.id, 2, new Date(2026, 10, 10, 10), mistral.id);
    await coldCalls(manager.id, 3, new Date(2026, 10, 10, 11), consulting.id);

    const courante = (t: Awaited<ReturnType<typeof lire>>) =>
      ligne(t, manager.id, "COLD_CALL")?.cases[indexSemaine(t, SEMAINE)].valeur;
    expect(courante(await lire(manager, { periodicite: "SEMAINE" }))).toBe(5);
    expect(courante(await lire(manager, { periodicite: "SEMAINE", portee: "mistral" }))).toBe(2);
  });
});

describe("les jauges", () => {
  it("une équipe face à l'objectif du responsable, avec « réparti · ta part », au mois", async () => {
    const { founder, directeur, manager, alternant } = await pyramide();
    const compte = await creerCompte();
    // Le périmètre du directeur est la somme : sa part 8 + les 12 du manager.
    await partPersoEnBase(directeur.id, founder.id, "COLD_CALL", 8);
    await partPersoEnBase(manager.id, directeur.id, "COLD_CALL", 12);
    await coldCalls(manager.id, 5, new Date(2026, 10, 10, 10), compte.id);
    await coldCalls(alternant.id, 3, new Date(2026, 10, 11, 10), compte.id);
    await coldCalls(directeur.id, 1, new Date(2026, 10, 11, 10), compte.id);

    const equipe = (await lire(directeur, { periodicite: "MOIS" })).jauges.find((j) => j.indicateur === "COLD_CALL")!;
    expect(equipe).toMatchObject({ cible: 20, realise: 9, reparti: 12, part: 8, realisePersonnel: 1 });
    expect(equipe.fixePar).toBeTruthy();

    // « Moi seul » : sa production face à SA PART.
    const seul = (await lire(directeur, { periodicite: "MOIS", equipe: "moi" })).jauges.find(
      (j) => j.indicateur === "COLD_CALL",
    )!;
    expect(seul).toMatchObject({ cible: 8, realise: 1, reparti: null });
  });

  it("à la semaine, la jauge compare à l'objectif de la semaine et dit le reste à faire du mois", async () => {
    const { founder, directeur } = await pyramide();
    const compte = await creerCompte();
    await partPersoEnBase(directeur.id, founder.id, "COLD_CALL", 20);
    // Une semaine plus tôt dans le mois, puis la semaine en cours.
    await coldCalls(directeur.id, 6, new Date(2026, 10, 3, 10), compte.id);
    await coldCalls(directeur.id, 4, new Date(2026, 10, 10, 10), compte.id);

    const jauge = (await lire(directeur, { periodicite: "SEMAINE", equipe: "moi" })).jauges.find(
      (j) => j.indicateur === "COLD_CALL",
    )!;
    // Novembre 2026 a quatre semaines (celles dont le jeudi y tombe) : la
    // semaine propose 20 ÷ 4 = 5 (lot C), et « 4 sur 5 » s'affiche.
    expect(jauge).toMatchObject({ cible: 5, realise: 4, resteDuMois: 10 });
    expect(jauge.moisDeReference).toBeTruthy();
  });

  it("l'ETP a sa jauge à chaque échelle, même sans cible (lot E : plus de règle éteinte)", async () => {
    const { manager } = await pyramide();
    // Un stock se lit à toutes les échelles, la semaine comprise.
    const semaine = await lire(manager);
    expect(semaine.jauges.map((j) => j.indicateur)).toContain("ETP");

    const mois = await lire(manager, { periodicite: "MOIS" });
    const etp = mois.jauges.find((j) => j.indicateur === "ETP");
    expect(etp?.cible).toBeNull();
  });

  it("lot S6 : les sept chiffres d'activité ont leur jauge même sans objectif, sans cible ni jugement", async () => {
    const { manager } = await pyramide();
    // Un CV envoyé ce mois-ci : la jauge « CV envoyés (Shooté) » le compte.
    const besoin = await creerBesoinEnBase({ compteId: (await creerCompte()).id, proprietaireId: manager.id });
    const candidat = await creerCandidatEnBase();
    await db.positionnement.create({
      data: { besoinId: besoin.id, candidatId: candidat.id, etape: "SHOOTE", proprietaireId: manager.id, creeLe: new Date(2026, 10, 4, 10) },
    });
    const mois = await lire(manager, { periodicite: "MOIS" });
    const indicateurs = mois.jauges.map((j) => j.indicateur);
    // La prospection, puis l'entonnoir complet, dans cet ordre.
    expect(indicateurs.filter((i) => i !== "ETP")).toEqual(["P_PLUS", "RDV", "BESOIN", "CV_ENVOYE", "RT", "R_PLUS", "D_PLUS"]);
    expect(indicateurs).toContain("ETP");
    expect(mois.jauges.find((j) => j.indicateur === "CV_ENVOYE")?.realise).toBe(1);
    // Ni CA ni marge : l'argent ne s'affiche pas sans objectif.
    expect(indicateurs).not.toContain("CA");
    for (const jauge of mois.jauges) {
      expect(jauge.cible).toBeNull();
      expect(jauge.mot).toBeNull();
    }
  });

  it("la cible ETP d'un trimestre vaut pour chacun de ses mois : un stock ne se répartit pas", async () => {
    const { founder, directeur, manager } = await pyramide();
    const compte = await creerCompte();
    await objectifEnBase(directeur.id, founder.id, "ETP", 300, "TRIMESTRE", clePeriode(MAINTENANT, "TRIMESTRE"));
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: manager.id, statut: "D_PLUS" });
    const candidat = await creerCandidatEnBase();
    const mission = await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: manager.id,
    });
    await db.mission.update({ where: { id: mission.id }, data: { demarrageReelLe: new Date(2026, 10, 2) } });

    const etp = (await lire(directeur, { periodicite: "MOIS" })).jauges.find((j) => j.indicateur === "ETP")!;
    expect(etp.cible).toBe(300);
    expect(etp.realise).toBe(100);
    expect(etp.etp?.demarrages).toBe(1);
  });
});

describe("Ma journée", () => {
  it("donne ma part des objectifs du mois, et qui les a fixés", async () => {
    const { directeur, manager, alternant } = await pyramide();
    const compte = await creerCompte();
    // 60 = sa part 35 + les 25 de l'alternant.
    await partPersoEnBase(manager.id, directeur.id, "COLD_CALL", 35);
    await objectifEnBase(alternant.id, manager.id, "COLD_CALL", 25);
    await coldCalls(manager.id, 7, new Date(2026, 10, 10, 10), compte.id);
    await coldCalls(alternant.id, 9, new Date(2026, 10, 10, 10), compte.id);

    const journee = attendreReussite(await maJournee.lireMaJournee(contexteDUn(manager), MAINTENANT))!;
    expect(journee.objectifs.lignes).toEqual([
      expect.objectContaining({ indicateur: "COLD_CALL", cible: 35, realise: 7, reparti: 25 }),
    ]);
    expect(journee.objectifs.fixePar).toContain("Dora");
  });

  it("passe en focus besoins au seuil, et en agenda à remplir sans rendez-vous", async () => {
    const { manager } = await pyramide();
    const compte = await creerCompte();

    const vide = attendreReussite(await maJournee.lireMaJournee(contexteDUn(manager), MAINTENANT))!;
    expect(vide.charge.etat).toBe("AGENDA_A_REMPLIR");

    await db.utilisateur.update({ where: { id: manager.id }, data: { seuilBesoinsPause: 2 } });
    await creerBesoinEnBase({ compteId: compte.id, proprietaireId: manager.id });
    await creerBesoinEnBase({ compteId: compte.id, proprietaireId: manager.id, statut: "SHOOTE" });
    const pleine = attendreReussite(await maJournee.lireMaJournee(contexteDUn(manager), MAINTENANT))!;
    expect(pleine.charge.etat).toBe("FOCUS_BESOINS");
    expect(pleine.besoinsAStafferTotal).toBe(2);
  });

  it("compte l'agenda sur trois semaines et liste les rendez-vous à préparer", async () => {
    const { manager, alternant } = await pyramide();
    const compte = await creerCompte("Hélio Énergie");
    await rendezVousPris(manager.id, new Date(2026, 10, 13, 10), compte.id);
    await rendezVousPris(manager.id, new Date(2026, 10, 17, 14), compte.id, "CLIENT");
    await rendezVousPris(manager.id, new Date(2026, 10, 26, 9), compte.id);
    // Celui de l'Alternant n'est pas dans MA journée.
    await rendezVousPris(alternant.id, new Date(2026, 10, 13, 11), compte.id);

    const journee = attendreReussite(await maJournee.lireMaJournee(contexteDUn(manager), MAINTENANT))!;
    expect(journee.agenda.map((s) => s.rdv)).toEqual([1, 1, 1]);
    expect(journee.rdvAPreparer.map((r) => r.nature)).toEqual(["PROSPECT", "CLIENT"]);
    expect(journee.rdvAPreparer[0].compte).toBe("Hélio Énergie");
  });

  it("l'accueil client d'un D+ se coche au journal, par qui porte la mission", async () => {
    const { manager, collegue } = await pyramide();
    const compte = await creerCompte("Nova Retail");
    const besoin = await creerBesoinEnBase({ compteId: compte.id, proprietaireId: manager.id, statut: "R_PLUS" });
    const candidat = await creerCandidatEnBase();
    const mission = await creerMissionEnBase({
      candidatId: candidat.id,
      compteId: compte.id,
      besoinId: besoin.id,
      proprietaireId: manager.id,
      statut: "A_DEMARRER",
      demarragePrevuLe: new Date(2026, 10, 13),
    });

    // Un collègue d'une autre équipe ne coche pas l'accueil de ma mission.
    attendreEchec(await missions.confirmerAccueilClient(mission.id, { confirme: true }, contexteDUn(collegue)));

    attendreReussite(await missions.confirmerAccueilClient(mission.id, { confirme: true }, contexteDUn(manager)));
    const trace = await db.journalModification.findMany({ where: { objetId: mission.id } });
    expect(trace.some((ligneJournal) => ligneJournal.champ === "accueilClientConfirmeLe")).toBe(true);
  });

  it("liste mes clients sans nouvelles hors du mode appel (lot 14), jamais un opposé au démarchage", async () => {
    const { manager } = await pyramide();
    const client = await db.compte.create({ data: { nom: "Client historique", dejaClientAvantCrm: true, proprietaireId: manager.id } });
    const silencieux = await creerContact({ compteId: client.id, proprietaireId: manager.id, dernierContactLe: new Date(2026, 8, 1) });
    await creerContact({ compteId: client.id, proprietaireId: manager.id, dernierContactLe: new Date(2026, 10, 10) });
    await creerContact({ compteId: client.id, proprietaireId: manager.id, optOut: true });

    const journee = attendreReussite(await maJournee.lireMaJournee(contexteDUn(manager), MAINTENANT))!;
    // Un client ne s'appelle plus depuis le mode appel : il est dans la carte
    // « Mes clients sans nouvelles », chez le porteur du compte.
    expect(journee.prospection.clients).toBe(0);
    expect(journee.clientsSansNouvelles?.lignes.map((l) => l.id)).toEqual([silencieux.id]);
    // Lot 10c : « Démarrer mes appels » ouvre la session de cette même sélection.
    expect(journee.prospection.adresses.appel).toBe(`/prospection/appel?statut=AUJOURDHUI&porteur=${manager.id}`);
  });
});

describe("le signal « l'activité a bougé »", () => {
  let arreter: (() => void) | null = null;
  afterEach(() => arreter?.());

  it("part après une écriture réussie, et pas après un refus", async () => {
    const { manager } = await pyramide();
    const contact = await creerContact({ proprietaireId: manager.id });
    let recus = 0;
    arreter = ecouterActivite(() => {
      recus += 1;
    });

    attendreEchec(await activites.creerActivite({ type: "APPEL" }, contexteDUn(manager)));
    expect(recus).toBe(0);

    attendreReussite(
      await activites.creerActivite(
        { type: "APPEL", sujet: "Cold call", dateActivite: "2026-11-12T10:00", contactId: contact.id },
        contexteDUn(manager),
      ),
    );
    expect(recus).toBe(1);
  });
});
