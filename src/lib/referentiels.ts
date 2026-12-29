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
/**
 * CE QUE VAUT UN CHAMP DONT L'APPELANT N'A RIEN DIT.
 *
 * POURQUOI CES CONSTANTES EXISTENT. Ces valeurs étaient écrites en clair dans
 * les formulaires (« PROSPECT » dans `formulaire-compte.tsx`, « A_FAIRE »
 * dans le service des activités) et NULLE PART pour l'API : créer un compte
 * par un appel obligeait à dicter son statut, et une tâche neuve à déclarer
 * qu'elle était « à faire ». Les écrire ici, à côté de la liste qu'elles
 * désignent, c'est la règle 14 — le vocabulaire appartient au métier, et une
 * valeur par défaut est un mot du métier autant qu'un libellé.
 *
 * ELLES NE VALENT QU'À LA CRÉATION. Une modification remplace la fiche
 * entière : y appliquer un défaut ramènerait silencieusement un compte à
 * « Prospect » parce que l'appelant a oublié une ligne. Les schémas de
 * modification exigent donc toujours la valeur (`src/lib/validations.ts`).
 */
export const STATUT_COMPTE_PAR_DEFAUT = "PROSPECT" satisfies StatutCompte;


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
export const TYPE_COMPTE_PAR_DEFAUT = "CLIENT_FINAL" satisfies TypeCompte;


// -----------------------------------------------------------------------------
//  Contacts (personnes)
// -----------------------------------------------------------------------------

/**
 * Les rôles d'une liste que le CRM tient lui-même (11/12/2026). La VALEUR est
 * stockée (`Liste.role`) et ne change jamais (règle 14) ; le libellé est le
 * nom donné à la liste à sa création — l'utilisateur peut la renommer, le rôle
 * reste.
 */
