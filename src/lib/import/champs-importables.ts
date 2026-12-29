/**
 * =============================================================================
 *  Champs importables et détection automatique des colonnes
 * =============================================================================
 *
 *  LE PROBLÈME À RÉSOUDRE
 *  ----------------------
 *  Evaboot, FullEnrich, Sales Navigator et une exportation manuelle ne nomment
 *  jamais leurs colonnes de la même façon : « First Name », « Prénom »,
 *  « firstname », « Contact First Name »… Demander à l'utilisateur de remettre
 *  ses fichiers en forme serait absurde.
 *
 *  LA SOLUTION
 *  -----------
 *  Chaque champ du CRM déclare ses synonymes connus. À l'import, on propose
 *  automatiquement une correspondance, que l'utilisateur peut corriger avant de
 *  valider. Rien n'est jamais écrit en base sans sa confirmation.
 *
 *  Rencontré un nouveau format de fichier ? Ajoutez ses intitulés dans la liste
 *  `alias` du champ concerné : il sera reconnu à tous les imports suivants.
 * =============================================================================
 */

import type { ObjetImport } from "@/lib/referentiels";
import { normaliser } from "@/lib/utils";

/** Un champ du CRM que l'on peut alimenter depuis une colonne de fichier. */
export type ChampImportable = {
  /** Clé technique. Le préfixe « compte. » cible l'entreprise, pas la personne. */
  cle: string;
  libelle: string;
  /** Regroupement affiché dans le menu de correspondance. */
  groupe: string;
  /** Intitulés de colonne reconnus automatiquement (comparés sans accent ni casse). */
  alias: string[];
  /** Champ sans lequel l'import n'a pas de sens. */
  requis?: boolean;
  aide?: string;
};

