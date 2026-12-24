/**
 * =============================================================================
 *  Le plan du site (lot 10h)
 * =============================================================================
 *  UN SEUL ENDROIT DIT PAR OÙ L'ON ARRIVE À CHAQUE PAGE. Le menu latéral, les
 *  onglets du tableau de bord, les tuiles de l'administration, la rubrique
 *  « Aller à… » de la recherche ⌘K et les redirections des anciennes adresses
 *  sont tous lus ici. Écrits chacun dans son composant, ils divergeaient au
 *  premier lot : une page retirée du menu restait accessible « par la bulle »
 *  dans la tête de quelqu'un, et nulle part dans le code.
 *
 *  `ROUTES` déclare, pour CHAQUE page de `src/app`, ses points d'accès.
 *  `tests/plan-du-site.test.ts` parcourt le disque et échoue si une page n'y
 *  figure pas, si elle n'a plus aucun point d'accès, ou si un point d'accès
 *  déclaré n'existe pas vraiment (le lien est cherché dans le fichier cité).
 *  Une page qu'on ne peut plus atteindre n'existe plus, même si son code est
 *  encore là.
 *
 *  CE N'EST PAS LA PROTECTION. Qu'une entrée soit masquée n'empêche personne
 *  de taper l'adresse : les droits sont dans les services (règle 15). Masquer
 *  évite seulement de promettre un écran qui refusera.
 *
 *  Fichier PUR : ni React, ni base, ni `next/*`. Le menu (client), le gabarit
 *  (serveur), `next.config.ts` et les tests l'importent tous.
 * =============================================================================
 */

import type { CleInterrupteur } from "@/lib/interrupteurs";
import type { Permission } from "./permissions";

// -----------------------------------------------------------------------------
//  Conditions d'affichage
// -----------------------------------------------------------------------------

/**
 * Quand une entrée s'affiche. Jamais le NOM d'une habilitation (règle 15) :
 * des permissions, et un seul fait calculé, la participation à un challenge.
 */
export type Condition =
  | { type: "toujours" }
  | { type: "permission"; permission: Permission }
  | { type: "une-parmi"; permissions: readonly Permission[] }
  /** `GERER_CHALLENGES`, ou participer à au moins un challenge public. */
  | { type: "challenges" }
  /** Lot « Variable » : avoir un poste, ou quelqu'un dans sa descendance qui en a un. */
  | { type: "variable" }
  /**
   * Une fonction derrière un INTERRUPTEUR (règle 40) ET une autre condition :
   * éteinte en production, sa page n'est proposée nulle part — ⌘K ne mène
   * pas à une page « introuvable ». Plusieurs fonctions : l'une suffit
   * (les modèles de documents servent deux lots).
   */
  | { type: "fonction"; fonction: CleInterrupteur | readonly CleInterrupteur[]; puis: Condition }
  | { type: "toutes"; conditions: readonly Condition[] };

/** Ce qu'il faut savoir de quelqu'un pour décider de ce qu'il voit. */
export type Situation = {
  permissions: ReadonlySet<Permission>;
  /** Calculé par `lireChallengesVisibles` : en cours OU terminé. */
  participeAUnChallengePublic: boolean;
  /**
   * Calculé par `aUnVariableAVoir`. FACULTATIF : une situation qui ne le
   * calcule pas (le menu, l'administration) n'a pas d'onglet « Mon variable »
   * à proposer, et le fait de ne pas savoir vaut « non ».
   */
  aUnVariable?: boolean;
  /**
   * Les fonctions ALLUMÉES ici (`fonctionsActives`, `interrupteurs.ts`). Lues
   * par le serveur seulement : le navigateur ne connaît pas l'environnement.
   * FACULTATIF, et l'absence vaut « éteintes » — dans le doute, on ne
   * propose pas une page qui pourrait ne pas exister.
   */
  fonctionsActives?: ReadonlySet<string>;
};

const TOUJOURS: Condition = { type: "toujours" };
const permission = (valeur: Permission): Condition => ({ type: "permission", permission: valeur });
const uneParmi = (...permissions: Permission[]): Condition => ({ type: "une-parmi", permissions });
/** Lot 15 : la finance exige `VOIR_FINANCE` EN PLUS de sa propre case. */
const finance = (valeur: Permission): Condition => ({ type: "toutes", conditions: [permission("VOIR_FINANCE"), permission(valeur)] });
const fonction = (cle: CleInterrupteur | readonly CleInterrupteur[], puis: Condition): Condition => ({ type: "fonction", fonction: cle, puis });

export function satisfait(condition: Condition, situation: Situation): boolean {
  switch (condition.type) {
    case "toujours":
      return true;
    case "permission":
      return situation.permissions.has(condition.permission);
    case "une-parmi":
      return condition.permissions.some((valeur) => situation.permissions.has(valeur));
    case "challenges":
      return situation.permissions.has("GERER_CHALLENGES") || situation.participeAUnChallengePublic;
    case "variable":
      return situation.aUnVariable === true;
    case "toutes":
      return condition.conditions.every((sous) => satisfait(sous, situation));
    case "fonction":
      return (
        (typeof condition.fonction === "string" ? [condition.fonction] : condition.fonction).some(
          (cle) => situation.fonctionsActives?.has(cle) === true,
        ) && satisfait(condition.puis, situation)
      );
  }
}

// -----------------------------------------------------------------------------
//  Le menu latéral
// -----------------------------------------------------------------------------

/**
 * LE MENU DE GAUCHE EST FIXÉ PAR LOUIS (décision du 08/12/2026, règle 34) :
 * EXACTEMENT ces entrées, dans cet ordre, et rien d'autre. On n'y touche plus
 * sans son accord explicite — ni pour ajouter une page, ni pour en retirer
 * une, ni pour changer l'ordre. Le menu court du lot S1 (`MENU_COURT`) ne le
 * change plus : il ne garde que ses autres effets (⌘K, Mes échanges et
 * Réunions masqués). Ma journée est le premier onglet du Tableau de bord, et
 * l'accueil (`/`) ; l'Explorateur s'ouvre depuis Finance et ⌘K.
 */
