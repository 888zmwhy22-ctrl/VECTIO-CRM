/**
 * =============================================================================
 *  L'explorateur — quel indicateur, découpé par quoi (catalogue pur)
 * =============================================================================
 *  Aucune requête ici : la liste des indicateurs qu'on peut explorer, celle
 *  des dimensions de découpage, le découpage d'une période en tranches et le
 *  calcul des fenêtres de comparaison. Tout est testable sans base.
 *
 *  POURQUOI UN CATALOGUE PLUTÔT QU'UN ÉCRAN QUI CHOISIT — c'est le même
 *  raisonnement que `src/lib/api/catalogue.ts` : l'écran, l'export Excel et
 *  demain l'API doivent proposer EXACTEMENT les mêmes indicateurs. Trois
 *  listes écrites à la main divergeraient au premier ajout, et l'export ne
 *  contiendrait pas la colonne qu'on voit à l'écran.
 *
 *  AUCUN CALCUL N'EST REFAIT ICI. Chaque indicateur se contente de DÉSIGNER
 *  un champ déjà calculé par `lireChiffresFinanciers` (règle 21). Le
 *  catalogue aiguille, il ne compte pas — comme le catalogue d'opérations ne
 *  valide ni n'écrit.
 * =============================================================================
 */

import type { MotifNonVentile } from "@/lib/finance";
import { decalerMois, moisDe, type Mois } from "@/lib/finance/valeurs";

/**
 * Les champs que l'explorateur sait lire. Décrits STRUCTURELLEMENT, et non
 * importés de `services/pilotage.ts` : un fichier de `src/lib/` qui
 * dépendrait d'un service prendrait la dépendance à l'envers. `ChiffresFinanciers`
 * satisfait ce type, et le compilateur le vérifie à l'usage.
 */
export type ChiffresExplorables = {
  caFactureHtCentimes: number;
  caNonAffecteHtCentimes: number | null;
  caRealiseCentimes: number;
  joursProduitsCentiemes: number;
  joursNonVentilesCentiemes: number;
  craNonVentiles: Record<MotifNonVentile, number>;
  caPrevisionnelCentimes: number;
  pipelinePondereParJour: number;
  margeTheoriqueCentimes: number;
  margeTheoriquePourcent: number | null;
  margeReelleCentimes: number | null;
  margeReellePourcent: number | null;
  encoursCentimes: number;
  encoursEchuCentimes: number;
  facturesEnRetard: number;
  dso: number | null;
  consultants: number;
  tauxOccupation: number | null;
  tjmMoyen: number | null;
  dureeMoyenneMissionJours: number | null;
  tauxRenouvellement: number | null;
  /** Lot 10a : les décomptes d'activité (voir `DecompteActivite`). */
  activite: {
    coldCalls: number;
    pPlus: number;
    pPlusProspects: number;
    rdv: number;
    rdvProspects: number;
    besoins: number;
    cvEnvoyes: number;
    besoinsShootes: number;
    rt: number;
    rPlus: number;
    dPlus: number;
  };
};

/**
 * L'unité décide du formatage ET de la lecture d'une variation : une marge qui
 * passe de 30 % à 33 % gagne trois POINTS, pas 10 %. Confondre les deux est
 * l'erreur la plus courante des tableaux de bord.
 */
export type UniteIndicateur = "CENTIMES" | "CENTIEMES_JOUR" | "POURCENT" | "NOMBRE" | "JOURS" | "EUROS";

export type IndicateurExplorable = {
  valeur: string;
  libelle: string;
  unite: UniteIndicateur;
  aide: string;
  /** Lit le champ déjà calculé. Ne calcule rien. */
  lire: (chiffres: ChiffresExplorables) => number | null;
  /**
   * Vrai pour un indicateur qui trahirait une rémunération (règle 19). Le
   * service le retire de la liste proposée à qui n'a pas le droit — plutôt
   * que de le proposer et de rendre des cases vides, ce qui reviendrait à
   * annoncer qu'il existe quelque chose à cacher.
   */
  reserve?: boolean;
  /** Vrai quand « plus petit » est meilleur : DSO, encours échu, retards. */
  moinsEstMieux?: boolean;
};

