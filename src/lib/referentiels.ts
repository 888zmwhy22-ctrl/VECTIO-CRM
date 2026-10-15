/**
 * =============================================================================
 *  VECTIO CRM — Référentiels métier
 * =============================================================================
 *
 *  POURQUOI CE FICHIER EXISTE
 *  --------------------------
 *  La base SQLite ne sait pas gérer les `enum`. Plutôt que de perdre la
 *  sécurité qu'ils apportent, on centralise ici toutes les listes de valeurs
 *  autorisées. Ce fichier est LA source de vérité :
 *    - la base stocke une simple chaîne de caractères ;
 *    - TypeScript garantit à la compilation qu'on n'écrit jamais une valeur
 *      inconnue (grâce aux types dérivés `as const`) ;
 *    - Zod re-vérifie à l'exécution ce qui vient des formulaires et des
 *      fichiers Excel (données non fiables par nature).
 *
 *  Ajouter un statut = ajouter une ligne ici, et c'est tout : les filtres, les
 *  badges de couleur et les menus déroulants de l'application se mettent à jour
 *  automatiquement.
 * =============================================================================
 */

/** Forme commune à toutes les entrées de référentiel. */
export type EntreeReferentiel<T extends string> = {
  /** Valeur technique stockée en base. Ne jamais la modifier après mise en production. */
  readonly valeur: T;
  /** Libellé affiché à l'écran, en français. */
  readonly libelle: string;
  /** Jeton de couleur utilisé par le composant <Badge>. */
  readonly ton: TonBadge;
  /** Explication affichée en infobulle, pour lever les ambiguïtés entre commerciaux. */
  readonly aide?: string;
};

/**
 * Palette sémantique des badges. On ne met JAMAIS de couleur brute
 * (`#1E5EFF`) dans un référentiel : on nomme l'intention, et le composant
 * Badge décide du rendu. Changer la charte ne touche alors qu'un seul fichier.
 */
export type TonBadge =
  | "neutre"
  | "info"
  | "accent"
  | "succes"
  | "attention"
  | "danger"
  | "premium";

// -----------------------------------------------------------------------------
//  Rôles utilisateurs
// -----------------------------------------------------------------------------