export const MENU = [
  {
    titre: null,
    entrees: [{ cle: "tableau-de-bord", libelle: "Tableau de bord", href: "/tableau-de-bord", condition: TOUJOURS }],
  },
  {
    titre: "Prospection",
    entrees: [
      // Tous les prospects appelables (09/12/2026) : « Mes contacts » vidait la
      // session au premier appel. Libellé et place inchangés (règle 34).
      { cle: "mode-appel", libelle: "Mode appel", href: "/prospection/appel", condition: permission("PROSPECTION_VOIR") },
      { cle: "besoins", libelle: "Besoins & RT", href: "/besoins", condition: permission("PROSPECTION_VOIR") },
      { cle: "comptes", libelle: "Comptes & contacts", href: "/comptes", condition: permission("PROSPECTION_VOIR") },
    ],
  },
  {
    titre: "Recrutement",
    entrees: [{ cle: "candidats", libelle: "Candidats", href: "/candidats", condition: permission("RECRUTEMENT_VOIR") }],
  },
  {
    titre: "Management",
    entrees: [
      // Ouvert à tous : chacun y lit ses objectifs ; le service décide qui écrit.
      { cle: "objectifs", libelle: "Objectifs", href: "/pilotage/objectifs", condition: TOUJOURS },
      // Absente plutôt qu'une page vide : qui n'a aucun challenge à voir ne
      // voit pas l'entrée (décision de Louis, exception à la règle 34).
      { cle: "challenges", libelle: "Challenge", href: "/challenges", condition: { type: "challenges" } },
      { cle: "missions", libelle: "Missions", href: "/missions", condition: permission("PLACEMENT_VOIR") },
      { cle: "consultants", libelle: "Consultants", href: "/consultants", condition: permission("PLACEMENT_VOIR") },
    ],
  },
  {
    titre: "Finance",
    entrees: [
      // Lot 17 : l'espace Finance — les Founders (`VOIR_FINANCE`).
      // Lot C (décision de Louis du 08/12/2026) : la Finance de chacun — le CA
      // estimé de son périmètre — est à TOUS ; la Direction, juste après, aux
      // Founders (`VOIR_DIRECTION`).
      { cle: "finance", libelle: "Finance", href: "/finance", condition: TOUJOURS },
      { cle: "direction", libelle: "Direction", href: "/direction", condition: permission("VOIR_DIRECTION") },
      // Un OUTIL, pas une page (règle 44) : l'entrée ouvre la même fenêtre que
      // la bulle d'actions. Ouverte à tous.
      { cle: "moulinette", libelle: "Moulinette", outil: "moulinette", condition: TOUJOURS },
    ],
  },
] as const satisfies readonly { titre: string | null; entrees: readonly EntreeMenu[] }[];

/**
 * Une entrée mène à une PAGE (`href`) ou ouvre un OUTIL en fenêtre (`outil`),
 * sans adresse : ⌘K et le contrôle « chaque page a un point d'accès » ne
 * comptent que les premières.
 */
export type EntreeMenu =
  | { cle: string; libelle: string; href: string; condition: Condition }
  | { cle: string; libelle: string; outil: OutilMenu; condition: Condition };
export type OutilMenu = "moulinette";

/** Les entrées qui mènent à une page. */
export function estLienDeMenu(entree: EntreeMenu): entree is Extract<EntreeMenu, { href: string }> {
  return "href" in entree;
}
export type CleMenu = (typeof MENU)[number]["entrees"][number]["cle"] | "administration";

/** L'entrée du bas : elle n'apparaît que si une tuile au moins le justifie. */
export const ENTREE_ADMINISTRATION = {
  cle: "administration",
  libelle: "Administration",
  href: "/administration",
} as const;

// -----------------------------------------------------------------------------
//  Les onglets du tableau de bord
// -----------------------------------------------------------------------------

/**
 * Chaque onglet a SA PROPRE ADRESSE (`/tableau-de-bord?onglet=…`) : un lien,
 * le bouton retour et une redirection ramènent au bon onglet. Le serveur ne
 * calcule QUE l'onglet affiché.
 */
export const ONGLETS_TABLEAU_DE_BORD = [
  { valeur: "journee", libelle: "Ma journée", condition: TOUJOURS },
  // 21/12/2026 (décision de Louis) : l'onglet se LIT « Cockpit », pour ne plus
  // doublonner l'entrée « Tableau de bord » du menu. Sa valeur et son adresse
  // (`?onglet=activite`) ne changent pas (règle 14) ; le menu non plus (règle 34).
  { valeur: "activite", libelle: "Cockpit", condition: TOUJOURS },
  // Lot D : les alertes du périmètre, et la qualité qu'il a absorbée — les
  // indicateurs ISO 9001 y sont une section, pour qui les lit. L'ancienne
  // adresse `?onglet=qualite` y ramène (`page.tsx`).
  { valeur: "alertes", libelle: "Alertes", condition: TOUJOURS },
  // 16/12/2026 (décision de Louis) : mes rendez-vous business, ou ceux de mon
  // équipe, dans un tableau teinté par état. Aucune entrée de menu (règle 34).
  { valeur: "rdv", libelle: "Mes RDV", condition: TOUJOURS },
  // Lot E (décision de Louis du 08/12/2026) : les onglets « Business » et
  // « Recrutement », fondus dans « Tableau de bord » depuis le lot S6, sont
  // SUPPRIMÉS. Leurs adresses (`?onglet=business`, `?onglet=recrutement`)
  // ramènent au tableau de bord (`page.tsx`).
  // Lot « Variable » : absent pour qui n'a pas de variable à voir — jamais
  // une page vide (décision F).
  { valeur: "variable", libelle: "Mon variable", condition: { type: "variable" } },
] as const satisfies readonly { valeur: string; libelle: string; condition: Condition }[];

/**
 * LES ONGLETS DE « BESOINS & RT » (23/12/2026, décision de Louis) : la
 * prestation (le pipeline des besoins) et le RECRUTEMENT chez un client
 * (chasse de tête), un objet à part, hors des chiffres. Aucune entrée de menu
 * (règle 34) : l'onglet vit dans la page, à son adresse `?onglet=recrutement`.
 */
export const ONGLETS_BESOINS = [
  { valeur: "prestation", libelle: "Prestation", href: "/besoins" },
  { valeur: "recrutement", libelle: "Recrutement", href: "/besoins?onglet=recrutement" },
] as const;

export type OngletTableauDeBord = (typeof ONGLETS_TABLEAU_DE_BORD)[number]["valeur"];

export function estOngletTableauDeBord(valeur: unknown): valeur is OngletTableauDeBord {
  return ONGLETS_TABLEAU_DE_BORD.some((onglet) => onglet.valeur === valeur);
}

export function adresseOnglet(onglet: OngletTableauDeBord): string {
  return `/tableau-de-bord?onglet=${onglet}`;
}

/** L'onglet qu'ouvre l'accueil de l'habilitation (ou de Mon profil). */
export function ongletDAccueil(accueil: string | null | undefined): OngletTableauDeBord {
  if (accueil === "pilotage") return "activite";
  if (accueil === "pipeline") return "activite";
  return "journee";
}

// -----------------------------------------------------------------------------
//  Les tuiles de l'administration
// -----------------------------------------------------------------------------

export type Tuile = {
  cle: string;
  libelle: string;
  description: string;
  href: string;
  condition: Condition;
  /**
   * La tuile justifie-t-elle, à elle seule, d'afficher « Administration » ?
   * Non pour l'API et les appels à l'IA, qui ne font que lire : sans cette
   * nuance, l'entrée apparaîtrait chez tout le monde pour une page de
   * documentation. Non plus pour l'import, qui a ses boutons « Importer » dans
   * les listes : un Manager qui importe n'administre pas le CRM.
   */
  ouvreLAdministration: boolean;
  /**
   * Regroupement de l'administration (08/12/2026, décision de Louis) : la page
   * range ses tuiles en cinq sections. Ce rangement ne change NI l'adresse NI
   * la condition : ⌘K et les tests lisent toujours la même liste plate.
   */
  section: SectionAdministration;
  /** Rangée dans « Réglages avancés », replié : un réglage d'installation ou de contrôle. */
  avancee?: true;
  /**
   * Fusionnée dans une autre tuile, dont elle devient un LIEN SECONDAIRE
   * (Habilitations sous Utilisateurs). Chacune garde sa condition : si la
   * tuile hôte n'est pas visible, celle-ci reprend sa place, seule.
   */
  dans?: string;
};

export type SectionAdministration = "equipe" | "commercial" | "finance" | "documents" | "technique";

