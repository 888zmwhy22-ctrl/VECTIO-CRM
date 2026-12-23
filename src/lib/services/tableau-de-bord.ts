/**
 * =============================================================================
 *  Service — Le tableau de bord (lot 10b)
 * =============================================================================
 *  Moi et mes n-1 en cascade : les jauges des objectifs de la période, et la
 *  grille d'activité — quatre semaines passées, la semaine en cours, huit à
 *  venir —, une ligne par personne et par indicateur.
 *
 *  CE SERVICE NE COMPTE RIEN LUI-MÊME (règle 21). L'activité vient
 *  d'`indicateurs.ts`, ce qui est déjà planifié aussi ; le CA et la marge de
 *  `lireChiffresFinanciers` ; les ETP de `lireEtpEnMission` ; la part de
 *  chacun de `repartirObjectifs` ; le jugement (« dans les clous », la
 *  couleur d'une case) de `src/lib/rythme.ts`. Il assemble.
 *
 *  LES OBJECTIFS SONT CEUX DU LOT 10a, corrigés le 12/11/2026 :
 *
 *    · la JAUGE d'une équipe compare la production de toute l'équipe à
 *      l'objectif de son responsable, et dit à côté « réparti · ta part » ;
 *    · « moi seul » compare ma production à MA PART ;
 *    · une CASE de la grille compare la production d'une personne à SA part
 *      de la semaine — ou, sans objectif de semaine, à la part de son mois
 *      ramenée à la semaine (`objectifHebdoDerive`), et le détail le dit.
 *
 *  QUI VOIT QUI. Les personnes affichées sont celles de MA pyramide (moi et
 *  ma descendance) : un Directeur ne voit pas l'équipe d'un autre Directeur,
 *  même en tapant son identifiant dans l'adresse — le service refuse. Un BM
 *  sans équipe ne voit que lui. Les CHIFFRES de ces personnes sont lus dans
 *  mon périmètre de chiffres (sans les accès partagés, règle 32) : la
 *  société que je ne vois pas n'apparaît pas davantage dans leurs lignes.
 * =============================================================================
 */

import {
  addDays,
  addMonths,
  addWeeks,
  endOfDay,
  getISOWeek,
  format,
  startOfDay,
  startOfWeek,
} from "date-fns";
import { fr } from "date-fns/locale";
import { db } from "@/lib/db";
import { n1SansHorsPilotage } from "@/lib/hors-pilotage";
import { rangerMonEquipe } from "@/lib/mon-equipe";
import { estRattacheAuGroupe } from "@/lib/rattachement-groupe";
import { ENTITES, PORTEE_GROUPE, type Portee } from "@/lib/entite";
import { filtreBesoins, filtreVivier, intersection, type Perimetre } from "@/lib/perimetre";
import {
  bornesPeriode,
  cleJour,
  clePeriode,
  dateDeCle,
  estCleJour,
  estDebutDePeriode,
  libellePeriode,
  periodePrecedente,
  periodeSuivante,
} from "@/lib/periodes";
import {
  INDICATEURS_OBJECTIF,
  indicateurAPeriodicite,
  libelle,
  TYPES_ACQUISITION,
  uniteObjectif,
  type PeriodiciteObjectif,
} from "@/lib/referentiels";
import {
  etatCase,
  motDEtat,
  prorataEcoule,
  tauxDeTransformation,
  type EtatCase,
  type MotDEtat,
} from "@/lib/rythme";
import { nomComplet, nomCourt } from "@/lib/utils";
import { schemaCaseTableauDeBord, schemaDetailTableauDeBord, schemaTableauDeBord } from "@/lib/validations";
import { semaineEcoulee } from "@/lib/point-hebdo";
import {
  echec,
  echecDroit,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, aPorteeGroupe } from "@/lib/services/droits";
import {
  lireCroissanceOrganique,
  lireDetailIndicateur,
  lireEtpEnMission,
  lireEvenementsActivite,
  lireEvenementsPlanifies,
  lireEvenementsRecrutement,
  type EtpEnMission,
  type EvenementActivite,
  type EvenementRecrutement,
  type IndicateurRecrutement,
  type IndicateurActivite,
  type LigneDetailIndicateur,
  INDICATEURS_RECRUTEMENT,
} from "@/lib/services/indicateurs";
import {
  compterPourObjectif,
  explicationObjectif,
  lireObjectifsSurPeriode,
  lireObjectifsSurPeriodes,
  repartirObjectifs,
  retenirPourObjectif,
} from "@/lib/services/objectifs";
import { lireCalendrier } from "@/lib/services/calendrier";
import type { Calendrier } from "@/lib/calendrier";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireMotifsNoGo } from "@/lib/services/tableau-recrutement";
import { libelleDeSource, lireSourcesCandidat, type SourceDuCandidat } from "@/lib/services/sources-candidat";
import { libelleDeValeur, type ValeurDeListe } from "@/lib/services/origines-besoin";
import { ORIGINE_NON_RENSEIGNEE } from "@/lib/referentiels";
import { lireChiffresFinanciers, lireMargeReelle, SANS_ACTIVITE } from "@/lib/services/pilotage";

/** Les lignes de la grille, dans l'ordre de la maquette. */
export const INDICATEURS_GRILLE = [
  "COLD_CALL",
  "P_PLUS",
  // DEUX LIGNES POUR LES RENDEZ-VOUS (demande du 12/11/2026) : ceux qui
  // tombaient dans la semaine, quelle que soit leur issue, puis ceux qui ont
  // eu lieu. L'une face à l'autre, elles donnent le taux de transformation.
  "RDV_PLANIFIE",
  "RDV",
  "BESOIN",
  "RT",
  "R_PLUS",
  "D_PLUS",
] as const;

export type IndicateurGrille = (typeof INDICATEURS_GRILLE)[number];

/** Les lignes qui disent « dont N prospects » (étiquette figée à la prise, lot 10a). */
const AVEC_DETAIL_PROSPECTS: readonly string[] = ["P_PLUS", "RDV_PLANIFIE", "RDV"];

/** Ce que la grille sait déjà de l'avenir : les rendez-vous pris, les démarrages prévus. */
const INDICATEURS_PLANIFIABLES: readonly string[] = ["RDV_PLANIFIE", "D_PLUS"];

/**
 * L'OBJECTIF DONT UNE LIGNE SE COLORE (23/12/2026). « RDV planifiés » et
 * « P+ » sont le même rendez-vous, compté à sa date planifiée ou à sa date de
 * prise : la ligne se juge sur l'objectif de P+. Les autres lignes sur le leur.
 */
export const OBJECTIF_DE_LA_LIGNE: Record<IndicateurGrille, string> = {
  COLD_CALL: "COLD_CALL",
  P_PLUS: "P_PLUS",
  RDV_PLANIFIE: "P_PLUS",
  RDV: "RDV",
  BESOIN: "BESOIN",
  RT: "RT",
  R_PLUS: "R_PLUS",
  D_PLUS: "D_PLUS",
};

export const SEMAINES_PASSEES = 4;
export const SEMAINES_A_VENIR = 8;

/** Les choix du filtre « Équipe ». */
export const EQUIPE_TOUTE = "equipe";
export const EQUIPE_MOI = "moi";
/**
 * « Une personne seule » (tableau de bord par personne, 09/12/2026) : un
 * clic sur une ligne du tableau « Mon équipe » filtre le tableau de bord sur
 * CETTE personne, sans sa cascade — la ligne disait ses propres chiffres.
 */
export const PREFIXE_PERSONNE_SEULE = "seul-";

export const LIBELLES_GRILLE: Record<IndicateurGrille, string> = {
  COLD_CALL: "Cold calls",
  P_PLUS: "P+ (RDV pris)",
  RDV_PLANIFIE: "RDV planifiés",
  RDV: "RDV effectués",
  BESOIN: "Besoins",
  RT: "RT",
  R_PLUS: "R+",
  D_PLUS: "D+",
};

// -----------------------------------------------------------------------------
//  La pyramide, en mémoire
// -----------------------------------------------------------------------------

type FichePyramide = {
  id: string;
  prenom: string;
  nom: string;
  responsableId: string | null;
  actif: boolean;
  intitulePoste: string | null;
  horsPilotageCommercial: boolean;
  societes: { societeCode: string; societe: { couvreLeGroupe: boolean } }[];
  habilitation: { verrouillee: boolean } | null;
};

/**
 * Toute la pyramide en UNE requête, puis la descente en mémoire — comme
 * l'écran des objectifs. Les désactivés n'ont plus de ligne : ils ne
 * produisent plus et ne reçoivent plus d'objectif (règle 31).
 *
 * Exportée pour le point hebdo (lot 10f), qui doit répartir les objectifs
 * EXACTEMENT comme la grille — avec les mêmes n-1 directs.
 */