export const INDICATEURS_EXPLORABLES: readonly IndicateurExplorable[] = [
  {
    valeur: "CA_FACTURE",
    libelle: "CA facturé",
    unite: "CENTIMES",
    aide: "HT des factures émises sur la période, hors brouillons et annulées.",
    lire: (chiffres) => chiffres.caFactureHtCentimes,
  },
  {
    valeur: "CA_REALISE",
    libelle: "CA réalisé",
    unite: "CENTIMES",
    aide: "Jours validés en paie × TJM en vigueur. À comparer au facturé : l'écart est un contrôle.",
    lire: (chiffres) => chiffres.caRealiseCentimes,
  },
  {
    valeur: "CA_PREVISIONNEL",
    libelle: "CA prévisionnel",
    unite: "CENTIMES",
    aide: "Jours ouvrés restants des missions en cours × TJM. Majorant : congés et fériés non déduits.",
    lire: (chiffres) => chiffres.caPrevisionnelCentimes,
  },
  {
    valeur: "CA_NON_AFFECTE",
    libelle: "CA non affecté",
    unite: "CENTIMES",
    aide: "Facturé qu'aucune mission ne porte encore. À rapprocher.",
    lire: (chiffres) => chiffres.caNonAffecteHtCentimes,
  },
  {
    valeur: "MARGE_THEORIQUE",
    libelle: "Marge théorique",
    unite: "CENTIMES",
    aide: "CA réalisé moins le coût journalier saisi sur la mission : celle qu'on a vendue.",
    lire: (chiffres) => chiffres.margeTheoriqueCentimes,
  },
  {
    valeur: "MARGE_THEORIQUE_POURCENT",
    libelle: "Marge théorique (%)",
    unite: "POURCENT",
    aide: "Part du CA réalisé qui reste en marge théorique.",
    lire: (chiffres) => chiffres.margeTheoriquePourcent,
  },
  {
    valeur: "MARGE_REELLE",
    libelle: "Marge réelle",
    unite: "CENTIMES",
    aide: "CA réalisé moins le coût employeur de la paie : celle qu'on a faite.",
    lire: (chiffres) => chiffres.margeReelleCentimes,
    reserve: true,
  },
  {
    valeur: "MARGE_REELLE_POURCENT",
    libelle: "Marge réelle (%)",
    unite: "POURCENT",
    aide: "Part du CA réalisé qui reste en marge réelle.",
    lire: (chiffres) => chiffres.margeReellePourcent,
    reserve: true,
  },
  {
    valeur: "JOURS_PRODUITS",
    libelle: "Jours produits",
    unite: "CENTIEMES_JOUR",
    aide: "Jours validés en paie et attribués à une mission.",
    lire: (chiffres) => chiffres.joursProduitsCentiemes,
  },
  {
    valeur: "JOURS_NON_VENTILES",
    libelle: "Jours non ventilés",
    unite: "CENTIEMES_JOUR",
    aide: "Jours travaillés qu'on n'a pas su attribuer à une mission.",
    lire: (chiffres) => chiffres.joursNonVentilesCentiemes,
    moinsEstMieux: true,
  },
  {
    valeur: "CONSULTANTS",
    libelle: "Consultants",
    unite: "NOMBRE",
    aide: "Consultants dont au moins une mission est suivie dans le périmètre.",
    lire: (chiffres) => chiffres.consultants,
  },
  {
    valeur: "TAUX_OCCUPATION",
    libelle: "Taux d'occupation",
    unite: "POURCENT",
    aide: "Jours produits ÷ (jours ouvrés × consultants). Il chute quand on recrute sans placer.",
    lire: (chiffres) => chiffres.tauxOccupation,
  },
  {
    valeur: "TJM_MOYEN",
    libelle: "TJM moyen",
    unite: "EUROS",
    aide: "Moyenne pondérée par les jours produits : à quel prix travaillons-nous.",
    lire: (chiffres) => chiffres.tjmMoyen,
  },
  {
    valeur: "ENCOURS",
    libelle: "Encours client",
    unite: "CENTIMES",
    aide: "Reste à encaisser sur les factures qui comptent.",
    lire: (chiffres) => chiffres.encoursCentimes,
    moinsEstMieux: true,
  },
  {
    valeur: "ENCOURS_ECHU",
    libelle: "Encours échu",
    unite: "CENTIMES",
    aide: "Part de l'encours dont l'échéance est passée.",
    lire: (chiffres) => chiffres.encoursEchuCentimes,
    moinsEstMieux: true,
  },
  {
    valeur: "FACTURES_EN_RETARD",
    libelle: "Factures en retard",
    unite: "NOMBRE",
    aide: "Factures échues non soldées.",
    lire: (chiffres) => chiffres.facturesEnRetard,
    moinsEstMieux: true,
  },
  {
    valeur: "DSO",
    libelle: "DSO",
    unite: "JOURS",
    aide: "Encours TTC ÷ CA TTC × jours de la période. Suppose un CA régulier.",
    lire: (chiffres) => chiffres.dso,
    moinsEstMieux: true,
  },
  {
    valeur: "DUREE_MOYENNE_MISSION",
    libelle: "Durée moyenne de mission",
    unite: "JOURS",
    aide: "Sur les missions terminées seulement : une mission en cours n'a pas de durée.",
    lire: (chiffres) => chiffres.dureeMoyenneMissionJours,
  },
  {
    valeur: "TAUX_RENOUVELLEMENT",
    libelle: "Taux de renouvellement",
    unite: "POURCENT",
    aide: "Parmi les missions arrivées à leur fin d'origine, part de celles prolongées par un avenant signé.",
    lire: (chiffres) => chiffres.tauxRenouvellement,
  },
  {
    valeur: "PIPELINE_PONDERE",
    libelle: "Pipeline pondéré",
    unite: "EUROS",
    aide: "TJM haut × postes × probabilité du statut, en euros par jour. Le seul chiffre estimé du CRM.",
    lire: (chiffres) => chiffres.pipelinePondereParJour,
  },
];