/** Les cinq sections, dans l'ordre de la page. */
export const SECTIONS_ADMINISTRATION: readonly { cle: SectionAdministration; titre: string }[] = [
  { cle: "equipe", titre: "Équipe et accès" },
  { cle: "commercial", titre: "Commercial et pilotage" },
  { cle: "finance", titre: "Finance et variable" },
  { cle: "documents", titre: "Documents, qualité et RGPD" },
  { cle: "technique", titre: "Technique" },
];

/**
 * Les libellés d'une tuile qui en accueille d'autres : « Utilisateurs »
 * devient « Utilisateurs et habilitations » quand Habilitations y est rangée.
 */
const LIBELLES_FUSIONNES: Record<string, string> = {
  utilisateurs: "Utilisateurs et habilitations",
  qualite: "Qualité et ISO 9001",
  signalements: "Incidents",
};

/**
 * Synchronisations et À rapprocher ne servent qu'avec une connexion à Payfit
 * ou à Qonto (décision de Louis du 08/12/2026) : invisibles tant que les deux
 * sont éteintes, elles reviennent dès qu'une s'allume. Leurs pages restent à
 * leur adresse, et leurs services gardent leurs droits.
 */
const avecUneConnexionFinanciere = (puis: Condition): Condition => fonction(["CONNEXION_QONTO", "CONNEXION_PAYFIT"], puis);

