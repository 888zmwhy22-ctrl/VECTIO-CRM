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
  valeursAutorisees,
} from "@/lib/referentiels";

/**
 * Un `<input>` vide envoie `""`, pas `null`. Sans traitement, on remplirait la
 * base de chaînes vides — qui ne sont ni « absentes » ni « renseignées », et
 * qui faussent tous les comptages. Ce helper les convertit en `null`.
 */
const texteOptionnel = z
  .string()
  .trim()
  .transform((valeur) => (valeur === "" ? null : valeur))
  .nullable();

/**
 * Liste de valeurs OPTIONNELLE.
 *
 * ⚠️ Piège coûteux : un `<select>` dont l'option « Non renseigné » porte
 * `value=""` envoie la chaîne vide, PAS `null`. Un `z.enum(...).nullable()`
 * la refuse alors — ce qui faisait échouer silencieusement la création de tout
 * contact dont on n'avait pas choisi la séniorité.
 *
 * `preprocess` convertit donc la chaîne vide en `null` AVANT la vérification.
 * À réutiliser pour toute nouvelle liste déroulante facultative.
 */
function enumOptionnel<T extends string>(valeurs: [T, ...T[]]) {
  return z.preprocess(
    (valeur) => (valeur === "" || valeur === undefined ? null : valeur),
    z.enum(valeurs).nullable(),
  );
}

/** Email optionnel : vide accepté, mais s'il est rempli il doit être valide. */
const emailOptionnel = z
  .string()
  .trim()
  .transform((valeur) => (valeur === "" ? null : valeur.toLowerCase()))
  .nullable()
  .refine(
    (valeur) => valeur === null || z.email().safeParse(valeur).success,
    { message: "Adresse email invalide." },
  );

/** URL optionnelle, avec ajout automatique de « https:// » si absent. */
const urlOptionnelle = z
  .string()
  .trim()
  .transform((valeur) => {
    if (valeur === "") return null;
    return /^https?:\/\//i.test(valeur) ? valeur : `https://${valeur}`;
  })
  .nullable()
  .refine(
    (valeur) => valeur === null || URL.canParse(valeur),
    { message: "Adresse web invalide." },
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

  siren: z
    .string()
    .trim()
    // Les exports contiennent souvent « 123 456 789 » : on retire les espaces
    // avant de contrôler, sinon on rejetterait des SIREN parfaitement valides.
    .transform((valeur) => valeur.replace(/\s/g, ""))
    .transform((valeur) => (valeur === "" ? null : valeur))
    .nullable()
    .refine((valeur) => valeur === null || /^\d{9}$/.test(valeur), {
      message: "Le SIREN doit comporter exactement 9 chiffres.",
    }),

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
  seniorite: enumOptionnel(valeursAutorisees(SENIORITES)),

  compteId: texteOptionnel,
  managerId: texteOptionnel,

  statut: z.enum(valeursAutorisees(STATUTS_CONTACT)),
  source: z.enum(valeursAutorisees(SOURCES_CONTACT)),

  scoreIcp: z
    .union([z.string(), z.number()])
    .transform((valeur) => {
      if (valeur === "" || valeur === null) return null;
      const nombre = Number(valeur);
      return Number.isFinite(nombre) ? Math.round(nombre) : null;
    })
    .nullable()
    .refine((valeur) => valeur === null || (valeur >= 0 && valeur <= 100), {
      message: "Le score doit être compris entre 0 et 100.",
    }),

  proprietaireId: texteOptionnel,
  notes: texteOptionnel,

  /** Opposition RGPD au démarchage. */
  optOut: z
    .union([z.boolean(), z.string()])
    .transform((valeur) =>
      typeof valeur === "boolean" ? valeur : valeur === "on" || valeur === "true",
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
    .regex(/^#[0-9a-fA-F]{6}$/, "Couleur hexadécimale attendue, ex. #1E5EFF.")
    .default("#1E5EFF"),
});

export type DonneesListe = z.infer<typeof schemaListe>;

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
