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

import { addDays, endOfDay, startOfDay } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { PORTEE_GROUPE } from "@/lib/entite";
import { filtreBesoins, filtreContacts, filtreMissions, intersection } from "@/lib/perimetre";
import { bornesPeriode, clePeriode, libellePeriode, periodeSuivante } from "@/lib/periodes";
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
import { compterPourObjectif, repartirObjectifs } from "@/lib/services/objectifs";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireActionsDuJour } from "@/lib/services/pilotage";
import { seuilsDe, type SeuilsDeCharge } from "@/lib/services/reglages-pilotage";

/** Les indicateurs des jauges de la semaine, dans l'ordre de la maquette. */
export const INDICATEURS_DE_LA_SEMAINE = ["COLD_CALL", "P_PLUS", "RDV", "RT", "R_PLUS"] as const;

/** Combien de besoins la file « à staffer » montre avant « + N autres ». */
const BESOINS_AFFICHES = 3;

/** Un besoin qu'on n'a pas encore présenté : il se staffe. */
const STATUTS_A_STAFFER = ["OUVERT", "SHOOTE"];
/** Ce qui occupe un ingénieur d'affaires : à staffer, ou en attente de réponse. */
const STATUTS_OCCUPANTS = [...STATUTS_A_STAFFER, "RT"];

/** Un contact client resté sans échange depuis ce délai est « à rappeler ». */
export const JOURS_SANS_NOUVELLES_CLIENT = 30;

/** Les statuts d'un contact de liste qu'on appelle encore. */
const STATUTS_A_APPELER = ["A_CONTACTER", "NRP"];

export type ObjectifDeLaSemaine = {
  indicateur: string;
  libelle: string;
  prospectsSeulement: boolean;
  /** Ce que JE dois faire : ma part (objectif − réparti à mes n-1). */
  cible: number;
  realise: number;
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
    demarrages,
    prospection,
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
    lireObjectifsDeLaSemaine(moi, semaine),
    lireEvenementsActivite(moiSeul, { debut: lundi, fin: dimanche }),
    lireDemarragesDeLaSemaine(perimetreComplet, moi, lundi, dimanche),
    lireProspectionDuJour(perimetreComplet, moi, maintenant),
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
        priorite: besoin.priorite,
      }),
    )
    .sort(urgenceDUnBesoin);

  const charge: Charge = chargeBusiness({
    besoinsOuverts: besoins.length,
    rtEnCours: nbRtEnCours,
    rdvParSemaine,
    ...seuils,
  });

  const prorata = prorataEcoule(lundi, dimanche, maintenant);

  return {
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
      lignes: objectifs.lignes.map((ligne) => ({
        ...ligne,
        realise: compterPourObjectif(evenementsSemaine, [moi], ligne.indicateur, ligne.prospectsSeulement),
      })) satisfies ObjectifDeLaSemaine[],
    },
    demarrages,
    rtACloser: actions.rtEnAttente,
    besoinsAStaffer: aStaffer.slice(0, BESOINS_AFFICHES),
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
 * Mes objectifs de la semaine : MA PART de chacun (objectif − ce que j'ai
 * réparti à mes n-1 directs), et qui les a fixés. Les personnes ne sont pas
 * cloisonnées (règle 17) : lire l'objectif de ses propres n-1 ne demande rien.
 */
async function lireObjectifsDeLaSemaine(moi: string, semaine: string) {
  const n1 = await db.utilisateur.findMany({
    where: { responsableId: moi, actif: true },
    select: { id: true },
  });
  const ids = [moi, ...n1.map((personne) => personne.id)];
  const objectifs = await db.objectif.findMany({
    where: { ...ACTIF, periodicite: "SEMAINE", debutPeriode: semaine, utilisateurId: { in: ids } },
    include: { fixePar: { select: { prenom: true, nom: true } } },
  });
  const reparts = repartirObjectifs(objectifs, new Map([[moi, n1.map((personne) => personne.id)]]));
  const miens = reparts.filter((objectif) => objectif.utilisateurId === moi);
  const ordre = (indicateur: string) => {
    const rang = (INDICATEURS_DE_LA_SEMAINE as readonly string[]).indexOf(indicateur);
    return rang === -1 ? 99 : rang;
  };
  const premier = objectifs.find((objectif) => objectif.utilisateurId === moi && objectif.fixePar);
  return {
    fixePar: premier?.fixePar ? nomComplet(premier.fixePar.prenom, premier.fixePar.nom) : null,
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
      })),
  };
}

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

/**
 * Ma prospection du jour, d'où viennent les appels :
 *
 *   · D'ABORD MES CLIENTS — mes contacts chez un compte client, sans
 *     nouvelles depuis trente jours. Un client qu'on n'appelle plus est un
 *     client qu'un concurrent appelle ;
 *   · PUIS MES LISTES — celles que j'ai créées, leurs contacts encore à
 *     appeler (à contacter, ou NRP).
 *
 * Jamais un opposé au démarchage (règle 4), et seulement les contacts du
 * périmètre (règle 17), comme dans la vue de travail des listes.
 */
async function lireProspectionDuJour(
  perimetre: Awaited<ReturnType<typeof perimetreDe>>,
  moi: string,
  maintenant: Date,
) {
  const visibles = { ...ACTIF, ...filtreContacts(perimetre), optOut: false };
  const seuil = addDays(startOfDay(maintenant), -JOURS_SANS_NOUVELLES_CLIENT);

  const [clientsARappeler, listes] = await Promise.all([
    db.contact.count({
      where: {
        AND: [
          visibles,
          { proprietaireId: moi },
          {
            compte: {
              is: { ...ACTIF, OR: [{ ouverture: { isNot: null } }, { dejaClientAvantCrm: true }] },
            },
          },
          { OR: [{ dernierContactLe: null }, { dernierContactLe: { lt: seuil } }] },
        ],
      },
    }),
    db.liste.findMany({
      where: { creeParId: moi },
      orderBy: { modifieLe: "desc" },
      select: {
        id: true,
        nom: true,
        _count: {
          select: {
            membres: { where: { contact: { is: { ...visibles, statut: { in: STATUTS_A_APPELER } } } } },
          },
        },
      },
    }),
  ]);

  return {
    clientsARappeler,
    listes: listes
      .map((liste) => ({ id: liste.id, nom: liste.nom, aAppeler: liste._count.membres }))
      .filter((liste) => liste.aAppeler > 0)
      .slice(0, 3),
  };
}