export const TUILES_ADMINISTRATION: readonly Tuile[] = [
  {
    cle: "utilisateurs",
    section: "equipe",
    libelle: "Utilisateurs",
    description: "Inviter, désactiver, organiser un départ.",
    href: "/administration/utilisateurs",
    condition: permission("GERER_UTILISATEURS"),
    ouvreLAdministration: true,
  },
  {
    cle: "habilitations",
    section: "equipe",
    dans: "utilisateurs",
    libelle: "Habilitations",
    description: "Composer les jeux de permissions, sans livraison.",
    href: "/administration/habilitations",
    condition: permission("GERER_HABILITATIONS"),
    ouvreLAdministration: true,
  },
  {
    cle: "organigramme",
    section: "equipe",
    libelle: "Organigramme",
    description: "Agences, sociétés et rattachements : qui voit quelles affaires.",
    href: "/administration/organigramme",
    condition: permission("GERER_ORGANIGRAMME"),
    ouvreLAdministration: true,
  },
  {
    cle: "voir-comme",
    section: "equipe",
    libelle: "Voir comme",
    description: "Regarder le CRM avec les yeux d'un collaborateur, sans rien écrire.",
    href: "/administration/voir-comme",
    condition: permission("VOIR_COMME"),
    ouvreLAdministration: true,
  },
  {
    cle: "synchronisations",
    section: "finance",
    avancee: true,
    libelle: "Synchronisations",
    description: "Lire Payfit et Qonto, ou déposer un export.",
    href: "/pilotage/synchronisations",
    condition: avecUneConnexionFinanciere(finance("FINANCE_SYNCHRONISER")),
    ouvreLAdministration: true,
  },
  {
    cle: "rapprochement",
    section: "finance",
    avancee: true,
    libelle: "À rapprocher",
    description: "Rattacher CRA et factures à un client et à une mission.",
    href: "/pilotage/rapprochement",
    condition: avecUneConnexionFinanciere(finance("FINANCE_RAPPROCHER")),
    ouvreLAdministration: true,
  },
  {
    cle: "acces",
    section: "equipe",
    libelle: "Demandes d'accès",
    description: "Les comptes d'une autre société, demandés et accordés.",
    href: "/acces",
    condition: permission("ACCORDER_ACCES_COMPTES"),
    ouvreLAdministration: true,
  },
  {
    cle: "import",
    section: "commercial",
    libelle: "Import",
    description: "Contacts, candidats ou listes depuis un fichier.",
    href: "/import",
    condition: uneParmi("PROSPECTION_IMPORTER", "RECRUTEMENT_IMPORTER"),
    ouvreLAdministration: false,
  },
  {
    cle: "rgpd",
    section: "documents",
    libelle: "Conservation RGPD",
    description: "Les candidats et les contacts dont la durée de conservation arrive à échéance.",
    href: "/administration/rgpd",
    condition: permission("GERER_RGPD"),
    ouvreLAdministration: true,
  },
  {
    cle: "reglages",
    section: "commercial",
    libelle: "Réglages généraux",
    description: "Jour du point hebdo, pas de double appel, appels à Claude, calendrier des jours ouvrés et score des comptes.",
    href: "/administration/pilotage",
    condition: permission("REGLER_PILOTAGE"),
    ouvreLAdministration: true,
  },
  {
    cle: "variables",
    section: "finance",
    avancee: true,
    libelle: "Variables",
    description: "Les postes, le poste daté de chacun, les barèmes et leurs dates d'effet.",
    href: "/administration/variables",
    condition: permission("GERER_VARIABLES"),
    ouvreLAdministration: true,
  },
  {
    cle: "parametres-financiers",
    section: "finance",
    avancee: true,
    libelle: "Paramètres financiers",
    description: "Charges, structure, jours ouvrés et frais par jour : ce qui fait le coût journalier d'un salarié.",
    href: "/administration/parametres-financiers",
    condition: permission("GERER_PARAMETRES_FINANCIERS"),
    ouvreLAdministration: true,
  },
  {
    cle: "charges-mensuelles",
    section: "finance",
    libelle: "Charges",
    description: "Les postes de charges de chaque société, mois par mois : l'exploitation fait l'EBITDA, l'amortissement l'EBIT.",
    href: "/direction/charges",
    condition: finance("SAISIR_FINANCE"),
    ouvreLAdministration: true,
  },
  // Lot « Listes par BM » (décision de Louis du 16/12/2026) : les contacts
  // dans plusieurs listes actives, lus — jamais corrigés tout seuls.
  {
    cle: "chevauchements",
    section: "commercial",
    // Lue de temps en temps, pour solder les chevauchements d'avant la règle.
    avancee: true,
    libelle: "Chevauchements des listes",
    description: "Les contacts présents dans plusieurs listes actives, avec leurs BM. Lecture seule.",
    href: "/administration/chevauchements",
    condition: permission("REPARTIR_SES_COMPTES"),
    ouvreLAdministration: true,
  },
  {
    cle: "appels-equipe",
    section: "commercial",
    avancee: true,
    libelle: "Appels Flunter de l'équipe",
    description: "Relire les appels de toute l'équipe, et confirmer l'auteur de ceux que le CRM ne reconnaît pas.",
    href: "/administration/appels-equipe",
    condition: fonction("CONNEXION_FLUNTER", permission("REPARTIR_SES_COMPTES")),
    ouvreLAdministration: true,
  },
  {
    cle: "aide-appel",
    section: "commercial",
    avancee: true,
    libelle: "Aide à l'appel",
    description: "Les phrases d'accroche du mode appel, communes au groupe, remplies de faits du CRM.",
    href: "/administration/aide-appel",
    condition: permission("GERER_MODELES_ACCROCHE"),
    ouvreLAdministration: true,
  },
  // 19/12/2026 (audit des retours de Sophie) : les référents de région, pour
  // information. Même droit que l'aide à l'appel (les Founders), vérifié par
  // le service (`fixerReferentsRegion`).
  {
    cle: "territoires",
    section: "commercial",
    avancee: true,
    libelle: "Territoires",
    description: "Les départements réservés à un Business Manager (ses prospects sortent de la prospection froide des autres), et le référent de chaque région.",
    href: "/administration/territoires",
    condition: permission("GERER_MODELES_ACCROCHE"),
    ouvreLAdministration: true,
  },
  // Lot G (décision de Louis du 08/12/2026) : l'animation de chaque événement.
  {
    cle: "animations",
    section: "commercial",
    // Réglée une fois, puis rarement : dans « Réglages avancés ».
    avancee: true,
    libelle: "Animations",
    description: "L'image, le GIF ou la courte vidéo montrés à un R+, à un D+ et à l'ouverture d'un compte.",
    href: "/administration/animations",
    condition: permission("GERER_ANIMATIONS"),
    ouvreLAdministration: true,
  },
  // 09/12/2026 (décision de Louis) : les outils de sourcing, sans livraison.
  {
    cle: "sources-candidat",
    section: "commercial",
    avancee: true,
    libelle: "Sources des candidats",
    description: "Les outils d'où viennent les candidats (LinkedIn, Malt, Indeed…) : ajouter, renommer, archiver.",
    href: "/administration/sources-candidat",
    condition: permission("GERER_SOURCING"),
    ouvreLAdministration: true,
  },
  // 23/12/2026 (décision de Louis) : les réponses négatives des candidats en no go.
  {
    cle: "modeles-mails",
    section: "commercial",
    avancee: true,
    libelle: "Modèles de mail no go",
    description: "Les réponses négatives pré-enregistrées ({prénom}, {poste}, {entreprise}) que la fiche d'un candidat en no go ouvre dans la messagerie.",
    href: "/administration/modeles-mails",
    condition: permission("GERER_MODELES_MAILS"),
    ouvreLAdministration: true,
  },
  // 09/12/2026 (indicateurs qualité) : d'où viennent les besoins.
  {
    cle: "origines-besoin",
    section: "commercial",
    avancee: true,
    libelle: "Origines des besoins",
    description: "D'où viennent les besoins (plateforme, appel d'offres, réseau…) et les plateformes de référencement : ajouter, renommer, archiver.",
    href: "/administration/origines-besoin",
    condition: permission("GERER_ORIGINES_BESOIN"),
    ouvreLAdministration: true,
  },
  // 09/12/2026 : cibles, fréquences et pilotes du tableau MGT-TAB-001.
  {
    cle: "indicateurs-qualite",
    section: "documents",
    avancee: true,
    libelle: "Indicateurs qualité",
    description: "Cibles, fréquences, pilotes et commentaires des 41 indicateurs MGT-TAB-001, et délais de saisie.",
    href: "/administration/indicateurs-qualite",
    condition: permission("QUALITE_PILOTER"),
    ouvreLAdministration: true,
  },
  {
    cle: "modeles-documents",
    section: "documents",
    libelle: "Modèles de documents",
    description: "PTF, ordre de mission, suivi de mission et dossier de compétences : les modèles Word de chaque société, versionnés.",
    href: "/administration/modeles-documents",
    condition: permission("GERER_MODELES_DOCUMENTS"),
    ouvreLAdministration: true,
  },
  // Lot 11a : processus, types et règle de rangement (ISO 9001, 7.5).
  {
    cle: "plan-classement",
    section: "documents",
    avancee: true,
    libelle: "Plan de classement",
    description: "Processus, types de document, durées de conservation et règle de rangement SharePoint.",
    href: "/administration/plan-classement",
    condition: permission("GERER_MODELES_DOCUMENTS"),
    ouvreLAdministration: true,
  },
  {
    cle: "validation-variable",
    section: "finance",
    libelle: "Variable à valider",
    description: "Les montants dus du mois, à figer pour la paie, et le fichier pour la paie.",
    href: "/administration/variables/validation",
    condition: permission("VALIDER_VARIABLES"),
    ouvreLAdministration: true,
  },
  {
    cle: "sharepoint",
    section: "documents",
    avancee: true,
    libelle: "Documents vers SharePoint",
    description: "Le geste de la mise en service : envoyer les documents.",
    href: "/administration/documents-sharepoint",
    condition: permission("ENVOYER_DOCUMENTS_SHAREPOINT"),
    ouvreLAdministration: true,
  },
  {
    cle: "ia",
    section: "technique",
    avancee: true,
    libelle: "Appels à l'IA",
    description: "La preuve de ce qui est sorti du CRM vers un service d'IA.",
    href: "/administration/ia",
    // 08/12/2026 : la condition de `listerAppelsIa` (gérer les utilisateurs).
    // Proposée à tous, la tuile menait un Founder à « introuvable » — trouvé
    // par le contrôle 46. Qui ouvre la page ne change pas : le service décide.
    condition: permission("GERER_UTILISATEURS"),
    ouvreLAdministration: false,
  },
  {
    cle: "erreurs",
    section: "technique",
    dans: "signalements",
    libelle: "Erreurs du serveur",
    description: "Retrouver l'incident dont un collaborateur transmet l'identifiant.",
    href: "/administration/erreurs",
    condition: permission("CONSULTER_ERREURS"),
    ouvreLAdministration: true,
  },
  {
    cle: "traces",
    section: "technique",
    avancee: true,
    libelle: "Traces d'accès",
    description: "Qui a exporté, lu par l'API, téléchargé ou consulté des données sensibles.",
    href: "/administration/traces",
    // Les traces sont des lignes du journal : réservées comme lui (lot 13).
    condition: {
      type: "toutes",
      conditions: [
        permission("CONSULTER_TRACES_ACCES"),
        permission("VOIR_JOURNAL"),
      ],
    },
    ouvreLAdministration: true,
  },
  // Lot 3b : ce que l'équipe signale, ce qu'on lui annonce, et la preuve
  // que la mise en ligne tient ses promesses.
  {
    cle: "signalements",
    section: "technique",
    libelle: "Problèmes signalés",
    description: "Ce que l'équipe a signalé : qui, sur quelle page, avec quelle version.",
    href: "/administration/signalements",
    condition: permission("CONSULTER_SIGNALEMENTS"),
    ouvreLAdministration: true,
  },
  {
    cle: "nouveautes",
    section: "technique",
    libelle: "Nouveautés",
    description: "Les trois lignes que chacun lit après une mise à jour.",
    href: "/administration/nouveautes",
    condition: permission("PUBLIER_NOUVEAUTES"),
    ouvreLAdministration: true,
  },
  // Lot « Qualité ISO 9001 » : les rythmes du suivi et des enquêtes.
  {
    cle: "qualite",
    section: "documents",
    libelle: "Qualité",
    description: "Rythme des points de suivi et des enquêtes de satisfaction.",
    href: "/administration/qualite",
    condition: permission("QUALITE_PILOTER"),
    ouvreLAdministration: true,
  },
  // Q5 : le dossier ISO 9001 et la revue de direction.
  {
    cle: "dossier-iso",
    section: "documents",
    dans: "qualite",
    libelle: "Dossier ISO 9001",
    description: "Les preuves de la période, exigence par exigence ; export et revue de direction.",
    href: "/administration/dossier-iso",
    condition: permission("QUALITE_PILOTER"),
    ouvreLAdministration: true,
  },
  // Q3b : délais de l'entretien de parcours et modèle de bilan.
  {
    cle: "rh",
    section: "documents",
    avancee: true,
    libelle: "Bilans et entretiens",
    description: "Délais de l'entretien de parcours professionnel et modèle du bilan annuel.",
    href: "/administration/rh",
    condition: permission("RH_ENTRETIENS"),
    ouvreLAdministration: true,
  },
  {
    cle: "mise-en-ligne",
    section: "technique",
    avancee: true,
    libelle: "Contrôles de mise en ligne",
    description: "Connexion Microsoft, double authentification, base, documents, supervision : l'état réel.",
    href: "/administration/mise-en-ligne",
    condition: permission("CONSULTER_ERREURS"),
    ouvreLAdministration: true,
  },
  {
    cle: "api",
    section: "technique",
    avancee: true,
    libelle: "API",
    description: "Ce qu'un script ou un assistant IA peut appeler, et avec quels droits.",
    href: "/documentation-api",
    condition: TOUJOURS,
    ouvreLAdministration: false,
  },
];

