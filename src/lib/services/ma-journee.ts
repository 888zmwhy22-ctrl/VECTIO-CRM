/**
 * =============================================================================
 *  Service — Ma journée (lot 10b)
 * =============================================================================
 *  L'écran d'un ingénieur d'affaires le matin : où il en est (la charge),
 *  ce qu'il a devant lui (les rendez-vous des trois semaines, ses objectifs
 *  de la semaine, un démarrage à sécuriser), et dans quel ordre agir — les
 *  RT à closer, les besoins à staffer, les rendez-vous à préparer, puis sa
 *  prospection du jour.
 *
 *  MOI SEUL. Rien de l'équipe ici : c'est un écran d'action, et ce qu'on
 *  n'a pas à faire soi-même n'y a pas sa place. Le tableau de bord montre
 *  l'équipe.
 *
 *  TOUTES SOCIÉTÉS CONFONDUES : mes besoins, mes RT et mes rendez-vous
 *  restent les miens quand je clique sur le logo. Masquer un RT Consulting à
 *  quelqu'un qui travaille pour les deux lui ferait oublier une relance.
 *
 *  RIEN N'EST STOCKÉ, rien ne se réveille (règle 20) : la charge, la
 *  bannière, la taille de la prospection se recalculent à chaque affichage
 *  depuis les seuils du lot 10a. Les chiffres viennent de leurs services —
 *  `indicateurs.ts` pour l'activité et l'agenda, `objectifs.ts` pour la part
 *  (règle 21).
 *
 *  LECTURE SEULE : cette fonction n'écrit rien, et passe donc aussi en mode
 *  « voir comme » — on voit la journée de la personne regardée.
 * =============================================================================
 */

import { lireACompleter } from "@/lib/services/a-completer";
import { fonctionActive } from "@/lib/interrupteurs";
import { lireConsommationIa } from "@/lib/services/ia";
import { compterCorrespondances } from "@/lib/services/positionnements";
import { listerInformationsEnRetard } from "@/lib/services/information-rgpd";
import { lireRappelsPointHebdo } from "@/lib/services/points-hebdo";
import { lireRelancesQualite } from "@/lib/services/reclamations";
import { lireActionsDocumentsRequises } from "@/lib/services/contrats";
import { lireRelancesSuivi } from "@/lib/services/suivi-mission";
import { lireRelancesEvaluation } from "@/lib/services/evaluations-prestataires";
import { lireRelancesRh } from "@/lib/services/competences";
import { lireRdvFlunterAConfirmer } from "@/lib/services/rdv-flunter";
import { addDays, endOfDay, startOfDay } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { PORTEE_GROUPE } from "@/lib/entite";
import { filtreBesoins, filtreMissions, intersection } from "@/lib/perimetre";
import { bornesPeriode, cleJour, clePeriode, libellePeriode, periodeSuivante } from "@/lib/periodes";
import { INDICATEURS_OBJECTIF, libelle } from "@/lib/referentiels";
import { chargeBusiness, prorataEcoule, type Charge } from "@/lib/rythme";
import { nomComplet } from "@/lib/utils";
import { getISOWeek } from "date-fns";
import { reussite, type Contexte } from "@/lib/services/contexte";
import {
  lireDetailIndicateur,
  lireEvenementsActivite,
  lireEvenementsPlanifies,
  type LigneDetailIndicateur,
} from "@/lib/services/indicateurs";
import { piecesDuDPlus, type PiecesDuDPlus } from "@/lib/services/missions";
import { lireAccordsADonner, lireAvisDemarrage } from "@/lib/services/demarrage";
import { compterPourObjectif, lireObjectifsSurPeriode, repartirObjectifs } from "@/lib/services/objectifs";
import { perimetreDe } from "@/lib/services/perimetre";
import { compterProspectionDuJour, listerClientsSansNouvelles } from "@/lib/services/prospection";
import { lireActionsDuJour } from "@/lib/services/pilotage";
import { seuilsDe, type SeuilsDeCharge } from "@/lib/services/reglages-pilotage";
import { lireAvisVenteCroisee } from "@/lib/services/tableau-besoins";