/**
 * LOT 10a — les indicateurs d'activité. Comptés par `indicateurs.ts`, lus
 * ici comme le reste : l'explorateur ne compte rien lui-même. P+ et RDV ont
 * leur part « prospects », l'étiquette figée à la prise du rendez-vous.
 */
const INDICATEURS_ACTIVITE: readonly IndicateurExplorable[] = [
  { valeur: "COLD_CALLS", libelle: "Cold calls", unite: "NOMBRE", aide: "Appels de prospection sortants.", lire: (c) => c.activite.coldCalls },
  { valeur: "P_PLUS", libelle: "P+ (RDV pris)", unite: "NOMBRE", aide: "Rendez-vous obtenus, comptés à leur date de prise — prospects et clients.", lire: (c) => c.activite.pPlus },
  { valeur: "P_PLUS_PROSPECTS", libelle: "P+ chez des prospects", unite: "NOMBRE", aide: "Les P+ étiquetés « prospect » à leur prise.", lire: (c) => c.activite.pPlusProspects },
  { valeur: "RDV", libelle: "RDV réalisés", unite: "NOMBRE", aide: "Rendez-vous qui ont eu lieu, comptés à leur date. Un P+ annulé n'en est pas un.", lire: (c) => c.activite.rdv },
  { valeur: "RDV_PROSPECTS", libelle: "RDV réalisés chez des prospects", unite: "NOMBRE", aide: "Les RDV étiquetés « prospect » à leur prise.", lire: (c) => c.activite.rdvProspects },
  { valeur: "BESOINS", libelle: "Besoins", unite: "NOMBRE", aide: "Besoins créés sur la période.", lire: (c) => c.activite.besoins },
  { valeur: "CV_ENVOYES", libelle: "CV envoyés (shootés)", unite: "NOMBRE", aide: "CV partis chez un client, à leur date d'envoi.", lire: (c) => c.activite.cvEnvoyes },
  { valeur: "RT", libelle: "RT", unite: "NOMBRE", aide: "Candidats présentés, à la date du RT.", lire: (c) => c.activite.rt },
  { valeur: "R_PLUS", libelle: "R+", unite: "NOMBRE", aide: "Candidats retenus par le client.", lire: (c) => c.activite.rPlus },
  { valeur: "D_PLUS", libelle: "D+", unite: "NOMBRE", aide: "Démarrages effectifs.", lire: (c) => c.activite.dPlus },
];