/**
 * L'administration s'ouvre si une tuile au moins le justifie, ou pour qui lit
 * le journal complet (aucune page de journal n'existe : ce droit ouvrait déjà
 * la section avant le lot 10h, il continue de l'ouvrir).
 */
export function administrationVisible(situation: Situation): boolean {
  return (
    situation.permissions.has("JOURNAL_COMPLET") ||
    TUILES_ADMINISTRATION.some((tuile) => tuile.ouvreLAdministration && satisfait(tuile.condition, situation))
  );
}

export function tuilesVisibles(situation: Situation): Tuile[] {
  if (!administrationVisible(situation)) return [];
  return TUILES_ADMINISTRATION.filter((tuile) => satisfait(tuile.condition, situation));
}

/** Une tuile telle que la page l'affiche : son libellé, et les tuiles fusionnées en liens secondaires. */
export type TuileAffichee = Tuile & { titre: string; rattachees: Tuile[] };
export type SectionAffichee = { cle: SectionAdministration; titre: string; tuiles: TuileAffichee[] };

/**
 * La page d'administration, rangée : les sections visibles d'abord, puis
 * « Réglages avancés », replié, rangé par les mêmes sections. Chaque tuile
 * visible y figure UNE fois — seule ou en lien secondaire de son hôte —, et
 * aucune n'y apparaît qui ne soit dans `tuilesVisibles` : on range, on ne
 * filtre pas une seconde fois.
 */
export function organiserAdministration(situation: Situation): { sections: SectionAffichee[]; avancees: SectionAffichee[] } {
  const visibles = tuilesVisibles(situation);
  const cles = new Set(visibles.map((tuile) => tuile.cle));
  const hotes = visibles.filter((tuile) => !(tuile.dans && cles.has(tuile.dans)));
  const affichee = (tuile: Tuile): TuileAffichee => {
    const rattachees = visibles.filter((autre) => autre.dans === tuile.cle);
    return { ...tuile, titre: rattachees.length > 0 ? (LIBELLES_FUSIONNES[tuile.cle] ?? tuile.libelle) : tuile.libelle, rattachees };
  };
  const ranger = (avancee: boolean): SectionAffichee[] =>
    SECTIONS_ADMINISTRATION.map((section) => ({
      ...section,
      tuiles: hotes.filter((tuile) => tuile.section === section.cle && (tuile.avancee === true) === avancee).map(affichee),
    })).filter((section) => section.tuiles.length > 0);
  return { sections: ranger(false), avancees: ranger(true) };
}

// -----------------------------------------------------------------------------
//  « Aller à… » : les pages sans entrée de menu, trouvées par ⌘K
// -----------------------------------------------------------------------------

/**
 * Les pages sorties du menu (lot S1) : ⌘K les propose EN TÊTE
 * (`services/recherche.ts`), puisqu'il est devenu leur porte.
 */
export const HORS_MENU_COURT: readonly string[] = ["/pilotage/explorateur"];

export type Raccourci = { libelle: string; motsCles: string; href: string; condition: Condition };

export const ALLER_A: readonly Raccourci[] = [
  { libelle: "Mon point hebdo", motsCles: "point hebdo semaine bilan", href: "/pilotage/point-hebdo", condition: TOUJOURS },
  { libelle: "Nouveau candidat (sourcing éclair)", motsCles: "nouveau candidat creer sourcing eclair cv linkedin", href: "/candidats/sourcing", condition: permission("RECRUTEMENT_VOIR") },
  // 24/12/2026 : créer un besoin passe par le choix Prestation / Recrutement.
  {
    libelle: "Créer un besoin (prestation ou recrutement)",
    motsCles: "nouveau besoin creer prestation recrutement chasse de tete mission client",
    href: "/besoins/creer",
    condition: TOUJOURS,
  },
  { libelle: "À faire", motsCles: "taches a faire relances", href: "/taches", condition: TOUJOURS },
  // 08/12/2026 : l'Explorateur n'est plus au menu (décision de Louis) ; ⌘K
  // le propose en tête (`HORS_MENU_COURT`), et la Finance y mène.
  { libelle: "Explorateur", motsCles: "explorateur finance ca marge analyse", href: "/pilotage/explorateur", condition: finance("FINANCE_EXPLORER") },
  { libelle: "Listes de prospection", motsCles: "listes campagne", href: "/listes", condition: TOUJOURS },
  { libelle: "Contacts", motsCles: "contacts interlocuteurs", href: "/comptes?onglet=contacts", condition: permission("PROSPECTION_VOIR") },
  { libelle: "Comptes ouverts récemment", motsCles: "ouvertures nouveaux clients d+", href: "/comptes?filtre=ouverts", condition: TOUJOURS },
  { libelle: "Mes RT", motsCles: "rt positionnements", href: "/besoins?affichage=mes-rt", condition: TOUJOURS },
  { libelle: "Suivi des candidats", motsCles: "suivi candidats tableau entretiens issue recrutement", href: "/candidats/suivi", condition: permission("RECRUTEMENT_VOIR") },
  { libelle: "Prendre les références", motsCles: "references candidats appel prise de reference", href: "/candidats/references", condition: permission("RECRUTEMENT_VOIR") },
  { libelle: "Pipeline du recrutement", motsCles: "pipeline colonnes candidats", href: "/candidats?affichage=colonnes", condition: TOUJOURS },
  { libelle: "Demandes d'accès", motsCles: "acces comptes autre societe", href: "/acces", condition: TOUJOURS },
  { libelle: "Import", motsCles: "import fichier excel csv", href: "/import", condition: TOUJOURS },
  { libelle: "Mes connexions", motsCles: "connexions microsoft outlook", href: "/utilisateur/connexions", condition: TOUJOURS },
  { libelle: "Mon profil", motsCles: "profil reglages taille texte", href: "/mon-profil", condition: TOUJOURS },
  { libelle: "Signaler un problème", motsCles: "signaler probleme bug support aide", href: "/signaler", condition: TOUJOURS },
  // Lot « Qualité ISO 9001 » : le registre, ouvert depuis ⌘K et les fiches
  // (aucune entrée de menu, règle 34). L'onglet « Qualité » du tableau de
  // bord y mènera aussi.
  {
    libelle: "Registre des réclamations",
    motsCles: "qualite iso 9001 reclamation non conformite action corrective",
    href: "/qualite/reclamations",
    condition: permission("QUALITE_PILOTER"),
  },
  // Lot 15 : chacun SIGNALE une réclamation sans voir le registre.
  {
    libelle: "Signaler une réclamation",
    motsCles: "qualite reclamation signaler non conformite client consultant",
    href: "/qualite/reclamations/nouvelle",
    condition: permission("QUALITE_DECLARER"),
  },
  // Lot 11a : les modèles en vigueur et la recherche des documents, lus par
  // tous (ISO 9001, 7.5) — aucune entrée de menu (règle 34).
  {
    libelle: "Bibliothèque documentaire",
    motsCles: "bibliotheque documents modeles iso 9001 procedure formulaire classement ptf contrat",
    href: "/bibliotheque",
    condition: TOUJOURS,
  },
  // 09/12/2026 : le tableau MGT-TAB-001, lu par les Founders (aucune entrée de menu).
  {
    libelle: "Indicateurs qualité",
    motsCles: "indicateurs qualite iso 9001 mgt-tab-001 tableau de bord cible conforme",
    href: "/qualite/indicateurs",
    condition: { type: "une-parmi", permissions: ["QUALITE_PILOTER", "VOIR_INDICATEURS_QUALITE"] },
  },
  {
    libelle: "Registres qualité",
    motsCles: "registre qualite enquete reunion pilotage revue direction audit interne risques",
    href: "/qualite/registres",
    condition: { type: "une-parmi", permissions: ["QUALITE_PILOTER", "VOIR_INDICATEURS_QUALITE"] },
  },
  // Q3b : son propre dossier, et ceux de son équipe.
  {
    libelle: "Bilans et entretiens",
    motsCles: "bilan annuel entretien professionnel parcours formation rh competences",
    href: "/rh",
    condition: TOUJOURS,
  },
];