/** Les indicateurs des jauges de la semaine, dans l'ordre de la maquette. */
export const INDICATEURS_DE_LA_SEMAINE = ["COLD_CALL", "P_PLUS", "RDV", "RT", "R_PLUS"] as const;

/** Combien de besoins la file « à staffer » montre avant « + N autres ». */
const BESOINS_AFFICHES = 3;

/** Un besoin qu'on n'a pas encore présenté : il se staffe. */
const STATUTS_A_STAFFER = ["OUVERT", "SHOOTE"];
/** Ce qui occupe un ingénieur d'affaires : à staffer, ou en attente de réponse. */
const STATUTS_OCCUPANTS = [...STATUTS_A_STAFFER, "RT"];

export type ObjectifDeLaSemaine = {
  indicateur: string;
  libelle: string;
  prospectsSeulement: boolean;
  /** Ce que JE dois faire CE MOIS : ma part (objectif − réparti à mes n-1). */
  cible: number;
  /** Ce que j'ai fait ce mois-ci, jusqu'à aujourd'hui. */
  realise: number;
  /** Ce que j'ai fait cette semaine. */
  realiseSemaine: number;
  /** Lot C : ma part de l'objectif de la semaine ; `null` sans objectif. */
  cibleSemaine: number | null;
  /** Vrai si cet objectif de semaine n'est qu'une proposition (mois ÷ semaines). */
  semaineProposee: boolean;
  /** Vrai si j'ai réparti une partie de mon objectif. */
  reparti: number;
};

export type DemarrageDeLaSemaine = {
  missionId: string;
  date: Date;
  consultant: string;
  compte: string;
  besoin: string;
  tjmVendu: number;
  demarre: boolean;
  pieces: PiecesDuDPlus;
  accueilClientConfirme: boolean;
};

export type BesoinAStaffer = {
  id: string;
  titre: string;
  compte: string;
  dateDebut: Date | null;
  ouvertDepuisJours: number;
  statut: string;
  candidatsActifs: number;
  cvEnvoyes: number;
  /**
   * Lot 19 : les profils qui correspondent et ne sont pas encore
   * positionnés — `null` quand l'interrupteur est éteint.
   */
  profilsQuiCorrespondent: number | null;
};

export type MaJournee = Awaited<ReturnType<typeof construireMaJournee>>;

/**
 * La journée de qui est connecté (ou de qui est regardé en « voir comme »).
 * Sans identité, une journée vide : la page affiche alors « non connecté ».
 */
export async function lireMaJournee(contexte: Contexte, maintenant = new Date()) {
  if (!contexte.utilisateurId) return reussite(null);
  return reussite(await construireMaJournee(contexte, contexte.utilisateurId, maintenant));
}

