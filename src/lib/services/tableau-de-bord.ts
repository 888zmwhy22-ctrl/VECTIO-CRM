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
import { ACTIF } from "@/lib/archivage";
import { ENTITES, PORTEE_GROUPE, type Portee } from "@/lib/entite";
import { intersection, type Perimetre } from "@/lib/perimetre";
import {
  bornesPeriode,
  clePeriode,
  estDebutDePeriode,
  libellePeriode,
  periodePrecedente,
  periodeSuivante,
} from "@/lib/periodes";
import {
  INDICATEURS_OBJECTIF,
  indicateurAPeriodicite,
  libelle,
  uniteObjectif,
  type PeriodiciteObjectif,
} from "@/lib/referentiels";
import {
  etatCase,
  motDEtat,
  objectifHebdoDerive,
  prorataEcoule,
  tauxDeTransformation,
  type EtatCase,
  type MotDEtat,
} from "@/lib/rythme";
import { nomComplet } from "@/lib/utils";
import { schemaCaseTableauDeBord, schemaTableauDeBord } from "@/lib/validations";
import {
  echec,
  echecDroit,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission } from "@/lib/services/droits";
import {
  lireDetailIndicateur,
  lireEtpEnMission,
  lireEvenementsActivite,
  lireEvenementsPlanifies,
  type EtpEnMission,
  type EvenementActivite,
  type IndicateurActivite,
  type LigneDetailIndicateur,
} from "@/lib/services/indicateurs";
import { compterPourObjectif, repartirObjectifs, type ObjectifReparti } from "@/lib/services/objectifs";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireChiffresFinanciers } from "@/lib/services/pilotage";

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

export const SEMAINES_PASSEES = 4;
export const SEMAINES_A_VENIR = 8;

/** Les choix du filtre « Équipe ». */
export const EQUIPE_TOUTE = "equipe";
export const EQUIPE_MOI = "moi";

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
    select: { id: true, prenom: true, nom: true, responsableId: true, actif: true, intitulePoste: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
  const parId = new Map(tous.map((fiche) => [fiche.id, fiche]));
  const n1Directs = new Map<string, string[]>();
  for (const fiche of tous) {
    if (!fiche.responsableId || !fiche.actif) continue;
    n1Directs.set(fiche.responsableId, [...(n1Directs.get(fiche.responsableId) ?? []), fiche.id]);
  }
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
  return { parId, n1Directs, cascade };
}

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
  realise: number;
  /** « dont N prospects », pour P+ et RDV. */
  dontProspects: number | null;
  /** Pour une équipe : ce que le responsable a réparti, et sa part. */
  reparti: number | null;
  part: number | null;
  /** Ce que le responsable a fait lui-même, face à sa part. */
  realisePersonnel: number | null;
  /** D'où vient la cible quand elle n'est pas de la période affichée (ETP). */
  cibleDe: string | null;
  fixePar: string | null;
  /** Le cumul, sous-période après sous-période, jusqu'à aujourd'hui. */
  serie: number[] | null;
  mot: MotDEtat | null;
  /** Pour la jauge ETP seulement. */
  etp: EtpEnMission | null;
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