export const CHAMPS_IMPORTABLES: ChampImportable[] = [
  // ---------------------------------------------------------------------------
  //  Contact
  // ---------------------------------------------------------------------------
  {
    cle: "prenom",
    libelle: "Prénom",
    groupe: "Contact",
    requis: true,
    alias: ["prenom", "first name", "firstname", "first_name", "contact first name", "given name"],
  },
  {
    cle: "nom",
    libelle: "Nom",
    groupe: "Contact",
    requis: true,
    alias: ["nom", "last name", "lastname", "last_name", "contact last name", "surname", "family name"],
  },
  {
    cle: "email",
    libelle: "Email professionnel",
    groupe: "Contact",
    aide: "Sert de clé anti-doublon : une ligne dont l'email existe déjà met à jour la fiche au lieu d'en créer une seconde.",
    alias: [
      "email",
      "e-mail",
      "work email",
      "professional email",
      "business email",
      "email professionnel",
      "email pro",
      "email 1",
      "email_1",
      "verified email",
      "best email",
    ],
  },
  {
    cle: "emailPerso",
    libelle: "Email secondaire",
    groupe: "Contact",
    alias: ["personal email", "email perso", "email 2", "email_2", "other email", "autre email"],
  },
  {
    cle: "telephone",
    libelle: "Téléphone fixe",
    groupe: "Contact",
    alias: ["phone", "telephone", "tel", "direct phone", "work phone", "office phone", "landline", "numero de telephone", "standard"],
  },
  {
    cle: "mobile",
    libelle: "Mobile",
    groupe: "Contact",
    // Les alias longs sont indispensables ici : une colonne nommée « ALL MOBILE
    // PHONE NUMBERS (FULLENRICH) » contient aussi « phone number », alias du
    // téléphone fixe. C'est l'alias le plus long qui l'emporte, donc il faut
    // que celui du mobile soit au moins aussi précis.
    alias: [
      "mobile",
      "mobile phone",
      "mobile phone number",
      "all mobile phone numbers",
      "mobile numbers",
      "cell",
      "cell phone",
      "portable",
      "telephone mobile",
      "numero de portable",
    ],
  },
  {
    cle: "mobilePerso",
    libelle: "Mobile personnel",
    groupe: "Contact",
    aide: "Une cellule « Perso : … / Pro : … » de la colonne Mobile est déjà séparée toute seule.",
    alias: ["mobile perso", "mobile personnel", "portable perso", "telephone perso", "personal mobile", "personal phone"],
  },
  {
    cle: "linkedinUrl",
    libelle: "Profil LinkedIn (personne)",
    groupe: "Contact",
    alias: [
      "linkedin url",
      "linkedin",
      "profile url",
      "linkedin profile",
      "lien linkedin",
      "person linkedin url",
      "contact linkedin",
      "profil linkedin",
    ],
  },
  {
    cle: "intitulePoste",
    libelle: "Intitulé de poste",
    groupe: "Contact",
    alias: [
      "title",
      "job title",
      "current job",
      "current position",
      "current title",
      "job",
      "poste",
      "fonction",
      "intitule de poste",
      "position",
      "headline",
    ],
  },
  {
    cle: "localisation",
    libelle: "Localisation du contact",
    groupe: "Contact",
    aide: "Là où se trouve la PERSONNE, à ne pas confondre avec le siège de son entreprise.",
    // « Location » seul désigne la personne dans les exports LinkedIn et
    // Evaboot. Le siège social, lui, s'annonce toujours explicitement
    // (« Company Location »), et ses alias sont donc préfixés.
    alias: ["localisation", "location", "city", "ville", "region", "contact location", "geo", "pays du contact"],
  },
  {
    // 21/12/2026 (lot « Territoires ») : le code postal de la PERSONNE. Ses
    // alias disent tous « contact » : un « Code postal » seul reste celui du
    // siège (`compte.codePostal`), sur lequel le département du contact se
    // replie de toute façon. Sans cette colonne, l'import le lit dans la
    // localisation de la personne quand elle en porte un sans ambiguïté.
    cle: "codePostal",
    libelle: "Code postal du contact",
    groupe: "Contact",
    aide: "Celui de la PERSONNE. Vide : son département se lit sur le siège de son entreprise.",
    alias: ["code postal du contact", "code postal contact", "contact postal code", "contact zip code", "contact zip", "cp du contact", "cp contact"],
  },
  {
    cle: "notes",
    libelle: "Notes / informations",
    groupe: "Contact",
    aide: "Texte libre versé dans les notes de la fiche.",
    alias: ["information", "informations", "note", "notes", "commentaire", "commentaires", "comment", "remarque", "contexte", "details"],
  },
  {
    cle: "suivi",
    libelle: "Code de suivi (RDV, ECHANGE, X…)",
    groupe: "Contact",
    aide:
      "La colonne « S » des panels de prospection. RDV, ECHANGE, CHAOTIQUE, X et HS donnent un statut à un contact encore « À contacter » ; EXTERNE pose une étiquette ; DANGER pose l'opposition au démarchage. Vide, c'est la couleur de la ligne qui classe.",
    // « s » seul ne vaut qu'en correspondance exacte (alias de trois
    // caractères ou moins) : aucune autre colonne ne s'y déversera.
    alias: ["s", "suivi", "code de suivi", "statut de suivi", "statut suivi"],
  },
  {
    cle: "proprietaire",
    libelle: "Propriétaire (Business Manager)",
    groupe: "Contact",
    aide: "Le collaborateur VECTIO à qui attribuer la fiche. Rapproché par nom ou par email ; sans correspondance, la fiche reste non attribuée.",
    alias: ["bm", "business manager", "owner", "proprietaire", "account owner", "responsable", "commercial", "charge d affaires"],
  },
  {
    cle: "departement",
    libelle: "Département",
    groupe: "Contact",
    alias: ["department", "departement", "service", "function", "job function"],
  },
  {
    cle: "seniorite",
    libelle: "Séniorité",
    groupe: "Contact",
    aide: "Les valeurs libres (« VP », « Head of ») sont converties automatiquement vers le référentiel.",
    alias: ["seniority", "seniorite", "level", "niveau", "management level"],
  },

  // ---------------------------------------------------------------------------
  //  Entreprise
  // ---------------------------------------------------------------------------
  {
    cle: "compte.nom",
    libelle: "Nom de l'entreprise",
    groupe: "Entreprise",
    aide: "L'entreprise est créée automatiquement si elle n'existe pas encore dans le CRM.",
    alias: ["company", "company name", "entreprise", "societe", "organisation", "organization", "account", "current company", "employer"],
  },
  {
    cle: "compte.siteWeb",
    libelle: "Site web",
    groupe: "Entreprise",
    alias: ["website", "company website", "site web", "site internet", "domain", "company domain", "url"],
  },
  {
    cle: "compte.groupe",
    libelle: "Groupe (maison-mère)",
    groupe: "Entreprise",
    aide:
      "Le nom de la maison-mère d'une filiale. La filiale y est RATTACHÉE, jamais fusionnée ; la maison-mère est créée si elle n'existe pas. Un rattachement déjà en place n'est jamais remplacé.",
    alias: ["groupe", "groupe maison mere", "maison mere", "parent company", "groupe parent"],
  },
  {
    cle: "compte.typeCompte",
    libelle: "Type de compte",
    groupe: "Entreprise",
    aide: "« ESN / concurrent », « Cabinet de conseil », « Partenaire »… Appliqué aux entreprises CRÉÉES par l'import ; une ESN n'entre pas dans la liste de prospection.",
    alias: ["type de compte", "type compte", "type d entreprise", "account type"],
  },
  {
    cle: "compte.linkedinUrl",
    libelle: "Page LinkedIn (entreprise)",
    groupe: "Entreprise",
    alias: ["company linkedin url", "company linkedin", "linkedin company", "page linkedin", "organization linkedin"],
  },
  {
    cle: "compte.secteur",
    libelle: "Secteur d'activité",
    groupe: "Entreprise",
    alias: ["industry", "secteur", "secteur d activite", "company industry", "sector"],
  },
  {
    cle: "compte.effectif",
    libelle: "Effectif",
    groupe: "Entreprise",
    alias: ["company size", "employees", "headcount", "effectif", "taille", "employee count", "company headcount", "staff count"],
  },
  {
    cle: "compte.siren",
    libelle: "SIREN",
    groupe: "Entreprise",
    alias: ["siren", "siret", "numero siren"],
  },
  {
    cle: "compte.ville",
    libelle: "Ville du siège",
    groupe: "Entreprise",
    aide: "Siège de l'entreprise. La localisation de la personne a son propre champ.",
    // Uniquement des alias EXPLICITEMENT liés à l'entreprise : « Location »
    // tout court revient au contact, conformément aux exports LinkedIn.
    alias: ["company city", "company location", "company headquarters", "headquarters", "hq location", "ville du siege", "siege social"],
  },
  {
    cle: "compte.codePostal",
    libelle: "Code postal",
    groupe: "Entreprise",
    alias: ["postal code", "zip", "zip code", "code postal", "cp"],
  },
  {
    cle: "compte.pays",
    libelle: "Pays",
    groupe: "Entreprise",
    alias: ["country", "pays", "company country"],
  },
  {
    cle: "compte.dejaClientAvantCrm",
    libelle: "Déjà client avant le CRM",
    groupe: "Entreprise",
    aide: "« Oui » coche la case sur le compte : ses rendez-vous seront étiquetés « client ». Réservé à qui peut déclarer un client historique ; un « non » ne décoche jamais une case déjà cochée.",
    alias: ["deja client avant le crm", "deja client", "client avant le crm", "client historique", "ancien client"],
  },
];