export async function lirePyramide() {
  const tous: FichePyramide[] = await db.utilisateur.findMany({
    where: { anonymiseLe: null },
    select: {
      id: true,
      prenom: true,
      nom: true,
      responsableId: true,
      actif: true,
      intitulePoste: true,
      horsPilotageCommercial: true,
      societes: { select: { societeCode: true, societe: { select: { couvreLeGroupe: true } } } },
      habilitation: { select: { verrouillee: true } },
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
  const parId = new Map(tous.map((fiche) => [fiche.id, fiche]));
  const n1Reels = new Map<string, string[]>();
  for (const fiche of tous) {
    if (!fiche.responsableId || !fiche.actif) continue;
    n1Reels.set(fiche.responsableId, [...(n1Reels.get(fiche.responsableId) ?? []), fiche.id]);
  }
  // HORS PILOTAGE COMMERCIAL (11/12/2026) : un CFO, un CTO est TRANSPARENT
  // dans la pyramide du pilotage — ses rattachés comptent comme les n-1 de son
  // responsable. Il ne figure donc dans la cascade de personne (ni ligne dans
  // « Mon équipe », ni chiffre dans le total de l'équipe, ni part d'objectif),
  // mais SA propre cascade commence par lui : ses cartes « Moi » restent.
  const horsPilotage = new Set(tous.filter((fiche) => fiche.horsPilotageCommercial).map((fiche) => fiche.id));
  const n1Directs = n1SansHorsPilotage(n1Reels, horsPilotage);
  /** Une personne et toute sa descendance active, en profondeur d'abord. */
  const cascade = (id: string): { id: string; profondeur: number }[] => {
    const ordre: { id: string; profondeur: number }[] = [];
    const vus = new Set<string>();
    const parcourir = (courant: string, profondeur: number) => {
      if (vus.has(courant)) return;
      vus.add(courant);
      ordre.push({ id: courant, profondeur });
      for (const enfant of n1Directs.get(courant) ?? []) parcourir(enfant, profondeur + 1);
    };
    parcourir(id, 0);
    return ordre;
  };
  return { parId, n1Directs, cascade, horsPilotage };
}

type Pyramide = Awaited<ReturnType<typeof lirePyramide>>;

// -----------------------------------------------------------------------------
//  Les filtres
// -----------------------------------------------------------------------------

/**
 * Les sociétés que je peux choisir : toutes si je suis au Groupe, sinon les
 * miennes. « Groupe » veut dire « toutes MES sociétés » : le périmètre borne
 * le reste (règle 32).
 */
export function porteesChoisissables(contexte: Contexte): { valeur: Portee; libelle: string }[] {
  const miennes = ENTITES.filter(
    (entite) => contexte.societes.toutLeGroupe || contexte.societes.codes.includes(entite.valeur),
  ).map((entite) => ({ valeur: entite.valeur as Portee, libelle: entite.libelle }));
  return [
    {
      valeur: PORTEE_GROUPE,
      libelle: contexte.societes.toutLeGroupe ? "Groupe VECTIO" : "Toutes mes sociétés",
    },
    ...miennes,
  ];
}

function lirePorteeDemandee(valeur: string | null | undefined, contexte: Contexte): Portee {
  return porteesChoisissables(contexte).find((portee) => portee.valeur === valeur)?.valeur ?? PORTEE_GROUPE;
}

// -----------------------------------------------------------------------------
//  Les jauges
// -----------------------------------------------------------------------------

export type Jauge = {
  indicateur: string;
  libelle: string;
  unite: "NOMBRE" | "CENTIMES" | "CENTIEMES";
  prospectsSeulement: boolean;
  /** Ce qui est comparé : l'objectif de l'équipe, ou ma part en « moi seul ». */
  cible: number | null;
  /** `null` quand le chiffre ne peut pas être donné entier (marge réelle) : `note` dit pourquoi. */
  realise: number | null;
  /** « dont N prospects », pour P+ et RDV. */
  dontProspects: number | null;
  /** Pour une équipe : ce que le responsable a réparti, et sa part. */
  reparti: number | null;
  part: number | null;
  /** Ce que le responsable a fait lui-même, face à sa part. */
  realisePersonnel: number | null;
  /** « saisi : 8 / mois · 6,5 en mai (17 jours ouvrés) » quand la cible est dérivée. */
  explication: string | null;
  /** « coûts non renseignés », « à fin octobre 2026 »… */
  note: string | null;
  fixePar: string | null;
  /** Le cumul, sous-période après sous-période, jusqu'à aujourd'hui. */
  serie: number[] | null;
  mot: MotDEtat | null;
  /** Pour la jauge ETP seulement. */
  etp: EtpEnMission | null;
  /**
   * EN VUE SEMAINE (lot C, branché au tableau de bord le 09/12/2026) : la
   * cible est celle de la SEMAINE, et la jauge dit aussi ce qui reste à faire
   * sur le MOIS (`moisDeReference`) — objectif du mois moins le réalisé du
   * mois, jamais sous zéro.
   */
  resteDuMois: number | null;
  moisDeReference: string | null;
};

/**
 * Les sous-périodes de la mini-courbe : les jours d'une semaine ou d'un
 * mois, les semaines d'un trimestre, les mois d'une année — jusqu'à
 * aujourd'hui, jamais au-delà (on ne dessine pas l'avenir).
 */
function pasDeLaSerie(debut: Date, fin: Date, periodicite: PeriodiciteObjectif, maintenant: Date): Date[] {
  const limite = maintenant < fin ? endOfDay(maintenant) : fin;
  const pas: Date[] = [];
  const avancer =
    periodicite === "ANNEE"
      ? (date: Date) => addMonths(date, 1)
      : periodicite === "TRIMESTRE"
        ? (date: Date) => addWeeks(date, 1)
        : (date: Date) => addDays(date, 1);
  const depart = periodicite === "TRIMESTRE" ? startOfWeek(debut, { weekStartsOn: 1 }) : debut;
  for (let courant = avancer(depart); ; courant = avancer(courant)) {
    const borne = new Date(Math.min(courant.getTime() - 1, limite.getTime()));
    pas.push(borne);
    if (borne >= limite) break;
  }
  return pas;
}

// -----------------------------------------------------------------------------
//  Lecture
// -----------------------------------------------------------------------------

export type CaseGrille = {
  valeur: number | null;
  /** Pour P+ et les RDV : « dont N prospects ». `null` ailleurs. */
  dontProspects: number | null;
  /** Le nombre qui se compare à l'objectif (les prospects d'un objectif « prospects »). */
  compare: number | null;
  objectif: number | null;
  objectifDerive: boolean;
  /** L'objectif ne porte que sur les prospects. */
  prospectsSeulement: boolean;
  etat: EtatCase;
  /**
   * Sur la ligne « RDV effectués » : effectués ÷ planifiés de la même
   * semaine, de 0 à 1. `null` sans rendez-vous planifié.
   */
  tauxTransformation: number | null;
};

/**
 * QUI JE PEUX REGARDER : ma cascade — et TOUT LE MONDE avec une portée
 * « groupe » (COSMIC FOUNDER et Founder, décision de Louis du 09/12/2026).
 * Règle 32 : la portée groupe ouvre toute la pyramide, et les sociétés
 * bornent les chiffres (le périmètre reste croisé partout). Jamais au-dessus
 * ni à côté pour les autres.
 *
 * Écrite UNE fois (correctif du 22/12/2026) : le tableau (`resoudreVue`) et
 * le détail d'une case de la grille (`lireCaseTableauDeBord`) la lisent. Le
 * second vérifiait la seule cascade : un Founder voyait Gaëtan dans « Mon
 * équipe » et dans la grille, mais sa case répondait « pas dans votre
 * équipe » (règles 63 et 73).
 */
function quiJePeuxRegarder(pyramide: Pyramide, moi: string, contexte: Contexte) {
  const sousMoi = new Set(pyramide.cascade(moi).map((ligne) => ligne.id));
  const voitToutLeMonde = aPorteeGroupe(contexte);
  const regardable = (id: string) =>
    sousMoi.has(id) || (voitToutLeMonde && pyramide.parId.get(id)?.actif === true);
  return { voitToutLeMonde, regardable };
}

/**
 * QUI ET QUELLE PÉRIODE regarde le tableau : écrit une fois, pour le tableau
 * et pour le DÉTAIL d'une case (09/12/2026) — sans quoi le détail pourrait
 * lister d'autres personnes que celles que la carte compte.
 */
async function resoudreVue(
  donnees: {
    periodicite?: PeriodiciteObjectif | null;
    debutPeriode?: string | null;
    equipe?: string | null;
    portee?: string | null;
  },
  contexte: Contexte,
  maintenant: Date,
) {
  const periodicite: PeriodiciteObjectif = donnees.periodicite ?? "MOIS";
  // LOT E : n'importe quel jour mène à SA période (« la semaine du 3 mars »),
  // passée comprise ; une clé illisible ramène à la période en cours.
  const debutPeriode =
    donnees.debutPeriode && estDebutDePeriode(donnees.debutPeriode, periodicite)
      ? donnees.debutPeriode
      : donnees.debutPeriode && estCleJour(donnees.debutPeriode)
        ? clePeriode(dateDeCle(donnees.debutPeriode), periodicite)
        : clePeriode(maintenant, periodicite);
  const portee = lirePorteeDemandee(donnees.portee, contexte);
  const moi = contexte.utilisateurId;
  if (!moi) return reussite(null);

  const [pyramide, perimetreChiffres] = await Promise.all([lirePyramide(), perimetreDe(contexte, { partages: false })]);
  const maCascade = pyramide.cascade(moi);
  const { voitToutLeMonde, regardable } = quiJePeuxRegarder(pyramide, moi, contexte);

  // LE FILTRE « ÉQUIPE » : moi seul, moi et toute ma cascade, une personne et
  // sa cascade, ou une personne SEULE (`seul-<id>`, depuis « Mon équipe »).
  const demande = donnees.equipe ?? EQUIPE_TOUTE;
  let racine = moi;
  let seul = false;
  if (demande === EQUIPE_MOI) seul = true;
  else if (demande !== EQUIPE_TOUTE) {
    const personneSeule = demande.startsWith(PREFIXE_PERSONNE_SEULE);
    const id = personneSeule ? demande.slice(PREFIXE_PERSONNE_SEULE.length) : demande;
    if (id === moi) seul = personneSeule;
    else if (!regardable(id)) {
      return echecDroit("Cette personne n'est pas dans votre équipe : son tableau de bord ne vous est pas ouvert.");
    } else {
      racine = id;
      seul = personneSeule;
    }
  }
  const cascadeRacine = pyramide.cascade(racine);
  const membres = seul ? [racine] : cascadeRacine.map((ligne) => ligne.id);
  const enEquipe = !seul && membres.length > 1;

  const { debut, fin } = bornesPeriode(debutPeriode, periodicite);
  // LES CHIFFRES DES MEMBRES, dans MON périmètre : croiser, jamais élargir.
  const perimetre = intersection(perimetreChiffres, membres);

  // MON ÉQUIPE : une ligne par personne sous moi — tout le monde pour une
  // portée « groupe » —, ses PROPRES chiffres. Ne dépend pas du filtre
  // « équipe » : c'est d'elle qu'on choisit qui regarder.
  const racinesDuGroupe = [...pyramide.parId.values()].filter(
    (fiche) => fiche.actif && !(fiche.responsableId && pyramide.parId.get(fiche.responsableId)?.actif),
  );
  // LA SOCIÉTÉ CHOISIE (11/12/2026) restreint la LISTE des personnes, pas les
  // chiffres : avec Mistral ou Consulting, seules les personnes rattachées à
  // cette société ; le Groupe garde toute la pyramide. Un multi-société
  // apparaît sous chacune. Un hors pilotage n'a jamais de ligne. Une personne
  // AU GROUPE (un Founder, le COSMIC FOUNDER d'office) COUVRE toutes les
  // sociétés (règle 32, `estRattacheAuGroupe`) : elle apparaît sous chacune.
  const dansLaSociete = (id: string) => {
    const fiche = pyramide.parId.get(id);
    if (portee === PORTEE_GROUPE) return true;
    if (!fiche) return false;
    return estRattacheAuGroupe(fiche) || fiche.societes.some((societe) => societe.societeCode === portee);
  };
  // L'ORDRE ET LA PROFONDEUR DES LIGNES (correctif du 21/12/2026) : le
  // LECTEUR est la racine, puis sa cascade ; pour une portée « groupe », les
  // autres arbres suivent. La profondeur se compte sur les lignes AFFICHÉES
  // (`rangerMonEquipe`) : des frères ne se nichent plus l'un sous l'autre.
  const personnesEquipe = rangerMonEquipe({
    moi,
    moiAffiche: !pyramide.horsPilotage.has(moi),
    autresRacines: voitToutLeMonde ? racinesDuGroupe.map((fiche) => fiche.id) : [],
    n1Directs: pyramide.n1Directs,
    affiche: (id) => !pyramide.horsPilotage.has(id) && dansLaSociete(id),
  });

  return reussite({
    moi,
    periodicite,
    debutPeriode,
    portee,
    pyramide,
    perimetreChiffres,
    maCascade,
    voitToutLeMonde,
    racine,
    seul,
    cascadeRacine,
    membres,
    enEquipe,
    debut,
    fin,
    perimetre,
    personnesEquipe,
  });
}

export async function lireTableauDeBord(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
) {
  const analyse = schemaTableauDeBord.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const vue = await resoudreVue(analyse.data, contexte, maintenant);
  if (!vue.succes) return vue;
  if (!vue.donnees) return reussite(null);
  const {
    moi,
    periodicite,
    debutPeriode,
    portee,
    pyramide,
    perimetreChiffres,
    maCascade,
    racine,
    seul,
    cascadeRacine,
    membres,
    enEquipe,
    debut,
    fin,
    perimetre,
    personnesEquipe,
  } = vue.donnees;

  const calendrier = await lireCalendrier();
  const prorata = prorataEcoule(debut, fin, maintenant, calendrier);
  // Les objectifs se lisent sur toute la cascade de la racine : la part de
  // chacun dépend de ce qu'il a réparti à SES n-1, même en « moi seul ».
  const idsObjectifs = cascadeRacine.map((ligne) => ligne.id);

  const [jauges, { jauges: recrutement }, motifsNoGo, equipeTableau, grille] = await Promise.all([
    lireJauges({
      contexte,
      perimetre,
      membres,
      racine,
      enEquipe,
      idsObjectifs,
      n1Directs: pyramide.n1Directs,
      periodicite,
      debutPeriode,
      debut,
      fin,
      prorata,
      portee,
      maintenant,
      calendrier,
    }),
    lireJaugesRecrutement({ perimetre, membres, debut, fin, periodicite, portee, maintenant }),
    // « Par origine » et « Par source » vivent sur la page Indicateurs
    // qualité depuis le 10/12/2026 (`lireOriginesEtSources`).
    lireMotifsNoGo({ intervieweurIds: perimetre.total ? membres : perimetre.utilisateurIds, debut, fin }),
    // Le tableau n'existe qu'avec une équipe : moi seul n'en fait pas une.
    personnesEquipe.some((ligne) => !ligne.estMoi)
      ? lireTableauEquipe({
          contexte,
          perimetreChiffres,
          personnes: personnesEquipe.map((ligne) => ({
            id: ligne.id,
            nom: nomDe(pyramide.parId.get(ligne.id)),
            nomCourt: nomCourtDe(pyramide.parId.get(ligne.id)),
            profondeur: ligne.profondeur,
            estMoi: ligne.estMoi,
          })),
          n1Directs: pyramide.n1Directs,
          cascade: (id) => pyramide.cascade(id).map((ligne) => ligne.id),
          periodicite,
          debutPeriode,
          debut,
          fin,
          portee,
          maintenant,
          calendrier,
        })
      : Promise.resolve(null),
    lireGrille({
      perimetre,
      membres: seul ? [{ id: racine, profondeur: 0 }] : cascadeRacine,
      idsObjectifs,
      n1Directs: pyramide.n1Directs,
      portee,
      maintenant,
      calendrier,
    }),
  ]);

  const ficheMoi = pyramide.parId.get(moi);
  const n1 = pyramide.n1Directs.get(moi) ?? [];
  const equipeChoisie =
    racine === moi ? (seul ? EQUIPE_MOI : EQUIPE_TOUTE) : seul ? `${PREFIXE_PERSONNE_SEULE}${racine}` : racine;

  return reussite({
    periodicite,
    debutPeriode,
    libellePeriode: libellePeriode(debutPeriode, periodicite),
    precedente: periodePrecedente(debutPeriode, periodicite),
    suivante: periodeSuivante(debutPeriode, periodicite),
    estPeriodeCourante: debutPeriode === clePeriode(maintenant, periodicite),
    prorata,
    portee,
    equipe: equipeChoisie,
    racine: { id: racine, nom: nomDe(pyramide.parId.get(racine)) },
    seul,
    enEquipe,
    tailleEquipe: membres.length,
    options: {
      equipes: [
        { valeur: EQUIPE_TOUTE, libelle: n1.length > 0 ? `Moi + mon équipe (${maCascade.length})` : "Moi" },
        ...(n1.length > 0 ? [{ valeur: EQUIPE_MOI, libelle: "Moi seul" }] : []),
        ...n1.map((id) => ({
          valeur: id,
          libelle: `${nomDe(pyramide.parId.get(id))} (${pyramide.cascade(id).length})`,
        })),
        // La personne choisie depuis « Mon équipe », si la liste ne l'a pas.
        ...(equipeChoisie !== EQUIPE_TOUTE && equipeChoisie !== EQUIPE_MOI && !n1.includes(equipeChoisie)
          ? [
              {
                valeur: equipeChoisie,
                libelle: seul
                  ? `${nomDe(pyramide.parId.get(racine))} seul·e`
                  : `${nomDe(pyramide.parId.get(racine))} (${cascadeRacine.length})`,
              },
            ]
          : []),
      ],
      portees: porteesChoisissables(contexte),
    },
    // Le bouton « Fixer les objectifs » : la permission, et quelqu'un à qui
    // en fixer — ses n-1, ou soi-même au sommet. Le service des objectifs
    // revérifie tout.
    peutFixer:
      aLaPermission(contexte, "FIXER_OBJECTIFS") && (n1.length > 0 || !ficheMoi?.responsableId),
    jauges,
    recrutement,
    motifsNoGo,
    equipeTableau,
    grille,
  });
}

export type TableauDeBord = NonNullable<
  Extract<Awaited<ReturnType<typeof lireTableauDeBord>>, { succes: true }>["donnees"]
>;

function nomDe(fiche: FichePyramide | undefined): string {
  return fiche ? nomComplet(fiche.prenom, fiche.nom) : "—";
}

/** « Louis D. » : le libellé d'une ligne de « Mon équipe », jamais coupé. */
function nomCourtDe(fiche: FichePyramide | undefined): string {
  return fiche ? nomCourt(fiche.prenom, fiche.nom) : "—";
}

/**
 * LES JAUGES DE LA PÉRIODE. Une SEMAINE a son objectif depuis le lot C
 * (saisi, sinon proposé depuis le mois) : la jauge le compare au réalisé de
 * la semaine, et dit en plus « reste à faire ce mois : N » — l'objectif du
 * mois moins ce que le mois a déjà produit. Le mois de référence est celui
 * d'aujourd'hui pour la semaine en cours, sinon celui du dernier jour de la
 * semaine. Les jauges du mois se lisent par le même calcul que la vue
 * « Mois » : les deux vues disent la même chose.
 */
async function lireJauges(p: ParametresJauges): Promise<Jauge[]> {
  if (p.periodicite !== "SEMAINE") return lireJaugesDeLaPeriode(p);
  const jourDeReference = p.maintenant >= p.debut && p.maintenant <= p.fin ? p.maintenant : p.fin;
  const cleMois = clePeriode(jourDeReference, "MOIS");
  const mois = bornesPeriode(cleMois, "MOIS");
  const [duMois, deLaSemaine] = await Promise.all([
    lireJaugesDeLaPeriode({
      ...p,
      periodicite: "MOIS",
      debutPeriode: cleMois,
      debut: mois.debut,
      fin: mois.fin,
      prorata: prorataEcoule(mois.debut, mois.fin, p.maintenant, p.calendrier),
    }),
    // Lot C, branché ici le 09/12/2026 : une semaine a SON objectif — saisi,
    // sinon proposé depuis le mois (`lireObjectifsSurPeriode` le sait).
    lireJaugesDeLaPeriode(p),
  ]);
  const libelleMois = libellePeriode(cleMois, "MOIS").toLowerCase();
  return deLaSemaine.map((jauge) => {
    const duMeme = duMois.find((j) => j.indicateur === jauge.indicateur && j.prospectsSeulement === jauge.prospectsSeulement);
    const reste =
      duMeme && duMeme.cible !== null && duMeme.realise !== null ? Math.max(0, duMeme.cible - duMeme.realise) : null;
    return {
      ...jauge,
      // « saisi : 8 / mois… » ne dit rien d'une semaine : la proposition se
      // lit dans « reste à faire ce mois ».
      explication: null,
      resteDuMois: reste,
      moisDeReference: duMeme && duMeme.cible !== null ? libelleMois : null,
    };
  });
}

type ParametresJauges = {
  contexte: Contexte;
  perimetre: Perimetre;
  membres: string[];
  racine: string;
  enEquipe: boolean;
  idsObjectifs: string[];
  n1Directs: Map<string, string[]>;
  periodicite: PeriodiciteObjectif;
  debutPeriode: string;
  debut: Date;
  fin: Date;
  prorata: number;
  portee: Portee;
  maintenant: Date;
  calendrier: Calendrier;
};

/**
 * Lot S6 : les sept chiffres d'activité qu'un BM lit chaque mois, objectif
 * fixé ou non — la prospection (P+, RDV) puis l'entonnoir complet, Besoins →
 * CV envoyés (Shooté) → RT → R+ → D+ (décision de Louis du 07/12/2026).
 */
export const ACTIVITE_DU_MOIS: readonly string[] = ["P_PLUS", "RDV", "BESOIN", "CV_ENVOYE", "RT", "R_PLUS", "D_PLUS"];

async function lireJaugesDeLaPeriode(p: ParametresJauges): Promise<Jauge[]> {
  const indicateurs = INDICATEURS_OBJECTIF.filter((definition) =>
    indicateurAPeriodicite(definition.valeur, p.periodicite),
  ).map((definition) => definition.valeur as string);
  const veut = (indicateur: string) => indicateurs.includes(indicateur);
  const finPeriode = cleJour(p.fin);
  const joursOuvres = p.calendrier.joursOuvres(p.debutPeriode, finPeriode);

  // LES OBJECTIFS DE LA PÉRIODE, à son échelle, par la seule lecture qui les
  // calcule : un mois vaut la somme exacte de ses semaines.
  const [objectifs, evenements, etp, croissance, finances, marge, serieFinances] = await Promise.all([
    lireObjectifsSurPeriode({
      utilisateurIds: p.idsObjectifs,
      debut: p.debutPeriode,
      fin: finPeriode,
      indicateurs,
      calendrier: p.calendrier,
    }),
    lireEvenementsActivite(p.perimetre, { debut: p.debut, fin: p.fin, portee: p.portee }),
    veut("ETP")
      ? lireEtpEnMission(p.perimetre, { debut: p.debut, fin: p.fin, portee: p.portee, maintenant: p.maintenant })
      : Promise.resolve(null),
    veut("CROISSANCE")
      ? lireCroissanceOrganique(p.perimetre, { debut: p.debut, fin: p.fin, portee: p.portee })
      : Promise.resolve(null),
    // LE CA : un appel pour toute l'équipe, un pour la racine seule (sa
    // production face à sa part). Par le seul service qui le calcule.
    veut("CA")
      ? Promise.all([
          lireChiffresFinanciers(
            { portee: p.portee, du: p.debut, au: p.fin, utilisateurIds: p.membres },
            p.contexte,
            p.maintenant,
            SANS_ACTIVITE,
          ),
          p.enEquipe
            ? lireChiffresFinanciers(
                { portee: p.portee, du: p.debut, au: p.fin, utilisateurIds: [p.racine] },
                p.contexte,
                p.maintenant,
                SANS_ACTIVITE,
              )
            : Promise.resolve(null),
        ])
      : Promise.resolve(null),
    veut("MARGE_REELLE")
      ? lireMargeReelle({ du: p.debut, au: p.fin, utilisateurIds: p.membres, portee: p.portee }, p.contexte, p.maintenant)
      : Promise.resolve(null),
    // La mini-courbe du CA : le cumul de semaine en semaine.
    veut("CA") ? serieFinanciere(p) : Promise.resolve(null),
  ]);

  const reparts = repartirObjectifs(objectifs, p.n1Directs);
  const luDe = (indicateur: string) =>
    objectifs.find((o) => o.utilisateurId === p.racine && o.indicateur === indicateur) ?? null;
  const pasSerie = pasDeLaSerie(p.debut, p.fin, p.periodicite, p.maintenant);
  const ids = p.enEquipe ? p.membres : [p.racine];

  const jauges: Jauge[] = [];
  for (const definition of INDICATEURS_OBJECTIF) {
    const indicateur = definition.valeur as string;
    if (!veut(indicateur)) continue;
    // Q4 : les objectifs qualité se lisent dans l'onglet « Qualité ».
    if ("qualite" in definition && definition.qualite) continue;
    const objectif = reparts.find((o) => o.utilisateurId === p.racine && o.indicateur === indicateur) ?? null;
    // Une jauge sans objectif ne mesure rien : elle n'est pas affichée — sauf
    // les ETP, qui disent la croissance du périmètre même sans cible, et
    // (lot S6, permanent depuis le lot E) les sept chiffres d'activité : le
    // réalisé se lit même quand personne n'a fixé d'objectif — les taux de
    // transformation s'en servent.
    if (!objectif && indicateur !== "ETP" && !ACTIVITE_DU_MOIS.includes(indicateur)) continue;

    const lu = luDe(indicateur);
    // « Moi seul » sans part perso (une équipe, rien de choisi pour soi) : pas
    // d'objectif personnel, jamais une cible de zéro (23/12/2026).
    const cible = objectif ? (p.enEquipe ? objectif.cible : objectif.sansPartPerso ? null : objectif.part) : null;
    let realise: number | null;
    let realisePersonnel: number | null = null;
    let serie: number[] | null = null;
    let dontProspects: number | null = null;
    let note: string | null = null;
    let prorata = p.prorata;
    let etpDetail: EtpEnMission | null = null;

    switch (indicateur) {
      case "CA": {
        const [equipe, racineSeule] = finances ?? [null, null];
        realise = equipe?.caRealiseCentimes ?? 0;
        realisePersonnel = p.enEquipe ? (racineSeule?.caRealiseCentimes ?? 0) : null;
        serie = serieFinances;
        break;
      }
      case "MARGE_REELLE": {
        // LA MARGE RÉELLE NE S'AFFICHE QU'ENTIÈRE (décision D) : un coût qui
        // manque donne « coûts non renseignés », jamais un chiffre partiel.
        realise = null;
        if (!marge || !marge.visible) note = "masquée — réservée à qui voit les coûts";
        else if (!marge.arreteAu) note = "aucun mois clos";
        else {
          const lignes = ids.map((id) => marge.parPersonne.get(id));
          const manquants = lignes.flatMap((ligne) => ligne?.manquants ?? []);
          const arret = `à fin ${marge.arreteAu.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}`;
          if (manquants.length > 0) note = `coûts non renseignés (${arret}) : ${manquants.length} coût${manquants.length > 1 ? "s" : ""} manquant${manquants.length > 1 ? "s" : ""}`;
          else {
            realise = lignes.reduce((total, ligne) => total + (ligne ? ligne.caFactureCentimes - ligne.coutsCentimes : 0), 0);
            // Le rythme se juge jusqu'au dernier mois clos, pas jusqu'à aujourd'hui.
            prorata = joursOuvres === 0 ? 1 : p.calendrier.joursOuvres(p.debutPeriode, cleJour(marge.arreteAu)) / joursOuvres;
            if (marge.arreteAu < p.fin) note = arret;
          }
        }
        break;
      }
      case "CROISSANCE": {
        const de = (liste: readonly string[]) => liste.reduce((total, id) => total + (croissance?.get(id) ?? 0), 0);
        realise = de(ids);
        realisePersonnel = p.enEquipe ? de([p.racine]) : null;
        break;
      }
      case "ETP": {
        if (!etp) continue;
        etpDetail = cumulEtp(etp.parPersonne, ids);
        realise = etpDetail.etpCentiemes;
        realisePersonnel = p.enEquipe ? cumulEtp(etp.parPersonne, [p.racine]).etpCentiemes : null;
        // Un stock se mesure au DERNIER jour : pas de rythme au prorata.
        prorata = p.prorata >= 1 ? 1 : 0;
        break;
      }
      default: {
        const prospectsSeulement = objectif?.prospectsSeulement ?? false;
        realise = compterPourObjectif(evenements, ids, indicateur, prospectsSeulement);
        realisePersonnel = p.enEquipe
          ? compterPourObjectif(evenements, [p.racine], indicateur, prospectsSeulement)
          : null;
        if (indicateur === "P_PLUS" || indicateur === "RDV") {
          dontProspects = prospectsSeulement
            ? null
            : evenements.filter(
                (e) => e.indicateur === indicateur && e.nature === "PROSPECT" && e.personneId && ids.includes(e.personneId),
              ).length;
        }
        // Les faits comptés, retenus UNE fois, puis bornés à chaque point de
        // la courbe (audit du 16/11/2026) : mêmes nombres, un seul passage
        // sur tous les faits.
        const comptes = retenirPourObjectif(evenements, ids, indicateur, prospectsSeulement);
        serie = pasSerie.map((borne) => comptes.filter((e) => e.date <= borne).length);
      }
    }

    jauges.push({
      indicateur,
      libelle: libelle(INDICATEURS_OBJECTIF, indicateur) + (objectif?.prospectsSeulement ? " · prospects" : ""),
      unite: uniteObjectif(indicateur),
      prospectsSeulement: objectif?.prospectsSeulement ?? false,
      cible,
      realise,
      dontProspects,
      reparti: p.enEquipe && objectif ? objectif.reparti : null,
      part: p.enEquipe && objectif && !objectif.sansPartPerso ? objectif.part : null,
      realisePersonnel,
      explication:
        objectif && lu
          ? explicationObjectif({
              indicateur,
              cible: objectif.cible,
              saisie: lu.saisie,
              periodicite: p.periodicite,
              debutPeriode: p.debutPeriode,
              joursOuvres,
            })
          : null,
      note,
      fixePar: lu?.fixePar ?? null,
      serie,
      mot: cible !== null && realise !== null ? motDEtat(realise, cible, prorata) : null,
      etp: etpDetail,
      resteDuMois: null,
      moisDeReference: null,
    });
  }

  return jauges;
}

function cumulEtp(parPersonne: Map<string | null, EtpEnMission>, ids: readonly string[]): EtpEnMission {
  const cumul: EtpEnMission = {
    etpCentiemes: 0,
    salariesCentiemes: 0,
    freelancesCentiemes: 0,
    nonPrecisesCentiemes: 0,
    demarrages: 0,
    fins: 0,
  };
  for (const id of ids) {
    const sien = parPersonne.get(id);
    if (!sien) continue;
    for (const cle of Object.keys(cumul) as (keyof EtpEnMission)[]) cumul[cle] += sien[cle];
  }
  return cumul;
}

// -----------------------------------------------------------------------------
//  Le recrutement et « Mon équipe » (tableau de bord par personne, 09/12/2026)
// -----------------------------------------------------------------------------

/**
 * Les libellés du bloc Recrutement, dans l'ordre de l'entonnoir. LE
 * VOCABULAIRE NE SE CONFOND PAS AVEC LE BUSINESS (décision de Louis du
 * 09/12/2026) : « Candidats en RT », « Candidats R+ », « RH+ » ; le bloc
 * Business garde RT, R+, D+.
 */
export const LIBELLES_RECRUTEMENT: Record<IndicateurRecrutement, string> = {
  SOURCE: "Candidats sourcés",
  ENTRETIEN: "Entretiens faits",
  CV_ENVOYE: "CV envoyés",
  RT: "Candidats en RT",
  R_PLUS: "Candidats R+",
  RH_PLUS: "RH+",
};

/**
 * Les colonnes « Business » du tableau « Mon équipe » et l'ordre des cartes
 * du bloc Business : l'activité du mois (règle 63) puis les ETP en mission.
 */
export const COLONNES_BUSINESS: readonly { indicateur: string; libelle: string }[] = [
  { indicateur: "P_PLUS", libelle: "P+" },
  { indicateur: "RDV", libelle: "RDV" },
  { indicateur: "BESOIN", libelle: "Besoins" },
  { indicateur: "CV_ENVOYE", libelle: "CV" },
  { indicateur: "RT", libelle: "RT" },
  { indicateur: "R_PLUS", libelle: "R+" },
  { indicateur: "D_PLUS", libelle: "D+" },
  { indicateur: "ETP", libelle: "ETP" },
];

/**
 * « MON ÉQUIPE » TIENT DANS L'ÉCRAN (09/12/2026) : sept chiffres au plus par
 * vue, plus le nom. Les ETP, un stock, restent sur leur carte.
 */
export const COLONNES_EQUIPE_BUSINESS = COLONNES_BUSINESS.filter((colonne) => colonne.indicateur !== "ETP");

/** Les colonnes « Recrutement » du tableau « Mon équipe ». */
export const COLONNES_RECRUTEMENT: readonly { indicateur: IndicateurRecrutement; libelle: string }[] = [
  { indicateur: "SOURCE", libelle: "Sourcés" },
  { indicateur: "ENTRETIEN", libelle: "Entretiens" },
  { indicateur: "CV_ENVOYE", libelle: "CV envoyés" },
  { indicateur: "RT", libelle: "Candidats en RT" },
  { indicateur: "R_PLUS", libelle: "Candidats R+" },
  { indicateur: "RH_PLUS", libelle: "RH+" },
];

/**
 * LES CARTES DU BLOC RECRUTEMENT : ce que les membres ont fait sur la
 * période, compté par `lireEvenementsRecrutement` — le seul endroit qui le
 * compte (règle 21). Aucun objectif de recrutement n'existe au catalogue
 * (`INDICATEURS_OBJECTIF`) : la cible reste vide, l'anneau aussi.
 *
 * Et LE TABLEAU « PAR SOURCE » (09/12/2026), tiré des MÊMES faits : pour
 * chaque outil, combien de sourcés, de RT, de R+ et de D+ sur la période.
 */
async function lireJaugesRecrutement(p: {
  perimetre: Perimetre;
  membres: readonly string[];
  debut: Date;
  fin: Date;
  periodicite: PeriodiciteObjectif;
  portee: Portee;
  maintenant: Date;
}): Promise<{ jauges: Jauge[]; parSource: LigneParSource[] }> {
  const [evenements, sources] = await Promise.all([
    lireEvenementsRecrutement(p.perimetre, { debut: p.debut, fin: p.fin, portee: p.portee }),
    lireSourcesCandidat(),
  ]);
  const pasSerie = pasDeLaSerie(p.debut, p.fin, p.periodicite, p.maintenant);
  const jauges = INDICATEURS_RECRUTEMENT.map((indicateur) => {
    const faits = faitsRecrutementDe(evenements, p.membres, indicateur);
    return {
      indicateur,
      libelle: LIBELLES_RECRUTEMENT[indicateur],
      unite: "NOMBRE" as const,
      prospectsSeulement: false,
      cible: null,
      realise: faits.length,
      dontProspects: null,
      reparti: null,
      part: null,
      realisePersonnel: null,
      explication: null,
      note: null,
      fixePar: null,
      serie: pasSerie.map((borne) => faits.filter((fait) => fait.date <= borne).length),
      mot: null,
      etp: null,
      resteDuMois: null,
      moisDeReference: null,
    };
  });
  return { jauges, parSource: tableauParSource(evenements, p.membres, sources) };
}

/** 09/12/2026 : les étapes du tableau « Par origine » (bloc Business). */
export const COLONNES_PAR_ORIGINE = [
  { indicateur: "BESOIN", libelle: "Besoins" },
  { indicateur: "SHOOTE", libelle: "CV envoyés" },
  { indicateur: "RT", libelle: "RT" },
  { indicateur: "R_PLUS", libelle: "R+" },
  { indicateur: "D_PLUS", libelle: "D+" },
] as const;
export type IndicateurParOrigine = (typeof COLONNES_PAR_ORIGINE)[number]["indicateur"];
export type LigneParOrigine = { code: string; libelle: string; compte: Record<IndicateurParOrigine, number> };

/**
 * Regroupe les faits Business par ORIGINE du besoin : une ligne par origine
 * active (même à zéro), plus « Non renseigné » et toute origine archivée qui
 * a un fait. Les mêmes faits que les cartes, sur les mêmes personnes. Pur.
 */
export function tableauParOrigine(
  evenements: readonly EvenementActivite[],
  membres: readonly string[],
  origines: readonly ValeurDeListe[],
): LigneParOrigine[] {
  const indicateurs = COLONNES_PAR_ORIGINE.map((colonne) => colonne.indicateur as string);
  const vide = () => Object.fromEntries(indicateurs.map((i) => [i, 0])) as Record<IndicateurParOrigine, number>;
  const parCode = new Map<string, Record<IndicateurParOrigine, number>>();
  for (const origine of origines) if (!origine.archivee) parCode.set(origine.code, vide());
  for (const fait of evenements) {
    if (!indicateurs.includes(fait.indicateur)) continue;
    if (fait.personneId === null || !membres.includes(fait.personneId)) continue;
    const code = fait.origine ?? ORIGINE_NON_RENSEIGNEE;
    const compte = parCode.get(code) ?? vide();
    compte[fait.indicateur as IndicateurParOrigine] += 1;
    parCode.set(code, compte);
  }
  const ordre = (code: string) =>
    code === ORIGINE_NON_RENSEIGNEE ? 20_000 : (origines.find((origine) => origine.code === code)?.ordre ?? 10_000);
  return [...parCode.entries()]
    .map(([code, compte]) => ({ code, libelle: libelleDeValeur(code, origines), compte }))
    .sort((a, b) => ordre(a.code) - ordre(b.code) || a.libelle.localeCompare(b.libelle, "fr"));
}

/** Les étapes du tableau « Par source », dans l'ordre de l'entonnoir. */
export const COLONNES_PAR_SOURCE: readonly { indicateur: IndicateurRecrutement; libelle: string }[] = [
  { indicateur: "SOURCE", libelle: "Sourcés" },
  { indicateur: "RT", libelle: "Candidats en RT" },
  { indicateur: "R_PLUS", libelle: "Candidats R+" },
  { indicateur: "RH_PLUS", libelle: "RH+" },
];

export type LigneParSource = { code: string; libelle: string; compte: Record<IndicateurRecrutement, number> };

/**
 * Regroupe les faits par source du candidat : une ligne par source ACTIVE
 * (même à zéro — voir qu'un outil ne rapporte rien est la question), plus
 * toute autre source qui a un fait (« Job board », « Import Excel »…).
 * Pur : testé sans base.
 */
export function tableauParSource(
  evenements: readonly EvenementRecrutement[],
  membres: readonly string[],
  sources: readonly SourceDuCandidat[],
): LigneParSource[] {
  const vide = () => Object.fromEntries(INDICATEURS_RECRUTEMENT.map((i) => [i, 0])) as Record<IndicateurRecrutement, number>;
  const parCode = new Map<string, Record<IndicateurRecrutement, number>>();
  for (const source of sources) if (!source.archivee) parCode.set(source.code, vide());
  for (const fait of evenements) {
    if (fait.personneId === null || !membres.includes(fait.personneId)) continue;
    const compte = parCode.get(fait.source) ?? vide();
    compte[fait.indicateur] += 1;
    parCode.set(fait.source, compte);
  }
  const ordre = (code: string) => sources.find((source) => source.code === code)?.ordre ?? 10_000;
  return [...parCode.entries()]
    .map(([code, compte]) => ({ code, libelle: libelleDeSource(code, sources), compte }))
    .sort((a, b) => ordre(a.code) - ordre(b.code) || a.libelle.localeCompare(b.libelle, "fr"));
}

/**
 * Les mêmes faits, par TYPE D'ACQUISITION du candidat (21/12/2026) : Annonce,
 * Sourcing, Non précisé — une ligne chacun, même à zéro. Pur, comme
 * `tableauParSource` ; les deux tableaux comptent le même total.
 */
export function tableauParTypeAcquisition(
  evenements: readonly EvenementRecrutement[],
  membres: readonly string[],
): LigneParSource[] {
  const vide = () => Object.fromEntries(INDICATEURS_RECRUTEMENT.map((i) => [i, 0])) as Record<IndicateurRecrutement, number>;
  const parCode = new Map<string, Record<IndicateurRecrutement, number>>(TYPES_ACQUISITION.map((type) => [type.valeur, vide()]));
  for (const fait of evenements) {
    if (fait.personneId === null || !membres.includes(fait.personneId)) continue;
    const compte = parCode.get(fait.typeAcquisition) ?? vide();
    compte[fait.indicateur] += 1;
    parCode.set(fait.typeAcquisition, compte);
  }
  return [...parCode.entries()].map(([code, compte]) => ({ code, libelle: libelle(TYPES_ACQUISITION, code), compte }));
}

function faitsRecrutementDe(
  evenements: readonly EvenementRecrutement[],
  personnes: readonly string[],
  indicateur: IndicateurRecrutement,
): EvenementRecrutement[] {
  return evenements.filter((e) => e.indicateur === indicateur && e.personneId !== null && personnes.includes(e.personneId));
}

/** Une case du tableau « Mon équipe » : ce qui est fait, face à l'objectif s'il existe. */
export type CelluleEquipe = { realise: number; cible: number | null };

export type LigneEquipe = {
  id: string;
  nom: string;
  /** « Prénom N. », le libellé affiché ; le nom complet reste au survol (21/12/2026). */
  nomCourt: string;
  /** Rang dans l'arbre affiché (0 = le lecteur, la racine ; 1 = ses n-1). */
  profondeur: number;
  /** La ligne du lecteur : la racine de l'arbre, marquée « moi ». */
  estMoi: boolean;
  business: Record<string, CelluleEquipe>;
  recrutement: Record<IndicateurRecrutement, CelluleEquipe>;
};

export type TableauEquipe = { lignes: LigneEquipe[]; total: Omit<LigneEquipe, "id" | "nom" | "nomCourt" | "profondeur" | "estMoi"> };

/**
 * LE TABLEAU « MON ÉQUIPE » : une ligne par personne — le lecteur en tête,
 * racine de l'arbre (21/12/2026) —, ses PROPRES chiffres (pas ceux de sa
 * cascade), si bien que la ligne « Total · moi + mon équipe » est la somme
 * exacte des lignes : le total du périmètre (moi + toute ma descendance). Mêmes services que les cartes (règle 21) : les
 * événements d'activité, les ETP en mission, les faits du recrutement. Le
 * périmètre est celui des chiffres, croisé avec les personnes : jamais
 * élargi. L'objectif d'une ligne est SA PART (`repartirObjectifs`) — ce
 * qu'elle a à faire elle-même, comme ses chiffres.
 */
async function lireTableauEquipe(p: {
  contexte: Contexte;
  perimetreChiffres: Perimetre;
  personnes: readonly { id: string; nom: string; nomCourt: string; profondeur: number; estMoi: boolean }[];
  n1Directs: Map<string, string[]>;
  cascade: (id: string) => string[];
  periodicite: PeriodiciteObjectif;
  debutPeriode: string;
  debut: Date;
  fin: Date;
  portee: Portee;
  maintenant: Date;
  calendrier: Calendrier;
}): Promise<TableauEquipe> {
  const ids = p.personnes.map((personne) => personne.id);
  const perimetre = intersection(p.perimetreChiffres, ids);
  const indicateurs = COLONNES_BUSINESS.map((colonne) => colonne.indicateur).filter((indicateur) =>
    indicateurAPeriodicite(indicateur, p.periodicite),
  );
  // Les objectifs se répartissent sur la cascade entière de chacun.
  const idsObjectifs = [...new Set(ids.flatMap((id) => p.cascade(id)))];
  const [evenements, etp, recrutement, objectifs] = await Promise.all([
    lireEvenementsActivite(perimetre, { debut: p.debut, fin: p.fin, portee: p.portee }),
    lireEtpEnMission(perimetre, { debut: p.debut, fin: p.fin, portee: p.portee, maintenant: p.maintenant }),
    lireEvenementsRecrutement(perimetre, { debut: p.debut, fin: p.fin, portee: p.portee }),
    lireObjectifsSurPeriode({
      utilisateurIds: idsObjectifs,
      debut: p.debutPeriode,
      fin: cleJour(p.fin),
      indicateurs,
      calendrier: p.calendrier,
    }),
  ]);
  const reparts = repartirObjectifs(objectifs, p.n1Directs);

  const lignes: LigneEquipe[] = p.personnes.map((personne) => {
    const business: Record<string, CelluleEquipe> = {};
    for (const { indicateur } of COLONNES_BUSINESS) {
      const objectif = reparts.find((o) => o.utilisateurId === personne.id && o.indicateur === indicateur) ?? null;
      const realise =
        indicateur === "ETP"
          ? cumulEtp(etp.parPersonne, [personne.id]).etpCentiemes
          : compterPourObjectif(evenements, [personne.id], indicateur, objectif?.prospectsSeulement ?? false);
      business[indicateur] = { realise, cible: objectif && !objectif.sansPartPerso ? objectif.part : null };
    }
    const recrutementDeLaLigne = Object.fromEntries(
      INDICATEURS_RECRUTEMENT.map((indicateur) => [
        indicateur,
        { realise: faitsRecrutementDe(recrutement, [personne.id], indicateur).length, cible: null },
      ]),
    ) as Record<IndicateurRecrutement, CelluleEquipe>;
    return { ...personne, business, recrutement: recrutementDeLaLigne };
  });

  const somme = (cellules: CelluleEquipe[]): CelluleEquipe => {
    const cibles = cellules.map((cellule) => cellule.cible).filter((cible): cible is number => cible !== null);
    return {
      realise: cellules.reduce((total, cellule) => total + cellule.realise, 0),
      cible: cibles.length > 0 ? cibles.reduce((total, cible) => total + cible, 0) : null,
    };
  };
  return {
    lignes,
    total: {
      business: Object.fromEntries(
        COLONNES_BUSINESS.map(({ indicateur }) => [indicateur, somme(lignes.map((ligne) => ligne.business[indicateur]))]),
      ),
      recrutement: Object.fromEntries(
        INDICATEURS_RECRUTEMENT.map((indicateur) => [indicateur, somme(lignes.map((ligne) => ligne.recrutement[indicateur]))]),
      ) as Record<IndicateurRecrutement, CelluleEquipe>,
    },
  };
}

/** Le CA et la marge cumulés, de semaine en semaine, jusqu'à aujourd'hui. */
async function serieFinanciere(p: {
  contexte: Contexte;
  membres: string[];
  portee: Portee;
  debut: Date;
  fin: Date;
  maintenant: Date;
}): Promise<number[]> {
  const limite = p.maintenant < p.fin ? endOfDay(p.maintenant) : p.fin;
  const bornes: Date[] = [];
  for (let semaine = startOfWeek(p.debut, { weekStartsOn: 1 }); ; semaine = addWeeks(semaine, 1)) {
    const fin = new Date(Math.min(addWeeks(semaine, 1).getTime() - 1, limite.getTime()));
    if (fin < p.debut) continue;
    bornes.push(fin);
    if (fin >= limite) break;
  }
  return Promise.all(
    bornes.map(async (au) => {
      const chiffres = await lireChiffresFinanciers(
        { portee: p.portee, du: p.debut, au, utilisateurIds: p.membres },
        p.contexte,
        p.maintenant,
        SANS_ACTIVITE,
      );
      return chiffres.caRealiseCentimes;
    }),
  );
}

// -----------------------------------------------------------------------------
//  La grille d'activité
// -----------------------------------------------------------------------------

async function lireGrille(p: {
  perimetre: Perimetre;
  membres: { id: string; profondeur: number }[];
  idsObjectifs: string[];
  n1Directs: Map<string, string[]>;
  portee: Portee;
  maintenant: Date;
  calendrier: Calendrier;
}) {
  const semaineCourante = clePeriode(p.maintenant, "SEMAINE");
  const premiere = startOfWeek(addWeeks(p.maintenant, -SEMAINES_PASSEES), { weekStartsOn: 1 });
  const semaines = Array.from({ length: SEMAINES_PASSEES + 1 + SEMAINES_A_VENIR }, (_, i) => {
    const debut = addWeeks(premiere, i);
    const cle = clePeriode(debut, "SEMAINE");
    return {
      cle,
      libelle: `S${String(getISOWeek(debut)).padStart(2, "0")}`,
      mois: format(debut, "MMM", { locale: fr }),
      debut,
      fin: bornesPeriode(cle, "SEMAINE").fin,
      courante: cle === semaineCourante,
      aVenir: cle > semaineCourante,
    };
  });
  const passees = semaines.filter((s) => !s.aVenir);
  const futures = semaines.filter((s) => s.aVenir);
  const ids = p.membres.map((m) => m.id);

  const [caseJugee, planifies, fiches, partAVenir] = await Promise.all([
    lireCasesDesSemaines({
      perimetre: p.perimetre,
      semaines: passees,
      idsObjectifs: p.idsObjectifs,
      n1Directs: p.n1Directs,
      portee: p.portee,
      maintenant: p.maintenant,
      calendrier: p.calendrier,
    }),
    lireEvenementsPlanifies(p.perimetre, {
      debut: futures[0].debut,
      fin: futures[futures.length - 1].fin,
      portee: p.portee,
    }),
    db.utilisateur.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        prenom: true,
        nom: true,
        intitulePoste: true,
        responsable: { select: { prenom: true, nom: true } },
      },
    }),
    // Les semaines À VENIR ont aussi leur objectif (23/12/2026) : posé au
    // mois, au trimestre ou à l'année, il se lit à la semaine comme pour les
    // semaines passées — la grille l'ignorait.
    lirePartsDesSemaines({ semaines: futures, idsObjectifs: p.idsObjectifs, n1Directs: p.n1Directs, calendrier: p.calendrier }),
  ]);

  const parId = new Map(fiches.map((fiche) => [fiche.id, fiche]));
  // Rangés une fois, comme les cases passées (`rangerParCase`).
  const planifiesParCase = rangerParCase(planifies);

  const personnes = p.membres.map(({ id, profondeur }) => {
    const fiche = parId.get(id);
    const lignes = INDICATEURS_GRILLE.map((indicateur) => {
      const cases: CaseGrille[] = semaines.map((semaine) => {
        if (semaine.aVenir) {
          const lue = partAVenir(semaine.cle, id, indicateur);
          const objectif = lue ? lue.part : null;
          if (!INDICATEURS_PLANIFIABLES.includes(indicateur)) {
            // Rien n'a encore eu lieu : la case montre son objectif, sans juger.
            return {
              valeur: null,
              dontProspects: null,
              compare: null,
              objectif,
              objectifDerive: lue?.derive ?? false,
              prospectsSeulement: lue?.prospectsSeulement ?? false,
              etat: "NEUTRE",
              tauxTransformation: null,
            };
          }
          const dela = planifiesParCase.get(cleCase(id, indicateur, semaine.cle)) ?? [];
          const n = dela.length;
          // Ce qui est DÉJÀ planifié face à l'objectif de la semaine entière :
          // « 2 RDV sur 5 » dit l'agenda à remplir. Sans objectif, « déjà planifié ».
          const compare = lue?.prospectsSeulement ? dela.filter((e) => e.nature === "PROSPECT").length : n;
          return {
            valeur: n,
            dontProspects: null,
            compare,
            objectif,
            objectifDerive: lue?.derive ?? false,
            prospectsSeulement: lue?.prospectsSeulement ?? false,
            etat: objectif !== null && objectif > 0 ? etatCase(compare, objectif, 1) : n > 0 ? "PLANIFIE" : "NEUTRE",
            tauxTransformation: null,
          };
        }
        return caseJugee(id, indicateur, semaine.cle);
      });
      return { indicateur, libelle: LIBELLES_GRILLE[indicateur], cases };
    });
    return {
      id,
      nom: fiche ? nomComplet(fiche.prenom, fiche.nom) : "—",
      poste: fiche?.intitulePoste ?? null,
      responsable: fiche?.responsable ? nomComplet(fiche.responsable.prenom, fiche.responsable.nom) : null,
      profondeur,
      lignes,
    };
  });

  return {
    semaines: semaines.map(({ cle, libelle: lib, mois, courante, aVenir }) => ({
      cle,
      libelle: lib,
      mois,
      courante,
      aVenir,
    })),
    personnes,
  };
}

