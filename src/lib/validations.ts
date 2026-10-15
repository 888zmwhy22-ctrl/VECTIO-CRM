/**
 * =============================================================================
 *  Schémas de validation
 * =============================================================================
 *
 *  POURQUOI VALIDER CÔTÉ SERVEUR ALORS QUE LE FORMULAIRE VALIDE DÉJÀ ?
 *  Parce que la validation du navigateur est une aide à la saisie, pas une
 *  sécurité : n'importe qui peut envoyer une requête directement au serveur.
 *  La règle est donc simple et sans exception : **toute donnée entrante est
 *  revalidée ici**, qu'elle vienne d'un formulaire ou d'un fichier Excel.
 *
 *  Zod fait deux choses à la fois : il vérifie, et il produit le type
 *  TypeScript correspondant (`z.infer`). Impossible que le type et la règle de
 *  validation divergent.
 * =============================================================================
 */

import { z } from "zod";
import {
  STATUTS_COMPTE,
  TYPES_COMPTE,
  STATUTS_CONTACT,
  SENIORITES,
  SOURCES_CONTACT,
  STATUTS_BESOIN,
  PRIORITES,
  TELETRAVAIL,
  TYPES_ACTIVITE,
  SENS_ACTIVITE,
  STATUTS_TACHE,
  ROLES,
  valeursAutorisees,
} from "@/lib/referentiels";
import { CHAMPS_IMPORTABLES, COLONNE_IGNOREE } from "@/lib/import/champs-importables";
import { ENTITES } from "@/lib/entite";

/**
 * =============================================================================
 *  DEUX PIÈGES À CONNAÎTRE AVANT D'ÉCRIRE UN CHAMP FACULTATIF
 * =============================================================================
 *
 *  1. VIDE N'EST PAS NUL. Un `<input>` laissé vide envoie `""`, et un `<select>`
 *     dont l'option « Non renseigné » porte `value=""` aussi. Sans traitement,
 *     la base se remplirait de chaînes vides — ni absentes ni renseignées — qui
 *     faussent tous les comptages.
 *
 *  2. ABSENT N'EST PAS VIDE. Un champ qui n'existe pas dans le formulaire
 *     (une entrée cachée conditionnelle, par exemple) n'apparaît PAS DU TOUT
 *     dans le FormData : Zod reçoit `undefined`, et `.nullable()` le refuse.
 *     Ce cas a fait échouer tout enregistrement d'activité non rattachée à un
 *     besoin — avec un message d'erreur invisible, puisqu'il portait sur un
 *     champ caché.
 *
 *  `normaliserVide` traite les deux cas d'un coup, et TOUS les helpers ci-dessous
 *  s'appuient dessus. Utilisez-les plutôt que d'écrire un schéma à la main.
 * =============================================================================
 */

/** Ramène `undefined` et `null` à la chaîne vide, avant toute vérification. */
function normaliserVide(valeur: unknown): unknown {
  return valeur === undefined || valeur === null ? "" : valeur;
}

/** Texte facultatif : vide ou absent devient `null` en base. */
const texteOptionnel = z.preprocess(
  normaliserVide,
  z
    .string()
    .trim()
    .transform((valeur) => (valeur === "" ? null : valeur)),
);

/** Liste de valeurs facultative (un `<select>` avec une option « aucun »). */
function enumOptionnel<T extends string>(valeurs: [T, ...T[]]) {
  return z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? null : valeur),
    z.enum(valeurs).nullable(),
  );
}

/** Email facultatif : vide accepté, mais s'il est rempli il doit être valide. */
const emailOptionnel = z.preprocess(
  normaliserVide,
  z
    .string()
    .trim()
    .transform((valeur) => (valeur === "" ? null : valeur.toLowerCase()))
    .refine(
      (valeur) => valeur === null || z.email().safeParse(valeur).success,
      { message: "Adresse email invalide." },
    ),
);