async function construireMaJournee(contexte: Contexte, moi: string, maintenant: Date) {
  const perimetreComplet = await perimetreDe(contexte);
  const perimetreChiffres = await perimetreDe(contexte, { partages: false });
  // LES CHIFFRES DE MOI SEUL : le périmètre croisé avec moi. Un responsable
  // ne voit pas ici les RT de son équipe — le tableau de bord le fait.
  const moiSeul = intersection(perimetreChiffres, [moi]);

  const semaine = clePeriode(maintenant, "SEMAINE");
  const { debut: lundi, fin: dimanche } = bornesPeriode(semaine, "SEMAINE");
  const semaines = [semaine, periodeSuivante(semaine, "SEMAINE")];
  semaines.push(periodeSuivante(semaines[1], "SEMAINE"));
  const finTroisSemaines = bornesPeriode(semaines[2], "SEMAINE").fin;
  // Lot 16 : les objectifs du mois en cours ; lot C : et ceux de la semaine.
  const mois = clePeriode(maintenant, "MOIS");
  const { debut: debutMois, fin: finMois } = bornesPeriode(mois, "MOIS");
  // Chantier « Simplification », lot S2 (docs/PLAN-SIMPLIFICATION.md).
  const essentielle = fonctionActive("JOURNEE_ESSENTIELLE");
  // 10/12/2026 : l'agencement « business d'abord ». Ne change RIEN à ce qui
  // est lu ni à qui le voit : l'écran range autrement les mêmes données.
  const refondue = fonctionActive("JOURNEE_REFONDUE");

  const [
    fiche,
    seuils,
    actions,
    besoins,
    nbRtEnCours,
    planifies,
    rdvAPreparer,
    objectifs,
    evenementsSemaine,
    evenementsMois,
    demarrages,
    prospection,
    avisVenteCroisee,
    informationsRgpdEnRetard,
    pointHebdo,
    accordsADonner,
    avisDemarrage,
    relancesQualite,
    relancesSuivi,
    relancesEvaluation,
    relancesRh,
    actionsDocuments,
    clientsSansNouvelles,
    consommationIa,
    aCompleter,
    rdvFlunter,
  ] = await Promise.all([
    db.utilisateur.findUnique({ where: { id: moi }, select: { prenom: true, nom: true } }),
    seuilsDe(moi),
    lireActionsDuJour({ portee: PORTEE_GROUPE, proprietaireId: moi }, contexte, maintenant),
    db.besoin.findMany({
      where: { ...ACTIF, ...filtreBesoins(perimetreComplet), proprietaireId: moi, statut: { in: STATUTS_OCCUPANTS } },
      select: {
        id: true,
        titre: true,
        statut: true,
        dateDebut: true,
        priorite: true,
        creeLe: true,
        compte: { select: { nom: true } },
        positionnements: { where: ACTIF, select: { etape: true } },
      },
    }),
    db.positionnement.count({
      where: {
        ...ACTIF,
        etape: "RT",
        besoin: { is: { ...ACTIF, statut: { in: STATUTS_OCCUPANTS } } },
        OR: [{ proprietaireId: moi }, { besoin: { is: { proprietaireId: moi } } }],
      },
    }),
    // L'AGENDA : les rendez-vous pris sur les trois semaines, aujourd'hui
    // compris — par le même service que la grille du tableau de bord.
    lireEvenementsPlanifies(moiSeul, { debut: startOfDay(maintenant), fin: finTroisSemaines }),
    // LES RENDEZ-VOUS À PRÉPARER : les sept prochains jours, par le service
    // qui fait aussi le détail d'une case — même filtre, même chose comptée.
    lireDetailIndicateur(moiSeul, {
      debut: startOfDay(maintenant),
      fin: endOfDay(addDays(maintenant, 7)),
      indicateur: "RDV_PLANIFIE",
      personneId: moi,
      planifie: true,
    }),
    lireObjectifsDuMois(moi, mois, semaine),
    lireEvenementsActivite(moiSeul, { debut: lundi, fin: dimanche }),
    lireEvenementsActivite(moiSeul, { debut: debutMois, fin: finMois }),
    // Lot S2 : Ma journée essentielle ne montre plus les D+ de la semaine —
    // l'annonce plein écran les dit déjà (règle 30). Rien à lire, donc.
    essentielle ? Promise.resolve([]) : lireDemarragesDeLaSemaine(perimetreComplet, moi, lundi, dimanche),
    compterProspectionDuJour(contexte, maintenant),
    // Lot 10d : ce que d'autres ont fait sur mes besoins (vente croisée).
    lireAvisVenteCroisee(contexte, maintenant),
    // Lot 10e : les candidats que je suis, à informer depuis plus d'un mois
    // (article 14 du RGPD). Calculé ici, à l'affichage : aucune tâche posée.
    listerInformationsEnRetard(contexte, maintenant),
    // Lot 10f : mon point à remplir, les points qui m'attendent, les retards
    // de mon équipe. Calculé à l'affichage, comme toute alerte (règle 20).
    lireRappelsPointHebdo(contexte, maintenant),
    // Lot 11b : les demandes d'accord de démarrage qui m'attendent (chez moi
    // d'abord, chez mon responsable après deux jours ouvrés), et mes
    // candidats démarrés par un autre depuis sept jours. Calculés ici.
    lireAccordsADonner(contexte, maintenant),
    essentielle ? Promise.resolve([]) : lireAvisDemarrage(contexte, maintenant),
    // Lot « Qualité ISO 9001 » : mes actions qui arrivent à échéance, et les
    // réclamations que je pilote et qui attendent un geste. Calculé ici.
    lireRelancesQualite(contexte, maintenant),
    // Q2 : les points de suivi dus et les enquêtes attendues sur MES missions.
    lireRelancesSuivi(contexte, maintenant),
    // Q3a : les évaluations de prestataires qui me reviennent.
    lireRelancesEvaluation(contexte, maintenant),
    // Q3b : entretiens de parcours et bilans de mon équipe (R9), et le mien.
    lireRelancesRh(contexte, maintenant),
    // Lot 11b : la vigilance des sous-traitants de MES missions, et mes
    // contrats clients deux mois avant leur échéance. Calculé ici (règle 20).
    lireActionsDocumentsRequises(contexte, maintenant),
    // Lot 14 : mes clients silencieux depuis trente jours. Ils ont quitté le
    // mode appel ; c'est ici que le porteur du compte les retrouve.
    listerClientsSansNouvelles(contexte, maintenant),
    // Lot 20 : le plafond des appels à Claude, pour qui gère les utilisateurs.
    lireConsommationIa(contexte, maintenant),
    // Simplification, lot S3 : ce que les rappels ont laissé passer, calculé
    // depuis les fiches (règle 20). Vide tant que la règle est éteinte.
    lireACompleter(contexte, maintenant),
    // 10/12/2026 : mes rendez-vous pris via Flunter, à confirmer en P+.
    // Calculé à l'affichage (règle 20), vide si la fonction est éteinte.
    lireRdvFlunterAConfirmer(contexte, maintenant),
  ]);

  const rdvParSemaine = semaines.map(
    (cle) => planifies.filter((e) => e.indicateur === "RDV_PLANIFIE" && clePeriode(e.date, "SEMAINE") === cle).length,
  );

  const aStaffer = besoins
    .filter((besoin) => STATUTS_A_STAFFER.includes(besoin.statut))
    .map(
      (besoin): BesoinAStaffer & { priorite: string } => ({
        id: besoin.id,
        titre: besoin.titre,
        compte: besoin.compte.nom,
        dateDebut: besoin.dateDebut,
        ouvertDepuisJours: Math.max(
          0,
          Math.round((startOfDay(maintenant).getTime() - startOfDay(besoin.creeLe).getTime()) / 86_400_000),
        ),
        statut: besoin.statut,
        candidatsActifs: besoin.positionnements.filter((p) => p.etape !== "REFUSE").length,
        cvEnvoyes: besoin.positionnements.filter((p) => p.etape === "SHOOTE").length,
        profilsQuiCorrespondent: null,
        priorite: besoin.priorite,
      }),
    )
    .sort(urgenceDUnBesoin);

  // Lot 19 : l'alerte « N profils correspondent », calculée à l'affichage
  // (règle 20) par le calcul de la carte du besoin, pour les besoins montrés.
  const affiches = aStaffer.slice(0, BESOINS_AFFICHES);
  if (fonctionActive("CORRESPONDANCE_BESOIN")) {
    const profils = await compterCorrespondances(
      affiches.map((besoin) => besoin.id),
      contexte,
      maintenant,
    );
    for (const besoin of affiches) besoin.profilsQuiCorrespondent = profils.get(besoin.id) ?? 0;
  }

  const charge: Charge = chargeBusiness({
    besoinsOuverts: besoins.length,
    rtEnCours: nbRtEnCours,
    rdvParSemaine,
    ...seuils,
  });

  const prorata = prorataEcoule(lundi, dimanche, maintenant);

  return {
    // Lot 20 : rien sous l'alerte — une ligne qui dit « tout va bien » se lit
    // une fois, puis plus jamais.
    alerteIa: consommationIa && consommationIa.etat !== "NORMAL" ? consommationIa : null,
    aCompleter,
    // Lot S2 : l'écran range ses alertes (trois visibles) et masque charge,
    // agenda et démarrages quand c'est allumé.
    essentielle,
    refondue,
    prenom: fiche?.prenom ?? null,
    nom: fiche ? nomComplet(fiche.prenom, fiche.nom) : null,
    maintenant,
    charge,
    seuils: seuils satisfies SeuilsDeCharge,
    besoinsOuverts: besoins.length,
    rtEnCours: nbRtEnCours,
    agenda: semaines.map((cle, index) => ({
      cle,
      libelle: `Sem. ${getISOWeek(bornesPeriode(cle, "SEMAINE").debut)}`,
      debut: bornesPeriode(cle, "SEMAINE").debut,
      rdv: rdvParSemaine[index],
    })),
    semaine: { cle: semaine, libelle: libellePeriode(semaine, "SEMAINE"), prorata },
    objectifs: {
      fixePar: objectifs.fixePar,
      libelleMois: libellePeriode(mois, "MOIS"),
      lignes: objectifs.lignes.map((ligne) => ({
        ...ligne,
        realise: compterPourObjectif(evenementsMois, [moi], ligne.indicateur, ligne.prospectsSeulement),
        realiseSemaine: compterPourObjectif(evenementsSemaine, [moi], ligne.indicateur, ligne.prospectsSeulement),
      })) satisfies ObjectifDeLaSemaine[],
    },
    demarrages,
    rtACloser: actions.rtEnAttente,
    avisVenteCroisee,
    informationsRgpdEnRetard,
    pointHebdo,
    accordsADonner,
    avisDemarrage,
    relancesQualite,
    relancesSuivi,
    relancesEvaluation,
    relancesRh,
    actionsDocuments,
    clientsSansNouvelles,
    rdvFlunter,
    besoinsAStaffer: affiches,
    besoinsAStafferTotal: aStaffer.length,
    rdvAPreparer: rdvAPreparer satisfies LigneDetailIndicateur[],
    prospection,
    relance: actions.rendezVousAConclure,
    tachesDues: actions.taches.length,
  };
}