// -----------------------------------------------------------------------------
//  Les cases jugées : la grille ET le point hebdo
// -----------------------------------------------------------------------------

/** La clé d'une case de la grille : une personne, un indicateur, une semaine. */
function cleCase(personneId: string | null, indicateur: string, semaine: string): string {
  return `${personneId}|${indicateur}|${semaine}`;
}

/**
 * Les faits rangés par case, en UN passage : la semaine de chaque fait n'est
 * calculée qu'une fois. L'ordre d'origine est conservé dans chaque case.
 */
function rangerParCase<T extends { personneId: string | null; indicateur: string; date: Date }>(
  faits: readonly T[],
): Map<string, T[]> {
  const rangement = new Map<string, T[]>();
  // La semaine ne dépend que du JOUR (local) : calculée une fois par jour,
  // pas une fois par fait — des milliers de faits tombent sur quelques jours.
  const semaineDuJour = new Map<string, string>();
  const semaineDe = (date: Date) => {
    const jour = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    let semaine = semaineDuJour.get(jour);
    if (semaine === undefined) {
      semaine = clePeriode(date, "SEMAINE");
      semaineDuJour.set(jour, semaine);
    }
    return semaine;
  };
  for (const fait of faits) {
    const cle = cleCase(fait.personneId, fait.indicateur, semaineDe(fait.date));
    const case_ = rangement.get(cle);
    if (case_) case_.push(fait);
    else rangement.set(cle, [fait]);
  }
  return rangement;
}