/** URL facultative, avec ajout automatique de « https:// » si le protocole manque. */
const urlOptionnelle = z.preprocess(
  normaliserVide,
  z
    .string()
    .trim()
    .transform((valeur) => {
      if (valeur === "") return null;
      return /^https?:\/\//i.test(valeur) ? valeur : `https://${valeur}`;
    })
    .refine((valeur) => valeur === null || URL.canParse(valeur), {
      message: "Adresse web invalide.",
    }),
);

// -----------------------------------------------------------------------------
//  Compte
// -----------------------------------------------------------------------------

export const schemaCompte = z.object({
  nom: z
    .string()
    .trim()
    .min(1, "Le nom de l'entreprise est obligatoire.")
    .max(200, "200 caractères maximum."),

  siteWeb: urlOptionnelle,
  linkedinUrl: urlOptionnelle,

  siren: z.preprocess(
    normaliserVide,
    z
      .string()
      .trim()
      // Les exports contiennent souvent « 123 456 789 » : on retire les espaces
      // avant de contrôler, sinon on rejetterait des SIREN parfaitement valides.
      .transform((valeur) => valeur.replace(/\s/g, ""))
      .transform((valeur) => (valeur === "" ? null : valeur))
      .refine((valeur) => valeur === null || /^\d{9}$/.test(valeur), {
        message: "Le SIREN doit comporter exactement 9 chiffres.",
      }),
  ),

  statut: z.enum(valeursAutorisees(STATUTS_COMPTE)),
  typeCompte: z.enum(valeursAutorisees(TYPES_COMPTE)),

  secteur: texteOptionnel,
  effectif: texteOptionnel,
  chiffreAffaires: texteOptionnel,
  adresse: texteOptionnel,
  codePostal: texteOptionnel,
  ville: texteOptionnel,
  pays: texteOptionnel,

  compteParentId: texteOptionnel,
  proprietaireId: texteOptionnel,
  notes: texteOptionnel,
});

export type DonneesCompte = z.infer<typeof schemaCompte>;

// -----------------------------------------------------------------------------
//  Contact
// -----------------------------------------------------------------------------

export const schemaContact = z.object({
  prenom: z.string().trim().min(1, "Le prénom est obligatoire.").max(100),
  nom: z.string().trim().min(1, "Le nom est obligatoire.").max(100),

  email: emailOptionnel,
  emailPerso: emailOptionnel,
  telephone: texteOptionnel,
  mobile: texteOptionnel,
  linkedinUrl: urlOptionnelle,

  intitulePoste: texteOptionnel,
  departement: texteOptionnel,
  localisation: texteOptionnel,
  seniorite: enumOptionnel(valeursAutorisees(SENIORITES)),

  compteId: texteOptionnel,
  managerId: texteOptionnel,

  statut: z.enum(valeursAutorisees(STATUTS_CONTACT)),
  source: z.enum(valeursAutorisees(SOURCES_CONTACT)),

  scoreIcp: z.preprocess(
    normaliserVide,
    z
      .union([z.string(), z.number()])
      .transform((valeur) => {
        if (valeur === "") return null;
        const nombre = Number(valeur);
        return Number.isFinite(nombre) ? Math.round(nombre) : null;
      })
      .refine((valeur) => valeur === null || (valeur >= 0 && valeur <= 100), {
        message: "Le score doit être compris entre 0 et 100.",
      }),
  ),

  proprietaireId: texteOptionnel,
  notes: texteOptionnel,

  /** Opposition RGPD au démarchage. */
  optOut: z.preprocess(
    normaliserVide,
    z
      .union([z.boolean(), z.string()])
      .transform((valeur) =>
        typeof valeur === "boolean" ? valeur : valeur === "on" || valeur === "true",
      ),
  ),
});

export type DonneesContact = z.infer<typeof schemaContact>;