/**
 * L'ordre de la file « à staffer » : le démarrage le plus proche d'abord ;
 * à démarrage égal (ou inconnu), le besoin SANS candidat passe devant — c'est
 * lui qu'on risque de perdre ; puis la priorité, puis l'ancienneté.
 */
const RANG_PRIORITE: Record<string, number> = { CRITIQUE: 0, HAUTE: 1, NORMALE: 2, BASSE: 3 };

function urgenceDUnBesoin(
  a: BesoinAStaffer & { priorite: string },
  b: BesoinAStaffer & { priorite: string },
): number {
  const da = a.dateDebut?.getTime() ?? Number.POSITIVE_INFINITY;
  const dbt = b.dateDebut?.getTime() ?? Number.POSITIVE_INFINITY;
  if (da !== dbt) return da - dbt;
  if ((a.candidatsActifs === 0) !== (b.candidatsActifs === 0)) return a.candidatsActifs === 0 ? -1 : 1;
  const pa = RANG_PRIORITE[a.priorite] ?? 9;
  const pb = RANG_PRIORITE[b.priorite] ?? 9;
  if (pa !== pb) return pa - pb;
  return b.ouvertDepuisJours - a.ouvertDepuisJours;
}

/**
 * Mes objectifs du MOIS (lot 16 : une semaine n'en a plus) : MA PART de
 * chacun (objectif − ce que j'ai réparti à mes n-1 directs), et qui les a
 * fixés. Les personnes ne sont pas cloisonnées (règle 17) : lire l'objectif
 * de ses propres n-1 ne demande rien.
 */