/**
 * LA PART D'OBJECTIF DE CHACUN, semaine par semaine — passées, en cours ou à
 * venir : ce que l'on compare à SA production personnelle (correction du
 * 12/11/2026). Par la même lecture que les jauges et l'écran des objectifs
 * (`lireObjectifsSurPeriodes`) : celui qui a été saisi pour la semaine, sinon
 * la PROPOSITION tirée du mois (« dérivé »). Une ligne se juge sur l'objectif
 * de `OBJECTIF_DE_LA_LIGNE` (« RDV planifiés » sur celui de P+).
 */
async function lirePartsDesSemaines(p: {
  semaines: readonly { cle: string; fin: Date }[];
  idsObjectifs: readonly string[];
  n1Directs: Map<string, string[]>;
  calendrier: Calendrier;
}): Promise<
  (semaine: string, personneId: string, indicateur: IndicateurGrille) =>
    | { part: number; prospectsSeulement: boolean; derive: boolean }
    | undefined
> {
  const parts = new Map<string, { part: number; prospectsSeulement: boolean; derive: boolean }>();
  if (p.semaines.length > 0) {
    const objectifsParSemaine = await lireObjectifsSurPeriodes({
      utilisateurIds: p.idsObjectifs,
      periodes: p.semaines.map((semaine) => ({ debut: semaine.cle, fin: cleJour(semaine.fin) })),
      indicateurs: [...new Set(Object.values(OBJECTIF_DE_LA_LIGNE))],
      calendrier: p.calendrier,
    });
    p.semaines.forEach((semaine, i) => {
      const objectifs = objectifsParSemaine[i];
      for (const objectif of repartirObjectifs(objectifs, p.n1Directs)) {
        // Sans part perso, la personne n'a pas d'objectif à elle : sa case reste
        // neutre, au lieu d'être « atteinte » face à zéro.
        if (objectif.sansPartPerso) continue;
        const lu = objectifs.find((o) => o.utilisateurId === objectif.utilisateurId && o.indicateur === objectif.indicateur);
        parts.set(`${semaine.cle}|${objectif.utilisateurId}|${objectif.indicateur}`, {
          part: objectif.part,
          prospectsSeulement: objectif.prospectsSeulement,
          // « Dérivé » : la cible n'a pas été tapée pour CETTE semaine.
          derive: lu?.saisie?.echelle !== "SEMAINE",
        });
      }
    });
  }
  return (semaine, personneId, indicateur) => parts.get(`${semaine}|${personneId}|${OBJECTIF_DE_LA_LIGNE[indicateur]}`);
}