// -----------------------------------------------------------------------------
//  Liste de prospection
// -----------------------------------------------------------------------------

export const schemaListe = z.object({
  nom: z.string().trim().min(1, "Le nom de la liste est obligatoire.").max(120),
  description: texteOptionnel,
  couleur: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Couleur hexadécimale attendue, ex. #5A8CFF.")
    .default("#5A8CFF"),
});

export type DonneesListe = z.infer<typeof schemaListe>;

// -----------------------------------------------------------------------------
//  Besoin client
// -----------------------------------------------------------------------------

/** Entier facultatif et positif (TJM, durée, nombre de postes). */
function entierOptionnel(maximum: number, libelle: string) {
  return z.preprocess(
    normaliserVide,
    z
      .union([z.string(), z.number()])
      .transform((valeur) => {
        if (valeur === "") return null;
        const nombre = Number(valeur);
        return Number.isFinite(nombre) ? Math.round(nombre) : null;
      })
      .refine((valeur) => valeur === null || (valeur >= 0 && valeur <= maximum), {
        message: `${libelle} doit être compris entre 0 et ${maximum}.`,
      }),
  );
}

/** Date facultative envoyée par un `<input type="date">` (format AAAA-MM-JJ). */
const dateOptionnelle = z.preprocess(
  normaliserVide,
  z
    .string()
    .trim()
    // On force minuit LOCAL : sans l'heure, « 2026-10-30 » serait interprété en
    // UTC et basculerait au 29 octobre pour un utilisateur français.
    .transform((valeur) => (valeur === "" ? null : new Date(`${valeur}T00:00:00`)))
    .refine((valeur) => valeur === null || !Number.isNaN(valeur.getTime()), {
      message: "Date invalide.",
    }),
);

export const schemaBesoin = z.object({
  titre: z
    .string()
    .trim()
    .min(1, "Le titre du besoin est obligatoire.")
    .max(200, "200 caractères maximum."),
  description: texteOptionnel,

  compteId: z.string().trim().min(1, "Un besoin doit être rattaché à une entreprise."),
  contactId: texteOptionnel,

  seniorite: enumOptionnel(valeursAutorisees(SENIORITES)),
  competences: texteOptionnel,

  tjmMin: entierOptionnel(5000, "Le TJM"),
  tjmMax: entierOptionnel(5000, "Le TJM"),
  nbPostes: z.preprocess(
    normaliserVide,
    z.union([z.string(), z.number()]).transform((valeur) => {
      const nombre = Number(valeur);
      return Number.isFinite(nombre) && nombre > 0 ? Math.round(nombre) : 1;
    }),
  ),
  dateDebut: dateOptionnelle,
  dureeMois: entierOptionnel(120, "La durée"),
  lieu: texteOptionnel,
  teletravail: enumOptionnel(valeursAutorisees(TELETRAVAIL)),

  /**
   * Entité porteuse. Facultative ici : absente (appel d'API, par exemple), le
   * service applique l'entité active à la création et conserve l'entité
   * actuelle en modification. Présente, elle doit être une entité connue.
   */
  entite: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
    z.enum(valeursAutorisees(ENTITES)).optional(),
  ),

  statut: z.enum(valeursAutorisees(STATUTS_BESOIN)),
  priorite: z.enum(valeursAutorisees(PRIORITES)),
  motifPerte: texteOptionnel,

  proprietaireId: texteOptionnel,
  notes: texteOptionnel,
})
  // Contrôle inter-champs : une fourchette inversée passe chaque champ pris
  // isolément, mais n'a aucun sens. On le vérifie donc au niveau de l'objet.
  .refine(
    (donnees) =>
      donnees.tjmMin === null ||
      donnees.tjmMax === null ||
      donnees.tjmMin <= donnees.tjmMax,
    { message: "Le TJM minimum dépasse le maximum.", path: ["tjmMin"] },
  );

export type DonneesBesoin = z.infer<typeof schemaBesoin>;