async function lireObjectifsDuMois(moi: string, mois: string, semaine: string) {
  const n1 = await db.utilisateur.findMany({
    where: { responsableId: moi, actif: true },
    select: { id: true },
  });
  const ids = [moi, ...n1.map((personne) => personne.id)];
  // Seule l'ACTIVITÉ se compte dans « Ma journée » : un niveau d'ETP n'a
  // rien à y faire.
  const objectifs = await lireObjectifsSurPeriode({
    utilisateurIds: ids,
    debut: mois,
    fin: cleJour(bornesPeriode(mois, "MOIS").fin),
    indicateurs: ACTIVITE_DE_LA_SEMAINE,
  });
  const equipe = new Map([[moi, n1.map((personne) => personne.id)]]);
  const reparts = repartirObjectifs(objectifs, equipe);
  const miens = reparts.filter((objectif) => objectif.utilisateurId === moi);
  // LOT C : l'objectif de la SEMAINE, saisi ou proposé (mois ÷ semaines).
  const objectifsSemaine = await lireObjectifsSurPeriode({
    utilisateurIds: ids,
    debut: semaine,
    fin: cleJour(bornesPeriode(semaine, "SEMAINE").fin),
    indicateurs: ACTIVITE_DE_LA_SEMAINE,
  });
  const partsSemaine = repartirObjectifs(objectifsSemaine, equipe).filter((objectif) => objectif.utilisateurId === moi);
  const ordre = (indicateur: string) => {
    const rang = (INDICATEURS_DE_LA_SEMAINE as readonly string[]).indexOf(indicateur);
    return rang === -1 ? 99 : rang;
  };
  const premier = objectifs.find((objectif) => objectif.utilisateurId === moi && objectif.fixePar);
  return {
    fixePar: premier?.fixePar ?? null,
    lignes: miens
      .sort((a, b) => ordre(a.indicateur) - ordre(b.indicateur))
      .map((objectif) => ({
        indicateur: objectif.indicateur,
        libelle:
          libelle(INDICATEURS_OBJECTIF, objectif.indicateur) +
          (objectif.prospectsSeulement ? " · prospects" : ""),
        prospectsSeulement: objectif.prospectsSeulement,
        cible: objectif.part,
        reparti: objectif.reparti,
        cibleSemaine: partsSemaine.find((s) => s.indicateur === objectif.indicateur)?.part ?? null,
        semaineProposee:
          objectifsSemaine.find((s) => s.utilisateurId === moi && s.indicateur === objectif.indicateur)?.proposee ?? false,
      })),
  };
}