/** Une semaine passée (ou en cours) dont on juge les cases. */
export type SemaineJugee = { cle: string; debut: Date; fin: Date; courante: boolean };

/**
 * LES CASES PASSÉES D'UNE OU PLUSIEURS PERSONNES : le réalisé, la PART
 * d'objectif de la semaine (ou celle du mois ramenée à la semaine), l'état.
 *
 * ÉCRITE UNE FOIS, LUE DEUX FOIS (règle 21) : la grille d'activité l'appelle
 * pour ses quatre semaines passées et la semaine en cours, le point hebdo
 * (lot 10f) pour sa semaine et la précédente. « Les chiffres du point égalent
 * ceux du tableau de bord » n'est donc pas une promesse tenue par deux
 * calculs, mais le même calcul.
 *
 * `idsObjectifs` : la part de chacun dépend de ce qu'il a réparti à SES n-1 —
 * il faut donc toute sa descendance, même pour ne juger que lui.
 *
 * La fonction rend un LECTEUR de case : `(personne, indicateur, semaine)`.
 */
export async function lireCasesDesSemaines(p: {
  perimetre: Perimetre;
  semaines: readonly SemaineJugee[];
  idsObjectifs: readonly string[];
  n1Directs: Map<string, string[]>;
  portee: Portee;
  maintenant: Date;
  calendrier?: Calendrier;
}): Promise<(personneId: string, indicateur: IndicateurGrille, semaine: string) => CaseGrille> {
  const passees = [...p.semaines].sort((a, b) => a.cle.localeCompare(b.cle));
  const calendrier = p.calendrier ?? (await lireCalendrier());

  const [realises, partDe] = await Promise.all([
    lireEvenementsActivite(p.perimetre, {
      debut: passees[0].debut,
      fin: passees[passees.length - 1].fin,
      portee: p.portee,
    }),
    lirePartsDesSemaines({ semaines: passees, idsObjectifs: p.idsObjectifs, n1Directs: p.n1Directs, calendrier }),
  ]);

  const parCle = new Map(passees.map((semaine) => [semaine.cle, semaine]));

  // LES FAITS RANGÉS UNE FOIS PAR CASE (audit du 16/11/2026). Le lecteur
  // refiltrait tous les faits de la période — et recalculait la semaine de
  // chacun — pour CHAQUE case : personnes × indicateurs × semaines passages
  // sur des milliers de faits, l'essentiel du temps de l'onglet. Le
  // rangement garde l'ordre d'origine : une case contient exactement les
  // mêmes faits que le filtre d'avant, donc les mêmes chiffres.
  const parCase = rangerParCase(realises);

  return (id, indicateur, cle) => {
    const semaine = parCle.get(cle);
    if (!semaine) throw new Error(`Semaine non lue : ${cle}`);
    const dela = parCase.get(cleCase(id, indicateur, semaine.cle)) ?? [];
    const lue = partDe(semaine.cle, id, indicateur);
    const objectif = lue ? lue.part : null;
    const prospectsSeulement = lue?.prospectsSeulement ?? false;
    const objectifDerive = lue?.derive ?? false;
    const prospects = dela.filter((e) => e.nature === "PROSPECT").length;
    const compare = prospectsSeulement ? prospects : dela.length;
    const prorata = semaine.courante ? prorataEcoule(semaine.debut, semaine.fin, p.maintenant, calendrier) : 1;
    return {
      valeur: dela.length,
      dontProspects: AVEC_DETAIL_PROSPECTS.includes(indicateur) ? prospects : null,
      compare,
      objectif,
      objectifDerive,
      prospectsSeulement,
      etat: etatCase(compare, objectif, prorata),
      tauxTransformation:
        indicateur === "RDV"
          ? tauxDeTransformation(
              dela.length,
              (parCase.get(cleCase(id, "RDV_PLANIFIE", semaine.cle)) ?? []).length,
            )
          : null,
    };
  };
}