export async function lireTableauDeBord(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
) {
  const analyse = schemaTableauDeBord.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const periodicite: PeriodiciteObjectif = analyse.data.periodicite ?? "MOIS";
  const debutPeriode =
    analyse.data.debutPeriode && estDebutDePeriode(analyse.data.debutPeriode, periodicite)
      ? analyse.data.debutPeriode
      : clePeriode(maintenant, periodicite);
  const portee = lirePorteeDemandee(analyse.data.portee, contexte);
  const moi = contexte.utilisateurId;
  if (!moi) return reussite(null);

  const pyramide = await lirePyramide();
  const maCascade = pyramide.cascade(moi);
  const sousMoi = new Set(maCascade.map((ligne) => ligne.id));

  // LE FILTRE « ÉQUIPE » : moi seul, moi et toute ma cascade, ou une personne
  // de ma cascade et la sienne. Rien au-dessus ni à côté.
  const demande = analyse.data.equipe ?? EQUIPE_TOUTE;
  let racine = moi;
  let seul = false;
  if (demande === EQUIPE_MOI) seul = true;
  else if (demande !== EQUIPE_TOUTE) {
    if (!sousMoi.has(demande) || demande === moi) {
      return echecDroit("Cette personne n'est pas dans votre équipe : son tableau de bord ne vous est pas ouvert.");
    }
    racine = demande;
  }
  const cascadeRacine = pyramide.cascade(racine);
  const membres = seul ? [moi] : cascadeRacine.map((ligne) => ligne.id);
  const enEquipe = !seul && membres.length > 1;

  const { debut, fin } = bornesPeriode(debutPeriode, periodicite);
  const prorata = prorataEcoule(debut, fin, maintenant);
  const perimetreChiffres = await perimetreDe(contexte, { partages: false });
  // LES CHIFFRES DES MEMBRES, dans MON périmètre : croiser, jamais élargir.
  const perimetre = intersection(perimetreChiffres, membres);
  // Les objectifs se lisent sur toute la cascade de la racine : la part de
  // chacun dépend de ce qu'il a réparti à SES n-1, même en « moi seul ».
  const idsObjectifs = cascadeRacine.map((ligne) => ligne.id);

  const [jauges, grille] = await Promise.all([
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
    }),
    lireGrille({
      perimetre,
      membres: seul ? [{ id: moi, profondeur: 0 }] : cascadeRacine,
      idsObjectifs,
      n1Directs: pyramide.n1Directs,
      portee,
      maintenant,
    }),
  ]);

  const ficheMoi = pyramide.parId.get(moi);
  const n1 = pyramide.n1Directs.get(moi) ?? [];

  return reussite({
    periodicite,
    debutPeriode,
    libellePeriode: libellePeriode(debutPeriode, periodicite),
    precedente: periodePrecedente(debutPeriode, periodicite),
    suivante: periodeSuivante(debutPeriode, periodicite),
    estPeriodeCourante: debutPeriode === clePeriode(maintenant, periodicite),
    prorata,
    portee,
    equipe: seul ? EQUIPE_MOI : racine === moi ? EQUIPE_TOUTE : racine,
    racine: { id: racine, nom: nomDe(pyramide.parId.get(racine)) },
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
      ],
      portees: porteesChoisissables(contexte),
    },
    // Le bouton « Fixer les objectifs » : la permission, et quelqu'un à qui
    // en fixer — ses n-1, ou soi-même au sommet. Le service des objectifs
    // revérifie tout.
    peutFixer:
      aLaPermission(contexte, "FIXER_OBJECTIFS") && (n1.length > 0 || !ficheMoi?.responsableId),
    jauges,
    grille,
  });
}

export type TableauDeBord = NonNullable<
  Extract<Awaited<ReturnType<typeof lireTableauDeBord>>, { succes: true }>["donnees"]
>;

function nomDe(fiche: FichePyramide | undefined): string {
  return fiche ? nomComplet(fiche.prenom, fiche.nom) : "—";
}