// -----------------------------------------------------------------------------
//  Candidats — reprise d'un fichier de suivi du recrutement
// -----------------------------------------------------------------------------

/**
 * Les champs d'un candidat. Les intitulés sont ceux qu'on trouve dans un
 * fichier de suivi tenu à la main, en français comme en anglais.
 *
 * Deux choix délibérés :
 *  - l'ÉTAPE du fichier (EC1, EC2…) n'est pas appliquée : un candidat
 *    n'avance que si les règles de passage sont remplies (CV, disponibilité…),
 *    et un import n'apporte pas de CV. Elle est recopiée dans les notes.
 *  - la colonne NATIONALITÉ est reconnue depuis le 18/12/2026 (décision de
 *    Louis, qui inverse l'ancienne règle 16) : texte libre, recopié tel quel,
 *    et seulement dans une case vide (règle 5). L'autorisation de travailler
 *    en France reste un champ à part, qu'une nationalité ne remplit jamais.
 */
export const CHAMPS_CANDIDATS: ChampImportable[] = [
  // --- Identité ---
  {
    cle: "prenom",
    libelle: "Prénom",
    groupe: "Identité",
    requis: true,
    alias: ["prenom", "first name", "firstname", "first_name", "given name"],
  },
  {
    cle: "nom",
    libelle: "Nom",
    groupe: "Identité",
    requis: true,
    alias: ["nom", "nom de famille", "last name", "lastname", "last_name", "surname"],
  },
  {
    cle: "email",
    libelle: "Email",
    groupe: "Identité",
    aide: "Première clé de rapprochement : une ligne dont l'email existe déjà complète la fiche au lieu d'en créer une seconde.",
    alias: ["email", "e-mail", "mail", "adresse email", "adresse mail", "courriel", "email perso", "personal email"],
  },
  {
    cle: "telephone",
    libelle: "Téléphone",
    groupe: "Identité",
    aide: "Troisième clé de rapprochement, quelle que soit l'écriture (06…, +33 6…).",
    alias: ["telephone", "tel", "phone", "mobile", "portable", "numero", "numero de telephone", "gsm", "mobile phone"],
  },
  {
    cle: "linkedinUrl",
    libelle: "Profil LinkedIn",
    groupe: "Identité",
    aide: "Deuxième clé de rapprochement, quelle que soit la forme de l'adresse.",
    alias: ["linkedin", "linkedin url", "lien linkedin", "profil linkedin", "url linkedin", "profile url"],
  },
  {
    cle: "localisation",
    libelle: "Localisation",
    groupe: "Identité",
    alias: ["localisation", "ville", "location", "city", "lieu", "region", "lieu de residence"],
  },
  {
    // 29/12/2026 : rangée en choix (Française, UE, Hors UE, sinon « À
    // préciser ») ; le texte du fichier est gardé tel quel à côté.
    cle: "nationalite",
    libelle: "Nationalité",
    groupe: "Identité",
    alias: ["nationalite", "nationality", "pays de nationalite", "citoyennete", "citizenship"],
  },

  // --- Profil ---
  {
    cle: "titre",
    libelle: "Poste / métier",
    groupe: "Profil",
    alias: ["poste", "titre", "intitule", "intitule de poste", "metier", "fonction", "job title", "title", "profil recherche"],
  },
  {
    cle: "competences",
    libelle: "Compétences",
    groupe: "Profil",
    aide: "Texte libre, rapproché des besoins mot par mot.",
    alias: ["competences", "competence", "skills", "stack", "technos", "technologies", "mots cles", "expertise"],
  },
  {
    cle: "seniorite",
    libelle: "Séniorité",
    groupe: "Profil",
    aide: "Les valeurs libres (« Senior », « Lead ») sont converties vers le référentiel.",
    alias: ["seniorite", "seniority", "niveau", "level"],
  },
  {
    cle: "anneesExperience",
    libelle: "Années d'expérience",
    groupe: "Profil",
    alias: ["annees d experience", "annees experience", "experience", "nb annees", "annees xp", "xp"],
  },

  // --- Conditions vérifiées pour l'EC1 ---
  {
    cle: "disponibleLe",
    libelle: "Disponibilité",
    groupe: "Conditions",
    // 29/12/2026 : un délai devient le délai de la fiche, une date sa date précise.
    aide: "Un délai (« Immédiate », « Sous 3 mois », « 6 mois ») ou une date jour/mois/année.",
    alias: ["disponibilite", "disponible le", "date de disponibilite", "dispo", "availability", "date dispo"],
  },
  {
    cle: "autorisationTravail",
    libelle: "Autorisation de travail en France",
    groupe: "Conditions",
    aide: "« UE », « Titre de séjour » ou « À vérifier ». La nationalité a sa propre colonne.",
    alias: ["autorisation de travail", "autorisation travail", "permis de travail", "work permit", "droit au travail"],
  },
  {
    cle: "titreSejourJusquau",
    libelle: "Titre de séjour valide jusqu'au",
    groupe: "Conditions",
    alias: ["titre de sejour jusqu au", "fin titre de sejour", "expiration titre de sejour", "validite titre de sejour", "fin de titre de sejour"],
  },
  {
    cle: "typeContrat",
    libelle: "Statut (salarié / freelance)",
    groupe: "Conditions",
    aide: "« Salarié », « CDI », « Freelance », « Indépendant », « Les deux ».",
    alias: ["statut", "type de contrat", "contrat", "salarie freelance", "freelance salarie", "salarie / freelance"],
  },
  {
    cle: "pretentionSalaire",
    libelle: "Prétention salariale (brut annuel)",
    groupe: "Conditions",
    aide: "« 55 », « 55k » ou « 55 000 » donnent tous 55 000 € ; « 54 500,50 » se lit en euros.",
    alias: ["pretention salariale", "pretentions salariales", "salaire", "salaire souhaite", "pretention", "pretentions", "package", "remuneration", "brut annuel"],
  },
  {
    cle: "pretentionTjm",
    libelle: "Prétention TJM (€)",
    groupe: "Conditions",
    alias: ["tjm", "pretention tjm", "tjm souhaite", "taux journalier", "daily rate"],
  },
  {
    cle: "leviers",
    libelle: "Leviers",
    groupe: "Conditions",
    aide: "Plusieurs valeurs séparées par des virgules. Ce qui n'est pas reconnu va dans le commentaire sur les leviers.",
    alias: ["leviers", "levier", "motivations", "motivation", "moteurs", "drivers"],
  },
  {
    cle: "levierCommentaire",
    libelle: "Commentaire sur les leviers",
    groupe: "Conditions",
    alias: ["commentaire leviers", "commentaire levier", "precision leviers"],
  },
  {
    cle: "mobiliteDetail",
    libelle: "Mobilité",
    groupe: "Conditions",
    aide: "Recopiée telle quelle dans la précision de mobilité.",
    alias: ["mobilite", "mobility", "zone de mobilite", "mobilite geographique"],
  },

  // --- Suivi ---
  {
    cle: "etapeFichier",
    libelle: "Étape dans le fichier de suivi",
    groupe: "Suivi",
    aide: "Recopiée dans les notes, sans être appliquée : le candidat entre en Sourcing / Préqual et avance quand les règles de passage sont remplies.",
    alias: ["etape", "avancement", "stade", "process", "etape du process", "pipeline"],
  },
  {
    cle: "statutCandidat",
    libelle: "Statut du candidat",
    groupe: "Suivi",
    aide: "En process, En veille, Écarté ou Désisté. Sans colonne, un candidat importé est « En veille » : il rejoint le vivier sans encombrer le pipeline.",
    alias: ["statut candidat", "statut du candidat", "situation"],
  },
  {
    cle: "source",
    libelle: "Source",
    groupe: "Suivi",
    alias: ["source", "origine", "canal", "provenance", "sourcing"],
  },
  {
    // 21/12/2026 : orthogonal à la source (l'outil). « annonce », « candidature »
    // → Annonce ; « sourcing », « chasse », « approche » → Sourcing.
    cle: "typeAcquisition",
    libelle: "Type d'acquisition (annonce / sourcing)",
    groupe: "Suivi",
    aide: "Annonce : il a répondu à une annonce. Sourcing : on est allé le chercher. Ne remplit qu'une fiche « Non précisé ».",
    alias: ["type d acquisition", "type acquisition", "acquisition", "mode d acquisition", "annonce ou sourcing", "type de candidature"],
  },
  {
    cle: "proprietaire",
    libelle: "Suivi par (recruteur)",
    groupe: "Suivi",
    aide: "Le collaborateur VECTIO qui suit le candidat. Rapproché par nom ou par email ; sans correspondance, le responsable par défaut.",
    alias: ["recruteur", "suivi par", "responsable", "charge de recrutement", "owner", "bm", "business manager"],
  },
  {
    cle: "notes",
    libelle: "Notes / commentaires",
    groupe: "Suivi",
    alias: ["notes", "note", "commentaire", "commentaires", "remarque", "remarques", "informations", "observations"],
  },

  // --- RGPD ---
  {
    cle: "dateCollecte",
    libelle: "Date de collecte",
    groupe: "RGPD",
    aide: "Quand le candidat est entré dans le fichier. Sans colonne : la date de l'import.",
    alias: ["date de collecte", "date d ajout", "ajoute le", "date de creation", "cree le", "date sourcing", "source le"],
  },
  {
    cle: "dernierContactLe",
    libelle: "Dernier contact",
    groupe: "RGPD",
    aide: "Point de départ des 24 mois de conservation : le renseigner rend l'échéance juste dès l'import.",
    alias: ["dernier contact", "date dernier contact", "date du dernier contact", "derniere relance", "dernier echange", "last contact"],
  },
  {
    cle: "optOut",
    libelle: "Opposition au démarchage",
    groupe: "RGPD",
    aide: "« Oui », « X » ou « 1 » : le candidat ne sera jamais démarché. Un import peut poser une opposition, jamais la lever.",
    alias: ["opposition", "opt out", "optout", "ne pas contacter", "ne plus contacter", "desinscrit"],
  },
];