export const TOUS_LES_INDICATEURS_EXPLORABLES: readonly IndicateurExplorable[] = [
  ...INDICATEURS_EXPLORABLES,
  ...INDICATEURS_ACTIVITE,
];

export function indicateurExplorable(valeur: string): IndicateurExplorable | null {
  return TOUS_LES_INDICATEURS_EXPLORABLES.find((entree) => entree.valeur === valeur) ?? null;
}

/** Les indicateurs proposés à quelqu'un, selon ce qu'il a le droit de voir. */
export function indicateursAutorises(voitLesCouts: boolean): IndicateurExplorable[] {
  return TOUS_LES_INDICATEURS_EXPLORABLES.filter((entree) => voitLesCouts || !entree.reserve);
}

// -----------------------------------------------------------------------------
//  Les dimensions de découpage
// -----------------------------------------------------------------------------

export const DIMENSIONS_EXPLORABLES = [
  { valeur: "ENTITE", libelle: "Entité", aide: "MISTRAL et CONSULTING, côte à côte." },
  { valeur: "AGENCE", libelle: "Agence", aide: "L'agence qui porte la mission — c'est elle qui facture." },
  { valeur: "BM", libelle: "Ingénieur d'affaires", aide: "Qui porte la mission." },
  { valeur: "CLIENT", libelle: "Client", aide: "L'entreprise facturée." },
  {
    valeur: "GROUPE_CLIENT",
    libelle: "Groupe client",
    aide: "La maison-mère et ses filiales réunies : « BNP » plutôt que quatre lignes.",
  },
  { valeur: "SECTEUR", libelle: "Secteur", aide: "Le secteur d'activité du client." },
  { valeur: "CONSULTANT", libelle: "Consultant", aide: "Qui a produit les jours." },
  { valeur: "MOIS", libelle: "Mois", aide: "Un point par mois : l'évolution." },
  { valeur: "TRIMESTRE", libelle: "Trimestre", aide: "Un point par trimestre." },
  { valeur: "ANNEE", libelle: "Année", aide: "Un point par année." },
] as const;

export type Dimension = (typeof DIMENSIONS_EXPLORABLES)[number]["valeur"];

const DIMENSIONS_TEMPORELLES: readonly Dimension[] = ["MOIS", "TRIMESTRE", "ANNEE"];

/**
 * Une dimension temporelle DÉCOUPE la période ; les autres la FILTRENT.
 *
 * La distinction n'est pas cosmétique : découper « par mois » demande de
 * refaire tous les calculs sur douze fenêtres, découper « par agence » de les
 * refaire sur la même fenêtre avec douze filtres. Les confondre donnerait un
 * CA annuel répété douze fois.
 */
export function estDimensionTemporelle(dimension: Dimension): boolean {
  return DIMENSIONS_TEMPORELLES.includes(dimension);
}

export type Tranche = {
  /** Clé stable, pour l'URL et le détail : « 2026-09 », « 2026-T3 », « 2026 ». */
  cle: string;
  libelle: string;
  du: Date;
  au: Date;
};

/**
 * Découpe une période en tranches de temps.
 *
 * LES BORNES DE LA PÉRIODE SONT RESPECTÉES : demander « du 15 mars au 10 mai »
 * découpé par mois donne trois tranches, dont la première commence le 15 mars
 * et la dernière s'arrête le 10 mai. Étendre les tranches au mois entier
 * ferait apparaître du chiffre d'affaires hors de la période demandée — et
 * le total des tranches ne retomberait plus sur le total affiché à côté.
 */
export function trancherPeriode(du: Date, au: Date, dimension: Dimension): Tranche[] {
  if (!estDimensionTemporelle(dimension)) {
    return [{ cle: "TOTAL", libelle: "Total", du, au }];
  }

  const tranches: Tranche[] = [];
  let curseur = new Date(du.getFullYear(), du.getMonth(), du.getDate());

  while (curseur <= au) {
    const { fin, cle, libelle } = finDeTranche(curseur, dimension);
    const borneHaute = fin > au ? au : fin;

    tranches.push({
      cle,
      libelle,
      // La première tranche garde la borne basse demandée.
      du: tranches.length === 0 ? du : new Date(curseur),
      au: borneHaute,
    });

    curseur = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() + 1);
  }

  return tranches;
}

