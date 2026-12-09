/**
 * =============================================================================
 *  Le tableau de bord qualité MGT-TAB-001 — le catalogue et le jugement
 * =============================================================================
 *  Décisions de Louis du 09/12/2026. Les 41 indicateurs du fichier
 *  « MGT-TAB-001 Indicateurs qualité » (feuille Dashboard), dans SON ordre et
 *  avec SES libellés : l'export Excel les relit tels quels.
 *
 *  CE QUI EST ICI EST FIXE (le code d'un indicateur, son bloc, son unité, son
 *  sens, d'où il vient, sur quelle fenêtre il se calcule) ; CE QUI SE RÈGLE
 *  est en base (`reglages_indicateurs_qualite` : cible, fréquence, pilote,
 *  commentaire), par qui pilote la qualité, sans livraison.
 *
 *  UNE VALEUR EST EN CENTIÈMES DE SON UNITÉ (règle 27) : 25 % → 2 500,
 *  8 RDV → 800, 4,5 / 5 → 450, un CA en euros → des centimes. Aucun flottant
 *  ne se stocke ; la division n'arrive qu'à l'affichage.
 *
 *  Fichier PUR : ni base ni réseau. Les calculs vivent dans
 *  `services/indicateurs-mgt.ts`.
 * =============================================================================
 */

export const BLOCS_MGT = [
  { valeur: "COM", libelle: "Commercial" },
  { valeur: "GRH", libelle: "Ressources humaines" },
  { valeur: "FIN", libelle: "Finance" },
  { valeur: "MGT", libelle: "Pilotage qualité" },
] as const;
export type BlocMgt = (typeof BLOCS_MGT)[number]["valeur"];

export const FREQUENCES_INDICATEUR = [
  { valeur: "MENSUELLE", libelle: "Mensuelle" },
  { valeur: "TRIMESTRIELLE", libelle: "Trimestrielle" },
  { valeur: "SEMESTRIELLE", libelle: "Semestrielle" },
  { valeur: "ANNUELLE", libelle: "Annuelle" },
  { valeur: "BISANNUELLE", libelle: "Bisannuelle" },
  { valeur: "MENSUELLE_BILAN_TRIMESTRIEL", libelle: "Mensuel, bilan trim." },
] as const;
export type FrequenceIndicateur = (typeof FREQUENCES_INDICATEUR)[number]["valeur"];

/**
 * D'où vient la valeur :
 *   · CALCULE — des fiches du CRM ;
 *   · ESTIME — un chiffre financier tiré du CRA théorique (règle 57), marqué
 *     « estimé » partout où il s'affiche ;
 *   · SAISIE — un chiffre d'hors du CRM, saisi chaque mois par société ;
 *   · ENQUETE — le résultat d'une enquête interne saisi ;
 *   · REGISTRE — un registre tenu dans le CRM (réunions, audits, risques).
 */
export type SourceIndicateur = "CALCULE" | "ESTIME" | "SAISIE" | "ENQUETE" | "REGISTRE";

/**
 * Sur quelle fenêtre se calcule la valeur, toujours ARRÊTÉE à la fin du mois
 * choisi (ou à aujourd'hui pour le mois en cours) :
 *   · MOIS — le mois ;
 *   · TRIMESTRE / SEMESTRE / ANNEE — du début de la période qui contient le
 *     mois jusqu'à sa fin (« à date ») ;
 *   · INSTANT — un état constaté à la fin de la fenêtre (staffing, dossiers).
 * Fixée ici, et non par la fréquence réglée : une cible « 4 / an » se juge
 * sur l'année, quelle que soit la fréquence de relevé.
 */
export type FenetreIndicateur = "MOIS" | "TRIMESTRE" | "SEMESTRE" | "ANNEE" | "INSTANT";

export type Sens = ">=" | "<=";