/**
 * Colonnes d'un export d'outil de veille : « telle entreprise recrute, le
 * 12/10 ».
 *
 * TROIS COLONNES FONT TOUT LE TRAVAIL — l'entreprise, la date et le type.
 * L'entreprise rapproche ou crée la fiche, le type fait le titre de la tâche,
 * et la DATE est ce qui rend l'import rejouable : c'est elle qui distingue
 * deux signaux de la même entreprise. Un fichier qui n'en porte aucune
 * obligerait à choisir entre créer des doublons à chaque export et écraser le
 * précédent ; le moteur préfère écarter la ligne et le dire.
 *
 * L'interlocuteur est FACULTATIF : beaucoup d'outils annoncent un signal sans
 * nommer personne, et c'est déjà une information suffisante pour appeler.
 */
export const CHAMPS_SIGNAUX: ChampImportable[] = [
  // --- L'entreprise concernée ---
  {
    cle: "compte.nom",
    libelle: "Entreprise",
    groupe: "Entreprise",
    requis: true,
    aide: "Clé de rapprochement : « SOCIÉTÉ Générale » et « Societe Generale » désignent la même fiche, qui n'est donc jamais créée deux fois.",
    alias: ["entreprise", "societe", "company", "company name", "nom de l entreprise", "raison sociale", "organisation", "account", "compte"],
  },
  {
    cle: "compte.siteWeb",
    libelle: "Site web",
    groupe: "Entreprise",
    alias: ["site web", "site", "website", "url entreprise", "domaine", "domain", "web"],
  },
  {
    cle: "compte.linkedinUrl",
    libelle: "LinkedIn de l'entreprise",
    groupe: "Entreprise",
    alias: ["linkedin entreprise", "company linkedin", "company linkedin url", "page linkedin", "linkedin societe"],
  },
  {
    cle: "compte.secteur",
    libelle: "Secteur",
    groupe: "Entreprise",
    alias: ["secteur", "secteur d activite", "industrie", "industry", "activite"],
  },
  {
    cle: "compte.effectif",
    libelle: "Effectif",
    groupe: "Entreprise",
    alias: ["effectif", "taille", "company size", "headcount", "employees", "nombre d employes"],
  },
  {
    cle: "compte.ville",
    libelle: "Ville",
    groupe: "Entreprise",
    alias: ["ville", "city", "localisation", "location", "siege", "lieu"],
  },
  {
    cle: "compte.codePostal",
    libelle: "Code postal",
    groupe: "Entreprise",
    alias: ["code postal", "cp", "postal code", "zip", "zip code"],
  },
  {
    cle: "compte.pays",
    libelle: "Pays",
    groupe: "Entreprise",
    alias: ["pays", "country"],
  },
  {
    cle: "compte.siren",
    libelle: "SIREN",
    groupe: "Entreprise",
    alias: ["siren", "siret", "numero siren", "identifiant entreprise"],
  },

  // --- Le signal lui-même ---
  {
    cle: "signal.date",
    libelle: "Date du signal",
    groupe: "Signal",
    requis: true,
    aide: "Quand le fait a été constaté. Avec l'entreprise et le type, elle identifie le signal : c'est ce qui permet de réimporter le même export sans créer de doublon.",
    alias: ["date", "date du signal", "date de publication", "date de detection", "publie le", "detecte le", "published", "published at", "detected at", "date evenement"],
  },
  {
    cle: "signal.type",
    libelle: "Type de signal",
    groupe: "Signal",
    aide: "Recrutement, levée de fonds, nomination… Une valeur non reconnue devient « Autre signal » : un signal mal rangé reste un signal.",
    alias: ["type", "type de signal", "categorie", "category", "nature", "type d evenement", "event type", "signal type"],
  },
  {
    cle: "signal.titre",
    libelle: "Intitulé du signal",
    groupe: "Signal",
    aide: "Ce que l'outil annonce, en une ligne : « recrute 5 data engineers », « lève 12 M€ ». C'est ce que vous lirez dans « À faire ».",
    alias: ["signal", "intitule", "titre", "libelle", "headline", "titre du signal", "evenement", "resume court"],
  },
  {
    cle: "signal.description",
    libelle: "Détail",
    groupe: "Signal",
    alias: ["description", "detail", "details", "contenu", "resume", "commentaire", "notes", "extrait"],
  },
  {
    cle: "signal.url",
    libelle: "Lien source",
    groupe: "Signal",
    aide: "L'article ou l'offre d'où vient le signal : de quoi vérifier avant d'appeler.",
    alias: ["lien", "url", "lien source", "source", "url source", "article", "link", "source url"],
  },

  // --- L'interlocuteur, quand l'outil en nomme un ---
  {
    cle: "prenom",
    libelle: "Prénom de l'interlocuteur",
    groupe: "Interlocuteur",
    alias: ["prenom", "first name", "firstname", "first_name", "contact first name"],
  },
  {
    cle: "nom",
    libelle: "Nom de l'interlocuteur",
    groupe: "Interlocuteur",
    alias: ["nom", "last name", "lastname", "last_name", "contact last name", "surname"],
  },
  {
    cle: "email",
    libelle: "Email de l'interlocuteur",
    groupe: "Interlocuteur",
    aide: "Clé anti-doublon du contact : un email déjà connu complète la fiche au lieu d'en créer une seconde.",
    alias: ["email", "e-mail", "mail", "email professionnel", "work email", "adresse email", "courriel"],
  },
  {
    cle: "intitulePoste",
    libelle: "Poste de l'interlocuteur",
    groupe: "Interlocuteur",
    alias: ["poste", "intitule de poste", "fonction", "title", "job title", "position", "role"],
  },
  {
    cle: "linkedinUrl",
    libelle: "LinkedIn de l'interlocuteur",
    groupe: "Interlocuteur",
    alias: ["linkedin", "linkedin url", "profil linkedin", "lien linkedin", "profile url"],
  },

  // --- Qui suit ---
  {
    cle: "proprietaire",
    libelle: "Ingénieur d'affaires",
    groupe: "Suivi",
    aide: "À qui revient la tâche. Un nom inconnu ne crée jamais de collaborateur : la tâche revient à celui qui importe, et le bilan le signale.",
    alias: ["bm", "business manager", "responsable", "ingenieur d affaires", "owner", "proprietaire", "assigne a", "assigned to"],
  },
];