const LIBELLES_MOIS = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

function finDeTranche(
  debut: Date,
  dimension: Dimension,
): { fin: Date; cle: string; libelle: string } {
  const annee = debut.getFullYear();

  if (dimension === "ANNEE") {
    return {
      fin: new Date(annee, 11, 31, 23, 59, 59, 999),
      cle: String(annee),
      libelle: String(annee),
    };
  }

  if (dimension === "TRIMESTRE") {
    const trimestre = Math.floor(debut.getMonth() / 3);
    return {
      fin: new Date(annee, trimestre * 3 + 3, 0, 23, 59, 59, 999),
      cle: `${annee}-T${trimestre + 1}`,
      libelle: `T${trimestre + 1} ${annee}`,
    };
  }

  const mois = debut.getMonth();
  return {
    fin: new Date(annee, mois + 1, 0, 23, 59, 59, 999),
    cle: `${annee}-${String(mois + 1).padStart(2, "0")}`,
    libelle: `${LIBELLES_MOIS[mois]} ${annee}`,
  };
}

// -----------------------------------------------------------------------------
//  Les comparaisons
// -----------------------------------------------------------------------------

export const COMPARAISONS = [
  { valeur: "AUCUNE", libelle: "Aucune" },
  {
    valeur: "PERIODE_PRECEDENTE",
    libelle: "Période précédente",
    aide: "La même durée, juste avant.",
  },
  { valeur: "N_MOINS_1", libelle: "Année précédente", aide: "Les mêmes dates, un an plus tôt." },
] as const;

export type Comparaison = (typeof COMPARAISONS)[number]["valeur"];

/**
 * La fenêtre à laquelle on compare, ou `null` si l'on ne compare pas.
 *
 * « PÉRIODE PRÉCÉDENTE » RECULE DE LA MÊME DURÉE, en jours civils : une
 * période de 31 jours se compare aux 31 jours qui la précèdent. Reculer d'un
 * mois de calendrier comparerait 31 jours à 28 en février, et la variation
 * annoncée serait celle du calendrier, pas celle de l'activité.
 *
 * « N-1 » GARDE LES MÊMES DATES un an plus tôt, parce que c'est la comparaison
 * que le métier fait : octobre contre octobre, avec ses jours ouvrés et sa
 * saisonnalité.
 */
export function fenetreDeComparaison(
  du: Date,
  au: Date,
  comparaison: Comparaison,
): { du: Date; au: Date } | null {
  if (comparaison === "AUCUNE") return null;

  if (comparaison === "N_MOINS_1") {
    return {
      du: new Date(du.getFullYear() - 1, du.getMonth(), du.getDate()),
      au: new Date(au.getFullYear() - 1, au.getMonth(), au.getDate(), 23, 59, 59, 999),
    };
  }

  // UN MOIS ENTIER SE COMPARE AU MOIS ENTIER PRÉCÉDENT, une année entière à
  // l'année précédente. C'est le cas de loin le plus fréquent — on choisit
  // « octobre » ou « 2026 » dans le sélecteur de dates —, et la règle de la
  // durée égale y donnerait un résultat juste mais incompréhensible : les
  // 31 jours précédant octobre vont du 31 août au 30 septembre. Un chiffre
  // qu'on ne sait pas expliquer ne sert à rien.
  if (estAnneeEntiere(du, au)) {
    return {
      du: new Date(du.getFullYear() - 1, 0, 1),
      au: new Date(du.getFullYear() - 1, 11, 31, 23, 59, 59, 999),
    };
  }

  if (estMoisEntier(du, au)) {
    return {
      du: new Date(du.getFullYear(), du.getMonth() - 1, 1),
      au: new Date(du.getFullYear(), du.getMonth(), 0, 23, 59, 59, 999),
    };
  }

  // Période quelconque — « les 45 derniers jours » : on recule de la même
  // DURÉE en jours civils. Reculer d'un mois de calendrier comparerait alors
  // 45 jours à 31, et la variation annoncée serait celle du calendrier.
  const jourMs = 24 * 60 * 60 * 1000;
  const duree = Math.round((au.getTime() - du.getTime()) / jourMs);
  return {
    du: new Date(du.getFullYear(), du.getMonth(), du.getDate() - duree - 1),
    au: new Date(du.getFullYear(), du.getMonth(), du.getDate() - 1, 23, 59, 59, 999),
  };
}