export const ROLES = [
  {
    valeur: "ADMIN",
    libelle: "Administrateur",
    ton: "premium",
    aide: "Accès complet, y compris la configuration et les utilisateurs.",
  },
  {
    valeur: "MANAGER",
    libelle: "Manager",
    ton: "accent",
    aide: "Voit l'ensemble du portefeuille de son équipe.",
  },
  {
    valeur: "COMMERCIAL",
    libelle: "Commercial",
    ton: "info",
    aide: "Gère son propre portefeuille de comptes et de contacts.",
  },
  {
    valeur: "RECRUTEUR",
    libelle: "Recruteur",
    ton: "succes",
    aide: "Accède aux besoins clients et aux profils consultants.",
  },
  {
    valeur: "SUPPORT",
    libelle: "Fonction support",
    ton: "neutre",
    aide: "Administratif, facturation, RH.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Role = (typeof ROLES)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Comptes (entreprises)
// -----------------------------------------------------------------------------

export const STATUTS_COMPTE = [
  {
    valeur: "PROSPECT",
    libelle: "Prospect",
    ton: "neutre",
    aide: "Entreprise identifiée, jamais contactée ou sans retour exploitable.",
  },
  {
    valeur: "PROSPECT_QUALIFIE",
    libelle: "Prospect qualifié",
    ton: "info",
    aide: "Un échange a eu lieu et le besoin potentiel est confirmé.",
  },
  {
    valeur: "CLIENT",
    libelle: "Client",
    ton: "succes",
    aide: "Au moins une mission en cours ou facturée.",
  },
  {
    valeur: "CLIENT_INACTIF",
    libelle: "Client inactif",
    ton: "attention",
    aide: "A déjà été client, aucune mission en cours.",
  },
  {
    valeur: "EXCLU",
    libelle: "Exclu",
    ton: "danger",
    aide: "À ne pas démarcher : concurrent, litige, ou demande explicite.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutCompte = (typeof STATUTS_COMPTE)[number]["valeur"];

export const TYPES_COMPTE = [
  {
    valeur: "CLIENT_FINAL",
    libelle: "Client final",
    ton: "accent",
    aide: "L'entreprise qui consomme directement la prestation.",
  },
  {
    valeur: "ESN_CONCURRENT",
    libelle: "ESN / concurrent",
    ton: "attention",
    aide: "Autre société de conseil. Peut aussi être un partenaire de sous-traitance.",
  },
  {
    valeur: "CABINET_CONSEIL",
    libelle: "Cabinet de conseil",
    ton: "premium",
    aide: "Conseil en stratégie ou en management, souvent prescripteur.",
  },
  {
    valeur: "PARTENAIRE",
    libelle: "Partenaire",
    ton: "succes",
    aide: "Éditeur, intégrateur ou apporteur d'affaires.",
  },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeCompte = (typeof TYPES_COMPTE)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Contacts (personnes)
// -----------------------------------------------------------------------------

export const STATUTS_CONTACT = [
  {
    valeur: "A_CONTACTER",
    libelle: "À contacter",
    ton: "neutre",
    aide: "Dans la liste, aucune prise de contact effectuée.",
  },
  {
    valeur: "CONTACTE",
    libelle: "Contacté",
    ton: "info",
    aide: "Message envoyé ou appel passé, en attente de réponse.",
  },
  {
    valeur: "EN_DISCUSSION",
    libelle: "En discussion",
    ton: "accent",
    aide: "Échange en cours, le contact répond.",
  },
  {
    valeur: "INTERESSE",
    libelle: "Intéressé",
    ton: "succes",
    aide: "Besoin exprimé. À transformer en opportunité.",
  },
  {
    valeur: "NRP",
    libelle: "Ne répond pas",
    ton: "attention",
    aide: "Plusieurs tentatives sans réponse. À relancer plus tard.",
  },
  {
    valeur: "PAS_INTERESSE",
    libelle: "Pas intéressé",
    ton: "danger",
    aide: "Refus explicite. Ne pas confondre avec une opposition RGPD.",
  },
  {
    valeur: "INJOIGNABLE",
    libelle: "Injoignable",
    ton: "danger",
    aide: "Coordonnées invalides ou personne ayant quitté l'entreprise.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutContact = (typeof STATUTS_CONTACT)[number]["valeur"];

export const SENIORITES = [
  { valeur: "C_LEVEL", libelle: "C-Level", ton: "premium", aide: "CEO, CTO, CDO, DSI…" },
  { valeur: "DIRECTEUR", libelle: "Directeur", ton: "accent" },
  { valeur: "MANAGER", libelle: "Manager", ton: "info" },
  { valeur: "SENIOR", libelle: "Senior", ton: "succes" },
  { valeur: "CONFIRME", libelle: "Confirmé", ton: "neutre" },
  { valeur: "JUNIOR", libelle: "Junior", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Seniorite = (typeof SENIORITES)[number]["valeur"];

/**
 * Origine de la donnée. Champ à valeur juridique : en cas de contrôle CNIL,
 * c'est lui qui documente d'où vient chaque donnée personnelle.
 */
export const SOURCES_CONTACT = [
  {
    valeur: "IMPORT_EXCEL",
    libelle: "Import Excel",
    ton: "info",
    aide: "Fichier Evaboot / FullEnrich issu de LinkedIn Sales Navigator.",
  },
  { valeur: "LINKEDIN", libelle: "LinkedIn", ton: "accent", aide: "Saisi depuis un profil LinkedIn." },
  { valeur: "REFERENCE", libelle: "Recommandation", ton: "succes", aide: "Mis en relation par un tiers." },
  { valeur: "SALON", libelle: "Salon / événement", ton: "premium" },
  { valeur: "SITE_WEB", libelle: "Site web", ton: "succes", aide: "Formulaire de contact entrant." },
  { valeur: "SAISIE_MANUELLE", libelle: "Saisie manuelle", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type SourceContact = (typeof SOURCES_CONTACT)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Besoins clients
// -----------------------------------------------------------------------------

export const STATUTS_BESOIN = [
  {
    valeur: "OUVERT",
    libelle: "Ouvert",
    ton: "info",
    aide: "Besoin exprimé, pas encore qualifié en détail.",
  },
  {
    valeur: "QUALIFIE",
    libelle: "Qualifié",
    ton: "accent",
    aide: "Profil, budget et délai connus. On peut sourcer.",
  },
  {
    valeur: "PROPOSITION",
    libelle: "Proposition envoyée",
    ton: "premium",
    aide: "Un ou plusieurs profils ont été présentés au client.",
  },
  {
    valeur: "GAGNE",
    libelle: "Gagné",
    ton: "succes",
    aide: "Consultant retenu, mission démarrée ou à démarrer.",
  },
  {
    valeur: "PERDU",
    libelle: "Perdu",
    ton: "danger",
    aide: "Le client a retenu un concurrent ou n'a pas donné suite.",
  },
  {
    valeur: "ANNULE",
    libelle: "Annulé",
    ton: "neutre",
    aide: "Le besoin n'existe plus (projet reporté, budget coupé).",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutBesoin = (typeof STATUTS_BESOIN)[number]["valeur"];

/** Statuts considérés comme encore actifs dans le pipeline. */
export const STATUTS_BESOIN_ACTIFS = ["OUVERT", "QUALIFIE", "PROPOSITION"];

export const PRIORITES = [
  { valeur: "BASSE", libelle: "Basse", ton: "neutre" },
  { valeur: "NORMALE", libelle: "Normale", ton: "info" },
  { valeur: "HAUTE", libelle: "Haute", ton: "attention" },
  {
    valeur: "CRITIQUE",
    libelle: "Critique",
    ton: "danger",
    aide: "À traiter avant tout le reste.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Priorite = (typeof PRIORITES)[number]["valeur"];

export const TELETRAVAIL = [
  { valeur: "AUCUN", libelle: "100 % sur site", ton: "attention" },
  { valeur: "PARTIEL", libelle: "1 à 2 jours / semaine", ton: "info" },
  { valeur: "HYBRIDE", libelle: "3 jours / semaine", ton: "accent" },
  { valeur: "TOTAL", libelle: "100 % à distance", ton: "succes" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Teletravail = (typeof TELETRAVAIL)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Suivi d'activité
// -----------------------------------------------------------------------------

export const TYPES_ACTIVITE = [
  { valeur: "APPEL", libelle: "Appel", ton: "info" },
  { valeur: "EMAIL", libelle: "Email", ton: "accent" },
  { valeur: "LINKEDIN", libelle: "Message LinkedIn", ton: "premium" },
  { valeur: "RDV", libelle: "Rendez-vous", ton: "succes" },
  { valeur: "VISIO", libelle: "Visioconférence", ton: "succes" },
  {
    valeur: "NOTE",
    libelle: "Note",
    ton: "neutre",
    aide: "Information à consigner sans échange avec le contact.",
  },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeActivite = (typeof TYPES_ACTIVITE)[number]["valeur"];

export const SENS_ACTIVITE = [
  {
    valeur: "SORTANT",
    libelle: "Sortant",
    ton: "info",
    aide: "C'est vous qui avez pris l'initiative.",
  },
  {
    valeur: "ENTRANT",
    libelle: "Entrant",
    ton: "succes",
    aide: "C'est le contact qui vous a sollicité — signal fort.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type SensActivite = (typeof SENS_ACTIVITE)[number]["valeur"];

export const STATUTS_TACHE = [
  { valeur: "A_FAIRE", libelle: "À faire", ton: "info" },
  { valeur: "FAITE", libelle: "Faite", ton: "succes" },
  {
    valeur: "ANNULEE",
    libelle: "Annulée",
    ton: "neutre",
    aide: "Sans objet : le contexte a changé.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutTache = (typeof STATUTS_TACHE)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Imports
// -----------------------------------------------------------------------------

export const STATUTS_IMPORT = [
  { valeur: "EN_COURS", libelle: "En cours", ton: "info" },
  { valeur: "TERMINE", libelle: "Terminé", ton: "succes" },
  { valeur: "ECHOUE", libelle: "Échoué", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutImport = (typeof STATUTS_IMPORT)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Archivage
// -----------------------------------------------------------------------------

/**
 * Vues proposées par le filtre « archives » des listes. La vue par défaut —
 * fiches actives seulement — n'y figure pas : c'est l'absence de filtre.
 */
export const VUES_ARCHIVES = [
  {
    valeur: "archives",
    libelle: "Archivés seulement",
    ton: "attention",
    aide: "Les fiches retirées des vues courantes, restaurables à tout moment.",
  },
  { valeur: "tous", libelle: "Actifs et archivés", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type VueArchives = "actifs" | (typeof VUES_ARCHIVES)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Journal des modifications
// -----------------------------------------------------------------------------

/** Objets dont chaque écriture est consignée au journal. */
export const OBJETS_JOURNALISES = [
  { valeur: "COMPTE", libelle: "Compte", ton: "accent" },
  { valeur: "CONTACT", libelle: "Contact", ton: "info" },
  { valeur: "BESOIN", libelle: "Besoin", ton: "premium" },
  { valeur: "ACTIVITE", libelle: "Échange", ton: "neutre" },
  { valeur: "TACHE", libelle: "Tâche", ton: "neutre" },
  // Depuis le lot 3a : une fiche utilisateur se crée toute seule à la
  // première connexion, et son rôle décide de ce qu'elle peut faire. Qui a
  // nommé qui administrateur, et quand, doit laisser une trace.
  { valeur: "UTILISATEUR", libelle: "Utilisateur", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type ObjetJournalise = (typeof OBJETS_JOURNALISES)[number]["valeur"];

export const ACTIONS_JOURNAL = [
  { valeur: "CREATION", libelle: "Création", ton: "succes" },
  { valeur: "MODIFICATION", libelle: "Modification", ton: "info" },
  { valeur: "ARCHIVAGE", libelle: "Archivage", ton: "attention" },
  { valeur: "RESTAURATION", libelle: "Restauration", ton: "accent" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type ActionJournal = (typeof ACTIONS_JOURNAL)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Origine d'une écriture
// -----------------------------------------------------------------------------

/**
 * Par quel canal une donnée a été créée ou modifiée. Chaque appel à la couche
 * de services le précise : c'est ce qui permettra, au lot 6, de distinguer une
 * saisie humaine d'une action déclenchée par l'API ou par un assistant IA.
 */
export const ORIGINES_ECRITURE = [
  { valeur: "INTERFACE", libelle: "Interface", ton: "neutre", aide: "Saisie dans l'application." },
  { valeur: "IMPORT", libelle: "Import de fichier", ton: "info" },
  { valeur: "API", libelle: "API", ton: "accent", aide: "Appel d'un outil connecté au CRM." },
  {
    valeur: "MCP",
    libelle: "Assistant IA",
    ton: "premium",
    aide: "Action d'un assistant IA passée par le serveur MCP.",
  },
  {
    valeur: "CONNEXION",
    libelle: "Connexion",
    ton: "neutre",
    aide: "Fiche utilisateur créée automatiquement à la première connexion.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type OrigineEcriture = (typeof ORIGINES_ECRITURE)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Utilitaires de lecture
// -----------------------------------------------------------------------------

/**
 * Retrouve l'entrée de référentiel correspondant à une valeur stockée en base.
 *
 * Renvoie une entrée de repli plutôt que `undefined` : si une vieille donnée
 * contient un statut supprimé du code, l'écran affiche la valeur brute au lieu
 * de planter. Un CRM ne doit jamais tomber à cause d'une donnée historique.
 */
export function lireReferentiel<T extends string>(
  referentiel: readonly EntreeReferentiel<T>[],
  valeur: string | null | undefined,
): EntreeReferentiel<T> {
  if (!valeur) {
    return { valeur: "" as T, libelle: "—", ton: "neutre" };
  }
  const trouve = referentiel.find((entree) => entree.valeur === valeur);
  return trouve ?? { valeur: valeur as T, libelle: valeur, ton: "neutre" };
}

/** Raccourci pratique pour n'obtenir que le libellé affichable. */
export function libelle<T extends string>(
  referentiel: readonly EntreeReferentiel<T>[],
  valeur: string | null | undefined,
): string {
  return lireReferentiel(referentiel, valeur).libelle;
}

/** Extrait les valeurs autorisées, pour construire les schémas Zod. */
export function valeursAutorisees<T extends string>(
  referentiel: readonly EntreeReferentiel<T>[],
): [T, ...T[]] {
  return referentiel.map((entree) => entree.valeur) as [T, ...T[]];
}