// -----------------------------------------------------------------------------
//  Le détail d'une case
// -----------------------------------------------------------------------------

/**
 * Ce qu'il y a derrière une case : date, compte, contact, et le lien vers la
 * fiche. LA PERSONNE DOIT ÊTRE DE CELLES QUE LE TABLEAU PEUT MONTRER
 * (`quiJePeuxRegarder` : ma cascade, tout le monde en portée « groupe ») —
 * sinon, demander la case d'un autre Directeur suffirait à lire son
 * activité. Les faits sont relus avec les clauses du décompte
 * (`lireDetailIndicateur`) : la case et son détail comptent la même chose.
 */
export async function lireCaseTableauDeBord(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<
  ResultatService<{
    personne: string;
    indicateur: IndicateurActivite;
    semaine: string;
    aVenir: boolean;
    lignes: LigneDetailIndicateur[];
  }>
> {
  const analyse = schemaCaseTableauDeBord.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { personneId, indicateur, semaine } = analyse.data;
  const moi = contexte.utilisateurId;
  if (!moi) return echecDroit("Personne n'est connecté.");

  const pyramide = await lirePyramide();
  if (!quiJePeuxRegarder(pyramide, moi, contexte).regardable(personneId)) {
    return echecDroit("Cette personne n'est pas dans votre équipe.");
  }
  if (!estDebutDePeriode(semaine, "SEMAINE")) {
    return echec("La semaine demandée doit commencer un lundi.");
  }

  const { debut, fin } = bornesPeriode(semaine, "SEMAINE");
  const aVenir = semaine > clePeriode(maintenant, "SEMAINE");
  const perimetre = intersection(await perimetreDe(contexte, { partages: false }), [personneId]);
  const lignes = await lireDetailIndicateur(perimetre, {
    debut: aVenir ? startOfDay(debut) : debut,
    fin,
    portee: lirePorteeDemandee(analyse.data.portee, contexte),
    indicateur,
    personneId,
    planifie: aVenir,
  });

  return reussite({ personne: nomDe(pyramide.parId.get(personneId)), indicateur, semaine, aVenir, lignes });
}

// -----------------------------------------------------------------------------
//  Le détail d'une carte ou d'une case de « Mon équipe » (09/12/2026)
// -----------------------------------------------------------------------------

/** Les cartes Business qui ont un détail : un fait par ligne. Les ETP, un stock, n'en ont pas. */
const DETAIL_BUSINESS: Record<string, IndicateurActivite> = {
  COLD_CALL: "COLD_CALL",
  P_PLUS: "P_PLUS",
  RDV: "RDV",
  BESOIN: "BESOIN",
  // La valeur d'objectif `CV_ENVOYE` compte le fait `SHOOTE` (règle 14).
  CV_ENVOYE: "SHOOTE",
  RT: "RT",
  R_PLUS: "R_PLUS",
  D_PLUS: "D_PLUS",
  OUVERTURE: "OUVERTURE",
};

/** Les indicateurs Business dont une carte ou une case s'ouvre en détail. */
export const INDICATEURS_AVEC_DETAIL: readonly string[] = Object.keys(DETAIL_BUSINESS);

/** Plafond de lignes d'un détail : au-delà, l'écran le dit. */
export const LIMITE_DETAIL = 200;

/** Une ligne du tiroir : quand, qui, quoi, et la fiche à ouvrir (ou rien, si on ne la voit pas). */
export type LigneDetailTableau = {
  date: Date;
  qui: string | null;
  quoi: string;
  precision: string | null;
  lien: string | null;
};

/**
 * Ce qu'il y a derrière une carte du tableau de bord, ou derrière une case de
 * « Mon équipe ». LES MÊMES PERSONNES ET LA MÊME PÉRIODE que la carte
 * (`resoudreVue`), et LES MÊMES FAITS : les clauses du décompte pour le
 * Business (`lireDetailIndicateur`), les faits du recrutement eux-mêmes pour
 * le Recrutement — si bien que la case et son détail comptent la même chose.
 *
 * Une personne de « Mon équipe » doit être de celles que le tableau montre ;
 * un candidat ne se NOMME qu'à qui peut ouvrir sa fiche (règle 17, le
 * vivier), un besoin qu'à qui le voit : le reste est compté, sans nom.
 */
export async function lireDetailTableau(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<
  ResultatService<{
    titre: string;
    libellePeriode: string;
    total: number;
    lignes: LigneDetailTableau[];
    /** Le point hebdo à proposer : la personne regardée et la semaine écoulée de la période. */
    pointHebdo: { personneId: string; semaine: string } | null;
  }>
> {
  const analyse = schemaDetailTableauDeBord.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const { bloc, indicateur, personneId, prospectsSeulement } = analyse.data;
  const vue = await resoudreVue(analyse.data, contexte, maintenant);
  if (!vue.succes) return vue;
  if (!vue.donnees) return echecDroit("Personne n'est connecté.");
  const v = vue.donnees;

  let ids: string[];
  let perimetre: Perimetre;
  if (personneId) {
    // Une case de « Mon équipe » : une personne que ce tableau montre.
    if (!v.personnesEquipe.some((ligne) => ligne.id === personneId)) {
      return echecDroit("Cette personne n'est pas dans votre équipe.");
    }
    ids = [personneId];
    perimetre = intersection(v.perimetreChiffres, ids);
  } else {
    ids = v.enEquipe ? v.membres : [v.racine];
    perimetre = v.perimetre;
  }

  const nomPersonne = (id: string | null) => (id ? nomDe(v.pyramide.parId.get(id)) : null);
  let libelleIndicateur: string;
  let lignes: LigneDetailTableau[];
  let total: number;

  if (bloc === "BUSINESS") {
    const fait = DETAIL_BUSINESS[indicateur];
    if (!fait) return echec("Cet indicateur n'a pas de détail.");
    libelleIndicateur = COLONNES_BUSINESS.find((colonne) => colonne.indicateur === indicateur)?.libelle
      ?? libelle(INDICATEURS_OBJECTIF, indicateur);
    const brutes = await lireDetailIndicateur(perimetre, {
      debut: v.debut,
      fin: v.fin,
      portee: v.portee,
      indicateur: fait,
      personneId: ids,
      planifie: false,
      limite: LIMITE_DETAIL,
    });
    const retenues = prospectsSeulement ? brutes.filter((ligne) => ligne.nature === "PROSPECT") : brutes;
    total = retenues.length;
    lignes = retenues.map((ligne: LigneDetailIndicateur) => ({
      date: ligne.date,
      qui: ligne.qui,
      quoi: [ligne.compte, ligne.contact].filter(Boolean).join(" — ") || "—",
      precision: ligne.precision,
      lien: ligne.lien,
    }));
  } else {
    if (!(INDICATEURS_RECRUTEMENT as readonly string[]).includes(indicateur)) {
      return echec("Cet indicateur n'a pas de détail.");
    }
    const cle = indicateur as IndicateurRecrutement;
    libelleIndicateur = LIBELLES_RECRUTEMENT[cle];
    const faits = faitsRecrutementDe(
      await lireEvenementsRecrutement(perimetre, { debut: v.debut, fin: v.fin, portee: v.portee }),
      ids,
      cle,
    ).sort((a, b) => a.date.getTime() - b.date.getTime());
    total = faits.length;
    // CE QUE JE VOIS, dans MON périmètre entier (pas celui, plus étroit, des
    // personnes affichées) : la fiche du candidat (vivier) et le besoin.
    const monPerimetre = await perimetreDe(contexte);
    const [candidatsVus, besoinsVus] = await Promise.all([
      db.candidat.findMany({
        where: { id: { in: [...new Set(faits.map((f) => f.candidatId))] }, ...filtreVivier(monPerimetre) },
        select: { id: true },
      }),
      db.besoin.findMany({
        where: {
          id: { in: [...new Set(faits.flatMap((f) => (f.besoinId ? [f.besoinId] : [])))] },
          ...filtreBesoins(monPerimetre),
        },
        select: { id: true },
      }),
    ]);
    const candidatVu = new Set(candidatsVus.map((c) => c.id));
    const besoinVu = new Set(besoinsVus.map((b) => b.id));
    lignes = faits.slice(0, LIMITE_DETAIL).map((f) => {
      const voitLeCandidat = candidatVu.has(f.candidatId);
      const voitLeBesoin = f.besoinId !== null && besoinVu.has(f.besoinId);
      return {
        date: f.date,
        qui: nomPersonne(f.personneId),
        quoi: voitLeCandidat ? f.candidat : "Un candidat hors de votre périmètre",
        precision: f.besoinId ? (voitLeBesoin ? f.precision : null) : f.precision,
        lien: voitLeBesoin ? `/besoins/${f.besoinId}` : voitLeCandidat ? `/candidats/${f.candidatId}` : null,
      };
    });
  }

  // LE POINT HEBDO : celui de la personne regardée, pour la semaine écoulée
  // de la période (la semaine elle-même pour une vue à la semaine). Rien pour
  // une période qui n'a pas encore de semaine écoulée.
  const derniereEcoulee = semaineEcoulee(maintenant);
  const semaine =
    v.periodicite === "SEMAINE"
      ? v.debutPeriode
      : clePeriode(v.fin, "SEMAINE") <= derniereEcoulee
        ? clePeriode(v.fin, "SEMAINE")
        : derniereEcoulee;
  const personnePoint = personneId ?? v.racine;
  const pointHebdo =
    semaine <= derniereEcoulee && cleJour(addDays(dateDeCle(semaine), 6)) >= v.debutPeriode
      ? { personneId: personnePoint, semaine }
      : null;

  const qui = personneId ? nomPersonne(personneId) : v.enEquipe ? `${nomDe(v.pyramide.parId.get(v.racine))} et son équipe` : nomPersonne(v.racine);
  return reussite({
    titre: `${libelleIndicateur} · ${qui}`,
    libellePeriode: libellePeriode(v.debutPeriode, v.periodicite),
    total,
    lignes,
    pointHebdo,
  });
}