/** Le dernier jour du mois d'une date. */
function dernierJourDuMois(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
}

function estMoisEntier(du: Date, au: Date): boolean {
  return (
    du.getFullYear() === au.getFullYear() &&
    du.getMonth() === au.getMonth() &&
    du.getDate() === 1 &&
    au.getDate() === dernierJourDuMois(au)
  );
}

function estAnneeEntiere(du: Date, au: Date): boolean {
  return (
    du.getFullYear() === au.getFullYear() &&
    du.getMonth() === 0 &&
    du.getDate() === 1 &&
    au.getMonth() === 11 &&
    au.getDate() === 31
  );
}

/**
 * La variation entre deux valeurs, lue correctement selon l'unité.
 *
 * UN POURCENTAGE NE VARIE PAS EN POURCENTAGE. Une marge qui passe de 30 % à
 * 33 % gagne TROIS POINTS ; dire « +10 % » serait vrai arithmétiquement et
 * faux pour tout le monde. Même chose pour un DSO en jours : il gagne ou perd
 * des jours.
 *
 * `null` QUAND LA RÉFÉRENCE EST ZÉRO OU INCONNUE : diviser par zéro donnerait
 * l'infini, et « +100 % » sur une base nulle ne veut rien dire.
 */
export type Variation = {
  /** Écart brut, dans l'unité de l'indicateur. */
  ecart: number;
  /** Écart relatif en %, seulement pour les unités où il a un sens. */
  pourcent: number | null;
  /** Vrai si l'évolution va dans le bon sens (voir `moinsEstMieux`). */
  favorable: boolean | null;
};

export function variation(
  indicateur: IndicateurExplorable,
  valeur: number | null,
  reference: number | null,
): Variation | null {
  if (valeur === null || reference === null) return null;

  const ecart = valeur - reference;
  const relatif =
    indicateur.unite === "POURCENT" || indicateur.unite === "JOURS"
      ? // Ce sont des points ou des jours : l'écart brut EST la lecture.
        null
      : reference === 0
        ? null
        : Math.round((ecart / Math.abs(reference)) * 100);

  return {
    ecart,
    pourcent: relatif,
    favorable: ecart === 0 ? null : indicateur.moinsEstMieux ? ecart < 0 : ecart > 0,
  };
}

// -----------------------------------------------------------------------------
//  Formater une valeur pour l'écran et pour Excel
// -----------------------------------------------------------------------------

/**
 * La valeur d'un indicateur ramenée à son unité NATURELLE : des euros, des
 * jours, des points de pourcentage.
 *
 * C'EST LE SEUL ENDROIT QUI DIVISE. Les centimes et les centièmes vivent en
 * entiers jusqu'ici (règle 27) ; l'écran et l'export passent tous les deux
 * par cette fonction, donc ils ne peuvent pas afficher deux nombres
 * différents pour la même donnée.
 */
export function valeurNaturelle(indicateur: IndicateurExplorable, valeur: number | null): number | null {
  if (valeur === null) return null;

  switch (indicateur.unite) {
    case "CENTIMES":
      return Math.round(valeur / 100);
    case "CENTIEMES_JOUR":
      // Un demi-jour compte : on garde une décimale.
      return Math.round(valeur) / 100;
    default:
      return valeur;
  }
}

/** Le suffixe collé au chiffre : « € », « j », « % ». */
export function suffixeIndicateur(indicateur: IndicateurExplorable): string {
  switch (indicateur.unite) {
    case "CENTIMES":
    case "EUROS":
      return "€";
    case "CENTIEMES_JOUR":
    case "JOURS":
      return "j";
    case "POURCENT":
      return "%";
    default:
      return "";
  }
}

/** Le mois d'une tranche, quand l'appelant a besoin d'un « AAAA-MM ». */
export function moisDeLaTranche(tranche: Tranche): Mois {
  return moisDe(tranche.du);
}

/** Le mois qui précède celui d'une date, pour les libellés d'aide. */
export function moisPrecedentDe(date: Date): Mois {
  return decalerMois(moisDe(date), -1);
}