/**
 * Tout ce qu'une personne peut ouvrir par son nom : menu, onglets, tuiles et
 * raccourcis. La recherche ⌘K y cherche ; le test « aucune page perdue »
 * s'en sert pour dire ce qui est accessible.
 */
export function destinationsVisibles(situation: Situation): { libelle: string; motsCles: string; href: string }[] {
  // Un outil n'a pas d'adresse : ⌘K le propose déjà par la bulle.
  const menu = MENU.flatMap((section) => section.entrees as readonly EntreeMenu[])
    .filter(estLienDeMenu)
    .filter((entree) => satisfait(entree.condition, situation))
    .map((entree) => ({ libelle: entree.libelle, motsCles: "", href: entree.href }));
  const onglets = ONGLETS_TABLEAU_DE_BORD.filter((onglet) => satisfait(onglet.condition, situation)).map((onglet) => ({
    libelle: `Tableau de bord · ${onglet.libelle}`,
    motsCles: "tableau de bord",
    href: adresseOnglet(onglet.valeur),
  }));
  const tuiles = tuilesVisibles(situation).map((tuile) => ({ libelle: tuile.libelle, motsCles: "administration", href: tuile.href }));
  const administration = administrationVisible(situation)
    ? [{ libelle: ENTREE_ADMINISTRATION.libelle, motsCles: "", href: ENTREE_ADMINISTRATION.href }]
    : [];
  const raccourcis = ALLER_A.filter((raccourci) => satisfait(raccourci.condition, situation));
  return [...menu, ...onglets, ...administration, ...tuiles, ...raccourcis];
}

// -----------------------------------------------------------------------------
//  Les anciennes adresses
// -----------------------------------------------------------------------------

/**
 * Lues par `next.config.ts`. TEMPORAIRES (307) et non permanentes : un
 * navigateur garde une 308 en cache pour toujours, et ces adresses pourraient
 * encore servir à autre chose. Les paramètres de l'adresse d'origine sont
 * transmis (`?portee=groupe` suit `/pilotage`).
 */
export const REDIRECTIONS = [
  { source: "/ma-journee", destination: "/tableau-de-bord?onglet=journee" },
  { source: "/pilotage/tableau-de-bord", destination: "/tableau-de-bord?onglet=activite" },
  { source: "/pilotage", destination: "/tableau-de-bord?onglet=activite" },
  { source: "/recrutement", destination: "/tableau-de-bord?onglet=activite" },
  { source: "/pilotage/finance", destination: "/tableau-de-bord?onglet=finance" },
  { source: "/contacts", destination: "/comptes?onglet=contacts" },
  { source: "/comptes/ouvertures", destination: "/comptes?filtre=ouverts" },
  { source: "/candidats/pipeline", destination: "/candidats?affichage=colonnes" },
  { source: "/positionnements", destination: "/besoins?affichage=mes-rt" },
  // Lot « Charges détaillées » : les charges quittent l'administration pour Finance › Charges.
  { source: "/administration/charges-mensuelles", destination: "/direction/charges" },
  // Lot C : les charges détaillées suivent l'écran Direction.
  { source: "/finance/charges", destination: "/direction/charges" },
  // Lot 0 (08/12/2026) : la page « Base de prospection » est supprimée ; ses
  // critères passent tels quels au Mode appel (règle 58).
  { source: "/prospection", destination: "/prospection/appel" },
  // 23/12/2026 : les conversions d'objectifs (lot 10a, lot 16) quittent les
  // Réglages généraux ; un ancien lien y ramène.
  { source: "/administration/pilotage/conversion-objectifs", destination: "/administration/pilotage" },
  { source: "/administration/pilotage/arrondi-objectifs", destination: "/administration/pilotage" },
  // Lot 0 bis (08/12/2026) : l'analyse de réunion par Claude est supprimée
  // (un outil externe enregistre les réunions). L'ancienne adresse ramène à
  // l'accueil.
  { source: "/reunions", destination: "/" },
  // 09/12/2026 : créer un candidat passe par le sourcing éclair, qui dit
  // d'abord s'il existe déjà. Le formulaire seul n'est plus accessible
  // directement ; il reste celui de la MODIFICATION d'une fiche.
  { source: "/candidats/nouveau", destination: "/candidats/sourcing" },
] as const;

// -----------------------------------------------------------------------------
//  Chaque page, et par où on y arrive
// -----------------------------------------------------------------------------

/**
 * Un point d'accès. `lien` nomme le fichier où le lien est écrit : le test
 * vérifie qu'il y est vraiment, sans quoi la déclaration serait une promesse.
 */
export type PointAcces =
  | { type: "menu"; cle: CleMenu }
  | { type: "onglet" }
  | { type: "tuile"; cle: string }
  | { type: "aller-a" }
  | { type: "bulle" }
  | { type: "lien"; depuis: string }
  /** Une route technique : API, fichier, retour d'authentification. */
  | { type: "technique"; raison: string };

const menu = (cle: CleMenu): PointAcces => ({ type: "menu", cle });
const tuile = (cle: string): PointAcces => ({ type: "tuile", cle });
const lien = (depuis: string): PointAcces => ({ type: "lien", depuis });
const ALLER: PointAcces = { type: "aller-a" };
const BULLE: PointAcces = { type: "bulle" };
const technique = (raison: string): PointAcces => ({ type: "technique", raison });