/**
 * Les mots de chaque objet d'import, pour les deux écrans qui en parlent —
 * l'assistant et le détail d'un lot.
 *
 * ICI ET PAS DANS LES COMPOSANTS (règle 14) : « Signaux complétés » serait
 * faux, puisqu'un signal n'est jamais récrit ; ce qu'on compte, ce sont ceux
 * qu'un import précédent avait DÉJÀ remontés. Deux écrans qui chercheraient
 * chacun leur formule finiraient par n'en dire ni l'un ni l'autre la même
 * chose.
 */
export const MOTS_IMPORT: Record<
  ObjetImport,
  {
    /** Ce que l'import alimente, au pluriel. */
    fiches: string;
    creees: string;
    completees: string;
    /** Où aller voir le résultat. */
    lien: string;
    /** Colonne du fichier qui désigne un responsable. */
    colonneResponsable: string;
  }
> = {
  CONTACT: {
    fiches: "Contacts",
    creees: "Contacts créés",
    completees: "Contacts complétés",
    lien: "/comptes?onglet=contacts",
    colonneResponsable: "BM",
  },
  CANDIDAT: {
    fiches: "Candidats",
    creees: "Candidats créés",
    completees: "Candidats complétés",
    lien: "/candidats",
    colonneResponsable: "recruteur",
  },
  SIGNAL: {
    fiches: "Tâches",
    creees: "Signaux retenus",
    completees: "Signaux déjà connus",
    lien: "/taches",
    colonneResponsable: "ingénieur d'affaires",
  },
};