// -----------------------------------------------------------------------------
//  Activité (ce qui a eu lieu)
// -----------------------------------------------------------------------------

/** Date-heure envoyée par un <input type="datetime-local">. */
const dateHeureObligatoire = z
  .string()
  .trim()
  .min(1, "La date est obligatoire.")
  .transform((valeur) => new Date(valeur))
  .refine((valeur) => !Number.isNaN(valeur.getTime()), {
    message: "Date invalide.",
  });

export const schemaActivite = z
  .object({
    type: z.enum(valeursAutorisees(TYPES_ACTIVITE)),
    sens: enumOptionnel(valeursAutorisees(SENS_ACTIVITE)),
    sujet: z
      .string()
      .trim()
      .min(1, "Décrivez l'échange en quelques mots.")
      .max(200, "200 caractères maximum."),
    compteRendu: texteOptionnel,
    dateActivite: dateHeureObligatoire,

    contactId: texteOptionnel,
    compteId: texteOptionnel,
    besoinId: texteOptionnel,
    auteurId: texteOptionnel,
  })
  // Une activité rattachée à rien serait introuvable : elle n'apparaîtrait sur
  // aucune fiche et n'aurait donc aucune utilité.
  .refine(
    (donnees) => Boolean(donnees.contactId || donnees.compteId || donnees.besoinId),
    {
      message: "Rattachez l'activité à un contact, une entreprise ou un besoin.",
      path: ["contactId"],
    },
  );

export type DonneesActivite = z.infer<typeof schemaActivite>;

// -----------------------------------------------------------------------------
//  Tâche (ce qui reste à faire)
// -----------------------------------------------------------------------------

export const schemaTache = z.object({
  titre: z
    .string()
    .trim()
    .min(1, "Indiquez ce qu'il y a à faire.")
    .max(200, "200 caractères maximum."),
  description: texteOptionnel,

  echeanceLe: z
    .string()
    .trim()
    .min(1, "Une tâche sans échéance ne remonte jamais : renseignez une date.")
    .transform((valeur) => new Date(valeur))
    .refine((valeur) => !Number.isNaN(valeur.getTime()), { message: "Date invalide." }),

  statut: z.enum(valeursAutorisees(STATUTS_TACHE)),
  priorite: z.enum(valeursAutorisees(PRIORITES)),

  contactId: texteOptionnel,
  compteId: texteOptionnel,
  besoinId: texteOptionnel,
  assigneAId: texteOptionnel,
});

export type DonneesTache = z.infer<typeof schemaTache>;

// -----------------------------------------------------------------------------
//  Changements rapides (menus de statut, cases à cocher)
// -----------------------------------------------------------------------------
//  Ces actions ne passent pas par un formulaire complet, mais leurs données
//  viennent tout autant du navigateur : elles sont donc validées comme les
//  autres. Sans cela, n'importe quelle chaîne pourrait atterrir dans un statut.

export const schemaStatutContact = z.object({
  statut: z.enum(valeursAutorisees(STATUTS_CONTACT)),
});

export const schemaStatutBesoin = z.object({
  statut: z.enum(valeursAutorisees(STATUTS_BESOIN)),
});

export const schemaBasculeTache = z.object({
  faite: z.boolean(),
});

export const schemaAppartenanceListe = z.object({
  contactId: z.string().trim().min(1),
  listeId: z.string().trim().min(1),
  present: z.boolean(),
});

/** Choix de l'utilisateur courant dans le menu de la navigation. */
export const schemaChoixUtilisateur = z.object({
  utilisateurId: z.string().trim().min(1, "Choisissez un utilisateur."),
});

/**
 * Identité d'une personne connectée, telle qu'elle arrive de l'en-tête signé
 * par App Service. Revalidée comme toute donnée entrante : l'en-tête est de
 * confiance, mais c'est la règle 3, et une adresse e-mail illisible doit
 * échouer ici plutôt que de créer une fiche inexploitable.
 */