/** Clé = le chemin tel que le disque l'écrit (`/comptes/[id]`). */
export const ROUTES: Record<string, readonly PointAcces[]> = {
  "/": [technique("L'accueil : redirige vers l'onglet du tableau de bord choisi dans Mon profil.")],
  "/connexion": [technique("L'écran de qui n'est pas connecté, et la sortie du menu Mon profil.")],

  // --- Tableau de bord et pilotage ---
  "/tableau-de-bord": [menu("tableau-de-bord"), { type: "onglet" }],
  "/pilotage/objectifs": [menu("objectifs"), lien("src/app/tableau-de-bord/onglets/activite.tsx")],
  "/pilotage/point-hebdo": [
    // 21/12/2026 : l'onglet « Mon point hebdo » de la page Objectifs.
    lien("src/app/pilotage/objectifs/page.tsx"),
    lien("src/app/tableau-de-bord/grille-activite.tsx"),
    lien("src/components/journee/ma-journee.tsx"),
    BULLE,
    ALLER,
  ],
  "/tableau-de-bord/variable/regles": [lien("src/app/administration/variables/page.tsx"), lien("src/app/tableau-de-bord/onglets/variable.tsx")],
  "/challenges": [menu("challenges")],
  "/challenges/[id]": [lien("src/app/challenges/page.tsx"), lien("src/components/challenges/bandeau-challenge.tsx"), BULLE],
  "/challenges/nouveau": [lien("src/app/challenges/page.tsx"), lien("src/app/challenges/[id]/page.tsx")],
  // 18/12/2026 : « Modifier » un challenge en cours, depuis son classement.
  "/challenges/[id]/modifier": [lien("src/app/challenges/[id]/page.tsx")],

  // --- Prospection ---
  "/prospection/appel": [menu("mode-appel"), BULLE],
  "/listes": [
    // « Plus de filtres » du mode appel (09/12/2026).
    lien("src/app/prospection/filtres.tsx"),
    lien("src/app/comptes/liste-contacts.tsx"),
    ALLER,
  ],
  "/listes/nouveau": [
    lien("src/app/listes/page.tsx"),
    // « Plus de filtres » du mode appel (09/12/2026).
    lien("src/app/prospection/filtres.tsx"),
    lien("src/app/comptes/liste-contacts.tsx"),
  ],
  // Lot « Listes par BM » (16/12/2026) : Founders seulement, depuis les deux écrans de prospection.
  // 16/12/2026 : qui porte quels comptes, et la réattribution en masse (Founders).
  "/comptes/porteurs": [lien("src/app/comptes/page.tsx"), lien("src/app/listes/repartir/page.tsx")],
  "/listes/repartir": [lien("src/app/comptes/liste-contacts.tsx"), lien("src/app/prospection/appel/page.tsx")],
  "/listes/[id]": [lien("src/app/listes/page.tsx"), lien("src/app/listes/formulaire-liste.tsx")],
  "/listes/[id]/modifier": [lien("src/app/listes/[id]/page.tsx")],
  "/besoins": [menu("besoins")],
  // 24/12/2026 : UN point d'entrée pour créer un besoin — Besoins & RT (les deux
  // onglets), la bulle, ⌘K, la fiche compte et la fiche candidat y mènent tous
  // par `ADRESSE_DU_CHOIX` (`src/lib/choix-type-besoin.ts`). Les deux
  // formulaires ne s'ouvrent que depuis ses cartes, avec leur type.
  "/besoins/creer": [lien("src/lib/choix-type-besoin.ts"), ALLER],
  "/besoins/nouveau": [lien("src/lib/choix-type-besoin.ts")],
  "/besoins/[id]": [lien("src/app/besoins/tableau-besoins.tsx"), lien("src/app/besoins/mes-rt.tsx")],
  "/besoins/[id]/modifier": [lien("src/app/besoins/[id]/page.tsx")],
  // 23/12/2026 : le recrutement chez un client ; sa création passe par le choix (24/12/2026).
  "/besoins/recrutements/nouveau": [lien("src/lib/choix-type-besoin.ts")],
  "/besoins/recrutements/[id]": [lien("src/app/besoins/onglet-recrutement.tsx"), lien("src/app/comptes/[id]/page.tsx")],
  "/comptes": [menu("comptes")],
  "/comptes/nouveau": [lien("src/app/comptes/page.tsx"), BULLE],
  "/comptes/[id]": [lien("src/app/comptes/page.tsx"), BULLE],
  "/comptes/[id]/modifier": [lien("src/app/comptes/[id]/page.tsx")],
  "/comptes/[id]/preparation": [lien("src/app/comptes/[id]/page.tsx")],
  "/contacts/nouveau": [lien("src/app/comptes/liste-contacts.tsx"), BULLE],
  "/contacts/[id]": [lien("src/app/comptes/liste-contacts.tsx"), lien("src/app/comptes/[id]/page.tsx")],
  "/contacts/[id]/modifier": [lien("src/app/contacts/[id]/page.tsx")],
  "/acces": [lien("src/components/activite/raccourcis-fiche.tsx"), lien("src/components/journee/ma-journee.tsx"), tuile("acces"), ALLER],
  "/taches": [lien("src/components/journee/ma-journee.tsx"), ALLER],
  // Lot S1 (décision de Louis) : masquée de ⌘K, de la bulle et des fiches —
  // Microsoft Graph ne l'ouvre pas en production. Elle ne s'ouvre plus que
  // par son adresse ; la retirer ou la rouvrir est une décision de Louis.
  // 18/12/2026 : son service est derrière le coupe-circuit `AGENDA_OUTLOOK`
  // (éteint en ligne) ; les rendez-vous de l'agenda arrivent d'abord dans
  // Ma journée, à confirmer.
  "/echanges": [technique("masquée depuis le lot S1 : Graph ne l'ouvre pas en ligne")],
  "/import": [tuile("import"), lien("src/app/comptes/liste-contacts.tsx"), lien("src/app/candidats/page.tsx"), ALLER],
  "/import/[id]": [lien("src/app/import/page.tsx")],
  // 18/12/2026 : l'import de CV en masse, ouvert depuis la page d'import.
  "/import/cv": [lien("src/app/import/page.tsx")],

  // --- Recrutement ---
  "/candidats": [menu("candidats")],
  // 09/12/2026 : LA porte de création d'un candidat (décision de Louis).
  "/candidats/sourcing": [
    lien("src/app/candidats/page.tsx"),
    lien("src/app/besoins/[id]/candidats-positionnes.tsx"),
    // Plus depuis le tableau de bord (décision de Louis du 09/12/2026).
    BULLE,
    ALLER,
  ],
  "/candidats/[id]": [lien("src/app/candidats/page.tsx")],
  // 19/12/2026 (retours de Sophie) : depuis le bloc Recrutement du tableau de
  // bord, la page Candidats et ⌘K — aucune entrée de menu (règle 34).
  "/candidats/suivi": [lien("src/app/candidats/page.tsx"), ALLER],
  // 21/12/2026 : la séance de prise de références, depuis Ma journée et ⌘K —
  // aucune entrée de menu (règle 34).
  "/candidats/references": [lien("src/components/journee/ma-journee.tsx"), ALLER],
  "/candidats/[id]/modifier": [lien("src/app/candidats/[id]/page.tsx")],
  "/candidats/[id]/dossier-competences": [
    lien("src/components/dossier/bouton-dossier-competences.tsx"),
    lien("src/app/besoins/[id]/candidats-positionnes.tsx"),
  ],

  // --- Management ---
  "/missions": [menu("missions")],
  "/missions/[id]": [lien("src/app/missions/page.tsx")],
  // 19/12/2026 : le placement éclair, depuis la fiche candidat (« Mettre en
  // mission ») et la fiche besoin (« Placer un candidat directement »).
  "/missions/placement": [lien("src/app/candidats/[id]/page.tsx"), lien("src/app/besoins/[id]/page.tsx")],
  "/consultants": [menu("consultants"), lien("src/app/missions/page.tsx")],
  "/consultants/[id]": [lien("src/app/consultants/page.tsx")],

  // --- Finance ---
  "/pilotage/explorateur": [lien("src/app/direction/page.tsx"), ALLER],
  "/pilotage/synchronisations": [tuile("synchronisations")],
  "/pilotage/rapprochement": [tuile("rapprochement")],

  // --- Administration ---
  "/administration": [menu("administration")],
  "/administration/utilisateurs": [tuile("utilisateurs")],
  "/administration/utilisateurs/nouveau": [lien("src/app/administration/utilisateurs/page.tsx")],
  "/administration/utilisateurs/[id]/depart": [lien("src/app/administration/utilisateurs/ligne-utilisateur.tsx")],
  "/administration/habilitations": [tuile("habilitations")],
  "/administration/organigramme": [tuile("organigramme")],
  "/administration/rgpd": [tuile("rgpd")],
  "/administration/voir-comme": [tuile("voir-comme")],
  "/administration/documents-sharepoint": [tuile("sharepoint")],
  "/administration/pilotage": [tuile("reglages")],
  "/administration/variables": [tuile("variables")],
  "/administration/variables/bareme/[posteId]": [lien("src/app/administration/variables/page.tsx")],
  "/administration/variables/validation": [tuile("validation-variable")],
  "/administration/parametres-financiers": [tuile("parametres-financiers")],
  "/finance": [menu("finance")],
  "/direction": [menu("direction")],
  "/direction/charges": [lien("src/app/direction/page.tsx"), tuile("charges-mensuelles")],
  "/administration/aide-appel": [tuile("aide-appel")],
  "/administration/territoires": [tuile("territoires")],
  "/administration/chevauchements": [tuile("chevauchements")],
  "/administration/appels-equipe": [tuile("appels-equipe")],
  "/administration/modeles-documents": [tuile("modeles-documents")],
  "/administration/animations": [tuile("animations")],
  "/administration/sources-candidat": [tuile("sources-candidat")],
  "/administration/modeles-mails": [tuile("modeles-mails")],
  "/administration/origines-besoin": [tuile("origines-besoin")],
  "/administration/indicateurs-qualite": [tuile("indicateurs-qualite")],
  "/qualite/indicateurs": [ALLER, lien("src/app/tableau-de-bord/onglets/qualite.tsx")],
  "/qualite/registres": [ALLER, lien("src/app/qualite/indicateurs/page.tsx")],
  "/animations/[id]": [technique("Le média d'une animation, lu par l'annonce d'un R+, d'un D+ ou d'une ouverture.")],
  "/animations/son/[id]": [technique("Le son d'une célébration (lot K), joué chez qui l'a allumé dans Mon profil.")],
  "/administration/plan-classement": [tuile("plan-classement")],
  "/bibliotheque": [ALLER, lien("src/app/tableau-de-bord/onglets/qualite.tsx")],
  "/bibliotheque/fichier/[id]": [technique("Téléchargement d'un modèle de la bibliothèque, depuis sa page.")],
  "/administration/modeles-documents/version/[id]": [technique("Téléchargement d'une version de modèle, depuis sa page.")],
  "/administration/ia": [tuile("ia")],
  "/administration/erreurs": [tuile("erreurs")],
  "/administration/traces": [tuile("traces")],
  "/administration/traces/export": [technique("Export CSV des traces d'accès, ouvert depuis l'écran.")],
  "/administration/signalements": [tuile("signalements")],
  "/administration/nouveautes": [tuile("nouveautes")],
  "/administration/mise-en-ligne": [tuile("mise-en-ligne")],
  "/documentation-api": [tuile("api")],

  // --- Soi ---
  "/mon-profil": [lien("src/components/layout/menu-profil.tsx"), ALLER],
  "/utilisateur/connexions": [lien("src/components/layout/menu-profil.tsx"), ALLER],
  "/signaler": [lien("src/components/layout/menu-profil.tsx"), BULLE, ALLER],

  // --- Qualité ISO 9001 ---
  "/qualite/reclamations": [ALLER, lien("src/app/qualite/reclamations/nouvelle/page.tsx")],
  "/qualite/reclamations/nouvelle": [
    lien("src/app/qualite/reclamations/page.tsx"),
    lien("src/app/missions/[id]/page.tsx"),
    lien("src/app/comptes/[id]/page.tsx"),
    lien("src/app/consultants/[id]/page.tsx"),
  ],
  "/administration/qualite": [tuile("qualite")],
  "/administration/rh": [tuile("rh")],
  "/administration/dossier-iso": [tuile("dossier-iso"), lien("src/app/administration/dossier-iso/revue/page.tsx")],
  "/administration/dossier-iso/revue": [lien("src/app/administration/dossier-iso/page.tsx")],
  "/administration/dossier-iso/export": [technique("Téléchargement du dossier ISO 9001 (Excel, CSV), depuis sa page.")],
  "/export-personne": [technique("Téléchargement de l'archive « Exporter ses données » (droit d'accès RGPD), depuis la fiche d'un candidat, d'un consultant, d'un contact ou d'un collaborateur.")],
  "/rh": [ALLER, lien("src/app/rh/[genre]/[id]/page.tsx")],
  "/rh/[genre]/[id]": [lien("src/lib/entretiens-parcours.ts")],
  "/qualite/reclamations/[id]": [
    lien("src/components/qualite/liste-reclamations.tsx"),
    lien("src/components/journee/ma-journee.tsx"),
  ],

  // --- Routes techniques ---
  "/api/activite": [technique("Flux SSE du tableau de bord (règle 30).")],
  "/api/annonces": [technique("Flux SSE des ouvertures de compte (règle 30).")],
  "/api/erreurs-navigateur": [technique("Signalement d'une erreur née dans le navigateur, par l'écran d'erreur.")],
  "/api/mcp": [technique("Serveur MCP (lot 6).")],
  "/api/v1/[...chemin]": [technique("API HTTP (lot 6).")],
  "/api/v1/openapi.json": [technique("Description OpenAPI, lue par la documentation de l'API.")],
  "/documents/[id]": [technique("Téléchargement d'un document depuis une fiche.")],
  "/sante": [technique("Sonde de santé de l'hébergement.")],
  "/pilotage/explorateur/export": [technique("Export Excel, ouvert depuis l'explorateur (EXPORTER_DONNEES, lot 12).")],
  "/exports/[quoi]": [technique("Export Excel d'une liste (prospection, comptes, contacts), ouvert depuis la liste (EXPORTER_DONNEES, lot 12).")],
  "/administration/variables/validation/export": [technique("Fichier de paie CSV d'un mois validé, ouvert depuis « Variable à valider ».")],
  "/utilisateur/connexions/demarrer": [technique("Départ de la connexion Microsoft.")],
  "/utilisateur/connexions/retour": [technique("Retour de la connexion Microsoft.")],
};