/** Les champs que propose l'assistant, selon ce que le fichier alimente. */
export function champsDeLObjet(objet: string): ChampImportable[] {
  if (objet === "CANDIDAT") return CHAMPS_CANDIDATS;
  if (objet === "SIGNAL") return CHAMPS_SIGNAUX;
  return CHAMPS_IMPORTABLES;
}

/** Valeur spéciale du menu de correspondance signifiant « ne pas importer ». */
export const COLONNE_IGNOREE = "";

/**
 * Choix « non attribué » de la correspondance des Business Managers : la
 * fiche naît sans porteur, et la direction la réattribue (règle 17). Ici et
 * non dans le service, parce que l'écran — un composant client — le lit aussi.
 */
export const NON_ATTRIBUE = "NON_ATTRIBUE";

/**
 * Propose une correspondance automatique entre les colonnes du fichier et les
 * champs du CRM.
 *
 * DEUX RÈGLES IMPORTANTES :
 *
 * 1. On retient l'alias le PLUS LONG qui correspond. Sans cela, la colonne
 *    « Company Linkedin Url » serait captée par l'alias court « linkedin » du
 *    profil personnel — et le lien de l'entreprise atterrirait sur la personne.
 *
 * 2. Un champ ne peut être affecté qu'une seule fois. Si deux colonnes
 *    prétendent au même champ, la mieux notée gagne et l'autre reste à
 *    « ne pas importer », charge à l'utilisateur de trancher.
 */