export type IndicateurMgt = {
  code: string;
  bloc: BlocMgt;
  libelle: string;
  /** L'unité telle que le fichier l'écrit : « % », « /mois », « jours »… */
  unite: string;
  sens: Sens;
  source: SourceIndicateur;
  fenetre: FenetreIndicateur;
  /** Ce que le CRM compte, en une phrase — affiché au survol et dans le détail. */
  definition: string;
};

/** Les chiffres saisis chaque mois, par société (point 4 de la demande). */
export const CODES_SAISIE_MENSUELLE = [
  "FIN_CA_REALISE",
  "FIN_DSO",
  "FIN_TRESORERIE",
  "FIN_FACTURES_ECHUES",
  "GRH_ABSENTEISME",
] as const;
export type CodeSaisieMensuelle = (typeof CODES_SAISIE_MENSUELLE)[number];

export const INDICATEURS_MGT: readonly IndicateurMgt[] = [
  // --- COM ---
  {
    code: "COM_AO_TRANSFORMATION",
    bloc: "COM",
    libelle: "Taux de transformation (AO gagné / AO envoyé)",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Parmi les appels d'offres auxquels on a répondu dans le mois, la part marquée « gagné ».",
  },
  {
    code: "COM_RDV",
    bloc: "COM",
    libelle: "Nombre de rendez-vous clients",
    unite: "/mois",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Les rendez-vous RÉALISÉS dans le mois, chez un client ou un prospect (l'indicateur « RDV » du tableau de bord).",
  },
  {
    code: "COM_PROPOSITIONS",
    bloc: "COM",
    libelle: "Nombre de propositions envoyées",
    unite: "/mois",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Les PTF créées dans le mois (générées ou déposées) et passées « envoyée » ou « signée ».",
  },
  {
    code: "COM_AO_RECUS",
    bloc: "COM",
    libelle: "Nombre d'appels d'offres reçus",
    unite: "/mois",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Les besoins créés dans le mois avec la case « Appel d'offres » cochée.",
  },
  {
    code: "COM_NOUVEAUX_CLIENTS",
    bloc: "COM",
    libelle: "Nouveaux prospects devenus clients",
    unite: "/mois",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Les comptes ouverts dans le mois : leur premier D+ (règle 29).",
  },
  {
    code: "COM_BESOINS",
    bloc: "COM",
    libelle: "Nombre de besoins clients qualifiés reçus",
    unite: "/mois",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Les besoins créés dans le mois (un besoin saisi au CRM est qualifié).",
  },
  {
    code: "COM_PROFILS_RETENUS",
    bloc: "COM",
    libelle: "Taux de profils retenus en entretien client",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Les R+ du mois rapportés aux RT (entretiens client) du mois.",
  },
  {
    code: "COM_CLOSING",
    bloc: "COM",
    libelle: "Délai moyen de closing",
    unite: "jours",
    sens: "<=",
    source: "CALCULE",
    fenetre: "TRIMESTRE",
    definition: "En jours, la moyenne entre la création du besoin et son R+, pour les R+ du trimestre.",
  },
  {
    code: "COM_AO_REPONSE",
    bloc: "COM",
    libelle: "Taux de réponse aux appels d'offres reçus",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Parmi les appels d'offres reçus dans le mois, la part marquée « répondu : oui ».",
  },
  {
    code: "COM_SATISFACTION",
    bloc: "COM",
    libelle: "Taux de satisfaction client (COM-TAB-002)",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "ANNEE",
    definition: "Parmi les enquêtes de satisfaction client de l'année, la part notée 4 ou 5 sur 5.",
  },
  // --- GRH ---
  {
    code: "GRH_TURNOVER",
    bloc: "GRH",
    libelle: "Turn-over",
    unite: "%",
    sens: "<=",
    source: "CALCULE",
    fenetre: "TRIMESTRE",
    definition:
      "Les départs du trimestre (collaborateurs désactivés, consultants salariés sortis par démission ou rupture de période d'essai) rapportés à l'effectif du trimestre : les salariés suivis aujourd'hui plus ceux partis dans le trimestre.",
  },
  {
    code: "GRH_STAFFING",
    bloc: "GRH",
    libelle: "Taux de staffing (consultants en mission)",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "INSTANT",
    definition: "À la fin du mois, la part des consultants salariés qui sont en mission.",
  },
  {
    code: "GRH_DELAI_RECRUTEMENT",
    bloc: "GRH",
    libelle: "Délai moyen de recrutement",
    unite: "jours",
    sens: "<=",
    source: "CALCULE",
    fenetre: "TRIMESTRE",
    definition: "En jours, la moyenne entre la création de la fiche candidat et son RH+, pour les RH+ du trimestre.",
  },
  {
    code: "GRH_FORMATION",
    bloc: "GRH",
    libelle: "Formation réalisée par salarié",
    unite: "h/an",
    sens: ">=",
    source: "CALCULE",
    fenetre: "ANNEE",
    definition: "Les heures de formation commencées dans l'année, divisées par le nombre de salariés suivis en RH.",
  },
  {
    code: "GRH_ABSENTEISME",
    bloc: "GRH",
    libelle: "Taux d'absentéisme",
    unite: "%",
    sens: "<=",
    source: "SAISIE",
    fenetre: "MOIS",
    definition: "Saisi chaque mois (hors CRM, la paie le connaît).",
  },
  {
    code: "GRH_DOSSIERS_COMPLETS",
    bloc: "GRH",
    libelle: "Dossiers salariés complets",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "INSTANT",
    definition:
      "La part des salariés suivis en RH dont la date d'entrée et une visite médicale sont renseignées, et, pour un consultant salarié, le contrat signé déposé.",
  },
  {
    code: "GRH_VISITES_MEDICALES",
    bloc: "GRH",
    libelle: "Visites médicales réalisées dans les délais",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "INSTANT",
    definition: "La part des salariés suivis en RH dont la prochaine visite médicale n'est pas échue (aucune visite saisie = en retard).",
  },
  {
    code: "GRH_ENTRETIENS_ANNUELS",
    bloc: "GRH",
    libelle: "Entretiens annuels réalisés",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "ANNEE",
    definition: "La part des salariés attendus dont le bilan annuel de la campagne est validé.",
  },
  {
    code: "GRH_ENTRETIENS_PRO",
    bloc: "GRH",
    libelle: "Entretiens professionnels réalisés",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "INSTANT",
    definition: "La part des salariés dont l'entretien de parcours professionnel n'est pas en retard (périodicité des réglages qualité).",
  },
  {
    code: "GRH_SATISFACTION",
    bloc: "GRH",
    libelle: "Satisfaction collaborateurs (GRH-TAB-001)",
    unite: "/5",
    sens: ">=",
    source: "ENQUETE",
    fenetre: "ANNEE",
    definition: "La note moyenne de la dernière enquête de satisfaction des collaborateurs de l'année.",
  },
  {
    code: "GRH_CANDIDATS_RENCONTRES",
    bloc: "GRH",
    libelle: "Nombre de candidats rencontrés",
    unite: "/mois",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Les entretiens de recrutement menés dans le mois (EC1, EC2, EC3).",
  },
  {
    code: "GRH_PERIODES_ESSAI",
    bloc: "GRH",
    libelle: "Taux de validation des périodes d'essai",
    unite: "/mois",
    sens: "<=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Comme dans MGT-TAB-001 : le NOMBRE de ruptures de période d'essai du mois (missions terminées pour ce motif).",
  },
  // --- FIN ---
  {
    code: "FIN_CA_REALISE",
    bloc: "FIN",
    libelle: "Chiffre d'affaires réalisé (global)",
    unite: "€",
    sens: ">=",
    source: "SAISIE",
    fenetre: "MOIS",
    definition: "Saisi chaque mois ; l'écart au CA estimé par le CRM est calculé (indicateur « Écart CA »).",
  },
  {
    code: "FIN_MARGE_BRUTE",
    bloc: "FIN",
    libelle: "Marge brute (CA − coûts directs)",
    unite: "%",
    sens: ">=",
    source: "ESTIME",
    fenetre: "MOIS",
    definition: "Estimé : la marge des missions du mois rapportée à leur CA, sur le CRA théorique (Finance).",
  },
  {
    code: "FIN_DSO",
    bloc: "FIN",
    libelle: "DSO — délai moyen de paiement clients",
    unite: "jours",
    sens: "<=",
    source: "SAISIE",
    fenetre: "MOIS",
    definition: "Saisi chaque mois (hors CRM).",
  },
  {
    code: "FIN_TRESORERIE",
    bloc: "FIN",
    libelle: "Couverture de trésorerie",
    unite: "mois de charges",
    sens: ">=",
    source: "SAISIE",
    fenetre: "MOIS",
    definition: "Saisi chaque mois (hors CRM).",
  },
  {
    code: "FIN_JOURS_FACTURES",
    bloc: "FIN",
    libelle: "Jours facturés / jours ouvrés",
    unite: "%",
    sens: ">=",
    source: "ESTIME",
    fenetre: "MOIS",
    definition: "Estimé : les jours produits par les consultants en mission rapportés à leurs jours ouvrés (l'occupation de Finance).",
  },
  {
    code: "FIN_CHARGES_STRUCTURE",
    bloc: "FIN",
    libelle: "Charges de structure / CA",
    unite: "%",
    sens: "<=",
    source: "ESTIME",
    fenetre: "TRIMESTRE",
    definition: "Estimé : les charges d'exploitation saisies (Direction › Charges) rapportées au CA estimé du trimestre.",
  },
  {
    code: "FIN_FACTURES_ECHUES",
    bloc: "FIN",
    libelle: "Taux de factures échues non réglées",
    unite: "%",
    sens: "<=",
    source: "SAISIE",
    fenetre: "MOIS",
    definition: "Saisi chaque mois (hors CRM).",
  },
  {
    code: "FIN_ECART_CA",
    bloc: "FIN",
    libelle: "Écart CA prévisionnel / CA réalisé (valeur absolue)",
    unite: "%",
    sens: "<=",
    source: "ESTIME",
    fenetre: "MOIS",
    definition: "|CA réalisé saisi − CA estimé par le CRM| rapporté au CA estimé, pour le mois.",
  },
  {
    code: "FIN_DEPENDANCE_CLIENT",
    bloc: "FIN",
    libelle: "Taux de dépendance au 1er client",
    unite: "%",
    sens: "<=",
    source: "ESTIME",
    fenetre: "TRIMESTRE",
    definition: "Estimé : le CA du premier client du trimestre rapporté au CA estimé total.",
  },
  // --- MGT ---
  {
    code: "MGT_OBJECTIFS",
    bloc: "MGT",
    libelle: "Respect des objectifs qualité",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "INSTANT",
    definition: "La part des indicateurs de ce tableau, mesurés et dotés d'une cible, qui sont conformes (hors celui-ci).",
  },
  {
    code: "MGT_NON_CONFORMITES",
    bloc: "MGT",
    libelle: "Nombre de non-conformités ouvertes",
    unite: "nb",
    sens: "<=",
    source: "CALCULE",
    fenetre: "INSTANT",
    definition: "Les réclamations du registre qualité encore ouvertes ou analysées à la fin du mois.",
  },
  {
    code: "MGT_PLANS_ACTION",
    bloc: "MGT",
    libelle: "Taux de suivi des plans d'action",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "INSTANT",
    definition: "Parmi les actions qualité arrivées à échéance, la part réalisée.",
  },
  {
    code: "MGT_PERCEPTION_SMQ",
    bloc: "MGT",
    libelle: "Taux de satisfaction collaborateurs (perception SMQ)",
    unite: "/10",
    sens: ">=",
    source: "ENQUETE",
    fenetre: "SEMESTRE",
    definition: "La note moyenne de la dernière enquête de perception du système qualité du semestre.",
  },
  {
    code: "MGT_REUNIONS",
    bloc: "MGT",
    libelle: "Nombre de réunions de pilotage tenues",
    unite: "/an (plancher)",
    sens: ">=",
    source: "REGISTRE",
    fenetre: "ANNEE",
    definition: "Les réunions de pilotage et revues de direction tenues depuis le début de l'année.",
  },
  {
    code: "MGT_AMELIORATIONS",
    bloc: "MGT",
    libelle: "Nombre d'actions d'amélioration continue mises en œuvre",
    unite: "/an",
    sens: ">=",
    source: "CALCULE",
    fenetre: "ANNEE",
    definition: "Les actions qualité correctives ou préventives réalisées depuis le début de l'année.",
  },
  {
    code: "MGT_AUDITS",
    bloc: "MGT",
    libelle: "Taux de réalisation du programme d'audits internes",
    unite: "%",
    sens: ">=",
    source: "REGISTRE",
    fenetre: "ANNEE",
    definition: "Parmi les audits internes prévus dans l'année jusqu'à la fin du mois, la part réalisée.",
  },
  {
    code: "MGT_RISQUES",
    bloc: "MGT",
    libelle: "Taux de mise à jour du registre des risques et opportunités",
    unite: "%",
    sens: ">=",
    source: "REGISTRE",
    fenetre: "INSTANT",
    definition: "100 % si la dernière mise à jour du registre (SharePoint) n'a pas dépassé son échéance, 0 % sinon.",
  },
  {
    code: "MGT_REMONTEE",
    bloc: "MGT",
    libelle: "Taux de remontée des indicateurs dans les délais",
    unite: "%",
    sens: ">=",
    source: "CALCULE",
    fenetre: "MOIS",
    definition: "Parmi les chiffres mensuels attendus du mois (5 par société), la part saisie dans le délai réglé après la fin du mois.",
  },
  {
    code: "MGT_REVUE_DIRECTION",
    bloc: "MGT",
    libelle: "Taux de réalisation des décisions de la revue de direction",
    unite: "%",
    sens: ">=",
    source: "REGISTRE",
    fenetre: "INSTANT",
    definition: "Parmi les décisions des revues de direction arrivées à échéance, la part faite.",
  },
];

export function indicateurMgt(code: string): IndicateurMgt | undefined {
  return INDICATEURS_MGT.find((indicateur) => indicateur.code === code);
}

// -----------------------------------------------------------------------------
//  Le jugement
// -----------------------------------------------------------------------------

export const STATUTS_INDICATEUR = [
  { valeur: "CONFORME", libelle: "Conforme", ton: "succes" },
  { valeur: "A_SURVEILLER", libelle: "À surveiller", ton: "attention" },
  { valeur: "NON_CONFORME", libelle: "Non conforme", ton: "danger" },
] as const;
export type StatutIndicateur = (typeof STATUTS_INDICATEUR)[number]["valeur"];

/**
 * « À surveiller » : la cible est manquée de PEU — au plus 10 % de la cible.
 * MGT-TAB-001 ne connaît que « Conforme » et « Non conforme » ; la marge est
 * une décision du CRM, écrite ici une fois.
 */
export const MARGE_A_SURVEILLER_POUR_CENT = 10;

/** Le statut d'une valeur face à sa cible ; `null` sans valeur ou sans cible. */
export function statutIndicateur(valeur: number | null, cible: number | null, sens: Sens): StatutIndicateur | null {
  if (valeur === null || cible === null) return null;
  const tenue = sens === ">=" ? valeur >= cible : valeur <= cible;
  if (tenue) return "CONFORME";
  // Une cible nulle (« ≤ 0 ») ne laisse aucune marge : un seul écart suffit.
  const marge = Math.abs(cible) * MARGE_A_SURVEILLER_POUR_CENT;
  const ecart = Math.abs(valeur - cible) * 100;
  return cible !== 0 && ecart <= marge ? "A_SURVEILLER" : "NON_CONFORME";
}

/** Un taux en centièmes de pour cent (« 25 % » → 2 500), ou `null` sur zéro. */
export function tauxEnCentiemes(numerateur: number, denominateur: number): number | null {
  return denominateur > 0 ? Math.round((numerateur * 10_000) / denominateur) : null;
}

// -----------------------------------------------------------------------------
//  La fenêtre de calcul
// -----------------------------------------------------------------------------

/** « AAAA-MM » → le premier jour du mois, minuit local. */
export function debutDuMois(mois: string): Date {
  const [annee, m] = mois.split("-").map(Number);
  return new Date(annee, m - 1, 1);
}

export function moisDe(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function moisValide(mois: string | undefined | null): mois is string {
  return typeof mois === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(mois);
}

/**
 * Les bornes d'une fenêtre arrêtée au mois choisi : du début de la période
 * qui le contient jusqu'à la fin du mois — ou jusqu'à `maintenant` pour le
 * mois en cours (on ne mesure pas l'avenir).
 */
export function bornesFenetre(fenetre: FenetreIndicateur, mois: string, maintenant: Date): { debut: Date; fin: Date } {
  const premier = debutDuMois(mois);
  const finDuMois = new Date(premier.getFullYear(), premier.getMonth() + 1, 0, 23, 59, 59, 999);
  const fin = finDuMois > maintenant ? maintenant : finDuMois;
  const m = premier.getMonth();
  const debut =
    fenetre === "MOIS" || fenetre === "INSTANT"
      ? premier
      : fenetre === "TRIMESTRE"
        ? new Date(premier.getFullYear(), m - (m % 3), 1)
        : fenetre === "SEMESTRE"
          ? new Date(premier.getFullYear(), m < 6 ? 0 : 6, 1)
          : new Date(premier.getFullYear(), 0, 1);
  return { debut, fin };
}

// -----------------------------------------------------------------------------
//  L'affichage d'une valeur en centièmes
// -----------------------------------------------------------------------------

const nombre = (centiemes: number, decimales: number) =>
  (centiemes / 100).toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: decimales });