export const schemaIdentiteConnectee = z.object({
  oid: z.string().trim().max(200).default(""),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine((valeur) => z.email().safeParse(valeur).success, {
      message: "Adresse email invalide.",
    }),
  prenom: z.string().trim().max(100).default(""),
  nom: z.string().trim().max(100).default(""),
});

/**
 * Modification d'une fiche utilisateur par un administrateur. L'adresse e-mail
 * n'est pas modifiable : c'est la clé de rattachement au compte Microsoft, et
 * la changer à la main reviendrait à détacher silencieusement quelqu'un de son
 * historique.
 */
export const schemaUtilisateur = z.object({
  prenom: z.string().trim().min(1, "Le prénom est obligatoire.").max(100),
  nom: z.string().trim().min(1, "Le nom est obligatoire.").max(100),
  role: z.enum(valeursAutorisees(ROLES)),
  actif: z.boolean(),
});

// -----------------------------------------------------------------------------
//  Confirmation d'un import
// -----------------------------------------------------------------------------

const CLES_IMPORTABLES = new Set<string>([
  COLONNE_IGNOREE,
  ...CHAMPS_IMPORTABLES.map((champ) => champ.cle),
]);

export const schemaConfirmationImport = z.object({
  batchId: z.string().trim().min(1),
  /**
   * Numéro de colonne du fichier → champ du CRM. Contrôlé contre la liste des
   * champs importables : la correspondance arrive du navigateur, et un nom de
   * champ arbitraire ne doit jamais pouvoir être écrit en base.
   */
  correspondance: z.record(
    z.string().regex(/^\d+$/, "Numéro de colonne invalide."),
    z.string().refine((cle) => CLES_IMPORTABLES.has(cle), {
      message: "Champ de destination inconnu.",
    }),
  ),
  proprietaireId: texteOptionnel,
  listeId: texteOptionnel,
});

// -----------------------------------------------------------------------------
//  Résultat d'une action serveur
// -----------------------------------------------------------------------------

/**
 * Forme de retour commune à toutes les actions serveur.
 *
 * On ne lève pas d'exception pour une erreur de saisie : une erreur de saisie
 * est un cas de fonctionnement NORMAL, qui doit revenir au formulaire pour y
 * être affichée champ par champ. Les exceptions restent réservées aux vraies
 * pannes (base injoignable, bug).
 */
export type ResultatAction =
  | { succes: true; id?: string }
  | {
      succes: false;
      message: string;
      erreurs?: Record<string, string[]>;
      /**
       * Valeurs telles qu'elles ont été saisies, renvoyées au formulaire.
       *
       * POURQUOI : React 19 réinitialise un formulaire non contrôlé dès qu'une
       * action se termine, y compris en cas d'ÉCHEC. Sans ce renvoi,
       * l'utilisateur perdrait toute sa saisie à la moindre erreur de
       * validation — inacceptable sur une fiche à vingt champs.
       */
      valeurs?: Record<string, string>;
    };

/**
 * Convertit un FormData en dictionnaire de chaînes, pour pouvoir réafficher la
 * saisie en cas d'erreur. Les fichiers sont ignorés (non réaffichables).
 */
export function valeursSoumises(donnees: FormData): Record<string, string> {
  const resultat: Record<string, string> = {};
  for (const [cle, valeur] of donnees.entries()) {
    if (typeof valeur === "string") resultat[cle] = valeur;
  }
  return resultat;
}

/** Traduit une erreur Zod en dictionnaire « champ → messages ». */
export function erreursParChamp(erreur: z.ZodError): Record<string, string[]> {
  const resultat: Record<string, string[]> = {};
  for (const probleme of erreur.issues) {
    const champ = probleme.path.join(".") || "_global";
    (resultat[champ] ??= []).push(probleme.message);
  }
  return resultat;
}