export function proposerCorrespondance(
  enTetes: string[],
  champs: ChampImportable[] = CHAMPS_IMPORTABLES,
): Record<number, string> {
  type Candidat = { indexColonne: number; cleChamp: string; score: number };
  const candidats: Candidat[] = [];

  enTetes.forEach((enTete, indexColonne) => {
    const enTeteNormalise = normaliser(enTete);
    if (!enTeteNormalise) return;

    for (const champ of champs) {
      for (const alias of champ.alias) {
        const aliasNormalise = normaliser(alias);

        // Correspondance exacte : le meilleur score possible.
        if (enTeteNormalise === aliasNormalise) {
          candidats.push({
            indexColonne,
            cleChamp: champ.cle,
            score: 1000 + aliasNormalise.length,
          });
          continue;
        }

        // Un alias très court (« bm », « tel ») ne vaut QU'EN correspondance
        // exacte. Le comparer en « contient » ferait matcher n'importe quelle
        // colonne le contenant par hasard — un excellent moyen de déverser une
        // colonne au mauvais endroit sans que personne ne le remarque.
        if (aliasNormalise.length <= 3) continue;

        // Correspondance partielle : l'intitulé CONTIENT l'alias. Le score suit
        // la longueur de l'alias, ce qui fait gagner le plus spécifique.
        if (enTeteNormalise.includes(aliasNormalise)) {
          candidats.push({
            indexColonne,
            cleChamp: champ.cle,
            score: aliasNormalise.length,
          });
        }
      }
    }
  });

  candidats.sort((a, b) => b.score - a.score);

  const correspondance: Record<number, string> = {};
  const champsDejaPris = new Set<string>();

  for (const candidat of candidats) {
    if (correspondance[candidat.indexColonne] !== undefined) continue;
    if (champsDejaPris.has(candidat.cleChamp)) continue;

    correspondance[candidat.indexColonne] = candidat.cleChamp;
    champsDejaPris.add(candidat.cleChamp);
  }

  return correspondance;
}