async function lireJauges(p: {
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
}): Promise<Jauge[]> {
  const avecActivite = p.periodicite === "SEMAINE" || p.periodicite === "MOIS";
  const avecFinances = p.periodicite === "MOIS";
  const avecEtp = p.periodicite !== "SEMAINE";
  // LA CIBLE ETP D'UN MOIS SANS OBJECTIF MENSUEL : celle du trimestre, à
  // défaut celle de l'année. Les ETP se fixent souvent au trimestre, et une
  // jauge sans cible ne dirait rien de la croissance attendue.
  const periodesEtp: { periodicite: PeriodiciteObjectif; cle: string }[] = avecEtp
    ? [
        { periodicite: p.periodicite, cle: p.debutPeriode },
        ...(p.periodicite === "MOIS" ? [{ periodicite: "TRIMESTRE" as const, cle: clePeriode(p.debut, "TRIMESTRE") }] : []),
        ...(p.periodicite !== "ANNEE" ? [{ periodicite: "ANNEE" as const, cle: clePeriode(p.debut, "ANNEE") }] : []),
      ]
    : [];

  const [objectifs, objectifsEtp, evenements, etp, finances, serieFinances] = await Promise.all([
    db.objectif.findMany({
      where: { ...ACTIF, periodicite: p.periodicite, debutPeriode: p.debutPeriode, utilisateurId: { in: p.idsObjectifs } },
      include: { fixePar: { select: { prenom: true, nom: true } } },
    }),
    periodesEtp.length > 0
      ? db.objectif.findMany({
          where: {
            ...ACTIF,
            indicateur: "ETP",
            utilisateurId: { in: p.idsObjectifs },
            OR: periodesEtp.map((periode) => ({ periodicite: periode.periodicite, debutPeriode: periode.cle })),
          },
          include: { fixePar: { select: { prenom: true, nom: true } } },
        })
      : Promise.resolve([]),
    avecActivite
      ? lireEvenementsActivite(p.perimetre, { debut: p.debut, fin: p.fin, portee: p.portee })
      : Promise.resolve([] as EvenementActivite[]),
    avecEtp ? lireEtpEnMission(p.perimetre, { debut: p.debut, fin: p.fin, portee: p.portee }) : Promise.resolve(null),
    // CA ET MARGE : un appel pour toute l'équipe, un pour la racine seule
    // (sa production face à sa part). Par le seul service qui les calcule.
    avecFinances
      ? Promise.all([
          lireChiffresFinanciers(
            { portee: p.portee, du: p.debut, au: p.fin, utilisateurIds: p.membres },
            p.contexte,
            p.maintenant,
          ),
          p.enEquipe
            ? lireChiffresFinanciers(
                { portee: p.portee, du: p.debut, au: p.fin, utilisateurIds: [p.racine] },
                p.contexte,
                p.maintenant,
              )
            : Promise.resolve(null),
        ])
      : Promise.resolve(null),
    // La mini-courbe du CA : le cumul de semaine en semaine (au plus cinq
    // appels). Au jour le jour, ce serait trente appels pour un trait.
    avecFinances ? serieFinanciere(p) : Promise.resolve(null),
  ]);

  const reparts = repartirObjectifs(objectifs, p.n1Directs);
  const fixeParDe = (id: string, indicateur: string) => {
    const fiche = objectifs.find((o) => o.utilisateurId === id && o.indicateur === indicateur)?.fixePar;
    return fiche ? nomComplet(fiche.prenom, fiche.nom) : null;
  };
  const pasSerie = pasDeLaSerie(p.debut, p.fin, p.periodicite, p.maintenant);

  const jauges: Jauge[] = [];
  for (const definition of INDICATEURS_OBJECTIF) {
    const indicateur = definition.valeur as string;
    if (indicateur === "ETP") continue;
    if (!indicateurAPeriodicite(indicateur, p.periodicite)) continue;
    const objectif = reparts.find((o) => o.utilisateurId === p.racine && o.indicateur === indicateur);
    // Une jauge sans objectif ne mesure rien : elle n'est pas affichée.
    if (!objectif) continue;

    const ciblePrincipale = p.enEquipe ? objectif.cible : objectif.part;
    let realise: number;
    let realisePersonnel: number | null = null;
    let serie: number[] | null = null;
    let dontProspects: number | null = null;

    if (indicateur === "CA" || indicateur === "MARGE") {
      const [equipe, racineSeule] = finances ?? [null, null];
      const lire = (chiffres: typeof equipe) =>
        chiffres ? (indicateur === "CA" ? chiffres.caRealiseCentimes : chiffres.margeTheoriqueCentimes) : 0;
      realise = lire(equipe);
      realisePersonnel = p.enEquipe ? lire(racineSeule) : null;
      serie = serieFinances ? serieFinances.map((point) => (indicateur === "CA" ? point.ca : point.marge)) : null;
    } else {
      const ids = p.enEquipe ? p.membres : [p.racine];
      realise = compterPourObjectif(evenements, ids, indicateur, objectif.prospectsSeulement);
      realisePersonnel = p.enEquipe
        ? compterPourObjectif(evenements, [p.racine], indicateur, objectif.prospectsSeulement)
        : null;
      if (definition.valeur === "P_PLUS" || definition.valeur === "RDV") {
        dontProspects = objectif.prospectsSeulement
          ? null
          : evenements.filter(
              (e) => e.indicateur === indicateur && e.nature === "PROSPECT" && e.personneId && ids.includes(e.personneId),
            ).length;
      }
      serie = pasSerie.map((borne) =>
        compterPourObjectif(
          evenements.filter((e) => e.date <= borne),
          ids,
          indicateur,
          objectif.prospectsSeulement,
        ),
      );
    }

    jauges.push({
      indicateur,
      libelle: libelle(INDICATEURS_OBJECTIF, indicateur) + (objectif.prospectsSeulement ? " · prospects" : ""),
      unite: uniteObjectif(indicateur),
      prospectsSeulement: objectif.prospectsSeulement,
      cible: ciblePrincipale,
      realise,
      dontProspects,
      reparti: p.enEquipe ? objectif.reparti : null,
      part: p.enEquipe ? objectif.part : null,
      realisePersonnel,
      cibleDe: null,
      fixePar: fixeParDe(p.racine, indicateur),
      serie,
      mot: motDEtat(realise, ciblePrincipale, p.prorata),
      etp: null,
    });
  }

  // LA JAUGE ETP — affichée même sans cible : c'est la croissance du
  // périmètre, et elle se lit sans objectif.
  if (etp) {
    const cumul = cumulEtp(etp.parPersonne, p.enEquipe ? p.membres : [p.racine]);
    const periodeCible = periodesEtp.find((periode) =>
      objectifsEtp.some(
        (o) => o.utilisateurId === p.racine && o.periodicite === periode.periodicite && o.debutPeriode === periode.cle,
      ),
    );
    let cible: number | null = null;
    let repartEtp: ObjectifReparti | null = null;
    let fixePar: string | null = null;
    if (periodeCible) {
      const memePeriode = objectifsEtp.filter(
        (o) => o.periodicite === periodeCible.periodicite && o.debutPeriode === periodeCible.cle,
      );
      repartEtp = repartirObjectifs(memePeriode, p.n1Directs).find((o) => o.utilisateurId === p.racine) ?? null;
      cible = repartEtp ? (p.enEquipe ? repartEtp.cible : repartEtp.part) : null;
      const fiche = memePeriode.find((o) => o.utilisateurId === p.racine)?.fixePar;
      fixePar = fiche ? nomComplet(fiche.prenom, fiche.nom) : null;
    }
    jauges.push({
      indicateur: "ETP",
      libelle: libelle(INDICATEURS_OBJECTIF, "ETP"),
      unite: "CENTIEMES",
      prospectsSeulement: false,
      cible,
      realise: cumul.etpCentiemes,
      dontProspects: null,
      reparti: p.enEquipe && repartEtp ? repartEtp.reparti : null,
      part: p.enEquipe && repartEtp ? repartEtp.part : null,
      realisePersonnel: p.enEquipe ? cumulEtp(etp.parPersonne, [p.racine]).etpCentiemes : null,
      cibleDe:
        periodeCible && periodeCible.periodicite !== p.periodicite
          ? libellePeriode(periodeCible.cle, periodeCible.periodicite)
          : null,
      fixePar,
      serie: null,
      // Les ETP se mesurent au DERNIER jour : pas de rythme au prorata, la
      // cible se juge en fin de période.
      mot: cible !== null ? motDEtat(cumul.etpCentiemes, cible, p.prorata >= 1 ? 1 : 0) : null,
      etp: cumul,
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

/** Le CA et la marge cumulés, de semaine en semaine, jusqu'à aujourd'hui. */
async function serieFinanciere(p: {
  contexte: Contexte;
  membres: string[];
  portee: Portee;
  debut: Date;
  fin: Date;
  maintenant: Date;
}): Promise<{ ca: number; marge: number }[]> {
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
      );
      return { ca: chiffres.caRealiseCentimes, marge: chiffres.margeTheoriqueCentimes };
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

  const [caseJugee, planifies, fiches] = await Promise.all([
    lireCasesDesSemaines({
      perimetre: p.perimetre,
      semaines: passees,
      idsObjectifs: p.idsObjectifs,
      n1Directs: p.n1Directs,
      portee: p.portee,
      maintenant: p.maintenant,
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
  ]);

  const parId = new Map(fiches.map((fiche) => [fiche.id, fiche]));

  const personnes = p.membres.map(({ id, profondeur }) => {
    const fiche = parId.get(id);
    const lignes = INDICATEURS_GRILLE.map((indicateur) => {
      const cases: CaseGrille[] = semaines.map((semaine) => {
        if (semaine.aVenir) {
          if (!INDICATEURS_PLANIFIABLES.includes(indicateur)) {
            return {
              valeur: null,
              dontProspects: null,
              compare: null,
              objectif: null,
              objectifDerive: false,
              prospectsSeulement: false,
              etat: "NEUTRE",
              tauxTransformation: null,
            };
          }
          const n = planifies.filter(
            (e) => e.indicateur === indicateur && e.personneId === id && clePeriode(e.date, "SEMAINE") === semaine.cle,
          ).length;
          return {
            valeur: n,
            dontProspects: null,
            compare: n,
            objectif: null,
            objectifDerive: false,
            prospectsSeulement: false,
            etat: n > 0 ? "PLANIFIE" : "NEUTRE",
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
}): Promise<(personneId: string, indicateur: IndicateurGrille, semaine: string) => CaseGrille> {
  const passees = [...p.semaines].sort((a, b) => a.cle.localeCompare(b.cle));
  // Les mois touchés par les semaines jugées : leurs objectifs servent de
  // repli aux semaines qui n'en ont pas.
  const moisTouches = [
    ...new Set(
      passees.flatMap((s) => [
        clePeriode(s.debut, "MOIS"),
        clePeriode(addDays(s.debut, 4), "MOIS"),
      ]),
    ),
  ];

  const [realises, objectifsSemaine, objectifsMois] = await Promise.all([
    lireEvenementsActivite(p.perimetre, {
      debut: passees[0].debut,
      fin: passees[passees.length - 1].fin,
      portee: p.portee,
    }),
    db.objectif.findMany({
      where: {
        ...ACTIF,
        periodicite: "SEMAINE",
        debutPeriode: { in: passees.map((s) => s.cle) },
        utilisateurId: { in: [...p.idsObjectifs] },
        indicateur: { in: [...INDICATEURS_GRILLE] },
      },
    }),
    db.objectif.findMany({
      where: {
        ...ACTIF,
        periodicite: "MOIS",
        debutPeriode: { in: moisTouches },
        utilisateurId: { in: [...p.idsObjectifs] },
        indicateur: { in: [...INDICATEURS_GRILLE] },
      },
    }),
  ]);

  // La PART de chacun, période par période : ce que l'on compare à SA
  // production personnelle (correction du 12/11/2026).
  const partsSemaine = new Map<string, ObjectifReparti>();
  for (const semaine of passees) {
    for (const objectif of repartirObjectifs(
      objectifsSemaine.filter((o) => o.debutPeriode === semaine.cle),
      p.n1Directs,
    )) {
      partsSemaine.set(`${semaine.cle}|${objectif.utilisateurId}|${objectif.indicateur}`, objectif);
    }
  }
  const partsMois = new Map<string, ObjectifReparti>();
  for (const mois of moisTouches) {
    for (const objectif of repartirObjectifs(
      objectifsMois.filter((o) => o.debutPeriode === mois),
      p.n1Directs,
    )) {
      partsMois.set(`${mois}|${objectif.utilisateurId}|${objectif.indicateur}`, objectif);
    }
  }

  const parCle = new Map(passees.map((semaine) => [semaine.cle, semaine]));

  return (id, indicateur, cle) => {
    const semaine = parCle.get(cle);
    if (!semaine) throw new Error(`Semaine non lue : ${cle}`);
    const dela = realises.filter(
      (e) => e.personneId === id && e.indicateur === indicateur && clePeriode(e.date, "SEMAINE") === semaine.cle,
    );
    const hebdo = partsSemaine.get(`${semaine.cle}|${id}|${indicateur}`);
    let objectif: number | null = hebdo ? hebdo.part : null;
    let prospectsSeulement = hebdo?.prospectsSeulement ?? false;
    let objectifDerive = false;
    if (!hebdo) {
      const parMois = new Map<string, number>();
      for (const mois of moisTouches) {
        const mensuel = partsMois.get(`${mois}|${id}|${indicateur}`);
        if (mensuel) {
          parMois.set(mois, mensuel.part);
          prospectsSeulement = mensuel.prospectsSeulement;
        }
      }
      objectif = objectifHebdoDerive(semaine.debut, parMois);
      objectifDerive = objectif !== null;
    }
    const prospects = dela.filter((e) => e.nature === "PROSPECT").length;
    const compare = prospectsSeulement ? prospects : dela.length;
    const prorata = semaine.courante ? prorataEcoule(semaine.debut, semaine.fin, p.maintenant) : 1;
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
              realises.filter(
                (e) =>
                  e.personneId === id &&
                  e.indicateur === "RDV_PLANIFIE" &&
                  clePeriode(e.date, "SEMAINE") === semaine.cle,
              ).length,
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
 * fiche. LA PERSONNE DOIT ÊTRE DANS MA CASCADE — sinon, demander la case d'un
 * autre Directeur suffirait à lire son activité. Les faits sont relus avec
 * les clauses du décompte (`lireDetailIndicateur`) : la case et son détail
 * comptent la même chose.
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
  if (!pyramide.cascade(moi).some((ligne) => ligne.id === personneId)) {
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