/** « 25 % », « 8 », « 4,5 / 5 », « 12 345 € »… */
export function formaterValeurMgt(centiemes: number | null, unite: string): string {
  if (centiemes === null) return "—";
  if (unite === "%") return `${nombre(centiemes, 1)} %`;
  if (unite === "€") return `${Math.round(centiemes / 100).toLocaleString("fr-FR")} €`;
  if (unite === "/5" || unite === "/10") return `${nombre(centiemes, 2)} ${unite.replace("/", "/ ")}`;
  if (unite === "jours") return `${nombre(centiemes, 1)} j`;
  if (unite === "h/an") return `${nombre(centiemes, 1)} h`;
  if (unite === "mois de charges") return `${nombre(centiemes, 1)} mois`;
  return nombre(centiemes, 1);
}

/** La cible comme MGT-TAB-001 l'écrit : « ≥ 25% », « ≤ 10 jours », « ≥ 8 /mois ». */
export function formaterCibleMgt(centiemes: number | null, unite: string, sens: Sens): string {
  if (centiemes === null) return "";
  const signe = sens === ">=" ? "≥ " : "≤ ";
  if (unite === "%") return `${signe}${nombre(centiemes, 1)}%`;
  return `${signe}${nombre(centiemes, 2)} ${unite}`;
}

/**
 * Lire une valeur tapée (« 42,5 », « 12 500 », « 25 % ») en centièmes.
 * Rend `null` pour ce qui ne se lit pas : rien n'est recollé (règle 27).
 */
export function lireValeurSaisie(texte: string): number | null {
  const net = texte.replace(/[\s  €%]/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(net)) return null;
  const [entier, decimales = ""] = net.split(".");
  const negatif = entier.startsWith("-");
  const valeur = Math.abs(Number(entier)) * 100 + Number((decimales + "00").slice(0, 2));
  return negatif ? -valeur : valeur;
}