/**
 * Convertit une valeur libre de séniorité vers le référentiel interne.
 * Les fichiers contiennent « VP », « Head of Data », « C-Suite »… : cette
 * fonction ramène tout ça à nos six niveaux.
 */
export function devinerSeniorite(valeur: string | null): string | null {
  if (!valeur) return null;
  const v = normaliser(valeur);

  if (/\b(ceo|cto|cfo|cdo|cio|ciso|coo|cmo|chief|c-level|c level|c-suite|president|directeur general|dsi|founder|fondateur)\b/.test(v)) {
    return "C_LEVEL";
  }
  if (/\b(vp|vice president|director|directeur|directrice|head of|responsable de departement|partner|associe)\b/.test(v)) {
    return "DIRECTEUR";
  }
  if (/\b(manager|responsable|lead|team lead|chef de|supervisor)\b/.test(v)) {
    return "MANAGER";
  }
  if (/\b(senior|sr|principal|staff|expert)\b/.test(v)) {
    return "SENIOR";
  }
  if (/\b(junior|jr|intern|stagiaire|alternant|apprenti|graduate)\b/.test(v)) {
    return "JUNIOR";
  }
  if (/\b(engineer|developer|developpeur|analyst|analyste|consultant|specialist|charge de)\b/.test(v)) {
    return "CONFIRME";
  }
  return null;
}