export const ROLES_LISTE = [
  { valeur: "DEJA_RENCONTRE", libelle: "Déjà rencontré", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const ROLE_DEJA_RENCONTRE = "DEJA_RENCONTRE" as const;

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
    valeur: "INTERESSE",
    // 18/12/2026 (décision de Louis) : INTERESSE se relit « Intéressé », et
    // « Rencontré » a sa propre valeur (RENCONTRE). La valeur stockée ne
    // change pas (règle 14).
    libelle: "Intéressé",
    ton: "accent",
    aide: "La personne a montré de l'intérêt ; pas encore de rendez-vous réalisé.",
  },
  {
    valeur: "RENCONTRE",
    // 18/12/2026 : posé AUTOMATIQUEMENT quand un rendez-vous du contact est
    // effectué (`statutApresRendezVousRealise`), jamais par un RDV planifié.
    libelle: "Rencontré",
    ton: "succes",
    aide: "Un rendez-vous a eu lieu.",
  },
  {
    valeur: "PAS_BON_INTERLOCUTEUR",
    libelle: "Pas le bon interlocuteur",
    ton: "neutre",
    aide: "Intermédiaire : créer le vrai décideur chez ce compte.",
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
  {
    // RETIRÉE le 18/12/2026 (décision de Louis) : la migration
    // `20261231390000_statuts_contact_rencontre` a passé ses contacts en
    // « Contacté ». Elle reste RECONNUE (règle 14) pour le journal et les
    // anciens réglages Flunter, jamais proposée ni acceptée à la saisie.
    valeur: "EN_DISCUSSION",
    libelle: "À relancer (ancien statut)",
    ton: "neutre",
    aide: "Ancien statut, remplacé par « Contacté » le 18/12/2026.",
    retiree: true,
  },
] as const satisfies readonly (EntreeReferentiel<string> & { retiree?: boolean })[];

export type StatutContact = (typeof STATUTS_CONTACT)[number]["valeur"];

/**
 * Les statuts qu'on PROPOSE et qu'on ACCEPTE à la saisie (formulaires,
 * filtres, import, API, réglages Flunter) : tous, sauf ceux retirés.
 */
export const STATUTS_CONTACT_PROPOSES = STATUTS_CONTACT.filter(
  (statut): statut is Exclude<(typeof STATUTS_CONTACT)[number], { retiree: true }> => !("retiree" in statut && statut.retiree),
);
export type StatutContactPropose = (typeof STATUTS_CONTACT_PROPOSES)[number]["valeur"];
export const STATUT_CONTACT_PAR_DEFAUT = "A_CONTACTER" satisfies StatutContact;

/**
 * LES STATUTS QU'ON NE POSE PLUS À LA MAIN (décision de Louis du 22/12/2026) :
 * « Intéressé » faisait doublon avec « Contacté ». Il reste PROPOSÉ là où l'on
 * LIT (filtres, réglages Flunter, journal) et ACCEPTÉ tant qu'un contact le
 * porte déjà — enregistrer sa fiche sans y toucher ne doit pas échouer —,
 * mais aucun sélecteur ne l'offre et aucun service ne le POSE sur un contact
 * qui ne l'a pas (règle 15). La valeur ne quitte pas le référentiel (règle 14).
 */
export const STATUTS_CONTACT_NON_SAISISSABLES: readonly StatutContact[] = ["INTERESSE"];

/** Peut-on poser `nouveau` à la main sur un contact qui porte `actuel` ? */
export function statutContactSaisissable(nouveau: string, actuel: string | null | undefined): boolean {
  return nouveau === actuel || !(STATUTS_CONTACT_NON_SAISISSABLES as readonly string[]).includes(nouveau);
}

/** Les choix d'un sélecteur de statut : ceux qu'on pose, plus l'actuel s'il n'en est plus. */
export function statutsContactSaisissables(actuel?: string | null) {
  return STATUTS_CONTACT_PROPOSES.filter((statut) => statutContactSaisissable(statut.valeur, actuel));
}

export const MESSAGE_STATUT_NON_SAISISSABLE =
  "« Intéressé » ne se pose plus à la main depuis le 22/12/2026 : choisissez « Contacté ».";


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
 * Lot I6 — ce dont la liste d'opposition garde une EMPREINTE quand un contact
 * opposé au démarchage est anonymisé (`src/lib/empreintes-opposition.ts`).
 */
export const NATURES_EMPREINTE = [
  { valeur: "EMAIL", libelle: "Email", ton: "neutre" },
  { valeur: "TELEPHONE", libelle: "Téléphone", ton: "neutre" },
  { valeur: "LINKEDIN", libelle: "Profil LinkedIn", ton: "neutre" },
  {
    valeur: "NOM_COMPTE",
    libelle: "Nom dans son entreprise",
    ton: "neutre",
    aide: "Un ancien manager cité par un candidat n'a souvent ni email ni téléphone : son nom, dans ce compte, suffit à le reconnaître.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type NatureEmpreinte = (typeof NATURES_EMPREINTE)[number]["valeur"];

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
  // Lot « Flunter » (08/12/2026) : créé depuis un appel passé dans Flunter
  // à quelqu'un que le CRM ne connaissait pas.
  { valeur: "APPEL_FLUNTER", libelle: "Appel Flunter", ton: "neutre", aide: "Créé depuis un appel passé dans Flunter." },
  // 18/12/2026 : créé depuis l'invité inconnu d'un rendez-vous Outlook.
  { valeur: "RDV_OUTLOOK", libelle: "Rendez-vous Outlook", ton: "neutre", aide: "Créé depuis un invité d'un rendez-vous de l'agenda Outlook." },
  // Lot « Intelligence de compte » : un ancien manager CITÉ par un candidat
  // dans son parcours. La date de collecte est celle de la citation, et
  // l'expérience qui le cite reste reliée au contact (`interlocuteurContactId`).
  {
    valeur: "CITE_PAR_CANDIDAT",
    libelle: "Cité par un candidat",
    ton: "accent",
    aide: "Ancien manager ou interlocuteur cité par un candidat dans son parcours.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type SourceContact = (typeof SOURCES_CONTACT)[number]["valeur"];
/**
 * « Saisie manuelle » et non « Import Excel » : la provenance d'un contact est
 * une donnée RGPD (règle 4), et c'est la seule valeur honnête quand personne
 * n'a dit d'où venait la personne — un appel d'API ou un assistant est une
 * saisie, pas un fichier importé. Les imports, eux, posent toujours leur
 * source eux-mêmes.
 */
export const SOURCE_CONTACT_PAR_DEFAUT = "SAISIE_MANUELLE" satisfies SourceContact;


// -----------------------------------------------------------------------------
//  Listes de prospection (lot 9b)
// -----------------------------------------------------------------------------

/**
 * Les tris de la vue de prospection.
 *
 * ILS SONT ICI, ET NON DANS L'ÉCRAN, parce que ce sont des libellés lus par
 * un commercial (règle 14). Le `ton` ne sert à rien — un tri ne s'affiche
 * jamais en badge — mais la forme commune des référentiels permet de brancher
 * la liste directement sur `BarreFiltres` et sur `ListeChoix`.
 *
 * « À relancer d'abord » est le tri PAR DÉFAUT, et c'est le seul choix de
 * métier de cette liste : une liste de prospection s'ouvre pour appeler
 * quelqu'un, et celui qu'on n'a pas appelé depuis le plus longtemps est
 * celui qu'il faut appeler maintenant. Un tri alphabétique ferait travailler
 * les A et laisserait les Z.
 */
export const TRIS_PROSPECTION = [
  {
    valeur: "relance",
    libelle: "À relancer d'abord",
    ton: "neutre",
    aide: "Le contact le plus anciennement touché en premier. Un contact jamais appelé passe avant tous les autres.",
  },
  { valeur: "entreprise", libelle: "Entreprise (A → Z)", ton: "neutre" },
  { valeur: "prospect", libelle: "Prospect (A → Z)", ton: "neutre" },
  {
    valeur: "statut",
    libelle: "Statut d'avancement",
    ton: "neutre",
    aide: "Les « à contacter » d'abord, les injoignables en dernier.",
  },
  { valeur: "ajout", libelle: "Ajout à la liste (récent → ancien)", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TriProspection = (typeof TRIS_PROSPECTION)[number]["valeur"];

export const TRI_PROSPECTION_PAR_DEFAUT = "relance" satisfies TriProspection;

/** Lit le tri demandé dans l'URL ; toute valeur inconnue vaut le tri par défaut. */
export function lireTriProspection(valeur: string | null | undefined): TriProspection {
  return TRIS_PROSPECTION.some((tri) => tri.valeur === valeur)
    ? (valeur as TriProspection)
    : TRI_PROSPECTION_PAR_DEFAUT;
}

// -----------------------------------------------------------------------------
//  Besoins clients
// -----------------------------------------------------------------------------

/**
 * LE PIPELINE D'UN BESOIN (lot 10a) :
 *
 *   Besoin ouvert → Shooté → RT → R+ → D+, plus Perdu et Abandonné.
 *
 * LES CINQ PREMIERS SE CALCULENT, ils ne se choisissent pas : le statut suit
 * les positionnements et les missions du besoin (`statutBesoinCalcule`,
 * `src/lib/business.ts`), et c'est le plus avancé qui gagne. Seuls « Perdu »
 * et « Abandonné » se décident à la main, avec un motif, et jamais après le
 * D+ — un consultant a démarré, l'affaire n'est pas perdue.
 *
 * « Abandonné » garde la valeur `ANNULE` : le libellé a changé, la valeur
 * stockée et recopiée au journal non (règle 14).
 */
export const STATUTS_BESOIN = [
  {
    valeur: "OUVERT",
    libelle: "Besoin ouvert",
    ton: "info",
    aide: "Le client a exprimé ce besoin ; aucun CV ne lui est encore parti. Prochain geste : lui envoyer un profil.",
  },
  {
    valeur: "SHOOTE",
    // Lot I : « Shooté » ne parlait qu'aux initiés. Seul le libellé change,
    // la valeur reste `SHOOTE` (règle 14).
    libelle: "CV envoyé au client",
    ton: "accent",
    aide: "Au moins un CV est parti chez le client, qui ne l'a pas encore reçu en entretien. Prochain geste : obtenir un RT.",
  },
  {
    valeur: "RT",
    libelle: "RT",
    ton: "premium",
    aide: "Un candidat est en rendez-vous technique (RT) chez le client. Prochain geste : obtenir sa réponse, R+ ou refus.",
  },
  {
    valeur: "R_PLUS",
    libelle: "R+",
    ton: "succes",
    aide: "Le client a retenu un candidat (R+) : la mission est à démarrer. Prochain geste : le D+, le jour où il commence.",
  },
  {
    valeur: "D_PLUS",
    libelle: "D+",
    ton: "succes",
    aide: "Le consultant a démarré (D+) : le besoin est pourvu.",
  },
  {
    valeur: "PERDU",
    libelle: "Perdu",
    ton: "danger",
    aide: "Le client a retenu un concurrent ou n'a pas donné suite.",
  },
  {
    valeur: "ANNULE",
    libelle: "Abandonné",
    ton: "neutre",
    aide: "Le besoin n'existe plus (projet gelé, budget coupé).",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutBesoin = (typeof STATUTS_BESOIN)[number]["valeur"];
export const STATUT_BESOIN_PAR_DEFAUT = "OUVERT" satisfies StatutBesoin;

/**
 * Les statuts d'AVANT le lot 10a, pour le seul affichage du journal : une
 * ligne d'historique « Qualifié → RT » doit rester lisible. Aucune fiche ne
 * les porte plus (reprise du 11/11/2026).
 */
export const STATUTS_BESOIN_HISTORIQUES = [
  { valeur: "QUALIFIE", libelle: "Qualifié (avant le lot 10a)", ton: "neutre" },
  { valeur: "PROPOSITION", libelle: "Proposition envoyée (avant le lot 10a)", ton: "neutre" },
  { valeur: "GAGNE", libelle: "Gagné (avant le lot 10a)", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Statuts encore dans le pipeline : on peut y envoyer un CV. */
export const STATUTS_BESOIN_ACTIFS: string[] = ["OUVERT", "SHOOTE", "RT", "R_PLUS"];

/** Les deux statuts qu'une personne décide, avec un motif. */
export const STATUTS_BESOIN_CLOS: string[] = ["PERDU", "ANNULE"];

/** Pourquoi un besoin est perdu. Validé par Louis le 11/11/2026. */
export const MOTIFS_PERTE_BESOIN = [
  { valeur: "CONCURRENT", libelle: "Concurrent retenu", ton: "danger" },
  { valeur: "PRIX", libelle: "Prix", ton: "attention" },
  { valeur: "PROFIL_NON_TROUVE", libelle: "Profil non trouvé à temps", ton: "attention" },
  { valeur: "CANDIDAT_DESISTE", libelle: "Candidat désisté", ton: "attention" },
  { valeur: "CLIENT_INJOIGNABLE", libelle: "Client injoignable", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Pourquoi un besoin est abandonné. */
export const MOTIFS_ABANDON_BESOIN = [
  { valeur: "PROJET_GELE", libelle: "Projet gelé ou reporté", ton: "neutre" },
  { valeur: "BUDGET_COUPE", libelle: "Budget coupé", ton: "attention" },
  { valeur: "INTERNALISE", libelle: "Internalisé par le client", ton: "neutre" },
  { valeur: "DOUBLON", libelle: "Doublon d'un autre besoin", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * Tous les motifs de clôture, pour l'affichage. « Non renseigné » n'est
 * proposé nulle part : il ne vient que de la reprise des besoins clos avant
 * le lot 10a, où aucun motif de liste n'existait.
 */
export const MOTIFS_CLOTURE_BESOIN = [
  ...MOTIFS_PERTE_BESOIN,
  ...MOTIFS_ABANDON_BESOIN.filter((motif) => motif.valeur !== "AUTRE"),
  { valeur: "NON_RENSEIGNE", libelle: "Non renseigné (reprise)", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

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
export const PRIORITE_PAR_DEFAUT = "NORMALE" satisfies Priorite;


export const TELETRAVAIL = [
  { valeur: "AUCUN", libelle: "100 % sur site", ton: "attention" },
  { valeur: "PARTIEL", libelle: "1 à 2 jours / semaine", ton: "info" },
  { valeur: "HYBRIDE", libelle: "3 jours / semaine", ton: "accent" },
  { valeur: "TOTAL", libelle: "100 % à distance", ton: "succes" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Teletravail = (typeof TELETRAVAIL)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Recrutement (docs/VISION.md, section 3 bis)
// -----------------------------------------------------------------------------

/**
 * NOMBRE DE NIVEAUX D'ENTRETIEN INTERNE (EC1, EC2, EC3).
 *
 * Paramètre du processus : 2 aujourd'hui (EC1 puis EC2, puis Propal), 3 le
 * jour où un niveau de validation s'ajoute. Changer ce chiffre suffit : les
 * colonnes du pipeline, les règles de passage et le tableau de bord le
 * suivent. Les entretiens déjà enregistrés ne sont pas touchés.
 */
export const NIVEAUX_ENTRETIEN: 2 | 3 = 2;

/**
 * Comment un salaire est saisi (corrections terrain V1). Il est toujours
 * STOCKÉ en brut annuel, en centimes (règle 27) ; le mensuel n'est qu'une
 * façon de le taper, converti ×12 (`salaireAnnuelEnCentimes`, `salaires.ts`).
 * Un 13e mois se saisit en annuel.
 */
export const PERIODES_SALAIRE = [
  { valeur: "ANNUEL", libelle: "Brut annuel", ton: "neutre" },
  { valeur: "MENSUEL", libelle: "Brut mensuel", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type PeriodeSalaire = (typeof PERIODES_SALAIRE)[number]["valeur"];

/**
 * Étapes du recrutement, dans l'ordre du pipeline. Renommer une étape =
 * changer son `libelle` (principe 11) ; la `valeur` est stockée en base.
 * Les conditions pour ENTRER dans chaque étape sont dans
 * src/lib/services/recrutement.ts.
 */
export const ETAPES_RECRUTEMENT = [
  {
    valeur: "SOURCING",
    libelle: "Sourcing / Préqual",
    ton: "neutre",
    aide: "CV identifié ou candidat appelé, pas encore vu en entretien.",
  },
  { valeur: "EC1", libelle: "EC1", ton: "info", aide: "EC1 — Entretien Candidat 1 : premier entretien interne." },
  { valeur: "EC2", libelle: "EC2", ton: "accent", aide: "EC2 — Entretien Candidat 2 : deuxième entretien interne." },
  { valeur: "EC3", libelle: "EC3", ton: "accent", aide: "EC3 — Entretien Candidat 3 : troisième entretien interne." },
  { valeur: "PROPAL", libelle: "Propal", ton: "premium", aide: "Proposition faite au candidat." },
  { valeur: "RH_PLUS", libelle: "RH+", ton: "succes", aide: "Contrat signé." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type EtapeRecrutement = (typeof ETAPES_RECRUTEMENT)[number]["valeur"];

/** Valeur de l'étape d'entretien de niveau n (1 → « EC1 »). */
export function etapeEntretien(niveau: number): EtapeRecrutement {
  return `EC${niveau}` as EtapeRecrutement;
}

/**
 * Étapes EN USAGE, selon le nombre de niveaux d'entretien : avec 2 niveaux,
 * EC3 n'apparaît nulle part et l'on passe d'EC2 à Propal.
 */
export const ETAPES_RECRUTEMENT_EN_USAGE = ETAPES_RECRUTEMENT.filter(
  (etape) => etape.valeur !== "EC3" || NIVEAUX_ENTRETIEN >= 3,
);

/**
 * Où le candidat en est par rapport au processus. L'ÉTAPE dit jusqu'où il
 * est allé ; le STATUT dit s'il y est encore. Un no go en EC2 laisse la
 * fiche à l'étape EC2, au statut « Écarté » : on sait où le processus s'est
 * arrêté.
 */
export const STATUTS_CANDIDAT = [
  {
    valeur: "EN_PROCESS",
    libelle: "En process",
    ton: "info",
    aide: "Le recrutement suit son cours.",
  },
  {
    valeur: "EN_VEILLE",
    libelle: "En veille",
    ton: "neutre",
    aide: "Pas disponible pour l'instant : à recontacter plus tard.",
  },
  {
    valeur: "ECARTE",
    libelle: "Écarté (no go)",
    ton: "danger",
    aide: "Un entretien a conclu à un no go.",
  },
  {
    valeur: "DESISTE",
    libelle: "Désisté",
    ton: "attention",
    aide: "Le candidat s'est retiré du processus.",
  },
  {
    valeur: "CONSULTANT",
    libelle: "Consultant",
    ton: "succes",
    aide: "En mission chez un client (premier D+, lot 5).",
  },
  {
    // 23/12/2026 (décision de Louis) : la victoire d'un recrutement chez un
    // client (chasse de tête). Il n'est ni consultant, ni freelance, ni porté :
    // le client l'embauche, aucune mission n'existe. Il ne se pose qu'en
    // concluant le recrutement (`conclureRecrutementClient`), jamais à la main.
    valeur: "RECRUTE_CLIENT",
    libelle: "Recruté chez le client",
    ton: "succes",
    aide: "Embauché par un client que nous lui avons présenté (recrutement, chasse de tête).",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Les statuts qui se posent par un geste métier, jamais à la main. */
export const STATUTS_CANDIDAT_NON_SAISISSABLES: readonly string[] = ["RECRUTE_CLIENT"];

/** Les statuts que le sélecteur propose, en gardant celui que la fiche porte. */
export function statutsCandidatSaisissables(actuel: string | null | undefined) {
  return STATUTS_CANDIDAT.filter((s) => !STATUTS_CANDIDAT_NON_SAISISSABLES.includes(s.valeur) || s.valeur === actuel);
}

/**
 * LE RECRUTEMENT CHEZ UN CLIENT (23/12/2026) : un objet à part, jamais un
 * besoin ni un positionnement. Un process léger — présenté, puis en entretien
 * —, et une issue : recruté, ou abandonné.
 */
export const STATUTS_RECRUTEMENT_CLIENT = [
  { valeur: "EN_COURS", libelle: "En cours", ton: "info" },
  { valeur: "RECRUTE", libelle: "Recruté", ton: "succes" },
  { valeur: "ABANDONNE", libelle: "Abandonné", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];
export type StatutRecrutementClient = (typeof STATUTS_RECRUTEMENT_CLIENT)[number]["valeur"];

export const ETAPES_RECRUTEMENT_CLIENT = [
  { valeur: "PRESENTE", libelle: "Présenté", ton: "info" },
  { valeur: "ENTRETIEN", libelle: "En entretien(s)", ton: "attention" },
] as const satisfies readonly EntreeReferentiel<string>[];
export type EtapeRecrutementClient = (typeof ETAPES_RECRUTEMENT_CLIENT)[number]["valeur"];

export type StatutCandidat = (typeof STATUTS_CANDIDAT)[number]["valeur"];

/**
 * Autorisation de travailler en France : le droit de travailler, que la
 * nationalité ne décide pas à elle seule (elle a sa propre colonne depuis le
 * 18/12/2026, décision de Louis). UNE LISTE COURTE, ET RIEN D'AUTRE
 * (19/12/2026, retours de Sophie) : plus de date de validité du titre, plus
 * de copie exigée, plus d'alerte d'échéance. Seule reste la règle du RH+ :
 * vide, « À vérifier » ou « Non » bloquent l'embauche (C. trav. L5221-8).
 */
/**
 * LE TYPE D'ACQUISITION D'UN CANDIDAT (21/12/2026) : a-t-il répondu à une
 * ANNONCE, ou est-on allé le chercher (SOURCING) ? Orthogonal à la source,
 * qui dit l'OUTIL. Valeurs stables (règle 14) ; `NON_PRECISE` par défaut.
 */
export const TYPES_ACQUISITION = [
  { valeur: "ANNONCE", libelle: "Annonce", ton: "info" },
  { valeur: "SOURCING", libelle: "Sourcing", ton: "accent" },
  { valeur: "NON_PRECISE", libelle: "Non précisé", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const AUTORISATIONS_TRAVAIL = [
  { valeur: "UE", libelle: "UE / EEE / Suisse", ton: "succes" },
  { valeur: "TITRE_SEJOUR", libelle: "Titre de séjour", ton: "info" },
  { valeur: "A_VERIFIER", libelle: "À vérifier", ton: "attention" },
  { valeur: "NON", libelle: "Non", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type AutorisationTravail = (typeof AUTORISATIONS_TRAVAIL)[number]["valeur"];

/**
 * LA DISPONIBILITÉ D'UN CANDIDAT EN DÉLAI (29/12/2026, décision de Louis) :
 * l'entrée principale de la fiche. Une date précise reste possible quand elle
 * est connue (`disponibleLe`) et prime. `jours` sert à dériver une date
 * INDICATIVE — date de saisie du délai + jours (`src/lib/disponibilite.ts`) —
 * pour les calculs qui en ont besoin ; elle se dit toujours approximative.
 * « Au-delà de 6 mois » n'a pas de borne haute : sa date indicative est le
 * PLUS TÔT possible (+ 180 jours), jamais une date inventée plus loin.
 */
export const DELAIS_DISPONIBILITE = [
  { valeur: "IMMEDIATE", libelle: "Immédiate", ton: "succes", jours: 0 },
  { valeur: "SOUS_1_MOIS", libelle: "Sous 1 mois", ton: "info", jours: 30 },
  { valeur: "SOUS_3_MOIS", libelle: "Sous 3 mois", ton: "info", jours: 90 },
  { valeur: "SOUS_6_MOIS", libelle: "Sous 6 mois", ton: "attention", jours: 180 },
  { valeur: "AU_DELA_6_MOIS", libelle: "Au-delà de 6 mois", ton: "neutre", jours: 180 },
] as const satisfies readonly (EntreeReferentiel<string> & { jours: number })[];

export type DelaiDisponibilite = (typeof DELAIS_DISPONIBILITE)[number]["valeur"];

/**
 * LA NATIONALITÉ EN TROIS CHOIX (29/12/2026, décision de Louis, qui remplace
 * le texte libre du 18/12/2026) : Française, UE (hors France), Hors UE.
 * « À préciser » n'est PAS proposée : elle ne sert qu'à la reprise des
 * anciennes saisies libres qu'aucune règle ne range sûrement, et reste
 * lisible tant que la fiche la porte (`nationalitesSaisissables`). Elle ne dit
 * RIEN de l'autorisation de travail, qui reste un champ à part, renseigné à la
 * main (règle 63) : aucun code ne déduit l'une de l'autre.
 */
export const NATIONALITES = [
  { valeur: "FRANCAISE", libelle: "Française", ton: "neutre" },
  { valeur: "UE", libelle: "UE (hors France)", ton: "neutre" },
  { valeur: "HORS_UE", libelle: "Hors UE", ton: "neutre" },
  { valeur: "A_PRECISER", libelle: "À préciser", ton: "attention", retiree: true },
] as const satisfies readonly (EntreeReferentiel<string> & { retiree?: boolean })[];

export type Nationalite = (typeof NATIONALITES)[number]["valeur"];

/** Ce qu'on propose à la saisie : les trois choix, plus la valeur actuelle si c'est « À préciser ». */
export function nationalitesSaisissables(actuelle: string | null | undefined) {
  return NATIONALITES.filter((entree) => !("retiree" in entree) || entree.valeur === actuelle);
}

export const TYPES_CONTRAT = [
  { valeur: "SALARIE", libelle: "Salarié", ton: "info", aide: "Prétention en salaire annuel brut." },
  { valeur: "FREELANCE", libelle: "Freelance", ton: "accent", aide: "Prétention en TJM." },
  {
    valeur: "PORTAGE",
    libelle: "Portage salarial",
    ton: "accent",
    aide: "Salarié d'une société de portage, facturé au TJM : traité comme un freelance.",
  },
  {
    valeur: "EXTERNE",
    libelle: "Externe (sous-traitant)",
    ton: "accent",
    aide: "Salarié d'une autre société, achetée en sous-traitance au TJM (lot E) : traité comme un freelance.",
  },
  { valeur: "LES_DEUX", libelle: "Ouvert aux deux", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeContrat = (typeof TYPES_CONTRAT)[number]["valeur"];

/** Ce qu'on peut PROPOSER à un candidat : un contrat précis, jamais « les deux ». */
export const CONTRATS_PROPOSABLES = TYPES_CONTRAT.filter((type) => type.valeur !== "LES_DEUX");

/**
 * Comment se paie un type de contrat : au salaire, au TJM, ou l'un ou
 * l'autre. C'est LA question que posent toutes les règles qui regardent le
 * contrat — quelle prétention exiger, quel montant afficher, quel ETP
 * compter —, et elle n'est tranchée qu'ici.
 *
 * Le `switch` est EXHAUSTIF : la ligne `never` ne compile plus le jour où
 * l'on ajoute un type de contrat sans dire comment il se paie. C'est ce qui
 * a fait trouver, au lot 10e, chaque endroit où le portage manquait.
 */
export type Remuneration = "SALAIRE" | "TJM" | "LES_DEUX";

export function remunerationDuContrat(type: TypeContrat): Remuneration {
  switch (type) {
    case "SALARIE":
      return "SALAIRE";
    case "FREELANCE":
    case "PORTAGE":
    case "EXTERNE":
      return "TJM";
    case "LES_DEUX":
      return "LES_DEUX";
    default: {
      const inconnu: never = type;
      return inconnu;
    }
  }
}

/** Valeur stockée (chaîne libre en base) → type connu, ou `null`. */
export function lireTypeContratConnu(valeur: string | null | undefined): TypeContrat | null {
  return TYPES_CONTRAT.find((type) => type.valeur === valeur)?.valeur ?? null;
}

/** Même question, depuis une valeur stockée : `null` si le contrat est inconnu ou vide. */
export function remunerationDe(valeur: string | null | undefined): Remuneration | null {
  const type = lireTypeContratConnu(valeur);
  return type ? remunerationDuContrat(type) : null;
}

/**
 * LE STATUT D'UNE PERSONNE, EN UN CLIC (lot E, décision de Louis du
 * 08/12/2026) : salarié en CDI ou en CDD, freelance, porté, externe. Ce n'est
 * pas une colonne de plus : chaque choix s'écrit dans les champs qui existent
 * déjà — `typeContrat` (et `propositionContrat` quand une Propal est faite),
 * et `contratTravail` pour un salarié. `statutPersonneDe` relit le choix.
 */
export const STATUTS_PERSONNE = [
  { valeur: "SALARIE_CDI", libelle: "Salarié · CDI", ton: "info" },
  { valeur: "SALARIE_CDD", libelle: "Salarié · CDD", ton: "info", aide: "Sa date de fin et son motif se saisissent dans la carte Contrat." },
  { valeur: "FREELANCE", libelle: "Freelance", ton: "accent" },
  { valeur: "PORTAGE", libelle: "Porté (portage salarial)", ton: "accent" },
  { valeur: "EXTERNE", libelle: "Externe (sous-traitant)", ton: "accent" },
  { valeur: "LES_DEUX", libelle: "À préciser (ouvert aux deux)", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutPersonne = (typeof STATUTS_PERSONNE)[number]["valeur"];

/** Le statut d'une personne relu sur sa fiche ; « SALARIE_CDI » faute de CDD déclaré. */
export function statutPersonneDe(personne: {
  propositionContrat: string | null;
  typeContrat: string | null;
  contratTravail: string | null;
}): StatutPersonne | null {
  const type = personne.propositionContrat ?? personne.typeContrat;
  if (!type) return null;
  if (type === "SALARIE") return personne.contratTravail === "CDD" ? "SALARIE_CDD" : "SALARIE_CDI";
  return STATUTS_PERSONNE.some((entree) => entree.valeur === type) ? (type as StatutPersonne) : null;
}

/**
 * LE LIBELLÉ D'UNE ÉTAPE DE RECRUTEMENT, selon le statut de la personne
 * (lot E, décision de Louis du 08/12/2026) : l'étape de signature se lit
 * « RH+ (CDI / CDD) » pour un salarié, « Signé freelance », « Signé
 * portage ». La VALEUR stockée reste `RH_PLUS` (règle 14). Le contrat lu est
 * celui proposé, sinon le statut recherché.
 */
export function libelleEtapeRecrutement(etape: string, contrat?: string | null): string {
  if (etape === "RH_PLUS") {
    const type = lireTypeContratConnu(contrat);
    if (type === "FREELANCE") return "Signé freelance";
    if (type === "PORTAGE") return "Signé portage";
    if (type === "EXTERNE") return "Signé sous-traitance";
    if (type === "SALARIE") return "RH+ (CDI / CDD)";
  }
  return libelle(ETAPES_RECRUTEMENT, etape);
}

/**
 * Un PRESTATAIRE EXTERNE au sens de l'ISO 9001 (8.4) : quelqu'un que VECTIO
 * achète au TJM — freelance ou porté. Dérivé de `remunerationDe` (règle 35),
 * pour que le jour où un type de contrat s'ajoute, la question soit tranchée
 * au même endroit. « Les deux » n'est pas un contrat : ce n'est pas un
 * prestataire tant qu'on ne sait pas.
 */
export function estPrestataireExterne(contrat: string | null | undefined): boolean {
  return remunerationDe(contrat) === "TJM";
}

/** Ce qui ferait bouger le candidat : plusieurs choix possibles. */
export const LEVIERS = [
  { valeur: "SALAIRE", libelle: "Salaire", ton: "info" },
  { valeur: "PROJET", libelle: "Projet / technique", ton: "accent" },
  { valeur: "HUMAIN", libelle: "Humain / équipe", ton: "succes" },
  { valeur: "TELETRAVAIL", libelle: "Télétravail", ton: "info" },
  { valeur: "LOCALISATION", libelle: "Localisation", ton: "neutre" },
  { valeur: "EVOLUTION", libelle: "Évolution", ton: "premium" },
  { valeur: "STABILITE", libelle: "Stabilité", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Levier = (typeof LEVIERS)[number]["valeur"];

/**
 * Les deux usages de la table `formations` (22/12/2026). Une FORMATION fait
 * partie du dossier RH (Q3b, règle 42) ; un DIPLÔME est une information de
 * sourcing, lue comme la fiche du candidat (règle 17). Ils ne se mélangent
 * jamais : chaque lecture filtre sa nature.
 */
export const NATURES_FORMATION = [
  { valeur: "FORMATION", libelle: "Formation (dossier RH)", ton: "neutre" },
  { valeur: "DIPLOME", libelle: "Diplôme", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type NatureFormation = (typeof NATURES_FORMATION)[number]["valeur"];

export const MOBILITES = [
  { valeur: "VILLE", libelle: "Sa ville uniquement", ton: "neutre" },
  { valeur: "RAYON", libelle: "Dans un rayon", ton: "info", aide: "Préciser le rayon." },
  { valeur: "REGIONS", libelle: "Certaines régions", ton: "info", aide: "Préciser lesquelles." },
  { valeur: "NATIONALE", libelle: "Toute la France", ton: "accent" },
  { valeur: "INTERNATIONALE", libelle: "International", ton: "premium" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Mobilite = (typeof MOBILITES)[number]["valeur"];

/**
 * LES SOURCES D'UN CANDIDAT. Depuis le 09/12/2026 (décision de Louis), la
 * liste qu'on CHOISIT vit en base (`sources_candidat`) et se règle dans
 * Administration › Sources des candidats, sans livraison : ce référentiel
 * n'est plus que le CATALOGUE DES LIBELLÉS connus du code — celui que lit le
 * journal (« Source : Job board → Malt ») — et la liste de départ, posée par
 * la migration `recrutement_source_par` (`SOURCES_INITIALES`). Une source
 * ajoutée à l'écran se lit dans la table (`libelleDeSource`).
 *
 * « Job board » (JOBBOARD) reste pour les fiches qui le portent, archivé : à
 * reclasser à la main. IMPORT_EXCEL et SAISIE_MANUELLE sont TECHNIQUES : ils
 * disent comment la fiche est née, on ne les choisit pas.
 */
export const SOURCES_CANDIDAT = [
  { valeur: "LINKEDIN", libelle: "LinkedIn", ton: "accent" },
  { valeur: "MALT", libelle: "Malt", ton: "info" },
  { valeur: "COLLECTIVE", libelle: "Collective", ton: "info" },
  { valeur: "HELLOWORK", libelle: "HelloWork", ton: "info" },
  { valeur: "APEC", libelle: "APEC", ton: "info" },
  { valeur: "INDEED", libelle: "Indeed", ton: "info" },
  { valeur: "WTTJ", libelle: "Welcome to the Jungle", ton: "info" },
  { valeur: "FREE_WORK", libelle: "Free-Work", ton: "info" },
  { valeur: "CANDIDATURE", libelle: "Candidature spontanée", ton: "premium" },
  { valeur: "COOPTATION", libelle: "Cooptation", ton: "succes", aide: "Recommandé par un consultant, un collègue ou une personne extérieure." },
  { valeur: "RESEAU", libelle: "Réseau personnel", ton: "succes" },
  { valeur: "SALON", libelle: "Salon / école", ton: "premium" },
  {
    valeur: "VIVIER_INTERNE",
    libelle: "Vivier interne",
    ton: "neutre",
    aide: "Déjà connu du groupe : ancien candidat, ancien consultant, fichier d'une autre société.",
  },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
  { valeur: "JOBBOARD", libelle: "Job board", ton: "info", aide: "Ancienne source, à reclasser (Malt, Indeed…)." },
  { valeur: "IMPORT_EXCEL", libelle: "Import Excel", ton: "info", aide: "Repris d'un fichier de suivi." },
  { valeur: "SAISIE_MANUELLE", libelle: "Saisie manuelle", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Ce qu'on ne choisit jamais : comment la fiche est née. */
export const SOURCES_TECHNIQUES: readonly string[] = ["IMPORT_EXCEL", "SAISIE_MANUELLE"];

/** La liste de départ, dans l'ordre (la même que la migration). « Job board » y est, archivé. */
export const SOURCES_INITIALES: readonly { code: string; libelle: string; ordre: number; archivee: boolean }[] =
  SOURCES_CANDIDAT.filter((source) => !SOURCES_TECHNIQUES.includes(source.valeur)).map((source, index) => ({
    code: source.valeur,
    libelle: source.libelle,
    ordre: source.valeur === "JOBBOARD" ? 900 : (index + 1) * 10,
    archivee: source.valeur === "JOBBOARD",
  }));

/** La source d'un candidat dont on colle le lien : LinkedIn ou Malt (09/12/2026). */
export function sourceDuLien(texte: string): "LINKEDIN" | "MALT" | null {
  if (/linkedin\.com\//i.test(texte)) return "LINKEDIN";
  if (/(^|[/.])malt\.(fr|com|be|es|de|uk|nl)\//i.test(texte)) return "MALT";
  return null;
}

export type SourceCandidat = (typeof SOURCES_CANDIDAT)[number]["valeur"];

/**
 * LE RÉFÉRENTIEL DES COMPÉTENCES (lot 10e) — ce que la lecture d'un CV sait
 * reconnaître. Ce n'est pas une liste fermée : `Candidat.competences` reste un
 * texte libre, et l'on y écrit ce qu'on veut. Le référentiel ne sert qu'à
 * DÉTECTER, dans un CV, les mots qui comptent, et à les écrire toujours de la
 * même façon (« k8s » → « Kubernetes ») : c'est ce texte que la suggestion de
 * candidats rapproche d'un besoin.
 *
 * Ajouter une compétence = ajouter une ligne. Les synonymes sont comparés
 * sans accents ni majuscules, et sur des mots ENTIERS : « Go » ne doit pas se
 * trouver dans « Google », ni « R » dans chaque mot qui contient un r.
 */
/**
 * `famille` regroupe les compétences par thème dans un dossier de compétences
 * (lot « Dossier de compétences ») : c'est le regroupement qu'une IA aurait
 * fait, ici écrit une fois, à la main.
 */
export type CompetenceConnue = { readonly libelle: string; readonly famille: string; readonly synonymes?: readonly string[] };

export const COMPETENCES: readonly CompetenceConnue[] = [
  // --- Langages ---
  { libelle: "Java", famille: "Langages" },
  { libelle: "Kotlin", famille: "Langages" },
  { libelle: "Scala", famille: "Langages" },
  { libelle: "Python", famille: "Langages" },
  { libelle: "JavaScript", famille: "Langages", synonymes: ["js", "ecmascript"] },
  { libelle: "TypeScript", famille: "Langages", synonymes: ["ts"] },
  { libelle: "C#", famille: "Langages", synonymes: ["csharp", "c sharp"] },
  { libelle: ".NET", famille: "Langages", synonymes: ["dotnet", "dot net", "asp.net", ".net core"] },
  { libelle: "C++", famille: "Langages", synonymes: ["cpp"] },
  { libelle: "Go", famille: "Langages", synonymes: ["golang"] },
  { libelle: "Rust", famille: "Langages" },
  { libelle: "PHP", famille: "Langages" },
  { libelle: "Ruby", famille: "Langages" },
  { libelle: "Swift", famille: "Langages" },
  { libelle: "Objective-C", famille: "Langages" },
  { libelle: "R", famille: "Langages", synonymes: ["langage r", "rstudio"] },
  { libelle: "SQL", famille: "Langages" },
  { libelle: "PL/SQL", famille: "Langages", synonymes: ["plsql"] },
  { libelle: "Bash", famille: "Langages", synonymes: ["shell", "scripting shell"] },
  { libelle: "PowerShell", famille: "Langages" },
  { libelle: "COBOL", famille: "Langages" },
  { libelle: "ABAP", famille: "Langages" },
  // --- Front et mobile ---
  { libelle: "React", famille: "Front et mobile", synonymes: ["reactjs", "react.js"] },
  { libelle: "Angular", famille: "Front et mobile", synonymes: ["angularjs"] },
  { libelle: "Vue.js", famille: "Front et mobile", synonymes: ["vuejs", "vue.js 3"] },
  { libelle: "Next.js", famille: "Front et mobile", synonymes: ["nextjs"] },
  { libelle: "Node.js", famille: "Front et mobile", synonymes: ["nodejs", "node"] },
  { libelle: "React Native", famille: "Front et mobile" },
  { libelle: "Flutter", famille: "Front et mobile" },
  { libelle: "Android", famille: "Front et mobile" },
  { libelle: "iOS", famille: "Front et mobile" },
  { libelle: "HTML", famille: "Front et mobile" },
  { libelle: "CSS", famille: "Front et mobile", synonymes: ["sass", "scss"] },
  // --- Frameworks back ---
  { libelle: "Spring", famille: "Frameworks back", synonymes: ["spring boot", "springboot"] },
  { libelle: "Hibernate", famille: "Frameworks back" },
  { libelle: "Django", famille: "Frameworks back" },
  { libelle: "Flask", famille: "Frameworks back" },
  { libelle: "FastAPI", famille: "Frameworks back" },
  { libelle: "Symfony", famille: "Frameworks back" },
  { libelle: "Laravel", famille: "Frameworks back" },
  { libelle: "Quarkus", famille: "Frameworks back" },
  { libelle: "API REST", famille: "Frameworks back", synonymes: ["rest", "restful", "api rest"] },
  { libelle: "GraphQL", famille: "Frameworks back" },
  { libelle: "Microservices", famille: "Frameworks back", synonymes: ["micro-services", "micro services"] },
  // --- Cloud ---
  { libelle: "AWS", famille: "Cloud", synonymes: ["amazon web services"] },
  { libelle: "Azure", famille: "Cloud", synonymes: ["microsoft azure"] },
  { libelle: "Google Cloud", famille: "Cloud", synonymes: ["gcp", "google cloud platform"] },
  { libelle: "OpenShift", famille: "Cloud" },
  { libelle: "OVHcloud", famille: "Cloud", synonymes: ["ovh"] },
  // --- DevOps et infrastructure ---
  { libelle: "Docker", famille: "DevOps et infrastructure" },
  { libelle: "Kubernetes", famille: "DevOps et infrastructure", synonymes: ["k8s"] },
  { libelle: "Helm", famille: "DevOps et infrastructure" },
  { libelle: "Terraform", famille: "DevOps et infrastructure" },
  { libelle: "Ansible", famille: "DevOps et infrastructure" },
  { libelle: "Puppet", famille: "DevOps et infrastructure" },
  { libelle: "Jenkins", famille: "DevOps et infrastructure" },
  { libelle: "GitLab CI", famille: "DevOps et infrastructure", synonymes: ["gitlab-ci", "gitlab ci/cd"] },
  { libelle: "GitHub Actions", famille: "DevOps et infrastructure" },
  { libelle: "Azure DevOps", famille: "DevOps et infrastructure", synonymes: ["azure devops", "vsts"] },
  { libelle: "Git", famille: "DevOps et infrastructure" },
  { libelle: "CI/CD", famille: "DevOps et infrastructure", synonymes: ["ci cd", "intégration continue", "integration continue"] },
  { libelle: "Linux", famille: "DevOps et infrastructure", synonymes: ["unix", "red hat", "redhat", "debian", "ubuntu"] },
  { libelle: "Windows Server", famille: "DevOps et infrastructure" },
  { libelle: "VMware", famille: "DevOps et infrastructure", synonymes: ["vsphere", "esxi"] },
  { libelle: "Prometheus", famille: "DevOps et infrastructure" },
  { libelle: "Grafana", famille: "DevOps et infrastructure" },
  { libelle: "Datadog", famille: "DevOps et infrastructure" },
  { libelle: "ELK", famille: "DevOps et infrastructure", synonymes: ["elasticsearch", "kibana", "logstash", "elastic"] },
  { libelle: "Réseaux", famille: "DevOps et infrastructure", synonymes: ["tcp/ip", "cisco", "routage", "administration réseau"] },
  // --- Données ---
  { libelle: "Spark", famille: "Données", synonymes: ["apache spark", "pyspark"] },
  { libelle: "Hadoop", famille: "Données", synonymes: ["hdfs", "hive"] },
  { libelle: "Kafka", famille: "Données", synonymes: ["apache kafka"] },
  { libelle: "Airflow", famille: "Données", synonymes: ["apache airflow"] },
  { libelle: "Databricks", famille: "Données" },
  { libelle: "Snowflake", famille: "Données" },
  { libelle: "dbt", famille: "Données" },
  { libelle: "Talend", famille: "Données" },
  { libelle: "Informatica", famille: "Données" },
  { libelle: "Azure Data Factory", famille: "Données", synonymes: ["adf", "data factory"] },
  { libelle: "BigQuery", famille: "Données" },
  { libelle: "PostgreSQL", famille: "Données", synonymes: ["postgres"] },
  { libelle: "MySQL", famille: "Données", synonymes: ["mariadb"] },
  { libelle: "Oracle", famille: "Données" },
  { libelle: "SQL Server", famille: "Données", synonymes: ["mssql"] },
  { libelle: "MongoDB", famille: "Données", synonymes: ["mongo"] },
  { libelle: "Redis", famille: "Données" },
  { libelle: "Power BI", famille: "Données", synonymes: ["powerbi"] },
  { libelle: "Tableau Software", famille: "Données", synonymes: ["tableau desktop", "tableau server"] },
  { libelle: "Qlik", famille: "Données", synonymes: ["qlikview", "qlik sense"] },
  { libelle: "Machine Learning", famille: "Données", synonymes: ["ml", "apprentissage automatique"] },
  { libelle: "Deep Learning", famille: "Données", synonymes: ["tensorflow", "pytorch", "keras"] },
  { libelle: "IA générative", famille: "Données", synonymes: ["llm", "genai", "rag"] },
  { libelle: "Data Science", famille: "Données", synonymes: ["data scientist"] },
  { libelle: "Pandas", famille: "Données", synonymes: ["numpy", "scikit-learn", "sklearn"] },
  // --- Sécurité ---
  { libelle: "Cybersécurité", famille: "Sécurité", synonymes: ["cybersecurite", "sécurité informatique", "securite informatique"] },
  { libelle: "SOC", famille: "Sécurité", synonymes: ["siem", "splunk"] },
  { libelle: "Pentest", famille: "Sécurité", synonymes: ["tests d'intrusion", "test d'intrusion"] },
  { libelle: "ISO 27001", famille: "Sécurité" },
  { libelle: "IAM", famille: "Sécurité", synonymes: ["active directory", "okta", "entra id"] },
  // --- ERP et progiciels ---
  { libelle: "SAP", famille: "ERP et progiciels", synonymes: ["s/4hana", "s4hana"] },
  { libelle: "Salesforce", famille: "ERP et progiciels" },
  { libelle: "ServiceNow", famille: "ERP et progiciels" },
  { libelle: "Dynamics 365", famille: "ERP et progiciels", synonymes: ["microsoft dynamics"] },
  { libelle: "SharePoint", famille: "ERP et progiciels" },
  { libelle: "Microsoft 365", famille: "ERP et progiciels", synonymes: ["office 365", "o365"] },
  // --- Méthodes et pilotage ---
  { libelle: "Agile", famille: "Méthodes et pilotage", synonymes: ["agilité", "agilite"] },
  { libelle: "Scrum", famille: "Méthodes et pilotage", synonymes: ["scrum master"] },
  { libelle: "Kanban", famille: "Méthodes et pilotage" },
  { libelle: "SAFe", famille: "Méthodes et pilotage" },
  { libelle: "Jira", famille: "Méthodes et pilotage", synonymes: ["confluence"] },
  { libelle: "ITIL", famille: "Méthodes et pilotage" },
  { libelle: "PMP", famille: "Méthodes et pilotage", synonymes: ["prince2"] },
  { libelle: "Gestion de projet", famille: "Méthodes et pilotage", synonymes: ["chef de projet", "chefferie de projet", "pmo"] },
  { libelle: "Product Owner", famille: "Méthodes et pilotage", synonymes: ["po", "product management"] },
  { libelle: "Business Analyst", famille: "Méthodes et pilotage", synonymes: ["analyste métier", "analyste metier", "amoa", "moa"] },
  { libelle: "Test et recette", famille: "Méthodes et pilotage", synonymes: ["qa", "recette", "selenium", "cypress", "tests automatisés"] },
  { libelle: "Architecture SI", famille: "Méthodes et pilotage", synonymes: ["togaf", "urbanisation du si"] },
  { libelle: "UX/UI", famille: "Méthodes et pilotage", synonymes: ["ux", "ui", "figma"] },
  // --- Industrie et ingénierie ---
  { libelle: "Systèmes embarqués", famille: "Industrie et ingénierie", synonymes: ["embarqué", "embarque", "rtos", "firmware"] },
  { libelle: "Automatisme", famille: "Industrie et ingénierie", synonymes: ["plc", "automate", "siemens tia", "scada"] },
  { libelle: "CATIA", famille: "Industrie et ingénierie" },
  { libelle: "SolidWorks", famille: "Industrie et ingénierie" },
  { libelle: "MATLAB", famille: "Industrie et ingénierie", synonymes: ["simulink"] },
  { libelle: "Électronique", famille: "Industrie et ingénierie", synonymes: ["électronique numérique", "conception électronique"] },
  { libelle: "Qualité (ISO 9001)", famille: "Industrie et ingénierie", synonymes: ["iso 9001", "amélioration continue", "lean six sigma"] },
];

export const AVIS_ENTRETIEN = [
  { valeur: "GO", libelle: "Go", ton: "succes" },
  { valeur: "NO_GO", libelle: "No go", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type AvisEntretien = (typeof AVIS_ENTRETIEN)[number]["valeur"];

/** Pourquoi un entretien conclut à un no go : alimente le tableau de bord. */
export const MOTIFS_NO_GO = [
  { valeur: "TECHNIQUE", libelle: "Niveau technique", ton: "danger" },
  { valeur: "SAVOIR_ETRE", libelle: "Savoir-être", ton: "danger" },
  { valeur: "PRETENTION", libelle: "Prétention trop élevée", ton: "attention" },
  { valeur: "DISPONIBILITE", libelle: "Disponibilité", ton: "attention" },
  { valeur: "AUTORISATION", libelle: "Autorisation de travail", ton: "attention" },
  { valeur: "MOTIVATION", libelle: "Motivation", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type MotifNoGo = (typeof MOTIFS_NO_GO)[number]["valeur"];

/**
 * Positionnement sur un besoin client (section 3 bis, « Business ») : le CV
 * part chez le client (lot 10a), le RT présente le candidat, le client le
 * retient (R+) ou le refuse.
 */
export const ETAPES_POSITIONNEMENT = [
  {
    valeur: "SHOOTE",
    libelle: "CV envoyé",
    ton: "info",
    aide: "Le CV est parti chez le client ; pas encore de RT.",
  },
  { valeur: "RT", libelle: "RT", ton: "accent", aide: "Candidat présenté au client sur ce besoin." },
  { valeur: "R_PLUS", libelle: "R+", ton: "succes", aide: "Le client retient le candidat." },
  { valeur: "REFUSE", libelle: "Refusé", ton: "danger", aide: "Le client écarte le candidat — motif exigé." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type EtapePositionnement = (typeof ETAPES_POSITIONNEMENT)[number]["valeur"];

export const MOTIFS_REFUS = [
  { valeur: "PROFIL_CLIENT", libelle: "Profil écarté par le client", ton: "danger" },
  { valeur: "TARIF", libelle: "Tarif", ton: "attention" },
  { valeur: "AUTRE_RETENU", libelle: "Un autre candidat retenu", ton: "neutre" },
  { valeur: "DESISTEMENT", libelle: "Désistement du candidat", ton: "attention" },
  { valeur: "DISPONIBILITE", libelle: "Disponibilité incompatible", ton: "attention" },
  { valeur: "BESOIN_CLOS", libelle: "Besoin perdu ou annulé", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type MotifRefus = (typeof MOTIFS_REFUS)[number]["valeur"];

export const TYPES_DOCUMENT = [
  { valeur: "CV", libelle: "CV", ton: "info", aide: "Exigé pour valider la fiche, et pour tout RT." },
  {
    valeur: "DOSSIER_COMPETENCES",
    libelle: "Dossier de compétences",
    ton: "accent",
    aide: "Le CV mis en forme VECTIO, envoyé au client.",
  },
  { valeur: "CONTRAT", libelle: "Contrat signé", ton: "succes", aide: "Exigé pour passer en RH+." },
  {
    valeur: "TITRE_SEJOUR",
    libelle: "Titre de séjour",
    ton: "attention",
    aide: "Demandé à RH+ seulement, quand l'autorisation de travail en dépend.",
  },
  {
    valeur: "ORDRE_MISSION",
    libelle: "Ordre de mission",
    ton: "premium",
    aide: "Exigé pour le D+ : sans lui, la mission ne démarre pas.",
  },
  {
    // Corrections terrain V1 (26/11/2026) : facultative pour l'instant, avec un
    // rappel au D+. Elle deviendra exigée — et pourra être GÉNÉRÉE par le CRM —
    // avec le lot Documents de mission.
    // Lot 11a : « PTF » à la lecture, technique et FINANCIÈRE. La valeur
    // stockée reste PTC (règle 14) : elle est en base et au journal.
    valeur: "PTC",
    libelle: "PTF",
    ton: "accent",
    aide: "Proposition technique et financière, déposée au R+ ou au D+. Facultative pour l'instant.",
  },
  { valeur: "AVENANT", libelle: "Avenant", ton: "accent", aide: "Renouvellement signé d'une mission." },
  {
    // Lot « Documents de mission » : le compte rendu de suivi, généré depuis
    // les points de suivi Qualité de la mission.
    valeur: "SUIVI_MISSION",
    libelle: "Suivi de mission",
    ton: "accent",
    aide: "Compte rendu des points de suivi de la mission.",
  },
  {
    // Lot « Pré-remplissage » : un export PDF LinkedIn déposé pour un candidat
    // qui a DÉJÀ un CV. Il ne le remplace pas (décision de Louis du
    // 02/12/2026) — sans CV, l'export est rangé comme CV.
    valeur: "PROFIL_LINKEDIN",
    libelle: "Profil LinkedIn",
    ton: "accent",
    aide: "Export PDF du profil LinkedIn, rangé à côté du CV sans le remplacer.",
  },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
  // Q3b : déposés par le dossier RH seulement, jamais par le dépôt ordinaire,
  // et lus par la ligne hiérarchique et les RH — pas par tout le vivier.
  { valeur: "BILAN_SIGNE", libelle: "Bilan annuel signé", ton: "premium" },
  { valeur: "ENTRETIEN_PARCOURS_SIGNE", libelle: "Compte rendu d'entretien de parcours", ton: "premium" },
  // 09/12/2026 : les supports d'entretien GÉNÉRÉS depuis la fiche consultant
  // (modèle de sa société), à imprimer et faire signer. Même lecture que le
  // dossier RH ; la version signée se dépose comme Bilan ou Entretien signé.
  { valeur: "ENTRETIEN_ANNUEL", libelle: "Support d'entretien annuel", ton: "premium" },
  { valeur: "ENTRETIEN_PROFESSIONNEL", libelle: "Support d'entretien professionnel", ton: "premium" },
  // --- Lot 11b : les contrats, générés au bon moment (plan, étape 2) ---
  { valeur: "PROMESSE_EMBAUCHE", libelle: "Promesse d'embauche", ton: "accent", aide: "Générée à la Propal, puis signée." },
  { valeur: "PERIODE_ESSAI", libelle: "Courrier de période d'essai", ton: "accent", aide: "Fin ou renouvellement de la période d'essai." },
  { valeur: "ANNEXE_VARIABLE", libelle: "Annexe variable", ton: "premium", aide: "Le barème du poste, au contrat du collaborateur." },
  { valeur: "MATERIEL", libelle: "Prêt ou restitution de matériel", ton: "neutre" },
  // --- Lot 11b : la vigilance d'un sous-traitant (L8222-1, D8222-5) ---
  {
    valeur: "ATTESTATION_VIGILANCE",
    libelle: "Attestation de vigilance URSSAF",
    ton: "attention",
    aide: "Datée ; à renouveler tous les six mois tant que la mission court.",
  },
  {
    valeur: "IMMATRICULATION",
    libelle: "Preuve d'immatriculation",
    ton: "attention",
    aide: "Kbis, avis de situation INSEE (SIRENE) ou carte d'artisan de moins de trois mois ; pour un porté, le Kbis de la société de portage. Tous les six mois.",
  },
  {
    valeur: "LISTE_SALARIES_ETRANGERS",
    libelle: "Liste des salariés étrangers",
    ton: "attention",
    aide: "Société de portage seulement (D8254-2) ; tous les six mois.",
  },
  {
    // 09/12/2026 (décision de Louis) : exigée avant le contrat de sous-traitance.
    valeur: "ATTESTATION_FISCALE",
    libelle: "Attestation de régularité fiscale",
    ton: "attention",
    aide: "Exigée avant le contrat de sous-traitance ; à renouveler tous les six mois.",
  },
  {
    valeur: "ATTESTATION_RC_PRO",
    libelle: "Attestation RC professionnelle",
    ton: "attention",
    aide: "Exigée avant le contrat de sous-traitance (09/12/2026) ; à renouveler tous les six mois.",
  },
  // --- Lot 11b : le contrat client, rattaché au COMPTE ---
  { valeur: "CONTRAT_CLIENT", libelle: "Contrat client", ton: "info", aide: "Contrat-cadre, référencement : rappel deux mois avant l'échéance." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeDocument = (typeof TYPES_DOCUMENT)[number]["valeur"];

/** Q3b : les pièces du dossier RH. Elles ne suivent pas la règle ordinaire de la fiche. */
export const TYPES_DOCUMENT_RH: readonly TypeDocument[] = ["BILAN_SIGNE", "ENTRETIEN_PARCOURS_SIGNE", "ENTRETIEN_ANNUEL", "ENTRETIEN_PROFESSIONNEL"];

export function estDocumentRh(type: string): boolean {
  return (TYPES_DOCUMENT_RH as readonly string[]).includes(type);
}

/**
 * Lot 11a — le statut d'un document (ISO 9001, 7.5). Un document GÉNÉRÉ naît
 * BROUILLON ; il passe ENVOYÉ d'un geste ; la pièce SIGNÉE est celle qu'on
 * DÉPOSE ensuite — un document généré ne devient jamais « signé » (règle 47).
 */
export const STATUTS_DOCUMENT = [
  { valeur: "BROUILLON", libelle: "Brouillon", ton: "neutre", aide: "Généré par le CRM, pas encore envoyé." },
  { valeur: "ENVOYE", libelle: "Envoyé", ton: "info", aide: "Généré et envoyé, en attente de la pièce signée." },
  { valeur: "SIGNE", libelle: "Signé", ton: "succes", aide: "La pièce signée, déposée." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutDocument = (typeof STATUTS_DOCUMENT)[number]["valeur"];

/**
 * Les pièces qui se SIGNENT : déposées, elles naissent « signées ». Les autres
 * (un CV, un titre de séjour) n'ont pas de statut : la signature n'y a pas de sens.
 */
export const TYPES_DOCUMENT_SIGNES: readonly TypeDocument[] = [
  "CONTRAT",
  "ORDRE_MISSION",
  "PTC",
  "AVENANT",
  "SUIVI_MISSION",
  "BILAN_SIGNE",
  "ENTRETIEN_PARCOURS_SIGNE",
  // Lot 11b
  "PROMESSE_EMBAUCHE",
  "PERIODE_ESSAI",
  "ANNEXE_VARIABLE",
  "MATERIEL",
  "CONTRAT_CLIENT",
];

/**
 * Lot 11b : les pièces qui ont LEUR chemin de dépôt, jamais le dépôt
 * ordinaire de la fiche candidat — la vigilance se dépose sur la mission
 * (avec sa date), le contrat client sur le compte (avec son échéance),
 * l'annexe variable sur le collaborateur.
 */
export const TYPES_DOCUMENT_A_PART: readonly TypeDocument[] = [
  "ATTESTATION_VIGILANCE",
  "IMMATRICULATION",
  "LISTE_SALARIES_ETRANGERS",
  "ATTESTATION_RC_PRO",
  "CONTRAT_CLIENT",
  "ANNEXE_VARIABLE",
];

/** Le statut d'un document à sa naissance : généré, déposé et signé, ou sans objet. */
export function statutALaNaissance(type: string, genere: boolean): StatutDocument | null {
  if (genere) return "BROUILLON";
  return (TYPES_DOCUMENT_SIGNES as readonly string[]).includes(type) ? "SIGNE" : null;
}

/** Ce que le dépôt ORDINAIRE propose et accepte : tout sauf les pièces RH. */
export const TYPES_DOCUMENT_DEPOSABLES = TYPES_DOCUMENT.filter(
  (type) => !estDocumentRh(type.valeur) && !(TYPES_DOCUMENT_A_PART as readonly string[]).includes(type.valeur),
);

// -----------------------------------------------------------------------------
//  Lot 11b — les données d'un contrat, et où un modèle est proposé
// -----------------------------------------------------------------------------

export const STATUTS_CADRE = [
  { valeur: "CADRE", libelle: "Cadre", ton: "info" },
  { valeur: "NON_CADRE", libelle: "Non cadre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const CONTRATS_TRAVAIL = [
  { valeur: "CDI", libelle: "CDI", ton: "succes" },
  { valeur: "CDD", libelle: "CDD", ton: "attention", aide: "Sa date de fin et son motif sont exigés." },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Les motifs de recours au CDD du Code du travail (L1242-2), dans les mots du métier. */
export const MOTIFS_CDD = [
  { valeur: "REMPLACEMENT", libelle: "Remplacement d'un salarié absent", ton: "neutre" },
  { valeur: "ACCROISSEMENT", libelle: "Accroissement temporaire d'activité", ton: "neutre" },
  { valeur: "OBJET_DEFINI", libelle: "Contrat à objet défini", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre motif légal", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * OÙ UN MODÈLE DE LA BIBLIOTHÈQUE EST PROPOSÉ (plan, étapes 1 et 2), et la
 * fiche qui le remplit. Un modèle sans étape se range et se consulte, il ne
 * se génère nulle part.
 */
export const ETAPES_MODELE = [
  { valeur: "PROPAL", libelle: "Propal", ton: "accent", aide: "Promesse d'embauche, depuis la fiche candidat." },
  { valeur: "RH_PLUS", libelle: "RH+", ton: "accent", aide: "Contrat de travail, depuis la fiche candidat." },
  { valeur: "D_PLUS", libelle: "D+ (sous-traitance)", ton: "accent", aide: "Contrat de sous-traitance, depuis la mission." },
  { valeur: "FIN_PERIODE_ESSAI", libelle: "Fin de période d'essai", ton: "accent", aide: "Courrier, depuis la fiche du consultant." },
  { valeur: "RENOUVELLEMENT", libelle: "Renouvellement", ton: "accent", aide: "Avenant, depuis la mission." },
  { valeur: "VARIABLE", libelle: "Variable", ton: "premium", aide: "Annexe variable, depuis le collaborateur." },
  { valeur: "PRET_MATERIEL", libelle: "Prêt de matériel", ton: "neutre", aide: "Depuis le consultant ou le collaborateur." },
  { valeur: "RESTITUTION_MATERIEL", libelle: "Restitution de matériel", ton: "neutre", aide: "Depuis le consultant ou le collaborateur." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type EtapeModele = (typeof ETAPES_MODELE)[number]["valeur"];

/** Le statut (salarié, freelance, portage) qu'un modèle peut exiger : `TYPES_CONTRAT` sans « les deux ». */
export const CONDITIONS_STATUT = TYPES_CONTRAT.filter((type) => type.valeur !== "LES_DEUX");

// -----------------------------------------------------------------------------
//  Missions
// -----------------------------------------------------------------------------

/**
 * Cycle de vie d'une mission (docs/VISION.md, section 3 bis).
 *
 *   Besoin → RT → R+ → « À démarrer » → D+ → « En cours » → « Terminée »
 *                              └→ « Annulée avant démarrage »
 *
 * Les CONDITIONS de passage vivent dans `src/lib/services/missions.ts`, comme
 * celles du recrutement vivent dans `recrutement.ts` : un référentiel dit les
 * valeurs et leurs libellés, jamais les règles.
 */
export const STATUTS_MISSION = [
  {
    valeur: "A_DEMARRER",
    libelle: "À démarrer",
    ton: "info",
    aide: "Créée au R+. Le consultant est retenu, il n'a pas encore commencé.",
  },
  {
    valeur: "EN_COURS",
    libelle: "En cours",
    ton: "succes",
    aide: "Le consultant a démarré (D+). C'est ce qui produit du chiffre d'affaires.",
  },
  {
    valeur: "TERMINEE",
    libelle: "Terminée",
    ton: "neutre",
    aide: "La mission est allée à son terme, ou s'est arrêtée — avec un motif.",
  },
  {
    valeur: "ANNULEE_AVANT_DEMARRAGE",
    libelle: "Annulée avant démarrage",
    ton: "danger",
    aide: "Le consultant n'a jamais commencé. Le besoin est rouvert.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutMission = (typeof STATUTS_MISSION)[number]["valeur"];

/**
 * Pourquoi un consultant retenu n'a jamais démarré. Exigé pour annuler : sans
 * motif, l'analyse des R+ perdus entre le « oui » du client et le premier jour
 * du consultant serait impossible.
 */
export const MOTIFS_ANNULATION_MISSION = [
  { valeur: "DESISTEMENT_CONSULTANT", libelle: "Désistement du consultant", ton: "attention" },
  { valeur: "PROJET_GELE", libelle: "Projet gelé ou reporté", ton: "neutre" },
  { valeur: "BUDGET_ANNULE", libelle: "Budget annulé", ton: "danger" },
  { valeur: "AUTRE_PRESTATAIRE", libelle: "Le client a retenu un autre prestataire", ton: "danger" },
  // 17/12/2026 (décision de Louis) : un R+ posé par un mauvais clic se défait
  // par le retour arrière R+ → RT, qui annule la mission avec ce motif.
  { valeur: "ERREUR_SAISIE", libelle: "Erreur de saisie", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type MotifAnnulationMission = (typeof MOTIFS_ANNULATION_MISSION)[number]["valeur"];

/** Pourquoi une mission s'est arrêtée. Exigé pour la terminer. */
export const MOTIFS_FIN_MISSION = [
  { valeur: "FIN_PROJET", libelle: "Fin du projet", ton: "succes", aide: "Terme normal : la mission est allée au bout." },
  { valeur: "NON_RENOUVELLEMENT", libelle: "Non-renouvellement", ton: "attention" },
  { valeur: "DEPART_CONSULTANT", libelle: "Départ du consultant", ton: "attention" },
  { valeur: "INSATISFACTION_CLIENT", libelle: "Insatisfaction du client", ton: "danger" },
  { valeur: "REINTERNALISATION", libelle: "Réinternalisation du poste", ton: "neutre" },
  // Lot « Variable » : une rupture de période d'essai fait TOUJOURS perdre la
  // prime du D+, quel que soit le nombre de jours déjà travaillés.
  {
    valeur: "RUPTURE_PERIODE_ESSAI",
    libelle: "Rupture de la période d'essai",
    ton: "danger",
    aide: "Le consultant ou VECTIO a mis fin à la période d'essai. La prime du D+ est perdue.",
  },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type MotifFinMission = (typeof MOTIFS_FIN_MISSION)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Origine d'un besoin et appel d'offres (09/12/2026, indicateurs qualité)
// -----------------------------------------------------------------------------

/** Les deux listes réglables d'un besoin (`listes_besoin`). */
export const LISTES_BESOIN = ["ORIGINE", "PLATEFORME"] as const;
export type ListeBesoin = (typeof LISTES_BESOIN)[number];

/**
 * L'origine d'un besoin d'avant, importé ou créé automatiquement (mode
 * appel, API) : technique, elle ne se choisit pas.
 */
export const ORIGINE_NON_RENSEIGNEE = "NON_RENSEIGNE";
export const LIBELLE_ORIGINE_NON_RENSEIGNEE = "Non renseigné";

/** Ces origines cochent d'office la case « Appel d'offres ». */
export const ORIGINES_APPEL_OFFRES: readonly string[] = ["PLATEFORME", "AO_PUBLIC"];
/** Cette origine demande sa plateforme. */
export const ORIGINE_PLATEFORME = "PLATEFORME";

export const REPONSES_AO = [
  { valeur: "OUI", libelle: "Répondu", ton: "succes" },
  { valeur: "NON", libelle: "Pas répondu", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const RESULTATS_AO = [
  { valeur: "GAGNE", libelle: "Gagné", ton: "succes" },
  { valeur: "PERDU", libelle: "Perdu", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

// -----------------------------------------------------------------------------
//  Registres qualité (09/12/2026, MGT-TAB-001)
// -----------------------------------------------------------------------------

export const TYPES_ENQUETE_INTERNE = [
  { valeur: "COLLABORATEURS", libelle: "Satisfaction des collaborateurs (/5)", ton: "info" },
  { valeur: "SMQ", libelle: "Perception du système qualité (/10)", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** La note maximale de chaque enquête interne, en centièmes. */
export const NOTE_MAX_ENQUETE_INTERNE: Record<string, number> = { COLLABORATEURS: 500, SMQ: 1000 };

export const TYPES_REUNION_QUALITE = [
  { valeur: "PILOTAGE", libelle: "Réunion de pilotage", ton: "info" },
  { valeur: "REVUE_DIRECTION", libelle: "Revue de direction", ton: "premium" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const STATUTS_DECISION_QUALITE = [
  { valeur: "A_FAIRE", libelle: "À faire", ton: "neutre" },
  { valeur: "EN_COURS", libelle: "En cours", ton: "info" },
  { valeur: "FAITE", libelle: "Faite", ton: "succes" },
  { valeur: "ABANDONNEE", libelle: "Abandonnée", ton: "attention" },
] as const satisfies readonly EntreeReferentiel<string>[];

// -----------------------------------------------------------------------------
//  Suivi d'activité
// -----------------------------------------------------------------------------

export const TYPES_ACTIVITE = [
  { valeur: "APPEL", libelle: "Appel", ton: "info" },
  { valeur: "EMAIL", libelle: "Email", ton: "accent" },
  { valeur: "LINKEDIN", libelle: "Message LinkedIn", ton: "premium" },
  { valeur: "SMS", libelle: "SMS", ton: "info", aide: "Échange par SMS, avec un candidat surtout." },
  { valeur: "RDV", libelle: "Rendez-vous", ton: "succes" },
  { valeur: "VISIO", libelle: "Visioconférence", ton: "succes" },
  {
    valeur: "ENTRETIEN",
    libelle: "Entretien",
    ton: "premium",
    aide: "Entretien de qualification avec un candidat, ou entretien client.",
  },
  {
    valeur: "NOTE",
    libelle: "Note",
    ton: "neutre",
    aide: "Information à consigner sans échange avec le contact.",
  },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeActivite = (typeof TYPES_ACTIVITE)[number]["valeur"];

/**
 * L'entonnoir business du groupe (docs/VISION.md, section 3 bis) :
 *
 *   Cold call → P+ → RDV → RT → R+ → D+
 *
 * DEPUIS LE LOT 10a, P+ ET RDV SONT LES DEUX MOMENTS D'UN MÊME RENDEZ-VOUS :
 * le P+ quand il est PRIS, le RDV quand il est RÉALISÉ — chez un prospect
 * comme chez un client. L'étape stockée sur l'échange est donc `P_PLUS` pour
 * tout rendez-vous business, et le RDV se lit sur son état
 * (`ETATS_RENDEZ_VOUS`). La valeur `RDV` reste ici pour l'affichage et les
 * filtres : aucune fiche ne la porte plus.
 *
 * Ce qui distingue un prospect d'un client est l'ÉTIQUETTE du rendez-vous
 * (`NATURES_COMPTE`), figée quand il est pris. Ceci remplace l'ancienne
 * règle « P+ chez un prospect, RDV chez un client ».
 */
export const ETAPES_BUSINESS = [
  {
    valeur: "COLD_CALL",
    libelle: "Cold call",
    ton: "neutre",
    aide: "Appel de prospection sortant, chez un compte qui n'est pas encore client.",
  },
  {
    valeur: "P_PLUS",
    libelle: "P+",
    ton: "accent",
    aide: "Rendez-vous PRIS (au téléphone, par email…), chez un prospect ou un client.",
  },
  {
    valeur: "RDV",
    libelle: "RDV",
    ton: "info",
    aide: "Rendez-vous RÉALISÉ : il a eu lieu.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * La vie d'un rendez-vous (lot 10a). Un P+ devient RDV quand il a eu lieu,
 * ou passe « annulé » / « non honoré » — il reste alors compté comme P+
 * (on a bien obtenu le rendez-vous), jamais comme RDV.
 */
export const ETATS_RENDEZ_VOUS = [
  // 18/12/2026 (décision de Louis) : des libellés qui se lisent seuls sur
  // une carte d'échange. Les valeurs ne changent pas (règle 14).
  { valeur: "PRIS", libelle: "RDV planifié", ton: "accent", aide: "Le rendez-vous est posé ; il n'a pas encore eu lieu." },
  { valeur: "REALISE", libelle: "RDV effectué", ton: "succes", aide: "Le rendez-vous a eu lieu." },
  { valeur: "ANNULE", libelle: "RDV annulé", ton: "neutre", aide: "Annulé avant d'avoir lieu." },
  { valeur: "NON_HONORE", libelle: "RDV non honoré (client absent)", ton: "danger", aide: "Le client n'est pas venu." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type EtatRendezVous = (typeof ETATS_RENDEZ_VOUS)[number]["valeur"];

/**
 * L'ÉTAT D'UN RENDEZ-VOUS DANS « MES RDV » (Tableau de bord, décision de Louis
 * du 16/12/2026). Mêmes valeurs que `ETATS_RENDEZ_VOUS` — seul le LIBELLÉ
 * change, celui que l'équipe emploie (règle 14). Aucun état « Reporté » : un
 * rendez-vous déplacé garde son état et change de date.
 */
export const ETATS_MES_RENDEZ_VOUS = [
  { valeur: "PRIS", libelle: "Prévu", ton: "neutre" },
  { valeur: "REALISE", libelle: "Effectué", ton: "succes" },
  { valeur: "NON_HONORE", libelle: "No-show", ton: "danger" },
  { valeur: "ANNULE", libelle: "Annulé", ton: "danger" },
] as const satisfies readonly (EntreeReferentiel<string> & { valeur: EtatRendezVous })[];

/** Les issues d'un rendez-vous pris, que la relance propose. */
export const ISSUES_RENDEZ_VOUS = ["REALISE", "ANNULE", "NON_HONORE"] as const;
export type IssueRendezVous = (typeof ISSUES_RENDEZ_VOUS)[number];

/**
 * L'étiquette d'un rendez-vous : ce qu'était le compte QUAND il a été pris.
 * Client = au moins un D+, ou déclaré client avant le CRM. Aucune saisie.
 */
export const NATURES_COMPTE = [
  { valeur: "PROSPECT", libelle: "Prospect", ton: "accent", aide: "Le compte n'avait encore jamais eu de D+." },
  { valeur: "CLIENT", libelle: "Client", ton: "succes", aide: "Le compte avait déjà eu un D+, ou était client avant le CRM." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type NatureCompte = (typeof NATURES_COMPTE)[number]["valeur"];

/** Le filtre prospect / client des écrans de pilotage. */
export const FILTRES_NATURE = [
  { valeur: "TOUS", libelle: "Prospects et clients", ton: "neutre" },
  { valeur: "PROSPECT", libelle: "Prospects", ton: "accent" },
  { valeur: "CLIENT", libelle: "Clients", ton: "succes" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type FiltreNature = (typeof FILTRES_NATURE)[number]["valeur"];

export type EtapeBusiness = (typeof ETAPES_BUSINESS)[number]["valeur"];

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
export const STATUT_TACHE_PAR_DEFAUT = "A_FAIRE" satisfies StatutTache;


// -----------------------------------------------------------------------------
//  Imports
// -----------------------------------------------------------------------------

export const STATUTS_IMPORT = [
  { valeur: "EN_COURS", libelle: "En cours", ton: "info" },
  { valeur: "TERMINE", libelle: "Terminé", ton: "succes" },
  { valeur: "ECHOUE", libelle: "Échoué", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutImport = (typeof STATUTS_IMPORT)[number]["valeur"];

/** Ce qu'alimente un fichier importé : il décide des champs et des règles. */
export const OBJETS_IMPORT = [
  {
    valeur: "CONTACT",
    libelle: "Contacts",
    ton: "info",
    aide: "Exports Evaboot, FullEnrich ou Sales Navigator : des prospects et leurs entreprises.",
  },
  {
    valeur: "CANDIDAT",
    libelle: "Candidats",
    ton: "accent",
    aide: "Un fichier de suivi du recrutement : le vivier de candidats.",
  },
  {
    valeur: "SIGNAL",
    libelle: "Signaux",
    ton: "premium",
    aide: "L'export d'un outil de veille : qui recrute, qui lève des fonds, et à quelle date. Chaque signal devient une entreprise et une tâche à faire.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type ObjetImport = (typeof OBJETS_IMPORT)[number]["valeur"];

/**
 * Lit l'objet d'un import : celui d'un lot en base, ou celui que demande
 * l'adresse (`/import?objet=SIGNAL`). Une valeur inconnue retombe sur les
 * contacts plutôt que d'ouvrir un écran vide.
 */
export function lireObjetImport(valeur: string | null | undefined): ObjetImport {
  const trouve = OBJETS_IMPORT.find((entree) => entree.valeur === valeur);
  return trouve ? trouve.valeur : "CONTACT";
}

/**
 * Ce qu'un signal de prospection annonce.
 *
 * Le type ne sert pas à classer pour classer : il fait le TITRE de la tâche
 * (« Levée de fonds — 12 M€ série B »), donc ce que l'ingénieur d'affaires
 * lit dans « À faire » sans ouvrir la fiche. Un fichier qui écrit autre chose
 * tombe sur AUTRE plutôt que d'être refusé : un signal mal rangé reste un
 * signal.
 */
export const TYPES_SIGNAL = [
  {
    valeur: "RECRUTEMENT",
    libelle: "Recrutement",
    ton: "premium",
    aide: "L'entreprise publie des offres : c'est le signal le plus direct pour nous.",
  },
  { valeur: "LEVEE_DE_FONDS", libelle: "Levée de fonds", ton: "succes" },
  {
    valeur: "NOMINATION",
    libelle: "Nomination",
    ton: "accent",
    aide: "Un nouvel arrivant à un poste de décision : une porte qui s'ouvre.",
  },
  { valeur: "CROISSANCE", libelle: "Croissance", ton: "info", aide: "Ouverture de site, acquisition, nouveau marché." },
  { valeur: "APPEL_OFFRES", libelle: "Appel d'offres", ton: "attention" },
  // Lot « Intelligence de compte » : la demande de prestation EXPLICITE —
  // avec l'appel d'offres, le seul signal qui pèse ×1,5 dans le score de
  // compte (une offre d'emploi prouve une activité, pas un achat de
  // prestation ; décision de Louis du 25/11/2026).
  {
    valeur: "BESOIN_PRESTATION",
    libelle: "Besoin de prestation",
    ton: "attention",
    aide: "L'entreprise cherche explicitement un prestataire ou des consultants externes.",
  },
  { valeur: "AUTRE", libelle: "Autre signal", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeSignal = (typeof TYPES_SIGNAL)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Lot « Intelligence de compte » : la carte d'un compte
// -----------------------------------------------------------------------------

/**
 * Le rôle d'une personne dans la chaîne d'influence d'un compte. Il dit QUI
 * approcher et dans quel ordre : un décideur qu'on ne connaît pas est le
 * premier trou de la carte.
 */
export const ROLES_INFLUENCE = [
  { valeur: "DECIDEUR", libelle: "Décideur", ton: "premium", aide: "Signe ou arbitre le recours à la prestation." },
  { valeur: "PRESCRIPTEUR", libelle: "Prescripteur", ton: "accent", aide: "Exprime le besoin et recommande un prestataire." },
  { valeur: "ACHETEUR", libelle: "Acheteur", ton: "info", aide: "Achats, référencement, négociation du contrat." },
  { valeur: "UTILISATEUR", libelle: "Utilisateur", ton: "neutre", aide: "Travaille au quotidien avec nos consultants." },
  { valeur: "SPONSOR", libelle: "Sponsor", ton: "succes", aide: "Nous soutient en interne et peut nous présenter." },
  { valeur: "BLOQUEUR", libelle: "Bloqueur", ton: "danger", aide: "Freine ou s'oppose à notre arrivée." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type RoleInfluence = (typeof ROLES_INFLUENCE)[number]["valeur"];

/**
 * Le niveau de relation, du plus faible au plus fort — L'ORDRE COMPTE : il
 * sert à comparer (`src/lib/relation.ts`). Seul « en confiance » se déclare ;
 * les autres se calculent sur les échanges (décision du 25/11/2026).
 */
export const NIVEAUX_RELATION = [
  { valeur: "INCONNU", libelle: "Inconnu", ton: "neutre", aide: "Personne n'est encore nommé à ce poste." },
  { valeur: "IDENTIFIE", libelle: "Identifié", ton: "neutre", aide: "La personne est connue, aucun échange encore." },
  { valeur: "CONTACTE", libelle: "Contacté", ton: "info", aide: "Un appel décroché, un email ou un message échangé." },
  { valeur: "RENCONTRE", libelle: "Rencontré", ton: "accent", aide: "Un rendez-vous a eu lieu." },
  { valeur: "EN_CONFIANCE", libelle: "En confiance", ton: "succes", aide: "Déclaré : la relation permet de tout se dire." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type NiveauRelation = (typeof NIVEAUX_RELATION)[number]["valeur"];

/** Ce qu'on peut DÉCLARER du niveau de relation : la confiance, rien d'autre. */
export const RELATIONS_DECLARABLES = NIVEAUX_RELATION.filter((niveau) => niveau.valeur === "EN_CONFIANCE");

/**
 * La famille d'une direction. Le libellé exact (« DSI Groupe », « Direction
 * des systèmes d'information Retail ») reste libre dans `departement` ; la
 * famille permet de comparer une carte à la liste des directions ATTENDUES
 * (Réglages du pilotage) et d'en voir les trous.
 */
export const FAMILLES_DIRECTION = [
  { valeur: "DIRECTION_GENERALE", libelle: "Direction générale", ton: "premium" },
  { valeur: "DSI", libelle: "DSI / informatique", ton: "accent", aide: "DSI, RSSI, CTO, infrastructure, production." },
  { valeur: "DATA_DIGITAL", libelle: "Data / digital", ton: "info" },
  { valeur: "ACHATS", libelle: "Achats", ton: "attention" },
  { valeur: "METIER", libelle: "Directions métier", ton: "succes" },
  { valeur: "FINANCE", libelle: "Finance", ton: "neutre" },
  { valeur: "RH", libelle: "Ressources humaines", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre direction", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type FamilleDirection = (typeof FAMILLES_DIRECTION)[number]["valeur"];

/**
 * L'accord d'un candidat pour qu'on contacte un ancien manager qu'il a cité.
 * SANS « OUI », AUCUNE PRISE DE RÉFÉRENCE (règle RGPD du lot) : le service la
 * refuse, et la carte ne propose pas le contact pour une référence.
 */
/**
 * LA PRISE DE RÉFÉRENCE D'UN CANDIDAT (21/12/2026). « À prendre » et « À
 * relancer » attendent un appel (Ma journée les montre au porteur) ; « Prise »
 * et « Pas de réponse » sont des issues.
 */
export const STATUTS_REFERENCE = [
  { valeur: "A_PRENDRE", libelle: "À prendre", ton: "attention" },
  { valeur: "PRISE", libelle: "Prise", ton: "succes" },
  { valeur: "PAS_DE_REPONSE", libelle: "Pas de réponse", ton: "neutre" },
  { valeur: "A_RELANCER", libelle: "À relancer", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Les statuts qui attendent encore un appel : la famille « Références à prendre ». */
export const STATUTS_REFERENCE_EN_ATTENTE = ["A_PRENDRE", "A_RELANCER"] as const;

export const ACCORDS_REFERENCE = [
  { valeur: "A_DEMANDER", libelle: "À demander", ton: "attention" },
  { valeur: "OUI", libelle: "Accepte qu'on le contacte", ton: "succes" },
  { valeur: "NON", libelle: "Refuse", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type AccordReference = (typeof ACCORDS_REFERENCE)[number]["valeur"];

/**
 * D'où vient une tâche que personne n'a saisie à la main.
 *
 * Même rôle que `SOURCES_ECHANGE` pour les échanges, et même raison de ne pas
 * les confondre avec `ORIGINES_ECRITURE` : celle-ci dit de quel OUTIL vient
 * l'information, l'autre par quel CANAL l'écriture est arrivée.
 */
export const SOURCES_TACHE = [
  {
    valeur: "RADAR",
    libelle: "Radar de prospection",
    ton: "premium",
    aide: "Tâche née d'un signal importé, et non d'une décision prise devant l'écran.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type SourceTache = (typeof SOURCES_TACHE)[number]["valeur"];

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
  // 11/12/2026 : une liste créée depuis une sélection du Mode appel naît avec
  // des centaines de contacts d'un clic — qui l'a créée, et quand, se trace.
  { valeur: "LISTE", libelle: "Liste de prospection", ton: "neutre" },
  // Depuis le lot 3a : une fiche utilisateur se crée toute seule à la
  // première connexion, et son rôle décide de ce qu'elle peut faire. Qui a
  // nommé qui administrateur, et quand, doit laisser une trace.
  { valeur: "UTILISATEUR", libelle: "Utilisateur", ton: "neutre" },
  // Depuis le lot 8, les droits sont une DONNÉE : cocher une case sur une
  // habilitation donne une permission de plus à tous ceux qui la portent,
  // sans livraison et sans que rien ne bouge à l'écran. C'est l'écriture la
  // plus lourde de conséquences du CRM, donc la plus nécessaire à tracer.
  { valeur: "HABILITATION", libelle: "Habilitation", ton: "neutre" },
  // L'organigramme décide de qui voit quoi (règle 17) : un rattachement
  // changé en silence rendrait un cloisonnement inexplicable.
  { valeur: "AGENCE", libelle: "Agence", ton: "neutre" },
  { valeur: "CANDIDAT", libelle: "Candidat", ton: "accent" },
  { valeur: "POSITIONNEMENT", libelle: "Positionnement", ton: "premium" },
  { valeur: "DOCUMENT", libelle: "Document", ton: "neutre" },
  { valeur: "ENTRETIEN", libelle: "Entretien", ton: "premium" },
  { valeur: "MISSION", libelle: "Mission", ton: "succes" },
  { valeur: "RENOUVELLEMENT", libelle: "Renouvellement", ton: "accent" },
  // Lot 7 : la seule table financière journalisée. Les miroirs sont des
  // copies — on les resynchronise ; un rapprochement se décide, et re-pointer
  // une facture d'un compte vers un autre déplace du chiffre d'affaires.
  { valeur: "RAPPROCHEMENT", libelle: "Rapprochement", ton: "info" },
  // Lot 9d : un accès partagé ouvre le compte d'une autre société. Qui l'a
  // demandé, qui l'a accordé, qui l'a révoqué : c'est la question qu'on
  // posera le jour où une information aura franchi une frontière.
  { valeur: "ACCES_COMPTE", libelle: "Accès partagé", ton: "accent" },
  // Les sociétés elles-mêmes : leur nom et leurs Founders référents.
  { valeur: "SOCIETE", libelle: "Société", ton: "neutre" },
  // Lot 10a : qui a fixé quel objectif à qui, et quand il a changé — c'est
  // l'historique des objectifs, sans table de plus.
  { valeur: "OBJECTIF", libelle: "Objectif", ton: "accent" },
  { valeur: "OBJECTIF_ANNUEL", libelle: "Objectif annuel", ton: "accent" },
  { valeur: "OBJECTIF_RYTHME", libelle: "Rythme d'objectif", ton: "accent" },
  { valeur: "OBJECTIF_MENSUEL", libelle: "Objectif du mois", ton: "accent" },
  // Lot C : l'objectif d'une semaine.
  { valeur: "OBJECTIF_HEBDO", libelle: "Objectif de la semaine", ton: "accent" },
  // Objectifs en cascade (09/12/2026).
  { valeur: "OBJECTIF_SOCIETE", libelle: "Objectif de société", ton: "accent" },
  { valeur: "OBJECTIF_SOCIETE_PERIODE", libelle: "Objectif de société (semaine, trimestre, année)", ton: "accent" },
  { valeur: "TAUX_ENTONNOIR", libelle: "Taux de l'entonnoir", ton: "accent" },
  // Lot 17 : les saisies de l'espace Finance.
  { valeur: "CRA_SAISI", libelle: "CRA saisi", ton: "info" },
  { valeur: "FACTURE_SAISIE", libelle: "Facture saisie", ton: "info" },
  { valeur: "CHARGES_MENSUELLES", libelle: "Charges du mois", ton: "neutre" },
  // Lot « Charges détaillées » : les postes de charges d'une société, et le
  // montant de chacun par mois.
  { valeur: "POSTE_CHARGE", libelle: "Poste de charges", ton: "neutre" },
  { valeur: "MONTANT_CHARGE", libelle: "Montant d'un poste de charges", ton: "neutre" },
  { valeur: "CALENDRIER", libelle: "Calendrier des jours ouvrés", ton: "neutre" },
  // Lot « Variable » : un poste et l'affectation datée d'une personne à un
  // poste décident de son barème — donc de ce qu'elle touche.
  { valeur: "POSTE", libelle: "Poste", ton: "neutre" },
  { valeur: "POSTE_UTILISATEUR", libelle: "Poste d'une personne", ton: "neutre" },
  { valeur: "BAREME", libelle: "Barème du variable", ton: "neutre" },
  { valeur: "PARAMETRES_FINANCIERS", libelle: "Paramètres financiers", ton: "neutre" },
  { valeur: "LETTRE_OBJECTIFS", libelle: "Lettre d'objectifs", ton: "neutre" },
  { valeur: "COUT_SAISI", libelle: "Coût saisi d'un consultant", ton: "neutre" },
  { valeur: "JOURS_VARIABLE", libelle: "Jours retenus pour le variable", ton: "neutre" },
  { valeur: "VALIDATION_VARIABLE", libelle: "Variable validé pour la paie", ton: "succes" },
  { valeur: "REPRISE_VARIABLE", libelle: "Décision sur une prime non due", ton: "attention" },
  // Lot 10a : les seuils de charge et le jour du point hebdo décident de ce
  // que « Ma journée » demande à chacun.
  { valeur: "PARAMETRES_PILOTAGE", libelle: "Réglages généraux", ton: "neutre" },
  // Lot 10e : le texte qui informe les candidats sourcés de leurs droits.
  // Il engage le groupe devant la CNIL : qui l'a changé, et quand, compte.
  { valeur: "MODELE_INFORMATION_RGPD", libelle: "Email d'information RGPD", ton: "neutre" },
  { valeur: "MODELE_ACCROCHE", libelle: "Phrases d'accroche", ton: "neutre" },
  { valeur: "MODELE_DOCUMENT", libelle: "Modèle de document", ton: "neutre" },
  // Lot 11a : le plan de classement (ISO 9001, 7.5), réglé à l'écran.
  { valeur: "PROCESSUS_DOCUMENTAIRE", libelle: "Processus documentaire", ton: "neutre" },
  { valeur: "TYPE_DOCUMENTAIRE", libelle: "Type de document", ton: "neutre" },
  { valeur: "REGLE_CLASSEMENT", libelle: "Règle de classement", ton: "neutre" },
  // Lot I6 : la durée de conservation des contacts.
  { valeur: "PARAMETRES_RGPD", libelle: "Réglages de conservation RGPD", ton: "neutre" },
  // Lot 10f : le point hebdo. Trace ISO 9001 — qui a envoyé, validé, rouvert
  // (et pourquoi), déclaré une semaine non concernée.
  { valeur: "POINT_HEBDO", libelle: "Point hebdo", ton: "info" },
  // Lot 10g : qui a créé, modifié, rendu public ou archivé un challenge —
  // et la clôture, posée par le système lui-même (origine SYSTEME).
  { valeur: "CHALLENGE", libelle: "Challenge", ton: "premium" },
  // 18/12/2026 : un bonus ou un malus posé (ou retiré) à la main dans un challenge.
  { valeur: "AJUSTEMENT_CHALLENGE", libelle: "Bonus / malus de challenge", ton: "premium" },
  // Lot 11b : qui a demandé de faire démarrer un candidat engagé ailleurs,
  // qui l'a accordé ou refusé, et pourquoi.
  { valeur: "ACCORD_DEMARRAGE", libelle: "Accord de démarrage", ton: "attention" },
  // Audit du 16/11/2026 (I5) : des accès qui ne touchent aucune fiche, mais
  // font sortir de l'argent ou des salaires du CRM. L'export Excel de
  // l'explorateur, et les lectures sensibles par l'API ou le serveur MCP.
  { valeur: "EXPLORATEUR", libelle: "Explorateur", ton: "neutre" },
  // Lot 12 : une liste ou une analyse sortie en Excel ou en page imprimable.
  { valeur: "EXPORT_DONNEES", libelle: "Export de données", ton: "neutre" },
  // Lot « Flunter » (08/12/2026) : une liste envoyée en campagne d'appel.
  { valeur: "FLUNTER", libelle: "Envoi vers Flunter", ton: "neutre" },
  // Même lot : la correspondance d'une issue d'appel Flunter avec les nôtres.
  { valeur: "ISSUE_FLUNTER", libelle: "Issue d'appel Flunter", ton: "neutre" },
  // 10/12/2026 : la correspondance d'un statut de lead Flunter avec les nôtres.
  { valeur: "STATUT_FLUNTER", libelle: "Statut de lead Flunter", ton: "neutre" },
  // Lot « Listes par BM » 3 (16/12/2026) : à quel utilisateur du CRM répond
  // un utilisateur Flunter (l'auteur réel des appels relus pour l'équipe).
  { valeur: "CORRESPONDANCE_FLUNTER", libelle: "Correspondance d'un utilisateur Flunter", ton: "neutre" },
  { valeur: "VUE_CONTACTS", libelle: "Vue partagée des contacts", ton: "info" },
  // 19/12/2026 : qui est référent d'une région (une information, pas un accès).
  { valeur: "REFERENT_REGION", libelle: "Référents d'une région", ton: "neutre" },
  // 21/12/2026 (lot « Territoires ») : les départements réservés à un BM.
  { valeur: "RESERVATION_TERRITOIRE", libelle: "Territoire réservé", ton: "neutre" },
  { valeur: "SOURCE_CANDIDAT", libelle: "Source des candidats", ton: "neutre" },
  // 09/12/2026 : les passages de PTF et d'ordre de mission rédigés depuis un besoin.
  { valeur: "REDACTION_DOCUMENTS", libelle: "Rédaction de PTF et d'ordre de mission", ton: "neutre" },
  { valeur: "API", libelle: "API", ton: "neutre" },
  // L'export CSV des traces d'accès est lui-même une sortie de données.
  { valeur: "TRACES_ACCES", libelle: "Traces d'accès", ton: "neutre" },
  // Lot 3b : un problème signalé, marqué traité ; les nouveautés d'une
  // version, que chacun lit dans la bannière après une mise à jour.
  { valeur: "SIGNALEMENT", libelle: "Problème signalé", ton: "attention" },
  { valeur: "NOUVEAUTE", libelle: "Nouveautés d'une version", ton: "info" },
  // Lot « Qualité ISO 9001 » : le registre des réclamations et des actions
  // EST une preuve d'audit (10.2) — qui a analysé, décidé, vérifié, clos.
  { valeur: "RECLAMATION", libelle: "Réclamation", ton: "attention" },
  { valeur: "ACTION_QUALITE", libelle: "Action qualité", ton: "info" },
  // Q2 : les points de suivi, les enquêtes de satisfaction et leurs rythmes.
  { valeur: "POINT_SUIVI", libelle: "Point de suivi", ton: "info" },
  { valeur: "ENQUETE_SATISFACTION", libelle: "Enquête de satisfaction", ton: "succes" },
  { valeur: "PARAMETRES_QUALITE", libelle: "Réglages de la qualité", ton: "neutre" },
  // Q3a : l'évaluation des prestataires et les versions de sa grille.
  { valeur: "EVALUATION_PRESTATAIRE", libelle: "Évaluation d'un prestataire", ton: "premium" },
  { valeur: "GRILLE_EVALUATION", libelle: "Grille d'évaluation des prestataires", ton: "neutre" },
  // Q3b : bilans annuels (et leurs rubriques), entretiens de parcours,
  // formations, modèle de bilan.
  { valeur: "BILAN_ANNUEL", libelle: "Bilan annuel", ton: "premium" },
  { valeur: "REPONSE_BILAN", libelle: "Rubrique d'un bilan", ton: "premium" },
  { valeur: "ENTRETIEN_PARCOURS", libelle: "Entretien de parcours professionnel", ton: "info" },
  { valeur: "FORMATION", libelle: "Formation", ton: "info" },
  // 22/12/2026 : le diplôme d'un candidat, lu comme sa fiche (règle 17).
  { valeur: "DIPLOME", libelle: "Diplôme d'un candidat", ton: "info" },
  { valeur: "MODELE_BILAN", libelle: "Modèle de bilan", ton: "neutre" },
  // Q5 : les pièces hors CRM du dossier, et l'export du dossier lui-même.
  { valeur: "PIECE_DOSSIER_ISO", libelle: "Pièce du dossier ISO 9001", ton: "neutre" },
  { valeur: "DOSSIER_ISO", libelle: "Dossier ISO 9001", ton: "neutre" },
  // Lot « Intelligence de compte » : une expérience citée par un candidat.
  { valeur: "EXPERIENCE", libelle: "Expérience d'un candidat", ton: "info" },
  // 21/12/2026 : une référence donnée par un candidat.
  { valeur: "REFERENCE_CANDIDAT", libelle: "Référence d'un candidat", ton: "info" },
  { valeur: "RECRUTEMENT_CLIENT", libelle: "Recrutement chez un client", ton: "info" },
  { valeur: "MODELE_MAIL_NO_GO", libelle: "Modèle de mail no go", ton: "info" },
  // Lot G : une animation de R+, de D+ ou d'ouverture de compte.
  { valeur: "ANIMATION", libelle: "Animation", ton: "neutre" },
  // Lot K : le son court d'un événement.
  { valeur: "SON_ANIMATION", libelle: "Son d'animation", ton: "neutre" },
  // 09/12/2026 — indicateurs qualité MGT-TAB-001.
  { valeur: "VALEUR_LISTE_BESOIN", libelle: "Origine ou plateforme d'un besoin", ton: "neutre" },
  { valeur: "VISITE_MEDICALE", libelle: "Visite médicale", ton: "info" },
  { valeur: "ENQUETE_INTERNE", libelle: "Enquête interne", ton: "info" },
  { valeur: "REUNION_QUALITE", libelle: "Réunion de pilotage ou revue de direction", ton: "info" },
  { valeur: "DECISION_QUALITE", libelle: "Décision de réunion", ton: "info" },
  { valeur: "AUDIT_INTERNE", libelle: "Audit interne", ton: "info" },
  { valeur: "MISE_A_JOUR_RISQUES", libelle: "Mise à jour du registre des risques", ton: "info" },
  { valeur: "REGLAGE_INDICATEUR_QUALITE", libelle: "Réglage d'un indicateur qualité", ton: "neutre" },
  { valeur: "SAISIE_INDICATEUR_QUALITE", libelle: "Chiffre mensuel d'un indicateur qualité", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type ObjetJournalise = (typeof OBJETS_JOURNALISES)[number]["valeur"];

export const ACTIONS_JOURNAL = [
  { valeur: "CREATION", libelle: "Création", ton: "succes" },
  { valeur: "MODIFICATION", libelle: "Modification", ton: "info" },
  { valeur: "ARCHIVAGE", libelle: "Archivage", ton: "attention" },
  { valeur: "RESTAURATION", libelle: "Restauration", ton: "accent" },
  // Une seule ligne, sans valeur : la trace qu'une anonymisation a eu lieu,
  // par qui et quand — sans rien conserver de ce qu'elle a effacé.
  { valeur: "ANONYMISATION", libelle: "Anonymisation", ton: "danger" },
  // Une seule fiche peut la recevoir : un UTILISATEUR qui n'a laissé aucune
  // trace (une invitation faite par erreur). La ligne garde son nom en
  // ancienne valeur — sans elle, l'historique dirait qu'on a supprimé
  // « quelqu'un », et personne ne saurait qui.
  { valeur: "SUPPRESSION", libelle: "Suppression", ton: "danger" },
  // Quelqu'un a regardé le CRM avec les yeux de cette personne (lot 10·0).
  // Plus aucune ligne ne s'écrit depuis le 07/12/2026, et le code qui les
  // montrait dans les traces d'accès a été supprimé au lot 0 (08/12/2026) :
  // la valeur reste pour que les anciennes lignes du journal gardent un nom.
  { valeur: "VOIR_COMME", libelle: "Voir comme", ton: "accent" },
  // Lot « Variable » : quelqu'un a consulté le variable de cette personne.
  // Une ligne par lecteur, personne regardée et JOUR — garantie par un index
  // unique partiel de la base, pas par une promesse du code.
  { valeur: "CONSULTATION_VARIABLE", libelle: "Consultation du variable", ton: "neutre" },
  // Q3b : quelqu'un d'autre que la personne a ouvert ses bilans et
  // entretiens. Une ligne par lecteur, personne et jour (index partiel).
  { valeur: "CONSULTATION_BILAN", libelle: "Consultation des bilans", ton: "neutre" },
  // Lot « Variable » : le fichier de paie d'un mois validé a été téléchargé.
  { valeur: "EXPORT", libelle: "Export", ton: "neutre" },
  // Audit du 16/11/2026 : un contrat ou un titre de séjour a été téléchargé.
  // Une ligne par téléchargement, sur le document.
  { valeur: "TELECHARGEMENT", libelle: "Téléchargement", ton: "neutre" },
  // Audit du 16/11/2026 (I5) : une opération d'API ou un outil MCP a rendu
  // des chiffres ou des salaires. Une ligne par appel, sans les valeurs.
  { valeur: "LECTURE_API", libelle: "Lecture par l'API", ton: "neutre" },
  // 17/11/2026 : le salaire d'un candidat ou d'un consultant a été affiché
  // sur sa fiche. Une ligne par lecteur, fiche et JOUR — index unique partiel,
  // comme la consultation du variable.
  { valeur: "CONSULTATION_SALAIRE", libelle: "Consultation d'un salaire", ton: "neutre" },
  // Lot « Intelligence de compte » : une personne a TRANCHÉ une ressemblance
  // que le CRM lui signalait (« C'est une entité distincte de Méridien »).
  // Une ligne, sur la fiche concernée ; le choix est la nouvelle valeur.
  { valeur: "DECISION", libelle: "Décision", ton: "accent" },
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
/**
 * Ce qu'une analyse de réunion peut proposer d'écrire.
 *
 * Chaque type correspond à un service du CRM, et rien d'autre : accepter une
 * proposition appelle `creerActivite`, `creerBesoin` ou `creerTache`, avec
 * leurs validations et leur journal. L'IA ne dispose d'aucun chemin d'écriture
 * à elle.
 */
export const TYPES_PROPOSITION = [
  {
    valeur: "RESUME",
    libelle: "Compte rendu",
    ton: "accent",
    aide: "L'échange lui-même, avec ce qui s'est dit.",
  },
  { valeur: "BESOIN", libelle: "Besoin détecté", ton: "premium" },
  { valeur: "TACHE", libelle: "Prochaine action", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeProposition = (typeof TYPES_PROPOSITION)[number]["valeur"];

/** Où en est une proposition : personne ne la laisse dans le vague. */
export const STATUTS_PROPOSITION = [
  { valeur: "EN_ATTENTE", libelle: "À valider", ton: "attention" },
  { valeur: "ACCEPTEE", libelle: "Acceptée", ton: "succes" },
  {
    valeur: "CORRIGEE",
    libelle: "Corrigée puis acceptée",
    ton: "succes",
    aide: "Acceptée après modification : ce n'est pas tout à fait ce que l'IA avait proposé.",
  },
  { valeur: "REJETEE", libelle: "Rejetée", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutProposition = (typeof STATUTS_PROPOSITION)[number]["valeur"];

/**
 * Comment le consentement des participants à l'analyse d'une transcription a
 * été recueilli. Une transcription contient les paroles de personnes qui ne
 * sont pas nos salariés : les informer n'est pas une formalité (RGPD, §7 de
 * la vision).
 */
export const MOYENS_CONSENTEMENT_REUNION = [
  {
    valeur: "ANNONCE_EN_SEANCE",
    libelle: "Annoncé en séance",
    ton: "neutre",
    aide: "Dit à voix haute au début de la réunion, avant la transcription.",
  },
  {
    valeur: "MENTION_INVITATION",
    libelle: "Mentionné dans l'invitation",
    ton: "neutre",
  },
  { valeur: "ACCORD_ECRIT", libelle: "Accord écrit", ton: "succes" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type MoyenConsentementReunion =
  (typeof MOYENS_CONSENTEMENT_REUNION)[number]["valeur"];

/**
 * D'où vient un échange que personne n'a saisi à la main.
 *
 * À NE PAS CONFONDRE AVEC `ORIGINES_ECRITURE`, qui dit par quel CANAL
 * l'écriture est arrivée (interface, API, assistant IA). Celle-ci dit de quel
 * OUTIL l'échange lui-même provient. Un email remonté d'Outlook par
 * l'assistant a donc les deux : origine « MCP », source « Outlook ».
 */
export const SOURCES_ECHANGE = [
  { valeur: "OUTLOOK_EMAIL", libelle: "Email Outlook", ton: "accent" },
  { valeur: "OUTLOOK_RDV", libelle: "Rendez-vous Outlook", ton: "info" },
  { valeur: "TEAMS", libelle: "Réunion Teams", ton: "premium" },
  // Lot « Connexions API » : un appel passé dans Flunter, importé d'un bouton.
  { valeur: "FLUNTER_APPEL", libelle: "Appel Flunter", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type SourceEchange = (typeof SOURCES_ECHANGE)[number]["valeur"];

export const ORIGINES_ECRITURE = [
  { valeur: "INTERFACE", libelle: "Interface", ton: "neutre", aide: "Saisie dans l'application." },
  { valeur: "IMPORT", libelle: "Import de fichier", ton: "info" },
  { valeur: "API", libelle: "API", ton: "accent", aide: "Appel d'un outil connecté au CRM." },
  {
    valeur: "ANALYSE_IA",
    libelle: "Analyse de réunion",
    ton: "premium",
    aide: "Proposition issue d'une transcription, acceptée par une personne. Ce n'est pas l'IA qui a écrit : c'est elle qui a proposé.",
  },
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
    aide: "Rattachement d'une fiche utilisateur à son compte Microsoft.",
  },
  {
    valeur: "MIGRATION",
    libelle: "Migration",
    ton: "attention",
    aide: "Écriture faite par une migration du produit, décidée par personne. On la consigne précisément parce qu'aucun humain ne pourrait l'expliquer autrement.",
  },
  {
    valeur: "INSTALLATION",
    libelle: "Installation",
    ton: "attention",
    aide: "Écriture faite par la commande d'ouverture du premier accès, lancée en ligne de commande par qui détient les clés de la base. Aucune habilitation ne l'a autorisée : c'est le seul cas, et c'est pourquoi il porte son propre nom.",
  },
  {
    valeur: "SYSTEME",
    libelle: "Calcul automatique",
    ton: "attention",
    aide: "Écriture déclenchée par une simple lecture, décidée par personne — par exemple la clôture d'un challenge arrivé à échéance (règle 20 : rien ne se réveille tout seul, mais rien n'empêche qu'une lecture la constate). Elle fonctionne même en mode « voir comme », puisqu'elle n'est l'action de personne.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type OrigineEcriture = (typeof ORIGINES_ECRITURE)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Pilotage financier (lot 7)
// -----------------------------------------------------------------------------

/**
 * De quel OUTIL une donnée financière provient.
 *
 * ELLE NOMME L'OUTIL, PAS LE TUYAU, et c'est tout le propos. L'export CSV des
 * factures Qonto lu par le connecteur fichier porte la même source `QONTO`
 * que l'appel à l'API Qonto : c'est la même information, arrivée autrement.
 * Nommer le tuyau ici ferait apparaître chaque facture deux fois le jour où
 * l'on branche l'API — et ferait mentir le seul test qui prouve que les
 * connecteurs sont vraiment interchangeables.
 *
 * Aucune valeur « saisie » ici : depuis le lot 17, ce qui se saisit à la
 * main dans l'espace Finance porte `SOURCE_SAISIE`, hors de cette liste.
 */
export const SOURCES_FINANCIERES = [
  { valeur: "PAYFIT", libelle: "Payfit", ton: "accent", aide: "La paie : jours travaillés et coût employeur." },
  { valeur: "QONTO", libelle: "Qonto", ton: "info", aide: "La facturation client et les encaissements." },
  {
    valeur: "PENNYLANE",
    libelle: "Pennylane",
    ton: "premium",
    aide: "Prévu, non activé : il remplacerait Qonto sans toucher aux tableaux de bord.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type SourceFinanciere = (typeof SOURCES_FINANCIERES)[number]["valeur"];

/**
 * LOT 17 — LA SOURCE D'UNE LIGNE SAISIE À LA MAIN dans l'espace Finance :
 * un CRA ou une facture d'une mission, écrits dans les MÊMES tables que ceux
 * de Payfit et de Qonto, pour que les mêmes calculs les comptent. Elle n'est
 * pas une source qu'on synchronise : elle n'entre pas dans la liste
 * ci-dessus.
 */
export const SOURCE_SAISIE = "SAISIE";

/** Qui a dit « réglée » d'une facture (lot 17). */
/**
 * Le type d'un poste de charges (lot « Charges détaillées ») : il décide de
 * la ligne qu'il touche. Une charge d'EXPLOITATION descend l'EBITDA ; un
 * AMORTISSEMENT ne descend que l'EBIT.
 */
export const TYPES_POSTE_CHARGE = [
  { valeur: "EXPLOITATION", libelle: "Exploitation", ton: "neutre" },
  { valeur: "AMORTISSEMENT", libelle: "Amortissement", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];
export type TypePosteCharge = (typeof TYPES_POSTE_CHARGE)[number]["valeur"];

export const SOURCES_REGLEMENT = [
  { valeur: "SAISIE", libelle: "saisi", ton: "neutre" },
  { valeur: "QONTO", libelle: "Qonto", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * Où en est un compte rendu d'activité.
 *
 * DEUX ÉTATS SUFFISENT, parce que seuls deux changent une décision : un CRA
 * déclaré mais pas encore passé en paie peut encore bouger, un CRA passé en
 * paie est celui sur lequel on facture. Payfit les distingue de fait —
 * `effectiveWorkedTime` d'un côté, `payedWorkedTime` de l'autre.
 */
export const STATUTS_CRA = [
  {
    valeur: "SAISI",
    libelle: "Saisi",
    ton: "attention",
    aide: "Déclaré par le consultant, pas encore passé en paie : il peut encore changer.",
  },
  {
    valeur: "VALIDE",
    libelle: "Validé",
    ton: "succes",
    aide: "Passé en paie : c'est ce CRA qui fait foi pour facturer.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutCra = (typeof STATUTS_CRA)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Lot « Finance au jour et HNO » — les heures non ouvrées
// -----------------------------------------------------------------------------

// Les majorations par type (samedi, dimanche, nuit, astreinte) ont été
// remplacées au lot A par deux montants par mois (`hno_mensuels`). Leur table
// reste, ni lue ni écrite ; l'unité d'astreinte reste pour relire le journal.

/** L'unité d'une astreinte : la semaine ou le jour. */
export const UNITES_ASTREINTE = [
  { valeur: "SEMAINE", ton: "neutre", libelle: "à la semaine" },
  { valeur: "JOUR", ton: "neutre", libelle: "au jour" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type UniteAstreinte = (typeof UNITES_ASTREINTE)[number]["valeur"];

/**
 * L'unité dans laquelle l'outil de paie compte le temps.
 *
 * ON LA GARDE AU LIEU DE TOUT CONVERTIR EN JOURS. Payfit rend un
 * `workTimeUnit` qui vaut `days` ou `hours` selon le contrat ; passer des
 * heures aux jours demande une convention — 7 heures ? 7,8 ? celle de la
 * convention collective ? — que le CRM n'a pas à inventer dans un
 * connecteur. Un CRA en heures est donc remonté tel quel, et le calcul du CA
 * réalisé le compte en « non affecté » jusqu'à ce que quelqu'un fixe la
 * règle. Comme un coût inconnu n'est jamais compté comme une marge nulle.
 */
export const UNITES_TEMPS = [
  { valeur: "JOURS", libelle: "Jours", ton: "neutre" },
  { valeur: "HEURES", libelle: "Heures", ton: "attention", aide: "Conversion en jours non définie." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type UniteTemps = (typeof UNITES_TEMPS)[number]["valeur"];

/**
 * Où en est une facture client.
 *
 * Les quatre états de Qonto (`draft`, `unpaid`, `paid`, `canceled`), traduits
 * une seule fois — dans le connecteur — pour que les tableaux de bord ne
 * connaissent jamais le vocabulaire d'un fournisseur. Pennylane et un export
 * CSV tombent dans les mêmes quatre cases.
 *
 * ANNULEE et non « supprimée » : une facture annulée chez le fournisseur
 * reste une ligne ici (règle 8), sinon un total recalculé après coup ne
 * tomberait plus jamais sur le même chiffre.
 */
export const STATUTS_FACTURE = [
  {
    valeur: "BROUILLON",
    libelle: "Brouillon",
    ton: "neutre",
    aide: "Pas encore finalisée chez le fournisseur : elle ne compte dans aucun chiffre d'affaires.",
  },
  { valeur: "A_PAYER", libelle: "À payer", ton: "attention" },
  { valeur: "PAYEE", libelle: "Payée", ton: "succes" },
  { valeur: "ANNULEE", libelle: "Annulée", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutFacture = (typeof STATUTS_FACTURE)[number]["valeur"];

/** Factures qui pèsent dans le CA facturé : ni brouillon, ni annulée. */
export const STATUTS_FACTURE_COMPTES: readonly string[] = ["A_PAYER", "PAYEE"];

/**
 * Ce qu'une synchronisation va chercher.
 *
 * QUATRE OBJETS, ET PAS LES CLIENTS. La liste des clients d'un outil de
 * facturation n'est pas copiée dans le CRM : elle sert à PROPOSER un
 * rapprochement — le numéro de TVA d'un client Qonto donne son SIREN —, et
 * elle se lit au moment où l'on rapproche. Un client sans facture ne change
 * aucun chiffre ; en faire une table de plus obligerait à la tenir à jour
 * pour rien.
 *
 * Les deux premiers se demandent PAR MOIS (la paie ne connaît que des mois),
 * les deux autres PAR PÉRIODE.
 */
export const OBJETS_FINANCIERS = [
  {
    valeur: "CRA",
    libelle: "Comptes rendus d'activité",
    ton: "info",
    aide: "Les jours travaillés du mois, par consultant. Base de la facturation.",
  },
  {
    valeur: "COUTS",
    libelle: "Coûts consultants",
    ton: "premium",
    aide: "Le coût employeur du mois. Réservé à qui voit les salaires et les TJM d'achat.",
  },
  {
    valeur: "FACTURES",
    libelle: "Factures client",
    ton: "accent",
    aide: "Les factures et leurs lignes, avec leur échéance et leur règlement.",
  },
  {
    valeur: "PAIEMENTS",
    libelle: "Encaissements",
    ton: "succes",
    aide: "Les règlements reçus, pour les retards de paiement et le DSO.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type ObjetFinancier = (typeof OBJETS_FINANCIERS)[number]["valeur"];

/**
 * Ce qu'un rapprochement relie.
 *
 * TROIS TYPES, ET CHACUN A SA CLÉ — c'est ce qui décide de ce qui est
 * mémorisable :
 *
 *   · CONSULTANT : la clé est l'identifiant du contrat chez l'outil de paie.
 *     Stable d'un mois sur l'autre, donc mémorisable une fois pour toutes.
 *   · CLIENT : l'identifiant du client chez l'outil de facturation. Stable
 *     aussi : toutes ses factures suivront.
 *   · MISSION : la RÉFÉRENCE portée par la facture (le bon de commande). Elle
 *     revient d'un mois sur l'autre, donc elle se mémorise. Une facture sans
 *     référence n'a aucune clé stable : sa mission se désigne alors sur la
 *     facture elle-même, sans règle — il n'y aurait rien à retenir.
 */
export const TYPES_RAPPROCHEMENT = [
  {
    valeur: "CONSULTANT",
    libelle: "Consultant",
    ton: "info",
    aide: "Un contrat de l'outil de paie, rattaché à un consultant du CRM.",
  },
  {
    valeur: "CLIENT",
    libelle: "Client",
    ton: "accent",
    aide: "Un client de l'outil de facturation, rattaché à une entreprise du CRM.",
  },
  {
    valeur: "MISSION",
    libelle: "Mission",
    ton: "succes",
    aide: "Une référence de commande portée par les factures, rattachée à une mission.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeRapprochement = (typeof TYPES_RAPPROCHEMENT)[number]["valeur"];

/** Objets que l'outil de PAIE fournit : ils se demandent par mois. */
export const OBJETS_FINANCIERS_DE_PAIE: readonly ObjetFinancier[] = ["CRA", "COUTS"];

export function estObjetDePaie(objet: ObjetFinancier): boolean {
  return OBJETS_FINANCIERS_DE_PAIE.includes(objet);
}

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
/**
 * LOT 10h — la taille du texte, réglée par chacun dans « Mon profil ». Toute
 * la charte est en `rem` : « grande » agrandit la base du document
 * (`globals.css`, `[data-taille-texte="grande"]`), et tout suit, marges
 * comprises. Un réglage par écran aurait oublié la moitié des écrans.
 */
export const TAILLES_TEXTE = [
  { valeur: "normale", libelle: "Normale", ton: "neutre" },
  { valeur: "grande", libelle: "Grande", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TailleTexte = (typeof TAILLES_TEXTE)[number]["valeur"];

/** Une valeur inconnue vaut « normale » : on n'agrandit pas par erreur. */
export function lireTailleTexte(valeur: string | null | undefined): TailleTexte {
  return valeur === "grande" ? "grande" : "normale";
}

/**
 * LOT 11a — le thème, réglé par chacun dans « Mon profil ». Le SERVEUR le pose
 * sur <html data-theme> : aucun clignotement au chargement. « Comme mon
 * ordinateur » laisse le navigateur suivre le réglage du système
 * (`color-scheme: light dark`, globals.css), sans JavaScript.
 */
export const THEMES = [
  { valeur: "clair", libelle: "Clair", ton: "neutre" },
  { valeur: "sombre", libelle: "Sombre", ton: "neutre" },
  { valeur: "systeme", libelle: "Comme mon ordinateur", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Theme = (typeof THEMES)[number]["valeur"];

/** Une valeur inconnue vaut « clair », le thème par défaut. */
export function lireTheme(valeur: string | null | undefined): Theme {
  return THEMES.some((t) => t.valeur === valeur) ? (valeur as Theme) : "clair";
}

export function valeursAutorisees<T extends string>(
  referentiel: readonly EntreeReferentiel<T>[],
): [T, ...T[]] {
  return referentiel.map((entree) => entree.valeur) as [T, ...T[]];
}

// -----------------------------------------------------------------------------
//  Accès partagés à un compte (lot 9d, règle 32)
// -----------------------------------------------------------------------------

export const NIVEAUX_ACCES = [
  {
    valeur: "LECTURE",
    libelle: "Lecture seule",
    ton: "neutre",
    aide: "Voir le compte, ses contacts, échanges, tâches, besoins et missions en cours — sans leurs chiffres.",
  },
  {
    valeur: "ECRITURE",
    libelle: "Lecture et écriture",
    ton: "accent",
    aide: "En plus : modifier le compte et ses contacts, consigner des échanges et des tâches, y positionner ses candidats et y créer ses propres besoins.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export const STATUTS_ACCES = [
  { valeur: "DEMANDE", libelle: "Demandé", ton: "attention" },
  { valeur: "ACCORDE", libelle: "Accordé", ton: "succes" },
  { valeur: "REFUSE", libelle: "Refusé", ton: "neutre" },
  { valeur: "REVOQUE", libelle: "Révoqué", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * Lot 11b — l'accord pour faire démarrer un candidat déjà engagé ailleurs.
 * Une demande et sa décision sont une seule ligne (`accords_demarrage`).
 */
export const STATUTS_ACCORD_DEMARRAGE = [
  { valeur: "EN_ATTENTE", libelle: "En attente", ton: "attention" },
  { valeur: "ACCORDE", libelle: "Accordé", ton: "succes" },
  { valeur: "REFUSE", libelle: "Refusé", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutAccordDemarrage = (typeof STATUTS_ACCORD_DEMARRAGE)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Lot G — les événements qui ont leur animation
// -----------------------------------------------------------------------------

/**
 * Trois événements, du plus sobre au plus spectaculaire : le R+ (une carte
 * discrète), le D+, et l'ouverture d'un compte (plein écran, confettis). La
 * `valeur` est stockée (règle 14).
 */
/**
 * Les événements qu'une animation peut célébrer. Lot I (décision de Louis du
 * 08/12/2026) : chaque événement a AU PLUS une animation, que Louis crée et
 * supprime lui-même ; s'y ajoutent les gestes du CRM qui s'y prêtent — le RT,
 * le contrat signé (RH+) et le palier de consultants en mission.
 */
export const EVENEMENTS_ANIMATION = [
  {
    valeur: "R_PLUS",
    libelle: "R+",
    ton: "neutre",
    description:
      "Au centre de l'écran, style salle de marché, jusqu'au clic — pour qui fait le R+ ET tous les écrans connectés, chez un client déjà ouvert. Votre image s'affiche dans la carte.",
  },
  { valeur: "D_PLUS", libelle: "D+", ton: "neutre", description: "Plus montré : le D+ ne se célèbre plus (décision du 08/12/2026)." },
  { valeur: "RT", libelle: "RT", ton: "neutre", description: "Une carte discrète en bas de l'écran, pour qui vient de passer un candidat en RT." },
  {
    valeur: "RH_PLUS",
    libelle: "Contrat signé (RH+)",
    ton: "neutre",
    description: "Une carte au centre de l'écran, pour qui vient de passer un candidat en RH+ (contrat signé).",
  },
  {
    valeur: "PALIER_CONSULTANTS",
    libelle: "Palier de consultants en mission",
    ton: "neutre",
    description: "Plus montré : le palier tombait au D+, qui ne se célèbre plus (décision du 08/12/2026).",
  },
  {
    valeur: "OUVERTURE_COMPTE",
    libelle: "Ouverture de compte",
    ton: "succes",
    description: "Plein écran, pluie d'or et feux d'artifice, jusqu'au clic — au PREMIER R+ d'un client, à tous les écrans connectés : le nom du compte, du BM et du candidat.",
  },
] as const satisfies readonly (EntreeReferentiel<string> & { description: string })[];

/**
 * Les événements qui ne se célèbrent PLUS (décision de Louis du 08/12/2026 :
 * aucune célébration au D+, et le palier tombait au D+). Leurs valeurs restent
 * (règle 14 : des animations déjà déposées les portent, et se suppriment),
 * mais on n'en dépose plus — un média que rien ne montre serait un réglage
 * qui ne fait rien.
 */
export const EVENEMENTS_ANIMATION_RETIRES: readonly string[] = ["D_PLUS", "PALIER_CONSULTANTS"];
export const EVENEMENTS_ANIMATION_PROPOSES = EVENEMENTS_ANIMATION.filter((e) => !EVENEMENTS_ANIMATION_RETIRES.includes(e.valeur));

export type EvenementAnimation = (typeof EVENEMENTS_ANIMATION)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Lot F — la périodicité d'un frais (paramètres financiers, moulinette)
// -----------------------------------------------------------------------------

/**
 * Comment un frais se ramène au jour (`src/lib/cout-employeur.ts`) : par jour
 * travaillé, tel quel ; par mois, × 12 ; par an, tel quel — ces deux derniers
 * divisés UNE fois par les jours facturables.
 */
export const PERIODICITES_FRAIS = [
  { valeur: "JOUR", libelle: "par jour", ton: "neutre" },
  { valeur: "MOIS", libelle: "par mois", ton: "neutre" },
  { valeur: "AN", libelle: "par an", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type PeriodiciteFrais = (typeof PERIODICITES_FRAIS)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Objectifs en cascade (lot 10a)
// -----------------------------------------------------------------------------

export const PERIODICITES_OBJECTIF = [
  { valeur: "SEMAINE", libelle: "Semaine", ton: "neutre" },
  { valeur: "MOIS", libelle: "Mois", ton: "neutre" },
  { valeur: "TRIMESTRE", libelle: "Trimestre", ton: "neutre" },
  { valeur: "ANNEE", libelle: "Année", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type PeriodiciteObjectif = (typeof PERIODICITES_OBJECTIF)[number]["valeur"];

/**
 * L'échelle des chiffres de l'écran Objectifs, en clair (23/12/2026) : le
 * titre que portent le tableau « Mon périmètre » et chaque bandeau de société.
 */
export const ECHELLES_OBJECTIFS_AFFICHEES = [
  { valeur: "SEMAINE", libelle: "Objectifs de la semaine", ton: "neutre" },
  { valeur: "MOIS", libelle: "Objectifs mensuels", ton: "neutre" },
  { valeur: "TRIMESTRE", libelle: "Objectifs trimestriels", ton: "neutre" },
  { valeur: "ANNEE", libelle: "Objectifs annuels", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Toutes les échelles : l'activité et les ETP se lisent à chacune. */
const TOUTES_ECHELLES: readonly PeriodiciteObjectif[] = ["SEMAINE", "MOIS", "TRIMESTRE", "ANNEE"];

/**
 * Ce sur quoi un objectif peut porter (lot « Objectifs : cohérence »).
 *
 * `unite` : NOMBRE, CENTIMES (montants, saisis en euros — règle 27) ou
 * CENTIEMES (ETP : un temps partiel en fait des fractions).
 * `nature` : un FLUX s'additionne dans le temps — l'objectif annuel se
 * répartit au prorata des jours ouvrés ; un STOCK est un niveau, le même à
 * toutes les échelles. La croissance organique est un flux : une variation
 * de stock s'additionne d'une période à l'autre.
 * `periodicites` : les échelles où l'objectif s'affiche et se saisit. Le CA
 * se lit sur des CRA mensuels, la marge réelle sur la paie : ni l'un ni
 * l'autre n'a de sens à la semaine.
 * `prospects` : la cible peut ne porter que sur les prospects.
 *
 * La MARGE THÉORIQUE (16/11/2026) n'en fait plus partie : elle reste un
 * indicateur, sans objectif. « CV envoyés », retiré le 12/11/2026, est
 * revenu le 07/12/2026.
 */
export const INDICATEURS_OBJECTIF = [
  { valeur: "COLD_CALL", libelle: "Cold calls", ton: "neutre", unite: "NOMBRE", nature: "FLUX", periodicites: TOUTES_ECHELLES },
  { valeur: "P_PLUS", libelle: "P+ (RDV pris)", ton: "accent", unite: "NOMBRE", nature: "FLUX", periodicites: TOUTES_ECHELLES, prospects: true },
  { valeur: "RDV", libelle: "RDV réalisés", ton: "info", unite: "NOMBRE", nature: "FLUX", periodicites: TOUTES_ECHELLES, prospects: true },
  { valeur: "BESOIN", libelle: "Besoins", ton: "info", unite: "NOMBRE", nature: "FLUX", periodicites: TOUTES_ECHELLES },
  // Revenu le 07/12/2026 (décision de Louis) : l'entonnoir complet, Besoins →
  // CV envoyés → RT → R+ → D+. Même valeur qu'avant son retrait (règle 14) :
  // ses anciennes cibles se relisent et se convertissent.
  { valeur: "CV_ENVOYE", libelle: "CV envoyés (Shooté)", ton: "info", unite: "NOMBRE", nature: "FLUX", periodicites: TOUTES_ECHELLES },
  { valeur: "RT", libelle: "RT", ton: "premium", unite: "NOMBRE", nature: "FLUX", periodicites: TOUTES_ECHELLES },
  { valeur: "R_PLUS", libelle: "R+", ton: "succes", unite: "NOMBRE", nature: "FLUX", periodicites: TOUTES_ECHELLES },
  { valeur: "D_PLUS", libelle: "D+", ton: "succes", unite: "NOMBRE", nature: "FLUX", periodicites: TOUTES_ECHELLES },
  // Lot C (décision de Louis du 08/12/2026) : PLUS D'OBJECTIF DE CA NI DE
  // MARGE. Les deux entrées restent — leurs valeurs passées se relisent, au
  // journal comme dans le variable validé — mais n'ont plus aucune échelle :
  // elles ne se saisissent ni ne s'affichent plus.
  { valeur: "CA", libelle: "Chiffre d'affaires", ton: "succes", unite: "CENTIMES", nature: "FLUX", periodicites: [] },
  {
    valeur: "MARGE_REELLE",
    libelle: "Marge réelle du périmètre",
    ton: "succes",
    unite: "CENTIMES",
    nature: "FLUX",
    // Lot C : plus d'objectif de marge (voir le CA ci-dessus).
    periodicites: [],
    aide: "CA facturé moins le coût réel des consultants, intercontrat compris (imputé au porteur de la dernière mission). Arrêtée au dernier mois clos.",
  },
  {
    valeur: "CROISSANCE",
    libelle: "Croissance organique",
    ton: "premium",
    unite: "CENTIEMES",
    nature: "FLUX",
    periodicites: ["MOIS", "TRIMESTRE", "ANNEE"],
    aide: "ETP en mission au dernier jour de la période, moins ETP en mission la veille de son premier jour.",
  },
  {
    valeur: "ETP",
    libelle: "ETP en mission",
    ton: "premium",
    unite: "CENTIEMES",
    nature: "STOCK",
    periodicites: TOUTES_ECHELLES,
    aide: "Nombre de personnes en mission au dernier jour de la période (aujourd'hui pour la période en cours), salariés et freelances, rattachées à qui porte la mission.",
  },
  // ---------------------------------------------------------------------------
  //  Q4 — LES OBJECTIFS QUALITÉ (ISO 9001, 6.2). Ce sont des NIVEAUX : une
  //  moyenne, un taux, un délai, un plafond. Ils ne s'additionnent pas d'une
  //  personne à l'autre, donc ne se répartissent pas en cascade (`qualite`) ;
  //  leur `sens` dit si plus haut ou plus bas est mieux. Ils se lisent dans
  //  l'onglet « Qualité », pas dans les jauges d'activité.
  // ---------------------------------------------------------------------------
  {
    valeur: "QUALITE_SATISFACTION",
    libelle: "Satisfaction client moyenne (/5)",
    ton: "succes",
    unite: "CENTIEMES",
    nature: "STOCK",
    periodicites: ["TRIMESTRE", "ANNEE"],
    qualite: true,
    sens: "PLUS_HAUT",
    aide: "Moyenne des notes recueillies sur la période, missions du périmètre. Saisie en note sur 5 (4,2).",
  },
  {
    valeur: "QUALITE_RENOUVELLEMENT",
    libelle: "Taux de renouvellement des missions (%)",
    ton: "succes",
    unite: "CENTIEMES",
    nature: "STOCK",
    periodicites: ["TRIMESTRE", "ANNEE"],
    qualite: true,
    sens: "PLUS_HAUT",
    aide: "Missions arrivées à échéance sur la période et prolongées par un avenant signé, sur toutes celles arrivées à échéance — hors fin de projet et réinternalisation.",
  },
  {
    valeur: "QUALITE_DELAI_CV",
    libelle: "Délai jusqu'au premier CV (jours)",
    ton: "info",
    unite: "NOMBRE",
    nature: "STOCK",
    periodicites: ["TRIMESTRE", "ANNEE"],
    qualite: true,
    sens: "PLUS_BAS",
    aide: "Médiane, en jours calendaires, entre la création d'un besoin et son premier CV envoyé, pour les besoins créés sur la période.",
  },
  {
    valeur: "QUALITE_RECLAMATIONS_OUVERTES",
    libelle: "Réclamations ouvertes",
    ton: "attention",
    unite: "NOMBRE",
    nature: "STOCK",
    periodicites: ["TRIMESTRE", "ANNEE"],
    qualite: true,
    sens: "PLUS_BAS",
    aide: "Réclamations non closes à la fin de la période, pilotées dans le périmètre. Un plafond.",
  },
  {
    valeur: "QUALITE_ACTIONS_EN_RETARD",
    libelle: "Actions correctives en retard",
    ton: "danger",
    unite: "NOMBRE",
    nature: "STOCK",
    periodicites: ["TRIMESTRE", "ANNEE"],
    qualite: true,
    sens: "PLUS_BAS",
    aide: "Actions pas faites dont l'échéance est passée, portées dans le périmètre. Un plafond.",
  },
] as const satisfies readonly (EntreeReferentiel<string> & {
  unite: "NOMBRE" | "CENTIMES" | "CENTIEMES";
  nature: "FLUX" | "STOCK";
  periodicites: readonly PeriodiciteObjectif[];
  prospects?: boolean;
  qualite?: boolean;
  sens?: "PLUS_HAUT" | "PLUS_BAS";
})[];

/** Q4 : un indicateur qualité — un niveau qui ne se répartit pas en cascade. */
export function estIndicateurQualite(indicateur: string): boolean {
  const entree = INDICATEURS_OBJECTIF.find((i) => i.valeur === indicateur);
  return entree !== undefined && "qualite" in entree && entree.qualite === true;
}

/** Q4 : plus haut ou plus bas est-il mieux ? Par défaut, plus haut. */
export function sensIndicateur(indicateur: string): "PLUS_HAUT" | "PLUS_BAS" {
  const entree = INDICATEURS_OBJECTIF.find((i) => i.valeur === indicateur);
  return entree && "sens" in entree && entree.sens === "PLUS_BAS" ? "PLUS_BAS" : "PLUS_HAUT";
}

/**
 * Les indicateurs qui ont porté un objectif et n'en portent plus : leurs
 * valeurs restent dans l'ancienne table et au journal, et doivent s'y lire.
 */
export const INDICATEURS_OBJECTIF_RETIRES = [
  { valeur: "MARGE", libelle: "Marge théorique (plus d'objectif)", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * Les échelles d'une SAISIE : les quatre périodes, et PERIODE pour une cible
 * propre à une seule semaine ou un seul mois — ce qu'étaient les objectifs
 * du lot 10a, que la conversion reprend tels quels.
 */
export const ECHELLES_SAISIE_OBJECTIF = [
  { valeur: "SEMAINE", libelle: "semaine", ton: "neutre" },
  { valeur: "MOIS", libelle: "mois", ton: "neutre" },
  { valeur: "TRIMESTRE", libelle: "trimestre", ton: "neutre" },
  { valeur: "ANNEE", libelle: "an", ton: "neutre" },
  { valeur: "PERIODE", libelle: "période (repris du lot 10a)", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type EchelleSaisieObjectif = (typeof ECHELLES_SAISIE_OBJECTIF)[number]["valeur"];

/** D'où vient une version d'objectif. */
export const ORIGINES_RYTHME_OBJECTIF = [
  { valeur: "SAISIE", libelle: "Saisie", ton: "neutre" },
  { valeur: "CONVERSION", libelle: "Conversion des objectifs du lot 10a", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Lot 16 : d'où vient l'objectif d'un mois. */
export const ORIGINES_OBJECTIF_MENSUEL = [
  { valeur: "SAISIE", libelle: "Saisie", ton: "neutre" },
  { valeur: "ARRONDI", libelle: "Arrondi de l'ancien rythme", ton: "info" },
  // 18/12/2026 : la part d'un objectif tapé au trimestre ou à l'année
  // (`repartirLeReste`). Une nouvelle saisie de la période la remplace ; un mois
  // tapé pour lui-même (SAISIE) ne l'est jamais d'office.
  { valeur: "DIVISION", libelle: "Part d'un trimestre ou d'une année", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type IndicateurObjectif = (typeof INDICATEURS_OBJECTIF)[number]["valeur"];

function indicateurObjectif(indicateur: string) {
  return INDICATEURS_OBJECTIF.find((i) => i.valeur === indicateur);
}

/** L'unité de stockage d'une cible. */
export function uniteObjectif(indicateur: string): "NOMBRE" | "CENTIMES" | "CENTIEMES" {
  return indicateurObjectif(indicateur)?.unite ?? "NOMBRE";
}

/** Vrai si la cible de cet indicateur est un montant en centimes. */
export function indicateurEnMontant(indicateur: string): boolean {
  return uniteObjectif(indicateur) === "CENTIMES";
}

/** Vrai si cet indicateur accepte une cible « prospects seulement ». */
export function indicateurAvecProspects(indicateur: string): boolean {
  const entree = indicateurObjectif(indicateur);
  return Boolean(entree && "prospects" in entree && entree.prospects);
}

/** Flux (réparti au prorata des jours ouvrés) ou stock (un niveau). */
export function natureObjectif(indicateur: string): "FLUX" | "STOCK" {
  return indicateurObjectif(indicateur)?.nature ?? "FLUX";
}

/** Vrai si cet indicateur se fixe à cette périodicité. */
export function indicateurAPeriodicite(indicateur: string, periodicite: string): boolean {
  const entree = indicateurObjectif(indicateur);
  return Boolean(entree && (entree.periodicites as readonly string[]).includes(periodicite));
}

/** Jour du point hebdo (1 = lundi). Le week-end n'en est pas un. */
export const JOURS_POINT_HEBDO = [
  { valeur: "1", libelle: "Lundi", ton: "neutre" },
  { valeur: "2", libelle: "Mardi", ton: "neutre" },
  { valeur: "3", libelle: "Mercredi", ton: "neutre" },
  { valeur: "4", libelle: "Jeudi", ton: "neutre" },
  { valeur: "5", libelle: "Vendredi", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

// -----------------------------------------------------------------------------
//  Lot 10f — point hebdo
// -----------------------------------------------------------------------------

/**
 * Les états STOCKÉS d'un point. « En retard » n'en est pas un : il se calcule
 * à l'affichage (un point à remplir dont l'échéance est passée), comme toutes
 * les alertes du CRM (règle 20). Un point qui n'a pas encore de ligne en base
 * est « à remplir ».
 */
export const STATUTS_POINT_HEBDO = [
  { valeur: "A_REMPLIR", libelle: "À remplir", ton: "attention" },
  { valeur: "REMPLI", libelle: "Rempli", ton: "info" },
  { valeur: "VALIDE", libelle: "Validé", ton: "succes" },
  { valeur: "NON_CONCERNE", libelle: "Non concerné", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type StatutPointHebdo = (typeof STATUTS_POINT_HEBDO)[number]["valeur"];

/**
 * Ce que l'ÉCRAN dit d'un point : les statuts stockés, plus deux états
 * calculés — « en retard » (échéance passée sans envoi) et « hors période »
 * (la personne n'était pas encore arrivée, ou déjà partie : règle 31).
 */
export const ETATS_POINT_HEBDO = [
  ...STATUTS_POINT_HEBDO,
  { valeur: "EN_RETARD", libelle: "En retard", ton: "danger" },
  { valeur: "HORS_PERIODE", libelle: "Hors période", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type EtatPointHebdo = (typeof ETATS_POINT_HEBDO)[number]["valeur"];

/**
 * Pourquoi une semaine n'appelle pas de point. Une liste COURTE, et AUCUNE
 * catégorie de santé : « arrêt maladie » serait une donnée de santé, que le
 * CRM n'a pas à connaître (RGPD). « Absence » suffit à ne pas compter de
 * retard.
 */
export const MOTIFS_NON_CONCERNE = [
  { valeur: "CONGES", libelle: "Congés", ton: "neutre" },
  { valeur: "ABSENCE", libelle: "Absence", ton: "neutre" },
  { valeur: "FORMATION", libelle: "Formation", ton: "neutre" },
  { valeur: "ARRIVEE", libelle: "Arrivée en cours de semaine", ton: "neutre" },
  { valeur: "AUTRE", libelle: "Autre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Les faits marquants d'une semaine : des LIENS vers des fiches, jamais du texte recopié. */
export const FAITS_MARQUANTS = [
  { valeur: "R_PLUS", libelle: "R+", ton: "attention" },
  { valeur: "D_PLUS", libelle: "D+", ton: "succes" },
  { valeur: "BESOIN", libelle: "Nouveau besoin", ton: "info" },
  { valeur: "OUVERTURE", libelle: "Ouverture de compte", ton: "succes" },
  { valeur: "RT_PERDU", libelle: "RT perdu", ton: "danger" },
  { valeur: "BESOIN_CLOS", libelle: "Besoin perdu ou abandonné", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type FaitMarquant = (typeof FAITS_MARQUANTS)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Challenge (lot 10g)
// -----------------------------------------------------------------------------

/**
 * Les indicateurs qu'un challenge peut porter. LE CA ET LA MARGE NE SE
 * COMBINENT PAS avec d'autres indicateurs (un challenge financier porte un
 * seul indicateur, classé en VALEUR plutôt qu'en points) — `financier: true`
 * le distingue, et `src/lib/challenges.ts` s'en sert pour refuser un barème
 * qui mélangerait les deux.
 *
 * Aucun second calcul ici : CA et marge sortent de `lireChiffresFinanciers`
 * (pilotage.ts), les autres de `lireEvenementsActivite` (indicateurs.ts) —
 * règle 21.
 */
export const INDICATEURS_CHALLENGE = [
  { valeur: "P_PLUS", libelle: "P+ (RDV pris)", ton: "accent" },
  { valeur: "RDV", libelle: "RDV réalisés", ton: "info" },
  { valeur: "OUVERTURE", libelle: "Ouvertures de compte", ton: "succes" },
  { valeur: "RT", libelle: "RT", ton: "premium" },
  { valeur: "R_PLUS", libelle: "R+", ton: "succes" },
  { valeur: "D_PLUS", libelle: "D+", ton: "succes" },
  { valeur: "CA", libelle: "Chiffre d'affaires facturé", ton: "succes", financier: true },
  { valeur: "MARGE", libelle: "Marge", ton: "succes", financier: true },
] as const satisfies readonly (EntreeReferentiel<string> & { financier?: boolean })[];

export type IndicateurChallenge = (typeof INDICATEURS_CHALLENGE)[number]["valeur"];

export function indicateurChallengeEstFinancier(indicateur: string): boolean {
  const entree = INDICATEURS_CHALLENGE.find((i) => i.valeur === indicateur);
  return Boolean(entree && "financier" in entree && entree.financier);
}

export const PERIODES_CHALLENGE = [
  { valeur: "DEPUIS_DEBUT", libelle: "Depuis le début", ton: "neutre" },
  { valeur: "DEPUIS_DATE", libelle: "Depuis une date", ton: "neutre" },
  { valeur: "ENTRE_DEUX_DATES", libelle: "Entre deux dates", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type PeriodeChallenge = (typeof PERIODES_CHALLENGE)[number]["valeur"];

export const VISIBILITES_CHALLENGE = [
  { valeur: "PRIVE", libelle: "Privé", ton: "neutre" },
  { valeur: "PUBLIC", libelle: "Visible par tous les participants", ton: "succes" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type VisibiliteChallenge = (typeof VISIBILITES_CHALLENGE)[number]["valeur"];

export const MODES_CHALLENGE = [
  { valeur: "INDIVIDUEL", libelle: "Individuel", ton: "neutre" },
  { valeur: "EQUIPE", libelle: "Par équipe", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type ModeChallenge = (typeof MODES_CHALLENGE)[number]["valeur"];

/** Comment le score d'une équipe se calcule à partir de ses membres. */
export const CALCULS_EQUIPE_CHALLENGE = [
  { valeur: "TOTAL", libelle: "Total de l'équipe", ton: "neutre" },
  { valeur: "MOYENNE", libelle: "Moyenne par membre", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type CalculEquipeChallenge = (typeof CALCULS_EQUIPE_CHALLENGE)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Lot 10c — base de prospection et mode appel
// -----------------------------------------------------------------------------

/**
 * LE MÉTIER D'UN PROSPECT SE DÉDUIT, IL NE SE SAISIT PAS (choix de Louis,
 * 12/11/2026). Aucun export LinkedIn ne le fournit, et une colonne de plus
 * resterait vide sur les milliers de contacts déjà importés. Il se lit donc
 * dans l'intitulé du poste et le département, par MOTS-CLÉS — et ces mots
 * appartiennent au métier (règle 14) : en ajouter un ici élargit le filtre
 * sans migration ni reprise.
 *
 * Un mot est cherché au DÉBUT D'UN MOT, sans tenir compte des accents ni de
 * la casse (`metiersDuPoste`, `src/lib/filtres-prospection.ts`) : « data »
 * retrouve « Directrice Data & IA » comme « Head of Data Platform », « achat »
 * retrouve « Acheteuse » et « Achats ». Un mot de trois lettres ou moins doit
 * être un mot ENTIER : « it » en début de mot attraperait « Itinéraires ».
 */
export const METIERS_PROSPECT = [
  {
    valeur: "DATA_IA",
    libelle: "Data & IA",
    ton: "neutre",
    motsCles: ["data", "donnée", "ia", "intelligence artificielle", "machine learning", "analytics", "décisionnel", "bi"],
  },
  {
    valeur: "CLOUD_INFRA",
    libelle: "Cloud & infrastructure",
    ton: "neutre",
    motsCles: ["cloud", "infra", "devops", "production", "réseau", "exploitation", "sre", "plateforme"],
  },
  {
    valeur: "DEV",
    libelle: "Développement & produit",
    ton: "neutre",
    motsCles: ["développement", "developpement", "engineering", "ingénierie", "logiciel", "software", "produit", "product", "digital", "numérique"],
  },
  {
    valeur: "CYBER",
    libelle: "Cybersécurité",
    ton: "neutre",
    motsCles: ["sécurité", "securite", "security", "cyber", "rssi", "ciso"],
  },
  {
    valeur: "DSI",
    libelle: "Direction des systèmes d'information",
    ton: "neutre",
    motsCles: ["dsi", "système d'information", "systèmes d'information", "cio", "cto", "technique", "technology", "it"],
  },
  {
    valeur: "PROJET",
    libelle: "Projet & transformation",
    ton: "neutre",
    motsCles: ["projet", "project", "pmo", "programme", "transformation", "delivery"],
  },
  {
    valeur: "ACHATS",
    libelle: "Achats",
    ton: "neutre",
    motsCles: ["achat", "procurement", "purchasing", "sourcing", "acheteu"],
  },
  {
    valeur: "RH",
    libelle: "Ressources humaines",
    ton: "neutre",
    motsCles: ["ressources humaines", "rrh", "drh", "talent", "recrutement", "human resources", "people"],
  },
  {
    valeur: "DIRECTION",
    libelle: "Direction générale",
    ton: "neutre",
    motsCles: ["directeur général", "directrice générale", "président", "ceo", "fondat", "founder", "gérant", "dirigeant"],
  },
] as const satisfies readonly (EntreeReferentiel<string> & { motsCles: readonly string[] })[];

export type MetierProspect = (typeof METIERS_PROSPECT)[number]["valeur"];

/** « Mon périmètre » ou « Toute la base Vectio » (selon les droits). */
export const PORTEES_PROSPECTION = [
  { valeur: "PERIMETRE", libelle: "Mon périmètre", ton: "neutre" },
  { valeur: "BASE", libelle: "Toute la base Vectio", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type PorteeProspection = (typeof PORTEES_PROSPECTION)[number]["valeur"];

/**
 * CE QU'IL Y A À FAIRE avec un contact, et non son statut d'avancement brut.
 *
 * « À appeler » : chez un prospect, à contacter ou en NRP ; chez un CLIENT,
 * sans nouvelles depuis trente jours, quel que soit son statut — sauf « pas
 * intéressé » et « injoignable » (un client qu'on n'appelle plus est un client
 * qu'un concurrent appelle). « À rappeler » : une relance
 * ouverte arrivée à échéance. Un contact dont la relance est fixée plus tard
 * n'est PAS « à appeler » : on lui a dit quand on rappellerait.
 */
/**
 * « À APPELER », le filtre du mode appel (décision de Louis du 09/12/2026).
 * Trois boutons : les relances du jour et les jamais appelés, puis ceux qu'on
 * a déjà essayés, puis tout le monde. Les anciennes valeurs (« A_APPELER »,
 * « A_RAPPELER », « A_APPELER_ET_RAPPELER ») restent LUES dans les filtres
 * enregistrés et les liens (`STATUTS_SELECTION_ANCIENS`), jamais proposées.
 */
export const STATUTS_SELECTION_PROSPECTION = [
  {
    valeur: "AUJOURDHUI",
    libelle: "Aujourd'hui",
    ton: "attention",
    aide: "Les relances du jour (et en retard), puis ceux qu'on n'a jamais appelés.",
  },
  {
    valeur: "A_RELANCER",
    libelle: "À relancer",
    ton: "neutre",
    aide: "Déjà essayés : une relance prévue, ou « ne répond pas » / « contacté » sans suite.",
  },
  { valeur: "TOUS", libelle: "Tous", ton: "neutre", aide: "Opposés au démarchage exceptés (règle 4)." },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Les valeurs d'avant le 09/12/2026, et ce qu'elles deviennent. */
export const STATUTS_SELECTION_ANCIENS: Readonly<Record<string, "AUJOURDHUI" | "A_RELANCER">> = {
  A_APPELER_ET_RAPPELER: "AUJOURDHUI",
  A_APPELER: "AUJOURDHUI",
  A_RAPPELER: "A_RELANCER",
};

export type StatutSelectionProspection = (typeof STATUTS_SELECTION_PROSPECTION)[number]["valeur"];

/** L'ordre des comptes : clients d'abord, ou l'un des deux seulement. */
export const ORDRES_COMPTES_PROSPECTION = [
  { valeur: "CLIENTS_DABORD", libelle: "Clients d'abord", ton: "neutre" },
  { valeur: "CLIENTS", libelle: "Clients seulement", ton: "succes" },
  { valeur: "PROSPECTS", libelle: "Prospects seulement", ton: "accent" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type OrdreComptesProspection = (typeof ORDRES_COMPTES_PROSPECTION)[number]["valeur"];

/**
 * CE QU'A DONNÉ UN APPEL (mode appel). Chaque issue fait une chose de plus que
 * consigner l'appel, et ce qu'elle fait vit dans `services/appels.ts`.
 * `decroche` dit si quelqu'un a répondu : c'est le compteur « décrochés ».
 * `statutContact` est le statut d'avancement qu'elle pose — vide, on laisse
 * le statut que l'appel lui-même a fait avancer.
 */
export const ISSUES_APPEL = [
  { valeur: "REPONDEUR", libelle: "Répondeur", ton: "neutre", decroche: false, statutContact: "NRP" },
  { valeur: "NRP", libelle: "Ne répond pas", ton: "neutre", decroche: false, statutContact: "NRP" },
  { valeur: "PAS_INTERESSE", libelle: "Pas intéressé", ton: "danger", decroche: true, statutContact: "PAS_INTERESSE" },
  // 18/12/2026 : « À relancer » (EN_DISCUSSION) est retiré — un rappel laisse le contact « Contacté ».
  { valeur: "RAPPELER", libelle: "Rappeler le…", ton: "attention", decroche: true, statutContact: "CONTACTE" },
  // 16/12/2026 (décision de Louis) : un RDV PRIS ne fait plus « Rencontré » —
  // seul un RDV RÉALISÉ le pose (`statutApresRendezVousRealise`, `business.ts`).
  // L'appel lui-même fait passer « À contacter » à « Contacté ».
  { valeur: "RDV_PRIS", libelle: "RDV pris", ton: "succes", decroche: true, statutContact: "" },
  // RETIRÉ DES CHOIX le 14/12/2026 (décision de Louis) : un besoin se crée
  // depuis un rendez-vous ou sur le compte, plus comme résultat d'un appel.
  // La valeur reste RECONNUE — les appels passés qui la portent s'affichent
  // et se relisent —, mais elle n'est plus PROPOSÉE (`ISSUES_APPEL_PROPOSEES`).
  { valeur: "BESOIN", libelle: "Besoin détecté", ton: "accent", decroche: true, statutContact: "INTERESSE", retiree: true },
] as const satisfies readonly (EntreeReferentiel<string> & { decroche: boolean; statutContact: string; retiree?: boolean })[];

export type IssueAppel = (typeof ISSUES_APPEL)[number]["valeur"];

/** Les issues qu'on peut CHOISIR après un appel : toutes, sauf les retirées. */
export const ISSUES_APPEL_PROPOSEES = ISSUES_APPEL.filter(
  (issue): issue is Exclude<(typeof ISSUES_APPEL)[number], { retiree: true }> => !("retiree" in issue && issue.retiree),
);
export type IssueAppelProposee = (typeof ISSUES_APPEL_PROPOSEES)[number]["valeur"];

/** Les issues où quelqu'un a décroché. */
export const ISSUES_DECROCHEES: readonly string[] = ISSUES_APPEL.filter((issue) => issue.decroche).map(
  (issue) => issue.valeur,
);

/** Un filtre enregistré : pour soi, ou pour ses sociétés. */
export const PARTAGES_FILTRE = [
  { valeur: "PRIVE", libelle: "Pour moi", ton: "neutre" },
  {
    valeur: "SOCIETES",
    libelle: "Partagé avec mes sociétés",
    ton: "info",
    aide: "Chacun l'applique avec son propre périmètre : on partage des critères, pas des contacts.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type PartageFiltre = (typeof PARTAGES_FILTRE)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Lot « Variable » — les composantes d'un barème
// -----------------------------------------------------------------------------

/**
 * Ce qu'un barème peut payer. Un poste n'en active que certaines : un Business
 * Manager est payé au D+, un BUM sur la marge de son périmètre. La valeur est
 * stockée sur chaque composante et recopiée au journal : elle ne change
 * jamais (règle 14). L'`aide` est reprise telle quelle par la page des règles.
 */
export const TYPES_COMPOSANTE_VARIABLE = [
  {
    valeur: "PRIME_DEMARRAGE",
    libelle: "Prime par démarrage (D+)",
    ton: "succes",
    aide: "Versée au porteur du besoin quand la mission atteint sa durée (trois mois), payée le mois qui suit la fin de ce trimestre. Mission arrêtée avant : pas de prime.",
  },
  {
    valeur: "PRIME_OUVERTURE",
    libelle: "Prime d'ouverture de compte",
    ton: "succes",
    aide: "Une fois par compte et pour toujours, au porteur du PREMIER D+ du compte, si cette première mission atteint sa durée. Un compte « déjà client avant le CRM » n'ouvre rien. Acquise et payée en même temps que la prime du D+.",
  },
  {
    valeur: "PRIME_CONFIRMATION",
    libelle: "Prime de confirmation de compte",
    ton: "succes",
    aide: "Second D+ sur le même compte, par la même personne, dans le délai qui suit le premier, pendant que la première mission est toujours en cours. Acquise quand ce second D+ atteint ses jours.",
  },
  {
    valeur: "BONUS_TRIMESTRIEL",
    libelle: "Bonus trimestriel par paliers",
    ton: "accent",
    aide: "Le nombre de D+ du trimestre qui ont atteint leurs jours. Seul le palier le plus haut atteint est payé ; le compteur repart à zéro chaque trimestre.",
  },
  {
    valeur: "MARGE_PERIMETRE",
    libelle: "Pourcentage de la marge du périmètre",
    ton: "accent",
    aide: "Un pourcentage de la marge du trimestre (CA facturé moins les coûts réels des consultants, intercontrat compris). Avec un seuil, il ne s'applique qu'à la part de la marge qui le dépasse. Elle ne compte qu'à partir de la date du poste.",
  },
  {
    valeur: "CROISSANCE_ORGANIQUE",
    libelle: "Croissance organique",
    ton: "accent",
    aide: "Consultants en mission sur le périmètre, fin contre début du trimestre, rapportés à l'objectif : (fin − début) ÷ (objectif − début). Seul le palier le plus haut atteint est payé.",
  },
  {
    valeur: "CROISSANCE_FINANCIERE",
    libelle: "Croissance financière",
    ton: "accent",
    aide: "La marge du trimestre rapportée à son objectif. La comparaison à la même période de l'an passé est affichée pour information. Seul le palier le plus haut atteint est payé.",
  },
  {
    valeur: "TAUX_MARGE_MINIMAL",
    libelle: "Taux de marge minimal par mission",
    ton: "neutre",
    aide: "Prévu, sans effet pour l'instant : aucun calcul ne le lit.",
  },
  {
    valeur: "MODULATION_INTERCONTRAT",
    libelle: "Modulation par l'intercontrat",
    ton: "attention",
    aide: "Au-delà d'un nombre de jours d'intercontrat cumulés dans le trimestre (imputés au porteur de la dernière mission), le bonus trimestriel est réduit d'un pourcentage, jamais sous zéro. Les primes de D+ ne sont jamais touchées.",
  },
  {
    // Lot B (décision de Louis du 08/12/2026).
    valeur: "PALIER_CONSULTANTS",
    libelle: "Palier de consultants en mission",
    ton: "succes",
    aide: "Chaque fois que le nombre de consultants en mission EN MÊME TEMPS sur le périmètre atteint 5, 10, 15, 20… pour la PREMIÈRE fois. Payée le mois qui suit la fin du trimestre où le palier est atteint.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type TypeComposanteVariable = (typeof TYPES_COMPOSANTE_VARIABLE)[number]["valeur"];

/**
 * Ce que l'on décide d'une prime PAYÉE devenue NON DUE (lot « Variable »).
 * Rien ne se décide tout seul : la validation signale, une personne tranche.
 */
export const DECISIONS_PRIME_NON_DUE = [
  {
    valeur: "REPRENDRE",
    libelle: "Reprendre",
    ton: "attention",
    aide: "Le montant se déduit du variable à venir, jamais au-delà d'un mois, le reste se reporte. Le fixe n'est jamais touché.",
  },
  { valeur: "NE_PAS_REPRENDRE", libelle: "Ne pas reprendre", ton: "neutre", aide: "Le montant reste acquis ; la ligne sort des signalements." },
] as const satisfies readonly EntreeReferentiel<string>[];

export type DecisionPrimeNonDue = (typeof DECISIONS_PRIME_NON_DUE)[number]["valeur"];


/**
 * LES TRACES D'ACCÈS (Administration › Traces d'accès, 17/11/2026) : les
 * lignes du journal qui ne disent pas qu'une fiche a CHANGÉ, mais que des
 * données sont SORTIES ou ont été REGARDÉES. Chaque type regroupe les
 * actions du journal qu'il couvre — c'est la seule correspondance, l'écran,
 * le filtre et l'export la lisent.
 */
export const TYPES_TRACE_ACCES = [
  { valeur: "EXPORT", libelle: "Export", ton: "neutre", actions: ["EXPORT"] },
  { valeur: "LECTURE_API", libelle: "Lecture par l'API", ton: "neutre", actions: ["LECTURE_API"] },
  { valeur: "DOCUMENT_SENSIBLE", libelle: "Document sensible", ton: "neutre", actions: ["TELECHARGEMENT"] },
  {
    valeur: "CONSULTATION",
    libelle: "Consultation de variable, de salaire ou de bilan",
    ton: "neutre",
    actions: ["CONSULTATION_VARIABLE", "CONSULTATION_SALAIRE", "CONSULTATION_BILAN"],
  },
] as const satisfies readonly (EntreeReferentiel<string> & { actions: readonly ActionJournal[] })[];

export type TypeTraceAcces = (typeof TYPES_TRACE_ACCES)[number]["valeur"];

// -----------------------------------------------------------------------------
//  Qualité ISO 9001 — le registre des réclamations (lot « Qualité ISO 9001 »)
// -----------------------------------------------------------------------------

/** Ce qu'on inscrit au registre (exigences 8.7, 9.1.2 et 10.2). */
export const TYPES_RECLAMATION = [
  { valeur: "RECLAMATION", libelle: "Réclamation", ton: "attention", aide: "Un client ou un consultant se plaint de la prestation." },
  { valeur: "NON_CONFORMITE", libelle: "Non-conformité", ton: "danger", aide: "Ce qui a été fait ne respecte pas ce qui était prévu : processus, contrat, règle interne." },
  { valeur: "AMELIORATION", libelle: "Amélioration", ton: "info", aide: "Rien ne s'est mal passé, mais on peut mieux faire." },
] as const satisfies readonly EntreeReferentiel<string>[];

/** D'où vient la réclamation. « Audit interne » sert à suivre les écarts trouvés en audit (9.2). */
export const ORIGINES_RECLAMATION = [
  { valeur: "CLIENT", libelle: "Client", ton: "accent" },
  { valeur: "CONSULTANT", libelle: "Consultant", ton: "info" },
  { valeur: "INTERNE", libelle: "Interne", ton: "neutre" },
  { valeur: "AUDIT_INTERNE", libelle: "Audit interne", ton: "premium" },
  { valeur: "RISQUE", libelle: "Risque identifié", ton: "attention", aide: "Une action décidée au registre des risques (6.1)." },
] as const satisfies readonly EntreeReferentiel<string>[];

export const GRAVITES_RECLAMATION = [
  { valeur: "MINEURE", libelle: "Mineure", ton: "neutre" },
  { valeur: "MAJEURE", libelle: "Majeure", ton: "attention" },
  { valeur: "CRITIQUE", libelle: "Critique", ton: "danger", aide: "La relation avec le client ou la mission est en jeu." },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * Le statut STOCKÉ ne dit que les décisions. Ce qu'on affiche — « action en
 * cours », « efficacité à vérifier » — se calcule sur les actions
 * (`etapeReclamation`, `src/lib/qualite.ts`).
 */
export const STATUTS_RECLAMATION = [
  { valeur: "OUVERTE", libelle: "Ouverte", ton: "attention" },
  { valeur: "ANALYSEE", libelle: "Analysée", ton: "info" },
  { valeur: "CLOSE", libelle: "Close", ton: "succes" },
  { valeur: "SANS_SUITE", libelle: "Close sans action", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const NATURES_ACTION_QUALITE = [
  { valeur: "CURATIVE", libelle: "Curative", ton: "attention", aide: "On répare tout de suite ce qui s'est mal passé." },
  { valeur: "CORRECTIVE", libelle: "Corrective", ton: "info", aide: "On supprime la cause, pour que cela ne se reproduise pas." },
  { valeur: "PREVENTIVE", libelle: "Préventive", ton: "premium", aide: "On évite qu'un problème semblable n'arrive ailleurs." },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * L'étape AFFICHÉE d'une réclamation, calculée par `etapeReclamation`
 * (`src/lib/qualite.ts`) sur son statut et ses actions — jamais stockée.
 */
export const ETAPES_RECLAMATION = [
  { valeur: "A_ANALYSER", libelle: "À analyser", ton: "attention" },
  { valeur: "A_DECIDER", libelle: "Action à décider", ton: "attention" },
  { valeur: "ACTIONS_EN_COURS", libelle: "Actions en cours", ton: "info" },
  { valeur: "A_VERIFIER", libelle: "Efficacité à vérifier", ton: "premium" },
  { valeur: "A_CLORE", libelle: "Prête à clore", ton: "succes" },
  { valeur: "CLOSE", libelle: "Close", ton: "succes" },
  { valeur: "SANS_SUITE", libelle: "Close sans action", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export type EtapeReclamation = (typeof ETAPES_RECLAMATION)[number]["valeur"];

/** Ce que Ma journée demande au sujet du registre qualité (calculé, jamais stocké). */
export const RELANCES_QUALITE = [
  { valeur: "ACTION_A_FAIRE", libelle: "Action à faire", ton: "info" },
  { valeur: "A_ANALYSER", libelle: "Cause à analyser", ton: "attention" },
  { valeur: "A_DECIDER", libelle: "Action à décider", ton: "attention" },
  { valeur: "A_VERIFIER", libelle: "Efficacité à vérifier", ton: "premium" },
  { valeur: "A_CLORE", libelle: "Prête à clore", ton: "succes" },
] as const satisfies readonly EntreeReferentiel<string>[];

// -----------------------------------------------------------------------------
//  Qualité ISO 9001 — suivi de mission et satisfaction (sous-lot Q2)
// -----------------------------------------------------------------------------

export const AVEC_QUI_POINT_SUIVI = [
  { valeur: "CONSULTANT", libelle: "Avec le consultant", ton: "info" },
  { valeur: "CLIENT", libelle: "Avec le client", ton: "accent" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const SIGNAUX_POINT_SUIVI = [
  { valeur: "BON", libelle: "Tout va bien", ton: "succes" },
  { valeur: "A_SURVEILLER", libelle: "À surveiller", ton: "attention" },
  { valeur: "PROBLEME", libelle: "Problème", ton: "danger", aide: "Propose d'ouvrir une réclamation au registre." },
] as const satisfies readonly EntreeReferentiel<string>[];

export const MOTIFS_ENQUETE = [
  { valeur: "FIN_MISSION", libelle: "Fin de mission", ton: "info" },
  { valeur: "PERIODIQUE", libelle: "En cours de mission", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Comment la réponse du client a été obtenue : la preuve d'audit dit d'où elle vient. */
export const MOYENS_RECUEIL_ENQUETE = [
  { valeur: "EMAIL", libelle: "Réponse écrite (email)", ton: "neutre" },
  { valeur: "TELEPHONE", libelle: "Au téléphone", ton: "neutre" },
  { valeur: "RENDEZ_VOUS", libelle: "En rendez-vous", ton: "neutre" },
  { valeur: "FORMULAIRE", libelle: "Formulaire rempli par le client", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Ce que Ma journée demande au sujet du suivi des missions (calculé, jamais stocké). */
export const RELANCES_SUIVI = [
  { valeur: "POINT_CONSULTANT", libelle: "Point de suivi consultant", ton: "info" },
  { valeur: "POINT_CLIENT", libelle: "Point de suivi client", ton: "accent" },
  { valeur: "ENQUETE_FIN_MISSION", libelle: "Enquête de fin de mission", ton: "succes" },
  { valeur: "ENQUETE_PERIODIQUE", libelle: "Enquête de satisfaction", ton: "succes" },
  { valeur: "EVALUATION_FIN_MISSION", libelle: "Évaluation du prestataire", ton: "premium" },
  { valeur: "EVALUATION_ANNUELLE", libelle: "Réévaluation annuelle du prestataire", ton: "premium" },
] as const satisfies readonly EntreeReferentiel<string>[];

// -----------------------------------------------------------------------------
//  Qualité ISO 9001 — évaluation des prestataires (sous-lot Q3a)
// -----------------------------------------------------------------------------

export const MOTIFS_EVALUATION = [
  { valeur: "FIN_MISSION", libelle: "Fin de mission", ton: "info" },
  { valeur: "ANNUELLE", libelle: "Réévaluation annuelle", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const CONCLUSIONS_EVALUATION = [
  { valeur: "RECONDUIRE", libelle: "À reconduire", ton: "succes" },
  { valeur: "SOUS_RESERVE", libelle: "Sous réserve", ton: "attention", aide: "On peut le solliciter de nouveau, en tenant compte de ce qui est écrit." },
  { valeur: "NE_PLUS_SOLLICITER", libelle: "À ne plus solliciter", ton: "danger" },
] as const satisfies readonly EntreeReferentiel<string>[];

// -----------------------------------------------------------------------------
//  Qualité ISO 9001 — compétences : bilans, entretiens, formations (Q3b)
// -----------------------------------------------------------------------------

/** Qui rédige une rubrique du bilan. */
export const REDACTEURS_RUBRIQUE = [
  { valeur: "RESPONSABLE", libelle: "Le responsable", ton: "info" },
  { valeur: "COLLABORATEUR", libelle: "Le collaborateur", ton: "accent" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const STATUTS_BILAN = [
  { valeur: "BROUILLON", libelle: "En rédaction", ton: "neutre" },
  { valeur: "SOUMIS", libelle: "Soumis au collaborateur", ton: "attention" },
  { valeur: "VALIDE_COLLABORATEUR", libelle: "Validé par le collaborateur", ton: "info" },
  { valeur: "VALIDE", libelle: "Validé par les deux parties", ton: "succes" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const TYPES_ENTRETIEN_PARCOURS = [
  { valeur: "PARCOURS", libelle: "Entretien de parcours professionnel", ton: "info" },
  { valeur: "ETAT_DES_LIEUX", libelle: "État des lieux récapitulatif", ton: "premium", aide: "Tous les huit ans d'ancienneté ; il tient lieu d'entretien de parcours de l'année." },
  { valeur: "REPRISE", libelle: "Entretien de reprise", ton: "neutre", aide: "Au retour d'un congé ou d'une longue absence. Le CRM ne connaît pas les absences : c'est aux RH de le poser." },
] as const satisfies readonly EntreeReferentiel<string>[];

/** Ce que Ma journée demande au sujet des compétences (calculé, jamais stocké). */
export const RELANCES_RH = [
  { valeur: "DATE_ENTREE", libelle: "Date d'entrée à renseigner", ton: "attention" },
  { valeur: "ENTRETIEN_PARCOURS", libelle: "Entretien de parcours", ton: "info" },
  { valeur: "ETAT_DES_LIEUX", libelle: "État des lieux récapitulatif", ton: "premium" },
  { valeur: "BILAN_A_OUVRIR", libelle: "Bilan annuel à faire", ton: "info" },
  { valeur: "BILAN_A_SOUMETTRE", libelle: "Bilan à soumettre", ton: "attention" },
  { valeur: "BILAN_A_VALIDER_COLLABORATEUR", libelle: "Bilan à valider (collaborateur)", ton: "attention" },
  { valeur: "BILAN_A_VALIDER_RESPONSABLE", libelle: "Bilan à valider (responsable)", ton: "attention" },
  { valeur: "VISITE_MEDICALE", libelle: "Visite médicale à prévoir", ton: "attention" },
] as const satisfies readonly EntreeReferentiel<string>[];

/**
 * Le rappel affiché en tête de chaque formulaire de bilan, d'entretien et de
 * formation, et sous chaque zone de texte (décision de Louis du 19/11/2026).
 * Aucune détection automatique : elle ferait croire à une protection.
 */
export const RAPPEL_DONNEES_SENSIBLES =
  "Ne saisissez aucune information de santé, de vie privée, d'opinion, d'appartenance syndicale ou de sanction disciplinaire. Ce bilan peut être lu par le collaborateur et sa ligne hiérarchique.";