/** Les indicateurs d'activité, les seuls qui se comptent dans la semaine de « Ma journée ». */
const ACTIVITE_DE_LA_SEMAINE = ["COLD_CALL", "P_PLUS", "RDV", "BESOIN", "CV_ENVOYE", "RT", "R_PLUS", "D_PLUS"];

/**
 * Le bloc « D+ cette semaine » : mes missions qui démarrent cette semaine,
 * démarrage déjà confirmé ou encore prévu. La checklist reprend les pièces
 * EXIGÉES au D+ par le service des missions — la même lecture que le refus.
 */
async function lireDemarragesDeLaSemaine(
  perimetre: Awaited<ReturnType<typeof perimetreDe>>,
  moi: string,
  lundi: Date,
  dimanche: Date,
): Promise<DemarrageDeLaSemaine[]> {
  const semaine = { gte: lundi, lte: dimanche };
  const missions = await db.mission.findMany({
    where: {
      ...ACTIF,
      ...filtreMissions(perimetre),
      proprietaireId: moi,
      OR: [
        { statut: "A_DEMARRER", demarrageReelLe: null, demarragePrevuLe: semaine },
        { demarrageReelLe: semaine },
      ],
    },
    orderBy: { demarragePrevuLe: "asc" },
    select: {
      id: true,
      candidatId: true,
      tjmVendu: true,
      demarragePrevuLe: true,
      demarrageReelLe: true,
      accueilClientConfirmeLe: true,
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
      besoin: { select: { titre: true } },
    },
  });
  return Promise.all(
    missions.map(async (mission) => ({
      missionId: mission.id,
      date: mission.demarrageReelLe ?? mission.demarragePrevuLe,
      consultant: nomComplet(mission.candidat.prenom, mission.candidat.nom),
      compte: mission.compte.nom,
      besoin: mission.besoin.titre,
      tjmVendu: mission.tjmVendu,
      demarre: mission.demarrageReelLe !== null,
      pieces: await piecesDuDPlus(mission),
      accueilClientConfirme: mission.accueilClientConfirmeLe !== null,
    })),
  );
}

