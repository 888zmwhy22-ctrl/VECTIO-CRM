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

import { schemaFiltresComposition } from "@/lib/filtres-composition";
import { COLONNES_CASCADE, TRANSITIONS_ENTONNOIR, type TransitionEntonnoir } from "@/lib/objectifs-cascade";
import { erreurSiret, MESSAGES_SIRET, normaliserNumero } from "@/lib/siret";
import { z } from "zod";
import {
  DUREE_CONSERVATION_CONTACT_MAX_MOIS,
  DUREE_CONSERVATION_CONTACT_MIN_MOIS,
} from "@/lib/conservation-contacts";
import {
  ROLES_INFLUENCE,
  FAMILLES_DIRECTION,
  RELATIONS_DECLARABLES,
  ACCORDS_REFERENCE,
  STATUTS_COMPTE,
  TYPES_COMPTE,
  STATUTS_CONTACT_PROPOSES,
  SENIORITES,
  ISSUES_APPEL,
  ISSUES_APPEL_PROPOSEES,
  PARTAGES_FILTRE,
  SOURCES_CONTACT,
  PRIORITES,
  TELETRAVAIL,
  TYPES_ACTIVITE,
  SENS_ACTIVITE,
  STATUTS_TACHE,
  STATUTS_CANDIDAT,
  STATUTS_PERSONNE,
  SOURCES_CANDIDAT,
  TYPES_CONTRAT,
  CONTRATS_PROPOSABLES,
  MOBILITES,
  ETAPES_POSITIONNEMENT,
  MOTIFS_REFUS,
  MOTIFS_ANNULATION_MISSION,
  MOTIFS_FIN_MISSION,
  ETAPES_RECRUTEMENT,
  AUTORISATIONS_TRAVAIL,
  DELAIS_DISPONIBILITE,
  NATIONALITES,
  TYPES_ACQUISITION,
  STATUTS_REFERENCE,
  ETAPES_RECRUTEMENT_CLIENT,
  LEVIERS,
  AVIS_ENTRETIEN,
  MOTIFS_NO_GO,
  MOTIFS_NON_CONCERNE,
  MOTIFS_PERTE_BESOIN,
  INDICATEURS_CHALLENGE,
  PERIODES_CHALLENGE,
  VISIBILITES_CHALLENGE,
  MODES_CHALLENGE,
  CALCULS_EQUIPE_CHALLENGE,
  MOTIFS_ABANDON_BESOIN,
  ISSUES_RENDEZ_VOUS,
  ETATS_MES_RENDEZ_VOUS,
  PERIODICITES_OBJECTIF,
  PERIODICITES_FRAIS,
  INDICATEURS_OBJECTIF,
  OBJETS_FINANCIERS,
  SOURCES_FINANCIERES,
  TYPES_RAPPROCHEMENT,
  estObjetDePaie,
  TAILLES_TEXTE,
  THEMES,
  valeursAutorisees,
  PRIORITE_PAR_DEFAUT,
  SOURCE_CONTACT_PAR_DEFAUT,
  STATUT_COMPTE_PAR_DEFAUT,
  STATUT_CONTACT_PAR_DEFAUT,
  STATUT_TACHE_PAR_DEFAUT,
  TYPE_COMPTE_PAR_DEFAUT,
  type EntreeReferentiel,
  TYPES_COMPOSANTE_VARIABLE,
  DECISIONS_PRIME_NON_DUE,
  TYPES_TRACE_ACCES,
  TYPES_RECLAMATION,
  ORIGINES_RECLAMATION,
  GRAVITES_RECLAMATION,
  NATURES_ACTION_QUALITE,
  AVEC_QUI_POINT_SUIVI,
  SIGNAUX_POINT_SUIVI,
  MOTIFS_ENQUETE,
  MOYENS_RECUEIL_ENQUETE,
  MOTIFS_EVALUATION,
  CONCLUSIONS_EVALUATION,
} from "@/lib/referentiels";
import { CHAMPS_CANDIDATS, CHAMPS_IMPORTABLES, COLONNE_IGNOREE } from "@/lib/import/champs-importables";
import {
  COMPARAISONS,
  DIMENSIONS_EXPLORABLES,
  TOUS_LES_INDICATEURS_EXPLORABLES,
  type Comparaison,
  type Dimension,
} from "@/lib/finance/explorateur";
/**
 * Le CODE d'une société (lot 9d). Plus une liste fermée : les sociétés sont
 * des données, et en ajouter une ne demande aucune livraison. Le service
 * vérifie qu'elle existe, qu'elle porte des affaires et qu'elle est l'une des
 * siennes (`src/lib/services/societes.ts`) — la forme seule se vérifie ici.
 */
const codeSociete = z.string().trim().min(1, "La société est obligatoire.").max(40);
import { ACCUEILS, estPermission, PORTEES, VUES_PILOTAGE } from "@/lib/permissions";
import { ONGLETS_TABLEAU_DE_BORD, type OngletTableauDeBord } from "@/lib/plan-du-site";
import { estCleJour } from "@/lib/periodes";
import { lireMontantCentimes, lireTauxCentiemes } from "@/lib/finance/valeurs";
import { CHAMPS_DU_TYPE, type ComposanteLue } from "@/lib/baremes";
import type { ManqueAffiche } from "@/lib/manques";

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

/**
 * Texte facultatif qui GARDE l'absence : absent = `undefined` (le service
 * garde la valeur actuelle), vide = `null` (retiré). Pour les champs qu'un
 * formulaire ne montre pas à tous (« Sourcé par », 09/12/2026).
 */
const texteGarde = z.preprocess(
  (valeur) => (valeur === undefined ? undefined : normaliserVide(valeur)),
  z
    .string()
    .trim()
    .transform((valeur) => (valeur === "" ? null : valeur))
    .optional(),
);

/** Texte facultatif : vide ou absent devient `null` en base. */
const texteOptionnel = z.preprocess(
  normaliserVide,
  z
    .string()
    .trim()
    .transform((valeur) => (valeur === "" ? null : valeur)),
);

/**
 * Valeur appartenant à un référentiel.
 *
 * POURQUOI PASSER PAR UN HELPER plutôt que `parmiReferentiel(X)` :
 * pour le message. Celui de Zod est en anglais — « Invalid option: expected
 * one of … » — et il est resté invisible tant qu'un menu déroulant empêchait
 * de soumettre une mauvaise valeur. L'API du lot 6 le renvoie tel quel à qui
 * l'appelle, et le français n'est pas négociable (règle de langue du projet).
 * Le message énumère les valeurs admises : un appelant corrige sa requête
 * sans ouvrir la documentation.
 */
export function parmiReferentiel<T extends string>(
  referentiel: readonly EntreeReferentiel<T>[],
) {
  return parmiValeurs(valeursAutorisees(referentiel));
}

/** Même chose, pour une liste de valeurs qui n'a pas de référentiel dédié. */
export function parmiValeurs<T extends string>(valeurs: [T, ...T[]]) {
  return z.enum(valeurs, { error: () => `Valeur attendue parmi : ${valeurs.join(", ")}.` });
}

/** Liste de valeurs facultative (un `<select>` avec une option « aucun »). */
/**
 * Un choix d'un référentiel GARDÉ : ABSENT = inchangé (un appel d'API
 * partiel, un formulaire qui ne le montre pas), vide = retiré.
 */
function choixGarde<T extends string>(referentiel: readonly EntreeReferentiel<T>[]) {
  return z.preprocess(
    (valeur) => (valeur === undefined ? undefined : normaliserVide(valeur) === "" ? null : valeur),
    parmiReferentiel(referentiel).nullable().optional(),
  );
}

function enumOptionnel<T extends string>(valeurs: [T, ...T[]]) {
  return z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? null : valeur),
    parmiValeurs(valeurs).nullable(),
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

/**
 * Un SIRET (corrections terrain V1, point 10) : 14 chiffres, espaces tolérés,
 * clé de contrôle vérifiée (`src/lib/siret.ts`). Vide = absent. La cohérence
 * avec le SIREN se vérifie dans le service, qui voit les deux.
 */
const siretOptionnel = z.preprocess(
  normaliserVide,
  z
    .string()
    .transform((valeur) => normaliserNumero(valeur))
    .transform((valeur) => (valeur === "" ? null : valeur))
    .superRefine((valeur, ctx) => {
      const erreur = valeur === null ? null : erreurSiret(valeur);
      if (erreur) ctx.addIssue({ code: "custom", message: MESSAGES_SIRET[erreur] });
    }),
);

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
  // L'établissement FACTURÉ (corrections terrain V1, point 10).
  siret: siretOptionnel,

  statut: parmiReferentiel(STATUTS_COMPTE),
  typeCompte: parmiReferentiel(TYPES_COMPTE),

  secteur: texteOptionnel,
  // Aide à l'appel : le code NAF (APE), « 62.02A » ou « 6202A ».
  codeNaf: texteOptionnel
    .transform((valeur) => valeur?.toUpperCase() ?? null)
    .refine((valeur) => valeur === null || /^\d{2}\.?\d{2}[A-Z]$/.test(valeur), "Le code NAF s'écrit « 62.02A »."),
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

/**
 * Le code postal d'un CONTACT (21/12/2026, lot « Territoires ») : cinq
 * chiffres, les espaces retirés (« 31 000 » → « 31000 »), ou vide. Rien
 * d'autre n'est accepté : un code mal formé ne deviendrait pas un
 * département, il le cacherait.
 */
const codePostalOptionnel = texteOptionnel
  .transform((valeur) => (valeur === null ? null : valeur.replace(/\s/g, "")))
  .refine((valeur) => valeur === null || /^\d{5}$/.test(valeur), "Le code postal s'écrit en cinq chiffres (31000).");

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
  codePostal: codePostalOptionnel,
  seniorite: enumOptionnel(valeursAutorisees(SENIORITES)),

  compteId: texteOptionnel,
  managerId: texteOptionnel,

  statut: parmiReferentiel(STATUTS_CONTACT_PROPOSES),
  source: parmiReferentiel(SOURCES_CONTACT),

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

/**
 * ÉDITION SUR PLACE DANS LES LISTES (décision de Louis du 10/12/2026) : les
 * champs courants d'un contact se modifient dans la case du tableau, sans
 * ouvrir la fiche. Seuls ceux-ci : un champ hors de cette liste passe par le
 * formulaire, qui relit tout. La valeur est revalidée par le schéma du champ
 * dans `schemaContact` (mêmes limites que le formulaire).
 */
export const CHAMPS_CONTACT_SUR_PLACE = [
  "telephone",
  "mobile",
  "email",
  "intitulePoste",
  "notes",
  "linkedinUrl",
  "departement",
  "seniorite",
  // 21/12/2026 (lot « Territoires ») : le code postal de la personne.
  "codePostal",
] as const;
export type ChampContactSurPlace = (typeof CHAMPS_CONTACT_SUR_PLACE)[number];

export const schemaChampContactSurPlace = z.object({
  champ: z.enum(CHAMPS_CONTACT_SUR_PLACE, { message: "Ce champ ne se modifie pas sur place." }),
  valeur: z.string().max(5000, "5 000 caractères maximum."),
});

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
/**
 * Un SALAIRE, en centimes bruts annuels (corrections terrain V1, règle 27) :
 * l'écran le convertit depuis une saisie en euros, annuelle ou mensuelle
 * (`ChampSalaire`). Aucun minimum (décision de Louis) ; le plafond n'est que
 * celui d'un entier en base — 20 millions d'euros.
 */
function salaireEnCentimes(libelle: string) {
  return entierOptionnel(2_000_000_000, libelle);
}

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

/**
 * Entier OBLIGATOIRE et positif. Utilisé par les missions : un TJM vendu
 * manquant n'est pas un TJM à zéro, c'est une saisie à compléter.
 */
function entierObligatoire(maximum: number, libelle: string) {
  return z.preprocess(
    normaliserVide,
    z
      .union([z.string(), z.number()])
      .transform((valeur) => {
        if (valeur === "") return null;
        const nombre = Number(valeur);
        return Number.isFinite(nombre) ? Math.round(nombre) : null;
      })
      .refine((valeur): valeur is number => valeur !== null, {
        message: `${libelle} est obligatoire.`,
      })
      .refine((valeur) => valeur >= 0 && valeur <= maximum, {
        message: `${libelle} doit être compris entre 0 et ${maximum}.`,
      }),
  );
}

/** Date OBLIGATOIRE envoyée par un `<input type="date">` (format AAAA-MM-JJ). */
export function dateObligatoire(message: string) {
  return z.preprocess(
    normaliserVide,
    z
      .string()
      .trim()
      .min(1, message)
      // Minuit LOCAL, pour la même raison que `dateOptionnelle`.
      .transform((valeur) => new Date(`${valeur}T00:00:00`))
      .refine((valeur) => !Number.isNaN(valeur.getTime()), { message: "Date invalide." }),
  );
}

/** Un code de liste facultatif : vide ou absent = non transmis. */
const codeFacultatif = z.preprocess(
  (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
  z.string().trim().max(60).optional(),
);

const champsBesoin = {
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
    codeSociete.optional(),
  ),

  // LOT 10a : PLUS DE STATUT NI DE MOTIF ICI. Le statut se CALCULE
  // (positionnements, missions), et la clôture a son propre chemin
  // (`schemaStatutBesoin`), qui exige un motif. Un formulaire complet qui
  // portait encore le statut aurait pu faire passer un besoin en « Perdu »
  // sans motif, ou le ramener en « Ouvert » sous un RT en cours.
  priorite: parmiReferentiel(PRIORITES),

  proprietaireId: texteOptionnel,
  notes: texteOptionnel,

  // 09/12/2026 — l'origine du besoin et la case « Appel d'offres ». ABSENTS
  // = inchangés (une modification) ou « Non renseigné » (une création) :
  // c'est `preparerOrigineDuBesoin` qui décide, et vérifie les codes.
  origine: codeFacultatif,
  plateformeCode: codeFacultatif,
  appelOffres: z.preprocess(
    (valeur) =>
      valeur === true || valeur === "true" || valeur === "on" ? true : valeur === false || valeur === "false" ? false : undefined,
    z.boolean().optional(),
  ),
};

// Contrôle inter-champs : une fourchette inversée passe chaque champ pris
// isolément, mais n'a aucun sens. On le vérifie donc au niveau de l'objet.
// Écrit une fois, appliqué aux deux schémas du besoin : un contrôle qui ne
// vaudrait qu'à la modification laisserait créer ce qu'il interdit de saisir.
const fourchetteCoherente = (donnees: { tjmMin: number | null; tjmMax: number | null }) =>
  donnees.tjmMin === null || donnees.tjmMax === null || donnees.tjmMin <= donnees.tjmMax;

const MESSAGE_FOURCHETTE = {
  message: "Le TJM minimum dépasse le maximum.",
  path: ["tjmMin"] as PropertyKey[],
};

/**
 * Édition sur place d'un besoin (10/12/2026) : TJM, démarrage, durée,
 * compétences. Jamais le statut (il se calcule, règle 33), le porteur ni le
 * compte. Chaque valeur est revalidée par le champ de `champsBesoin`.
 */
export const CHAMPS_BESOIN_SUR_PLACE = ["tjmMin", "tjmMax", "dateDebut", "dureeMois", "competences"] as const;
export type ChampBesoinSurPlace = (typeof CHAMPS_BESOIN_SUR_PLACE)[number];
export const schemaChampBesoinSurPlace = z.object({
  champ: z.enum(CHAMPS_BESOIN_SUR_PLACE, { message: "Ce champ ne se modifie pas sur place." }),
  valeur: z.string().max(5000, "5 000 caractères maximum."),
});
export const champsBesoinSurPlace = {
  tjmMin: champsBesoin.tjmMin,
  tjmMax: champsBesoin.tjmMax,
  dateDebut: champsBesoin.dateDebut,
  dureeMois: champsBesoin.dureeMois,
  competences: champsBesoin.competences,
} satisfies Record<ChampBesoinSurPlace, unknown>;

export const schemaBesoin = z.object(champsBesoin).refine(fourchetteCoherente, MESSAGE_FOURCHETTE);

export type DonneesBesoin = z.infer<typeof schemaBesoin>;

// -----------------------------------------------------------------------------
//  Activité (ce qui a eu lieu)
// -----------------------------------------------------------------------------

/**
 * Lit une date-heure, et COMPLÈTE une date sans heure par minuit LOCAL.
 *
 * POURQUOI CETTE FONCTION EXISTE. `new Date("2026-11-10")` est lu par la
 * norme à l'heure de Greenwich, là où `new Date("2026-11-10T09:00")` est lu
 * en heure locale — la même chaîne, moins six caractères, et le fuseau
 * change. Les écrans envoient toujours l'heure (`datetime-local`), si bien
 * que le piège ne s'est jamais vu sur eux ; mais l'API et le serveur MCP
 * acceptent une date nue, et une tâche demandée pour le 10 novembre
 * s'affichait « 10 nov. 2026, 01:00 ». Une tâche datée du jour même était
 * alors « en retard » une minute après sa création.
 *
 * C'est la règle que `dateObligatoire` applique déjà aux champs de type
 * « jour » ; elle vaut autant pour les champs de type « date et heure ».
 */
function versDateLocale(valeur: string): Date {
  const sansHeure = /^\d{4}-\d{2}-\d{2}$/.test(valeur);
  return new Date(sansHeure ? `${valeur}T00:00:00` : valeur);
}

/** Date-heure envoyée par un <input type="datetime-local">. */
function dateHeureObligatoire(message: string) {
  return z
    .string()
    .trim()
    .min(1, message)
    .transform(versDateLocale)
    .refine((valeur) => !Number.isNaN(valeur.getTime()), {
      message: "Date invalide.",
    });
}

/** Même chose, facultative : vide ou absente vaut `null`. */
const dateHeureOptionnelle = z.preprocess(
  normaliserVide,
  z
    .string()
    .trim()
    .transform((valeur) => (valeur === "" ? null : versDateLocale(valeur)))
    .refine((valeur) => valeur === null || !Number.isNaN(valeur.getTime()), {
      message: "Date invalide.",
    }),
);

export const schemaActivite = z
  .object({
    type: parmiReferentiel(TYPES_ACTIVITE),
    sens: enumOptionnel(valeursAutorisees(SENS_ACTIVITE)),
    sujet: z
      .string()
      .trim()
      .min(1, "Décrivez l'échange en quelques mots.")
      .max(200, "200 caractères maximum."),
    compteRendu: texteOptionnel,
    dateActivite: dateHeureObligatoire("La date est obligatoire."),

    contactId: texteOptionnel,
    compteId: texteOptionnel,
    besoinId: texteOptionnel,
    candidatId: texteOptionnel,
    auteurId: texteOptionnel,

    /**
     * La prochaine action, créée comme TÂCHE dans la même transaction que
     * l'échange (principe 3 : une prochaine action datée sur tout compte
     * actif). Elle devient OBLIGATOIRE sur un P+ ou un RDV — mais cette
     * règle-là dépend du statut du compte, donc de la base : elle vit dans
     * `src/lib/services/activites.ts`, pas ici.
     */
    prochaineActionTitre: texteOptionnel,
    prochaineActionEcheanceLe: dateHeureOptionnelle,

    /**
     * LOT 10a — pour un rendez-vous : « pris » ou « réalisé ». FACULTATIF :
     * le service le déduit de la date (à venir = pris, passé = réalisé). On
     * ne le précise que pour consigner un rendez-vous passé dont l'issue
     * n'est pas encore connue.
     */
    etatRendezVous: enumOptionnel(["PRIS", "REALISE"]),

    /**
     * LOT 10c — ce qu'a donné un appel du mode appel. À la création, seules
     * les issues PROPOSÉES : « Besoin détecté » ne se pose plus (14/12/2026).
     */
    issueAppel: enumOptionnel(valeursAutorisees(ISSUES_APPEL_PROPOSEES)),
    /** Où se tient un rendez-vous. */
    lieu: texteOptionnel,
  })
  // Une activité rattachée à rien serait introuvable : elle n'apparaîtrait sur
  // aucune fiche et n'aurait donc aucune utilité.
  .refine(
    (donnees) =>
      Boolean(donnees.contactId || donnees.compteId || donnees.besoinId || donnees.candidatId),
    {
      message: "Rattachez l'activité à un contact, une entreprise, un besoin ou un candidat.",
      path: ["contactId"],
    },
  );

export type DonneesActivite = z.infer<typeof schemaActivite>;

/**
 * L'issue d'un rendez-vous pris (lot 10a). Le compte rendu et la prochaine
 * action ne sont exigés que pour « réalisé » — par le service, qui sait ce
 * que la fiche porte déjà.
 */
export const schemaIssueRendezVous = z.object({
  issue: parmiValeurs([...ISSUES_RENDEZ_VOUS]),
  compteRendu: texteOptionnel,
  /** La vraie date, s'il a été déplacé. */
  dateActivite: dateHeureOptionnelle,
  prochaineActionTitre: texteOptionnel,
  prochaineActionEcheanceLe: dateHeureOptionnelle,
});

/**
 * « MES RDV » (Tableau de bord, 16/12/2026) : la portée, l'état demandé et le
 * nombre de lignes. Une valeur inconnue venue de l'adresse retombe sur le
 * défaut plutôt que de refuser l'écran : c'est un filtre, pas une saisie.
 */
export const PORTEES_MES_RENDEZ_VOUS = ["moi", "equipe"] as const;
export const schemaMesRendezVous = z.object({
  portee: z.enum(PORTEES_MES_RENDEZ_VOUS).catch("moi").default("moi"),
  statut: z
    .enum(ETATS_MES_RENDEZ_VOUS.map((etat) => etat.valeur) as [string, ...string[]])
    .optional()
    .catch(undefined),
  nombre: z.coerce.number().int().min(1).max(1000).optional().catch(undefined),
});

/**
 * Une liste facultative qui GARDE l'absence : absent = `undefined` (inchangé),
 * vide = `null` (retiré). Comme `texteGarde`, pour une correction.
 */
function enumGarde<T extends string>(valeurs: [T, ...T[]]) {
  return z.preprocess(
    (valeur) => (valeur === undefined ? undefined : normaliserVide(valeur) === "" ? null : valeur),
    parmiValeurs(valeurs).nullable().optional(),
  );
}

/**
 * LA CORRECTION D'UN ÉCHANGE SAISI À LA MAIN (14/12/2026, `modifierActivite`).
 * Tout est facultatif, et un champ ABSENT garde sa valeur : l'API corrige une
 * faute de frappe sans renvoyer toute la fiche. Ni rattachement, ni auteur, ni
 * état de rendez-vous : on corrige ce qui a été dit, pas à qui ni la vie du
 * rendez-vous (`conclureRendezVous`).
 */
/**
 * Changer l'auteur d'un échange (23/12/2026) : la seule entrée est la personne
 * à qui le recréditer. Tout le reste — droit, équipe, activité — se juge au
 * service.
 */
export const schemaReattributionActivite = z.object({
  auteurId: z.string().trim().min(1, "Choisissez la personne à qui recréditer cet échange."),
});

export const schemaCorrectionActivite = z.object({
  type: parmiReferentiel(TYPES_ACTIVITE).optional(),
  sens: enumGarde(valeursAutorisees(SENS_ACTIVITE)),
  sujet: z
    .string()
    .trim()
    .min(1, "Décrivez l'échange en quelques mots.")
    .max(200, "200 caractères maximum.")
    .optional(),
  compteRendu: texteGarde,
  dateActivite: dateHeureObligatoire("La date est obligatoire.").optional(),
  issueAppel: enumGarde(valeursAutorisees(ISSUES_APPEL)),
  lieu: texteGarde,
});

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

  echeanceLe: dateHeureObligatoire(
    "Une tâche sans échéance ne remonte jamais : renseignez une date.",
  ),

  statut: parmiReferentiel(STATUTS_TACHE),
  priorite: parmiReferentiel(PRIORITES),

  contactId: texteOptionnel,
  compteId: texteOptionnel,
  besoinId: texteOptionnel,
  candidatId: texteOptionnel,
  assigneAId: texteOptionnel,
});

export type DonneesTache = z.infer<typeof schemaTache>;

// -----------------------------------------------------------------------------
//  Créer, c'est accepter le silence ; modifier, non
// -----------------------------------------------------------------------------
//  Les schémas ci-dessus servent aux DEUX écritures, et c'est voulu : une
//  modification remplace la fiche entière, donc elle exige chaque champ. Un
//  appelant qui omettrait le statut d'un compte le verrait sinon revenir à
//  « Prospect » sans rien avoir demandé, et le journal consignerait un
//  changement que personne n'a décidé.
//
//  À LA CRÉATION, l'exigence n'a pas le même sens. Les formulaires proposent
//  déjà une valeur — c'est d'eux que viennent celles-ci — et une tâche qui
//  naît est toujours « à faire ». Seules l'API et le serveur MCP voyaient la
//  différence : ils refusaient une création qui ne dictait pas l'évidence,
//  alors que l'écran, lui, ne l'a jamais demandée à personne.
//
//  Les valeurs vivent dans `referentiels.ts` (règle 14), pas ici.
// -----------------------------------------------------------------------------

/** Un compte neuf est un prospect, et un client final sauf avis contraire. */
export const schemaCompteACreer = schemaCompte.extend({
  /**
   * La société qui ouvre le compte (lot 9d), parmi celles de qui le crée. À
   * la création seulement : un compte ne change pas de société — les autres y
   * entrent par un accès partagé (règle 32).
   */
  entite: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
    codeSociete.optional(),
  ),
  statut: parmiReferentiel(STATUTS_COMPTE).default(STATUT_COMPTE_PAR_DEFAUT),
  typeCompte: parmiReferentiel(TYPES_COMPTE).default(TYPE_COMPTE_PAR_DEFAUT),
  /**
   * Lot « Pré-remplissage » : un compte prospect créé depuis un contact se
   * déclare d'emblée « secteur public ou marchés publics », comme à l'import —
   * il sort alors des comptes à travailler, sauf exception cochée plus tard
   * sur sa fiche. Absent : non (la valeur par défaut de la colonne).
   */
  marchesPublics: z
    .preprocess((valeur) => (valeur === "on" || valeur === "true" ? true : valeur === "false" || valeur === "" ? false : valeur), z.boolean())
    .optional(),
  /**
   * Lot « Intelligence de compte » : la réponse à l'AVERTISSEMENT d'un nom
   * voisin (« Méridien » face à « Méridien Tech »). « DISTINCTE », ou
   * « FILIALE:<id> » pour rattacher le nouveau compte à celui-là. Absente
   * alors qu'un voisin existe : le service demande de choisir. Ce n'est
   * jamais un refus — l'un ou l'autre choix crée le compte, journalisé.
   */
  decisionRessemblance: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? null : valeur),
    z
      .string()
      .trim()
      .regex(/^(DISTINCTE|FILIALE:[A-Za-z0-9_-]+)$/, "Choisissez « filiale » ou « entité distincte ».")
      .nullable(),
  ),
});

/** Un contact neuf est à contacter, et vient d'une saisie (règle 4). */
export const schemaContactACreer = schemaContact.extend({
  statut: parmiReferentiel(STATUTS_CONTACT_PROPOSES).default(STATUT_CONTACT_PAR_DEFAUT),
  source: parmiReferentiel(SOURCES_CONTACT).default(SOURCE_CONTACT_PAR_DEFAUT),
  /**
   * Lot I6 : pourquoi cette personne n'est PAS celle, du même nom et de la
   * même entreprise, qui s'est opposée au démarchage et a été effacée. Ne
   * sert qu'à un administrateur RGPD (le service le vérifie), n'est pas
   * stocké sur la fiche mais au journal.
   */
  homonymeMotif: z.string().trim().max(500).optional().nullable(),
  /**
   * 11/12/2026 : les SOCIÉTÉS du contact (codes de `societes`). Absentes ou
   * vides, celle de son compte (`societesDuNouveauContact`). Pas une colonne :
   * la liaison `contacts_societes`.
   */
  societes: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
});

/** Les sociétés d'un contact, changées d'un geste (fiche, listes, Mode appel). */
export const schemaSocietesContact = z.object({
  societes: z.array(z.string().trim().min(1).max(50)).max(20),
});

/** Un besoin neuf est ouvert, en priorité normale. */
export const schemaBesoinACreer = z
  .object({
    ...champsBesoin,
    priorite: parmiReferentiel(PRIORITES).default(PRIORITE_PAR_DEFAUT),
  })
  .refine(fourchetteCoherente, MESSAGE_FOURCHETTE);

/** Une tâche naît « à faire » : lui faire dire autre chose n'a pas de sens. */
export const schemaTacheACreer = schemaTache.extend({
  statut: parmiReferentiel(STATUTS_TACHE).default(STATUT_TACHE_PAR_DEFAUT),
  priorite: parmiReferentiel(PRIORITES).default(PRIORITE_PAR_DEFAUT),
});

// -----------------------------------------------------------------------------
//  Lot 10c — le résultat d'un appel du mode appel
// -----------------------------------------------------------------------------

/**
 * Ce que l'écran envoie après un appel. Chaque issue exige ce qu'elle va
 * écrire : une date pour « Rappeler le… », une date de rendez-vous pour
 * « RDV pris ». Seules les issues PROPOSÉES passent : « Besoin détecté » est
 * retiré des choix le 14/12/2026 — un besoin se crée depuis un rendez-vous ou
 * sur le compte, et un appel ne l'ouvre plus.
 */
export const schemaResultatAppel = z
  .object({
    contactId: z.string().trim().min(1, "Choisissez le contact appelé."),
    issue: parmiReferentiel(ISSUES_APPEL_PROPOSEES),
    /** La colonne « Information » du contact. ABSENTE = inchangée. */
    information: z.string().max(4000, "4 000 caractères maximum.").optional(),
    /** La note rapide de l'appel (09/12/2026) : le compte rendu de l'échange. */
    note: z.preprocess(normaliserVide, z.string().max(2000, "2 000 caractères maximum.").optional()),
    /**
     * La relance : exigée pour « Rappeler », facultative pour un répondeur, un
     * « ne répond pas » ou un RDV (09/12/2026), ignorée pour « Pas
     * intéressé » — on ne relance pas qui a dit non.
     */
    rappelLe: dateHeureOptionnelle,
    rdvLe: dateHeureOptionnelle,
    lieu: texteOptionnel,
  })
  .superRefine((donnees, ctx) => {
    if (donnees.issue === "RAPPELER" && !donnees.rappelLe) {
      ctx.addIssue({ code: "custom", path: ["rappelLe"], message: "Quand faut-il rappeler ?" });
    }
    if (donnees.issue === "RDV_PRIS" && !donnees.rdvLe) {
      ctx.addIssue({ code: "custom", path: ["rdvLe"], message: "La date et l'heure du rendez-vous sont obligatoires." });
    }
  });

export type DonneesResultatAppel = z.infer<typeof schemaResultatAppel>;

/** Un filtre de la base de prospection, enregistré (lot 10c). */
export const schemaFiltreProspection = z.object({
  nom: z.string().trim().min(1, "Donnez un nom à ce filtre.").max(80, "80 caractères maximum."),
  /** Les critères, au format de l'adresse — relus et réécrits par le service. */
  parametres: z.string().max(4000, "Ce filtre est trop long."),
  partage: parmiReferentiel(PARTAGES_FILTRE).default("PRIVE"),
});

/** 14/12/2026 : une vue partagée de l'onglet Contacts — un nom, des filtres. */
export const schemaVueContacts = z.object({
  nom: z.string().trim().min(1, "Donnez un nom à cette vue.").max(80, "80 caractères maximum."),
  /** Les critères, au format de l'adresse — relus et réécrits par le service. */
  parametres: z.string().max(4000, "Cette vue est trop longue."),
});

export const schemaRenommageVue = z.object({
  nom: z.string().trim().min(1, "Donnez un nom à cette vue.").max(80, "80 caractères maximum."),
});

// -----------------------------------------------------------------------------
//  Changements rapides (menus de statut, cases à cocher)
// -----------------------------------------------------------------------------
//  Ces actions ne passent pas par un formulaire complet, mais leurs données
//  viennent tout autant du navigateur : elles sont donc validées comme les
//  autres. Sans cela, n'importe quelle chaîne pourrait atterrir dans un statut.

export const schemaStatutContact = z.object({
  statut: parmiReferentiel(STATUTS_CONTACT_PROPOSES),
});

/**
 * L'« Information » de la vue de prospection (lot 9b) : le commentaire libre
 * du contact, modifié sans quitter la ligne du tableau.
 *
 * `texteOptionnel` lit une chaîne vide comme `null` : effacer le champ et
 * l'enregistrer EFFACE la note, ce qui est bien ce qu'on a demandé. Un champ
 * ABSENT, en revanche, est refusé — à la différence d'une correction de
 * tâche, il n'y a qu'un champ ici, et un appel qui n'en porte aucun ne veut
 * rien dire.
 */
export const schemaNotesContact = z.object({
  notes: texteOptionnel,
});

/**
 * Les SEULS statuts qu'une personne décide (lot 10a) : perdre ou abandonner
 * un besoin, avec un motif, ou le ROUVRIR — il reprend alors le statut que
 * ses positionnements lui donnent. Tous les autres se calculent.
 */
export const schemaStatutBesoin = z
  .object({
    statut: parmiValeurs(["PERDU", "ANNULE", "OUVERT"]),
    motifCloture: enumOptionnel([
      ...new Set([
        ...valeursAutorisees(MOTIFS_PERTE_BESOIN),
        ...valeursAutorisees(MOTIFS_ABANDON_BESOIN),
      ]),
    ] as [string, ...string[]]),
    commentaireCloture: texteOptionnel,
  })
  // Le motif doit appartenir à la BONNE liste : « Budget coupé » ne dit rien
  // d'un besoin perdu face à un concurrent.
  .superRefine((donnees, ctx) => {
    if (donnees.statut === "OUVERT") return;
    const liste = valeursAutorisees(
      donnees.statut === "PERDU" ? MOTIFS_PERTE_BESOIN : MOTIFS_ABANDON_BESOIN,
    ) as readonly string[];
    if (!donnees.motifCloture) {
      ctx.addIssue({
        code: "custom",
        message:
          donnees.statut === "PERDU"
            ? "Indiquez pourquoi le besoin est perdu."
            : "Indiquez pourquoi le besoin est abandonné.",
        path: ["motifCloture"],
      });
    } else if (!liste.includes(donnees.motifCloture)) {
      ctx.addIssue({ code: "custom", message: "Ce motif ne correspond pas à ce statut.", path: ["motifCloture"] });
    }
  });

/** Lot 10a : la case « Déjà client avant le CRM ». */
export const schemaClientHistorique = z.object({
  dejaClientAvantCrm: z.preprocess(
    (valeur) => (valeur === "true" || valeur === "on" ? true : valeur === "false" ? false : valeur),
    z.boolean({ error: "Cochez ou décochez la case." }),
  ),
});

/** Aide à l'appel : la case « Référence citable » d'un compte client. */
export const schemaReferenceCitable = z.object({
  referenceCitable: z.preprocess(
    (valeur) => (valeur === "true" || valeur === "on" ? true : valeur === "false" ? false : valeur),
    z.boolean({ error: "Cochez ou décochez la case." }),
  ),
});

/** Aide à l'appel : les phrases d'accroche, communes au groupe. */
const phraseAccroche = z.string().trim().min(10, "Une phrase d'au moins dix caractères.").max(400, "400 caractères au plus.");
export const schemaModelesAccroche = z.object({
  phraseMission: phraseAccroche,
  phraseRencontre: phraseAccroche,
  phraseSignal: phraseAccroche,
  phraseReference: phraseAccroche,
  phraseHistorique: phraseAccroche,
  phraseGenerique: phraseAccroche,
});

/**
 * Lot « Intelligence de compte » : une valeur de référentiel FACULTATIVE à
 * changer seule. Absente, elle ne change pas (undefined) ; vide, elle s'efface
 * (null). C'est ce qui permet à la carte de changer le rôle d'une personne sans
 * remettre à zéro sa famille de direction.
 */
function valeurAChanger<T extends string>(valeurs: [T, ...T[]]) {
  return z.preprocess(
    (valeur) => (valeur === undefined ? undefined : normaliserVide(valeur) === "" ? null : valeur),
    parmiValeurs(valeurs).nullable().optional(),
  );
}

/** La place d'un contact dans la chaîne d'influence de son compte. */
export const schemaInfluenceContact = z
  .object({
    roleInfluence: valeurAChanger(valeursAutorisees(ROLES_INFLUENCE)),
    familleDirection: valeurAChanger(valeursAutorisees(FAMILLES_DIRECTION)),
    // Seule la confiance se déclare : le reste se calcule sur les échanges.
    relationDeclaree: valeurAChanger(valeursAutorisees(RELATIONS_DECLARABLES)),
  })
  .refine(
    (donnees) =>
      donnees.roleInfluence !== undefined ||
      donnees.familleDirection !== undefined ||
      donnees.relationDeclaree !== undefined,
    { message: "Indiquez ce qu'il faut changer." },
  );

// -----------------------------------------------------------------------------
//  Lot « Intelligence de compte » — le parcours passé d'un candidat
// -----------------------------------------------------------------------------

/**
 * Un mois, « AAAA-MM » — ce que rend un `<input type="month">`. Un TEXTE,
 * comme les périodes du CRM : une date à minuit de Paris serait la veille en
 * UTC, et le jour n'a ici aucun sens.
 */
const moisOptionnel = z.preprocess(
  (valeur) => (normaliserVide(valeur) === "" ? null : valeur),
  z
    .string()
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mois attendu au format AAAA-MM.")
    .nullable(),
);

/**
 * Une expérience : SEULE L'ENTREPRISE EST OBLIGATOIRE. La saisie doit être
 * rapide pendant un entretien — le reste se complète quand on le sait.
 */
export const schemaExperience = z
  .object({
    entreprise: z.string().trim().min(1, "Indiquez l'entreprise.").max(200, "200 caractères maximum."),
    entiteCitee: texteOptionnel,
    direction: texteOptionnel,
    familleDirection: enumOptionnel(valeursAutorisees(FAMILLES_DIRECTION)),
    debut: moisOptionnel,
    fin: moisOptionnel,
    role: texteOptionnel,
    interlocuteurNom: texteOptionnel,
    interlocuteurFonction: texteOptionnel,
    accordReference: parmiReferentiel(ACCORDS_REFERENCE).default("A_DEMANDER"),
    accordReferenceMoyen: texteOptionnel,
  })
  .refine((donnees) => !donnees.debut || !donnees.fin || donnees.fin >= donnees.debut, {
    message: "La fin ne peut pas précéder le début.",
    path: ["fin"],
  });

/** L'accord du candidat pour une prise de référence, seul. */
export const schemaAccordReference = z.object({
  accordReference: parmiReferentiel(ACCORDS_REFERENCE),
  accordReferenceMoyen: texteOptionnel.optional(),
});

/** Rattacher une expérience à un compte ; vide = détacher. */
export const schemaRattachementCompte = z.object({ compteId: texteOptionnel });

/** Rattacher l'interlocuteur cité à un contact ; vide = détacher. */
export const schemaRattachementInterlocuteur = z.object({ contactId: texteOptionnel });

/** « Créer le compte prospect » : la réponse à un nom voisin, s'il y en a un. */
export const schemaCreationCompteDepuisExperience = z.object({
  decisionRessemblance: schemaCompteACreer.shape.decisionRessemblance,
});

/**
 * « + Nouveau compte » depuis un besoin (19/12/2026) : le nom, la société si
 * l'on en a plusieurs, et le choix « filiale / entité distincte » quand un
 * nom voisin existe. Le reste du compte se complète sur sa fiche.
 */
export const schemaCompteRapide = z.object({
  nom: schemaCompte.shape.nom,
  entite: schemaCompteACreer.shape.entite,
  decisionRessemblance: schemaCompteACreer.shape.decisionRessemblance,
});

/** L'interlocuteur cité devient un contact : son prénom et son nom, séparés. */
export const schemaCreationContactCite = z.object({
  prenom: z.string().trim().min(1, "Le prénom est obligatoire.").max(100),
  nom: z.string().trim().min(1, "Le nom est obligatoire.").max(100),
});

/** Une prise de référence : le compte rendu est facultatif. */
export const schemaPriseDeReference = z.object({ compteRendu: texteOptionnel });

/**
 * Lot « Intelligence de compte » : les poids du score de compte et les
 * directions attendues. Six entiers de 0 à 100 dont la SOMME fait 100 — un
 * score « sur 100 » qui n'y tomberait pas mentirait.
 */
const poids = z.coerce
  .number({ error: "Un nombre entier est attendu." })
  .int("Un nombre entier est attendu.")
  .min(0, "Pas de poids négatif.")
  .max(100, "100 au plus.");

export const schemaReglagesIntelligence = z
  .object({
    poidsSignaux: poids,
    poidsRelation: poids,
    poidsCouverture: poids,
    poidsNosGens: poids,
    poidsBesoins: poids,
    poidsDsi: poids,
    directionsAttendues: z
      .array(parmiReferentiel(FAMILLES_DIRECTION))
      .default([])
      .transform((familles) => [...new Set(familles)]),
  })
  .refine(
    (d) => d.poidsSignaux + d.poidsRelation + d.poidsCouverture + d.poidsNosGens + d.poidsBesoins + d.poidsDsi === 100,
    { message: "La somme des six poids doit faire 100.", path: ["poidsSignaux"] },
  );

/** Une case à cocher EXPLICITE : « on » / « true » / « false », ou un booléen. */
const caseExplicite = z.preprocess(
  (valeur) => (valeur === "true" || valeur === "on" ? true : valeur === "false" ? false : valeur),
  z.boolean({ error: "Cochez ou décochez la case." }),
);

/**
 * Lot « Intelligence de compte » : secteur public ou marchés publics, et
 * l'exception qui remet le compte dans le classement. Chacune est
 * FACULTATIVE : absente, elle ne change pas — une case cochée à l'écran
 * n'envoie que la sienne, et un appel d'API ne remet pas l'autre à zéro.
 */
export const schemaMarchesPublics = z
  .object({
    marchesPublics: caseExplicite.optional(),
    exceptionMarchesPublics: caseExplicite.optional(),
  })
  .refine((donnees) => donnees.marchesPublics !== undefined || donnees.exceptionMarchesPublics !== undefined, {
    message: "Indiquez la case à changer.",
  });

export const schemaBasculeTache = z.object({
  faite: z.boolean(),
});

/**
 * Corriger l'ÉNONCÉ d'une tâche : ce qu'on a mal écrit ou mal daté.
 *
 * POURQUOI UN SCHÉMA À PART plutôt que `schemaTache`. Celui-ci remplace la
 * fiche entière — rattachements et personne assignée compris —, ce qui
 * convient à l'API, où l'appelant envoie tout ce qu'il connaît. Mais une tâche
 * s'affiche dans SEPT écrans, nourris par des requêtes différentes, dont
 * aucune ne charge l'identifiant de la personne assignée. Un formulaire de
 * correction posé dans la liste aurait donc renvoyé une fiche incomplète, et
 * corriger une faute de frappe aurait détaché la tâche de son contact et de
 * la personne qui doit la faire.
 *
 * Avec ces quatre champs, ce défaut-là n'est pas évité : il est IMPOSSIBLE.
 * Le statut n'y est pas non plus — on coche une tâche, on ne la corrige pas.
 */
export const schemaCorrectionTache = schemaTache
  .pick({ titre: true, description: true, echeanceLe: true, priorite: true })
  // CHAQUE CHAMP EST FACULTATIF, et c'est ce qui fait d'une correction autre
  // chose qu'un petit remplacement. L'écran envoie toujours les quatre, mais
  // un appelant d'API qui ne veut que repousser une échéance ne doit pas
  // avoir à redire le titre — ni, s'il l'oublie, effacer la précision :
  // `texteOptionnel` lit un champ ABSENT comme un champ vidé. Absent ne
  // touche à rien ; vide efface, parce que c'est ce que l'on a demandé.
  .partial()
  .refine((donnees) => Object.values(donnees).some((valeur) => valeur !== undefined), {
    message: "Indiquez au moins ce qu'il faut corriger.",
  });

/**
 * Déplacer, d'une liste vers une autre, les contacts CRÉÉS par un import
 * (correctif du 26/11/2026 : un panel versé dans la mauvaise liste).
 */
export const schemaDeplacementListeImport = z
  .object({
    batchId: z.string().trim().min(1),
    depuisListeId: z.string().trim().min(1, "Choisissez la liste à vider."),
    versListeId: z.string().trim().min(1, "Choisissez la liste de destination."),
  })
  .refine((d) => d.depuisListeId !== d.versListeId, {
    message: "Choisissez deux listes différentes.",
    path: ["versListeId"],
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
  /** Champ libre, purement descriptif : il n'ouvre aucun droit (lot 8). */
  intitulePoste: texteOptionnel,
  /**
   * L'habilitation, désignée par son identifiant : c'est une DONNÉE, et la
   * liste des valeurs possibles se lit en base, pas dans un référentiel.
   * VIDE = aucun accès, ce qui est un état légitime — une personne invitée
   * dont on n'a pas encore tranché le périmètre.
   */
  habilitationId: texteOptionnel,
  actif: z.boolean(),
});

/** Adresse e-mail, nettoyée et vérifiée — le même traitement partout. */
const adresseEmail = z
  .string()
  .trim()
  .toLowerCase()
  .refine((valeur) => z.email().safeParse(valeur).success, {
    message: "Adresse email invalide.",
  });

/**
 * INVITATION d'une personne qui n'a pas encore de fiche (lot 8).
 *
 * C'EST LE SEUL CHEMIN D'ENTRÉE dans le CRM : depuis le lot 8, une identité
 * Microsoft valide n'ouvre plus rien toute seule. L'adresse e-mail n'est donc
 * pas un champ parmi d'autres — c'est elle que la connexion reconnaîtra, et
 * c'est pour cela qu'elle est obligatoire ici. Ensuite, elle ne change plus
 * que par une correction dédiée (`schemaCorrectionAdresse`).
 *
 * Le rattachement (responsable, agence) fait partie de l'invitation plutôt
 * que d'un second écran : sans responsable, la personne entre avec un
 * périmètre réduit à elle-même, et sans agence ses affaires ne se comptent
 * nulle part. Les deux restent facultatifs — la direction n'a pas de
 * responsable.
 */
export const schemaInvitation = z.object({
  email: adresseEmail,
  prenom: z.string().trim().min(1, "Le prénom est obligatoire.").max(100),
  nom: z.string().trim().min(1, "Le nom est obligatoire.").max(100),
  intitulePoste: texteOptionnel,
  habilitationId: texteOptionnel,
  responsableId: texteOptionnel,
  agenceId: texteOptionnel,
  /**
   * Ses sociétés (lot 10·0) : OBLIGATOIRES, et enregistrées dans la même
   * transaction que la fiche. Une personne rattachée à aucune société ne voit
   * aucune affaire ; la créer ainsi, c'était créer une fiche à moitié.
   */
  societes: z
    .array(z.string().trim().min(1), {
      error: "Rattachez la personne à une société au moins.",
    })
    .min(1, "Rattachez la personne à une société au moins."),
});

/**
 * CORRIGER L'ADRESSE E-MAIL d'un utilisateur (15/12/2026). Elle n'est posée
 * qu'à l'invitation, et `schemaUtilisateur` ne la porte pas : une faute de
 * frappe devenait incorrigible dès que la fiche avait laissé une trace, ce
 * qui bloque la connexion Entra et la remontée des appels Flunter. Un schéma
 * À PART, qui ne porte QUE l'adresse : fondue dans `schemaUtilisateur`, elle
 * serait exigée — ou effacée — par chaque formulaire de la fiche. Même
 * validation qu'à l'invitation, par la même constante.
 */
export const schemaCorrectionAdresse = z.object({
  email: adresseEmail,
});

/**
 * OUVERTURE DU PREMIER ACCÈS (lot 8), lancée en ligne de commande.
 *
 * Conséquence directe de l'accès sur invitation : une base fraîchement migrée
 * n'a aucun utilisateur, donc personne pour inviter le premier. Cette entrée
 * est la seule du CRM qui n'arrive ni d'un écran, ni de l'API — elle vient
 * d'un terminal, et elle est revalidée ici comme les autres (règle 3).
 *
 * `prenom` et `nom` sont FACULTATIFS parce qu'ils ne servent qu'à la
 * création : sur une fiche qui existe déjà, les écraser depuis un terminal
 * serait le plus mauvais endroit pour corriger un nom. Le service refuse donc
 * leur absence au moment de créer, et les ignore au moment de rouvrir.
 *
 * `ancienneAdresse` traite le seul enfermement que l'écran ne sait pas
 * défaire : l'adresse Microsoft du dernier fondateur a changé, plus personne
 * ne se reconnaît dans sa fiche, et l'écran qui corrige l'adresse
 * (`schemaCorrectionAdresse`) demande quelqu'un de connecté pour gérer les
 * utilisateurs.
 */
export const schemaPremierAcces = z.object({
  email: adresseEmail,
  prenom: z.string().trim().min(1).max(100).optional(),
  nom: z.string().trim().min(1).max(100).optional(),
  /** Autorise l'écriture sur une fiche qui existe déjà. Jamais par défaut. */
  rouvrir: z.boolean().default(false),
  ancienneAdresse: adresseEmail.optional(),
});

/**
 * LE COMPTE CRÉATEUR EN BASE (09/12/2026, passation 5.4.1) : le poser, le
 * lever, ou désactiver un compte créateur perdu. Seule la commande
 * `creer-fondateur` l'appelle ; aucun écran.
 */
export const schemaCompteCreateurEnBase = z.object({
  email: adresseEmail,
  operation: z.enum(["MARQUER", "LEVER", "DESACTIVER"]),
});

/**
 * ENTRÉE DANS LE MODE « VOIR COMME » (lot 8) : la personne, et rien d'autre.
 * Plus de motif depuis le 07/12/2026 (décision de Louis) : un clic suffit.
 */
export const schemaVoirComme = z.object({
  utilisateurId: z.string().trim().min(1, "Choisissez la personne à observer."),
});

/**
 * Une HABILITATION telle qu'on la compose à l'écran (lot 8).
 *
 * `permissions` arrive en LISTE : autant de valeurs que de cases cochées, et
 * une liste vide quand on n'en coche aucune — ce qui est un état légitime,
 * celui d'une habilitation qu'on prépare. Chaque valeur est vérifiée contre
 * le catalogue : une permission inconnue est REFUSÉE plutôt qu'ignorée, parce
 * qu'elle ne peut venir que d'un appel fabriqué à la main, et qu'un silence
 * laisserait croire qu'elle a été accordée.
 */
export const schemaHabilitation = z.object({
  nom: z.string().trim().min(1, "Le nom de l'habilitation est obligatoire.").max(80),
  description: texteOptionnel,
  portee: parmiReferentiel(PORTEES),
  accueil: parmiReferentiel(ACCUEILS),
  vuePilotage: parmiReferentiel(VUES_PILOTAGE),
  permissions: z
    .array(
      z.string().refine(estPermission, {
        message: "Permission inconnue du catalogue.",
      }),
    )
    .default([]),
});

/**
 * Place d'un collaborateur dans la pyramide (lot 5), SÉPARÉE de sa fiche.
 *
 * Deux schémas et deux formulaires plutôt qu'un seul, pour une raison
 * concrète : un champ facultatif ABSENT vaut `null` (voir les deux pièges en
 * haut de ce fichier). Fondus dans `schemaUtilisateur`, ces deux champs
 * seraient effacés à chaque changement de rôle envoyé par un formulaire — ou
 * par l'API — qui ne les porte pas.
 *
 * Les deux sont facultatifs : la direction n'a pas de responsable, et un
 * nouvel arrivant existe dès sa première connexion, avant tout rattachement.
 */
export const schemaRattachement = z.object({
  responsableId: texteOptionnel,
  agenceId: texteOptionnel,
});

/**
 * LES RÉGLAGES QU'ON SE DONNE À SOI-MÊME (lot 9a).
 *
 * Aucun droit ici, et aucun identifiant non plus : la fiche concernée est
 * TOUJOURS celle de la personne connectée, que le service lit dans le
 * contexte. Un `utilisateurId` dans ce schéma suffirait à régler l'écran de
 * quelqu'un d'autre.
 *
 * `accueil` VIDE est un état légitime — « suivre mon habilitation » — et non
 * une saisie manquante : c'est pourquoi il passe par `enumOptionnel`, qui
 * accepte aussi bien la chaîne vide d'un formulaire que l'absence du champ
 * dans un appel d'API.
 */
export const schemaPreferences = z.object({
  accueil: enumOptionnel(valeursAutorisees(ACCUEILS)),
  // Lot 10h. ABSENT VAUT « normale », comme la case décochée plus bas.
  tailleTexte: enumOptionnel(valeursAutorisees(TAILLES_TEXTE)).transform((valeur) => valeur ?? "normale"),
  // Lot 11a. ABSENT VAUT « clair », le thème par défaut.
  theme: enumOptionnel(valeursAutorisees(THEMES)).transform((valeur) => valeur ?? "clair"),
  animationsReduites: z.preprocess(
    normaliserVide,
    z
      .union([z.boolean(), z.string()])
      .transform((valeur) =>
        typeof valeur === "boolean" ? valeur : valeur === "on" || valeur === "true",
      )
      // ABSENT VAUT « NON » : une case à cocher qu'on décoche n'est pas
      // envoyée du tout par le navigateur. Sans ce défaut, décocher
      // « réduire les animations » ne l'aurait jamais désactivé.
      .default(false),
  ),
  // Lot K : le son des célébrations. ABSENT VAUT « COUPÉ », comme par défaut.
  sonAnimations: z.preprocess(
    normaliserVide,
    z
      .union([z.boolean(), z.string()])
      .transform((valeur) => (typeof valeur === "boolean" ? valeur : valeur === "on" || valeur === "true"))
      .default(false),
  ),
});

export type DonneesPreferences = z.infer<typeof schemaPreferences>;

/** Lot « Documents de mission » : son téléphone professionnel, ou rien. */
export const schemaTelephonePro = z.object({
  telephone: texteOptionnel.refine(
    (valeur) => !valeur || /^[+\d][\d\s.()-]{5,24}$/.test(valeur),
    "Un numéro de téléphone : chiffres, espaces, points ou tirets.",
  ),
});

/** Lot 10h : un onglet du tableau de bord, et seulement l'un d'eux. */
export const schemaOngletTableauDeBord = z.enum(
  ONGLETS_TABLEAU_DE_BORD.map((onglet) => onglet.valeur) as [OngletTableauDeBord, ...OngletTableauDeBord[]],
);

export function autresOnglets(onglet: OngletTableauDeBord): OngletTableauDeBord[] {
  return ONGLETS_TABLEAU_DE_BORD.map((entree) => entree.valeur).filter((valeur) => valeur !== onglet);
}

/**
 * Une agence du groupe. L'entité est obligatoire : c'est elle qui facture, et
 * une agence sans marque ne peut porter aucune mission.
 */
export const schemaAgence = z.object({
  nom: z.string().trim().min(1, "Le nom de l'agence est obligatoire.").max(100),
  entite: codeSociete,
  responsableId: texteOptionnel,
  actif: z.boolean(),
});

/** Transfert du portefeuille d'un collaborateur vers un autre. */
export const schemaReattribution = z.object({
  deId: z.string().trim().min(1, "Choisissez le collaborateur dont les fiches changent de main."),
  versId: z.string().trim().min(1, "Choisissez le collaborateur qui les reprend."),
});

/**
 * Le nom retapé avant un geste qu'on ne défait pas : supprimer, organiser un
 * départ, anonymiser. Le service le compare lui-même au nom de la fiche — une
 * case cochée dans l'écran ne prouverait rien à l'API.
 */
export const schemaConfirmationNom = z.object({
  confirmation: z.string().trim().min(1, "Retapez le prénom et le nom pour confirmer."),
});

/**
 * LEVER LA PROTECTION DE CRÉATEUR (09/12/2026) : le créateur retape son nom,
 * comparé par le service, comme pour un départ. Le motif est facultatif
 * (règle 62) et se journalise s'il est donné.
 */
export const schemaLeverProtectionCreateur = schemaConfirmationNom.extend({
  motif: texteOptionnel,
});

/** La remettre : un motif facultatif, rien d'autre. */
export const schemaRemettreProtectionCreateur = z.object({ motif: texteOptionnel });

/** Départ d'un utilisateur : qui reprend tout ce qu'il porte. */
export const schemaDepart = schemaConfirmationNom.extend({
  versId: z.string().trim().min(1, "Choisissez la personne qui reprend ce qu'il porte."),
});


// -----------------------------------------------------------------------------
//  Missions
// -----------------------------------------------------------------------------
//  AUCUN SCHÉMA DE CRÉATION, et c'est volontaire : une mission naît d'un R+,
//  pas d'un formulaire (docs/VISION.md, section 3 bis). Les schémas ci-dessous
//  servent à la CORRIGER et à la faire avancer dans son cycle de vie.

/**
 * Correction d'une mission. Le consultant, le besoin d'origine et le
 * positionnement n'y figurent pas : ce sont eux qui FONT la mission, les
 * changer reviendrait à en créer une autre. Pour corriger une erreur de
 * consultant, on annule et on repart du besoin.
 */
/**
 * Une case de la mission (lot « Documents de mission ») : ABSENTE, elle vaut
 * `undefined`, et le service garde la valeur actuelle. Le formulaire, qui
 * n'envoie pas une case décochée, le dit lui-même (`missions/actions.ts`).
 */
const caseOptionnelle = z.preprocess(
  normaliserVide,
  z
    .union([z.boolean(), z.string()])
    .transform((valeur) => (typeof valeur === "boolean" ? valeur : valeur === "on" || valeur === "true"))
    .optional(),
);

export const schemaMission = z.object({
  compteId: z.string().trim().min(1, "L'entreprise est obligatoire."),
  contactId: texteOptionnel,
  agenceId: texteOptionnel,
  proprietaireId: texteOptionnel,
  entite: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
    codeSociete.optional(),
  ),
  tjmVendu: entierObligatoire(5000, "Le TJM vendu"),
  coutJournalier: entierOptionnel(5000, "Le coût journalier"),
  demarragePrevuLe: dateObligatoire("La date de démarrage prévue est obligatoire."),
  finPrevueLe: dateOptionnelle,
  notes: texteOptionnel,
  // Corrections terrain V1, point 7 : le lieu, et la correction du démarrage
  // RÉEL d'une mission déjà démarrée (le D+ lui-même passe par « Démarrer »).
  lieu: texteOptionnel,
  // Audit « moins de clics », ligne 12 : absent, il garde sa valeur.
  teletravail: enumOptionnel(valeursAutorisees(TELETRAVAIL)),
  demarrageReelLe: dateOptionnelle,
  // Lot « Documents de mission » : les cases « FRAIS » de l'ordre de mission.
  // ABSENTES, elles gardent leur valeur (règle 45 : un champ absent de la
  // demande ne change pas) — d'où `optional()` sans défaut.
  fraisTransportsEnCommun: caseOptionnelle,
  fraisForfaitSite: caseOptionnelle,
  fraisTicketRestaurant: caseOptionnelle,
});

/**
 * UN CHAMP D'UNE MISSION, CORRIGÉ SUR PLACE (audit « moins de clics »,
 * ligne 12) : jamais un chiffre, un statut, le consultant ni le porteur. La
 * valeur est validée par `schemaMission`, que `modifierChampMission` appelle.
 */
export const CHAMPS_MISSION_SUR_PLACE = ["demarragePrevuLe", "demarrageReelLe", "finPrevueLe", "lieu", "teletravail"] as const;
export type ChampMissionSurPlace = (typeof CHAMPS_MISSION_SUR_PLACE)[number];
export const schemaChampMissionSurPlace = z.object({
  champ: z.enum(CHAMPS_MISSION_SUR_PLACE),
  valeur: z.preprocess((v) => (v === null || v === undefined ? "" : v), z.string().max(500)),
});

/**
 * Le D+ : le consultant démarre pour de bon.
 *
 * Seule la date est demandée. Les autres conditions — ordre de mission joint,
 * candidat en RH+ — ne se vérifient pas sur un formulaire mais sur l'état de
 * la base : elles vivent dans `src/lib/services/missions.ts`, comme les
 * règles de passage du recrutement vivent dans `recrutement.ts`.
 */
// Le D+ se valide avec `schemaDemarrage` (lot 11b), plus bas : il n'a plus
// qu'un chemin, le démarrage.

/**
 * L'annulation avant démarrage. Le motif est OBLIGATOIRE : sans lui, on ne
 * saurait jamais pourquoi des consultants retenus ne démarrent pas, alors que
 * c'est exactement ce qui se perd entre le « oui » du client et le premier
 * jour de mission.
 */
export const schemaAnnulationMission = z.object({
  motifAnnulation: parmiReferentiel(MOTIFS_ANNULATION_MISSION),
  commentaireFin: texteOptionnel,
});

/** La fin d'une mission. Motif obligatoire, pour la même raison. */
export const schemaFinMission = z.object({
  finReelleLe: dateObligatoire("La date de fin réelle est obligatoire."),
  motifFin: parmiReferentiel(MOTIFS_FIN_MISSION),
  commentaireFin: texteOptionnel,
});

/**
 * La rémunération d'un consultant, en k€ bruts annuels.
 *
 * Facultative : on connaît un consultant freelance sans lui connaître de
 * salaire, et un salarié peut être enregistré avant que la paie ait tranché.
 */
/**
 * Le coût employeur d'un consultant pour un mois, saisi faute de paie
 * (lot « Variable ») : un mois « AAAA-MM » et un montant en euros, lu en
 * centimes par le seul lecteur de montants (règle 27).
 */
export const schemaCoutSaisi = z.object({
  mois: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mois attendu au format AAAA-MM."),
  cout: z.preprocess(
    (valeur) => (typeof valeur === "number" ? String(valeur) : valeur),
    z
      .string()
      .trim()
      .transform((texte, ctx) => {
        const centimes = lireMontantCentimes(texte);
        if (centimes === null || centimes < 0) {
          ctx.addIssue({ code: "custom", message: `Montant illisible : « ${texte} ».` });
          return z.NEVER;
        }
        return centimes;
      }),
  ),
});

export const schemaSalaire = z.object({
  salaireAnnuelCentimes: salaireEnCentimes("La rémunération"),
});

/** Un avenant : la mission est prolongée, parfois à un nouveau tarif. */
export const schemaRenouvellement = z
  .object({
    prendEffetLe: dateObligatoire("La date de prise d'effet est obligatoire."),
    finPrevueLe: dateObligatoire("La nouvelle date de fin est obligatoire."),
    tjmVendu: entierOptionnel(5000, "Le TJM vendu"),
    coutJournalier: entierOptionnel(5000, "Le coût journalier"),
    signeLe: dateOptionnelle,
    notes: texteOptionnel,
  })
  .refine((avenant) => avenant.finPrevueLe > avenant.prendEffetLe, {
    message: "La nouvelle date de fin doit être postérieure à la prise d'effet.",
    path: ["finPrevueLe"],
  });

// -----------------------------------------------------------------------------
//  Recrutement
// -----------------------------------------------------------------------------
//  Ces schémas vérifient la FORME de la saisie. Les RÈGLES DE PASSAGE d'une
//  étape à l'autre (CV joint, avis go…) ne sont pas ici : elles dépendent de
//  l'état de la fiche en base, et vivent dans src/lib/services/recrutement.ts.

/** Case à cocher : absente du formulaire = décochée. */
const caseACocher = z.preprocess(
  normaliserVide,
  z
    .union([z.boolean(), z.string()])
    .transform((valeur) =>
      typeof valeur === "boolean" ? valeur : valeur === "on" || valeur === "true",
    ),
);

/**
 * 11/12/2026 — un profil NON COMMERCIAL (CFO, CTO…) : hors de « Mon équipe »
 * et sans objectif commercial. Le libellé est libre et purement indicatif.
 */
export const schemaHorsPilotage = z.object({
  horsPilotageCommercial: caseACocher,
  profilNonCommercial: z.preprocess(
    normaliserVide,
    z.string().trim().max(60, "60 caractères au plus.").nullable().optional(),
  ).transform((valeur) => (valeur ? valeur : null)),
});

/**
 * Liste de leviers. Un formulaire envoie une valeur par case cochée ; une API
 * enverra un tableau. Absent signifie « aucun ».
 */
const leviers = z.preprocess(
  (valeur) => {
    if (valeur === undefined || valeur === null || valeur === "") return [];
    return Array.isArray(valeur) ? valeur : [valeur];
  },
  z.array(parmiReferentiel(LEVIERS)).transform((liste) => [...new Set(liste)]),
);

export const schemaCandidat = z
  .object({
    prenom: z.string().trim().min(1, "Le prénom est obligatoire.").max(100),
    nom: z.string().trim().min(1, "Le nom est obligatoire.").max(100),
    /**
     * 11/12/2026 : la société qui porte le candidat — un CODE, validé contre
     * la table des sociétés par le service (`choisirSocieteDuCandidat`).
     * Absente : la société du contexte, sauf à l'écran pour qui en a plusieurs.
     */
    entite: texteOptionnel,

    email: emailOptionnel,
    telephone: texteOptionnel,
    linkedinUrl: urlOptionnelle,

    titre: texteOptionnel,
    competences: texteOptionnel,
    seniorite: enumOptionnel(valeursAutorisees(SENIORITES)),
    anneesExperience: entierOptionnel(60, "Le nombre d'années"),

    // 29/12/2026 : la disponibilité se saisit d'abord en DÉLAI ; la date
    // précise reste facultative et prime (`src/lib/disponibilite.ts`). Le
    // jour de saisie du délai, lui, est posé par le service, jamais reçu.
    delaiDisponibilite: choixGarde(DELAIS_DISPONIBILITE),
    disponibleLe: dateOptionnelle,
    // L'autorisation de travail est un champ À PART, saisi à la main : la
    // nationalité ne la remplit jamais (règle 63).
    autorisationTravail: enumOptionnel(valeursAutorisees(AUTORISATIONS_TRAVAIL)),
    titreSejourJusquau: dateOptionnelle,
    typeContrat: enumOptionnel(valeursAutorisees(TYPES_CONTRAT)),
    pretentionSalaireCentimes: salaireEnCentimes("La prétention"),
    pretentionTjm: entierOptionnel(5000, "Le TJM"),
    leviers,
    levierCommentaire: texteOptionnel,
    localisation: texteOptionnel,
    // 29/12/2026 : la nationalité est un CHOIX (Française, UE, Hors UE) ; le
    // texte libre d'avant n'est plus saisi (`nationalite` garde l'origine).
    // « À préciser » se lit mais ne se pose pas : le service le refuse.
    nationaliteCategorie: choixGarde(NATIONALITES),
    // 21/12/2026 : Annonce / Sourcing. ABSENT ou vide = inchangé (le défaut
    // de la base, « Non précisé », à la création).
    typeAcquisition: z.preprocess(
      (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
      parmiReferentiel(TYPES_ACQUISITION).optional(),
    ),
    mobilite: enumOptionnel(valeursAutorisees(MOBILITES)),
    mobiliteDetail: texteOptionnel,
    teletravail: enumOptionnel(valeursAutorisees(TELETRAVAIL)),

    // Facultatifs, comme tout ce que l'API du lot 6 pourra omettre : absents,
    // le service garde la valeur actuelle (ou celle par défaut du modèle).
    statut: z.preprocess(
      (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
      parmiReferentiel(STATUTS_CANDIDAT).optional(),
    ),
    // 09/12/2026 : la liste des sources vit en base (Administration ›
    // Sources des candidats). Le schéma ne vérifie que la forme d'un code ;
    // le SERVICE vérifie qu'il existe et qu'il est actif (`verifierSource`).
    source: z.preprocess(
      (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
      z.string().trim().regex(/^[A-Z0-9_]{2,40}$/, "Choisissez une source de la liste.").optional(),
    ),
    // « Sourcé par » et la cooptation (09/12/2026). ABSENT = inchangé (un
    // appel d'API partiel, un formulaire qui ne les montre pas) ; vide = retiré.
    sourceParId: texteGarde,
    coopteParUtilisateurId: texteGarde,
    coopteParCandidatId: texteGarde,
    coopteParNom: z.preprocess(
      (valeur) => (valeur === undefined ? undefined : normaliserVide(valeur)),
      z
        .string()
        .trim()
        .max(120, "120 signes au plus.")
        .transform((valeur) => (valeur === "" ? null : valeur))
        .optional(),
    ),

    proprietaireId: texteOptionnel,
    notes: texteOptionnel,

    /** Opposition au démarchage : bloque RT et relances. */
    optOut: caseACocher,
  });
  // Un titre de séjour n'exige plus sa date de fin (19/12/2026, retours de
  // Sophie) : ni validité imposée, ni alerte d'échéance.

/**
 * Édition sur place d'un candidat (10/12/2026) : un champ à la fois, depuis la
 * fiche ou la liste. Jamais l'opposition, le porteur, « Sourcé par » ni une
 * étape. La prétention salariale se tape en EUROS bruts annuels.
 */
export const CHAMPS_CANDIDAT_SUR_PLACE = [
  "titre",
  "disponibleLe",
  // 29/12/2026 : le délai de disponibilité, l'entrée principale.
  "delaiDisponibilite",
  "localisation",
  "pretentionSalaire",
  "pretentionTjm",
  // 11/12/2026 : la société qui porte le candidat (jamais le Groupe).
  "entite",
  // 29/12/2026 : la nationalité, en choix (le texte libre du 18/12 n'est plus saisi).
  "nationaliteCategorie",
  // 19/12/2026 (retours de Sophie) : l'autorisation de travail en France.
  "autorisationTravail",
  // 21/12/2026 : Annonce / Sourcing / Non précisé.
  "typeAcquisition",
] as const;

export const schemaChampCandidatSurPlace = z.object({
  champ: z.enum(CHAMPS_CANDIDAT_SUR_PLACE, { message: "Ce champ ne se modifie pas sur place." }),
  valeur: z.string().max(5000, "5 000 caractères maximum."),
});

/**
 * Lot « Débloquer en un clic » : les champs qu'une fenêtre de blocage peut
 * compléter sur la fiche candidat — ceux qu'exige l'entrée en EC1, et rien
 * d'autre. Tous facultatifs : on n'envoie que celui qu'on complète. Un champ
 * vide n'efface rien (`completerCandidat` l'ignore) : compléter n'est pas
 * modifier.
 */
export const schemaCompletionCandidat = z.object({
  email: emailOptionnel,
  disponibleLe: dateOptionnelle,
  delaiDisponibilite: choixGarde(DELAIS_DISPONIBILITE),
  autorisationTravail: enumOptionnel(valeursAutorisees(AUTORISATIONS_TRAVAIL)),
  titreSejourJusquau: dateOptionnelle,
  typeContrat: enumOptionnel(valeursAutorisees(TYPES_CONTRAT)),
  pretentionSalaireCentimes: salaireEnCentimes("La prétention"),
  pretentionTjm: entierOptionnel(5000, "Le TJM"),
  localisation: texteOptionnel,
  leviers,
});

/**
 * Demande de passage à une étape du recrutement. Pour la Propal, le contrat
 * et le montant proposés font partie de la demande : c'est le moment où on
 * les fixe.
 */
export const schemaPassageEtape = z.object({
  etape: parmiReferentiel(ETAPES_RECRUTEMENT),
  propositionContrat: enumOptionnel(valeursAutorisees(CONTRATS_PROPOSABLES)),
  propositionSalaireCentimes: salaireEnCentimes("Le salaire proposé"),
  propositionTjm: entierOptionnel(5000, "Le TJM proposé"),
});

/**
 * Lot 11b — le démarrage R+ → (Propal) → RH+ → D+, en un geste. La date réelle
 * est exigée ; les champs de la Propal ne servent que si le candidat n'y est
 * pas encore. La case « je confirme malgré le RT chez X » ne vaut que pour
 * qui pourrait accorder lui-même (le service le vérifie).
 */
export const schemaDemarrage = z.object({
  demarrageReelLe: dateObligatoire("La date de démarrage réelle est obligatoire."),
  // Corrections terrain V1, point 10 : le SIRET du client, exigé au premier D+.
  siretCompte: siretOptionnel,
  propositionContrat: enumOptionnel(valeursAutorisees(CONTRATS_PROPOSABLES)),
  propositionSalaireCentimes: salaireEnCentimes("Le salaire proposé"),
  propositionTjm: entierOptionnel(5000, "Le TJM proposé"),
  confirmerMalgreConflit: caseACocher.optional().default(false),
});

/**
 * Lot 11b — la décision sur une demande d'accord. Le motif est facultatif,
 * même pour un refus (décision de Louis du 07/12/2026 : aucune justification
 * exigée).
 */
export const schemaDecisionAccord = z.object({
  decision: z.enum(["ACCORDE", "REFUSE"], { error: "Choisissez : accorder ou refuser." }),
  motif: texteOptionnel,
});

/** Changement de statut (mise en veille, désistement, reprise du processus). */
export const schemaStatutCandidat = z.object({
  statut: parmiReferentiel(STATUTS_CANDIDAT),
});

/** Lot E : le statut de la personne, choisi d'un clic. */
export const schemaStatutPersonne = z.object({
  statut: parmiReferentiel(STATUTS_PERSONNE),
});

/**
 * Consentement renouvelé : la date et le moyen sont la preuve à produire
 * devant la CNIL (« email du candidat du 3 février »). L'un sans l'autre ne
 * prouve rien.
 */
export const schemaConsentement = z.object({
  consentementLe: dateObligatoire("Indiquez la date du consentement.").refine(
    (date) => date <= new Date(),
    { message: "Un consentement ne se recueille pas dans le futur." },
  ),
  consentementMoyen: z.string().trim().min(3, "Indiquez comment le consentement a été recueilli."),
});

/**
 * Prolongation de la conservation au-delà des 24 mois. Le motif est
 * obligatoire et circonstancié : c'est la trace de la décision.
 */
export const schemaProlongation = z.object({
  conservationJusquau: dateObligatoire("Indiquez jusqu'à quand conserver.").refine(
    (date) => date > new Date(),
    { message: "La date de prolongation doit être dans le futur." },
  ),
  conservationMotif: z
    .string()
    .trim()
    .min(10, "Expliquez en une phrase pourquoi la conservation est prolongée."),
});

/** Anonymisation d'une sélection : jamais plus d'une page d'écran à la fois. */
export const schemaSelectionCandidats = z.object({
  ids: z.array(z.string().trim().min(1)).min(1, "Aucun candidat sélectionné.").max(200),
});

/** Lot I6 : la durée de conservation des contacts, en mois entiers. */
export const schemaParametresRgpd = z.object({
  dureeConservationContactsMois: z.preprocess(
    (valeur) => (typeof valeur === "string" && valeur.trim() !== "" ? Number(valeur) : valeur),
    z
      .number({ message: "Indiquez une durée en mois." })
      .int("Indiquez un nombre entier de mois.")
      .min(DUREE_CONSERVATION_CONTACT_MIN_MOIS, `Au moins ${DUREE_CONSERVATION_CONTACT_MIN_MOIS} mois.`)
      .max(
        DUREE_CONSERVATION_CONTACT_MAX_MOIS,
        `Au plus ${DUREE_CONSERVATION_CONTACT_MAX_MOIS} mois, le repère CNIL : au-delà, prolongez fiche par fiche, avec un motif.`,
      ),
  ),
});

/** Lot I6 : prolonger une sélection de contacts, avec un seul motif. */
export const schemaProlongationSelection = schemaProlongation.extend({
  ids: z.array(z.string().trim().min(1)).min(1, "Aucun contact sélectionné.").max(200),
});

/** Lot I6 : la même sélection, pour les contacts. */
export const schemaSelectionContacts = z.object({
  ids: z.array(z.string().trim().min(1)).min(1, "Aucun contact sélectionné.").max(200),
  opposition: z.boolean().optional(),
});

/**
 * Lot I6 : anonymiser un contact. `opposition` : la personne demande à ne
 * plus jamais être contactée — son opposition survit alors à l'effacement
 * (règle 4). Un contact déjà opposé la garde, que la case soit cochée ou non.
 */
export const schemaAnonymisationContact = z.object({
  opposition: z.boolean().optional(),
});

const champsEntretien = z.object({
  niveau: z.preprocess(
    (valeur) => (typeof valeur === "string" ? Number(valeur) : valeur),
    z.number().int().min(1, "Niveau d'entretien invalide.").max(3, "Niveau d'entretien invalide."),
  ),
  dateEntretien: dateHeureObligatoire("La date de l'entretien est obligatoire."),
  intervieweurId: z.string().trim().min(1, "Indiquez qui a mené l'entretien."),
  compteRendu: z.string().trim().min(1, "Le compte rendu est obligatoire."),
  avis: parmiReferentiel(AVIS_ENTRETIEN),
  motifNoGo: enumOptionnel(valeursAutorisees(MOTIFS_NO_GO)),
});

// Un no go sans motif n'apprend rien : c'est le motif qui dit si l'on perd
// des candidats sur la technique ou sur la prétention.
const noGoMotive = {
  verifier: (donnees: { avis: string; motifNoGo: string | null }) => donnees.avis !== "NO_GO" || donnees.motifNoGo !== null,
  message: { message: "Indiquez le motif du no go.", path: ["motifNoGo"] },
};

export const schemaEntretien = champsEntretien.refine(noGoMotive.verifier, noGoMotive.message);

/**
 * Corriger un EC déjà enregistré (21/12/2026) : compte rendu, avis, date et
 * intervieweur. Le NIVEAU n'en fait pas partie — un EC1 ne devient pas un
 * EC2 : il s'archive et un autre s'enregistre.
 */
/**
 * Le diplôme d'un candidat (22/12/2026) : intitulé, école, année. L'année
 * est facultative — le sourcing ne la connaît pas toujours —, entière, entre
 * 1950 et l'an prochain (un diplôme en cours s'obtient cette année ou la
 * suivante).
 */
export const schemaDiplome = z.object({
  intitule: z.string().trim().min(1, "L'intitulé du diplôme est obligatoire.").max(200, "200 signes au plus."),
  organisme: z.preprocess(normaliserVide, z.string().trim().max(200, "200 signes au plus.").transform((v) => (v === "" ? null : v))),
  annee: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? null : valeur),
    z.coerce
      .number({ message: "Une année en chiffres, par exemple 2019." })
      .int("Une année en chiffres, par exemple 2019.")
      .min(1950, "Une année à partir de 1950.")
      .nullable()
      // Lu à chaque validation, jamais figé au chargement du module.
      .refine((annee) => annee === null || annee <= new Date().getFullYear() + 1, "Une année passée, ou l'an prochain au plus."),
  ),
});

/**
 * Une référence donnée par un candidat (21/12/2026) : une fiche légère. Le
 * nom suffit ; un numéro ou une adresse se complètent ensuite. Le STATUT ne
 * se pose pas ici : `changerStatutReference` le décide, accord et
 * opposition vérifiés.
 */
export const schemaReferenceCandidat = z.object({
  nom: z.string().trim().min(1, "Le nom de la référence est obligatoire.").max(160, "160 signes au plus."),
  relation: texteOptionnel,
  telephone: texteOptionnel,
  email: emailOptionnel,
  note: texteOptionnel,
  accordReference: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
    parmiReferentiel(ACCORDS_REFERENCE).optional(),
  ),
});

/** Un appel consigné ou un statut changé : le statut, et une note facultative. */
export const schemaStatutReference = z.object({
  statut: parmiReferentiel(STATUTS_REFERENCE),
  note: texteOptionnel,
});

export const schemaModificationEntretien = champsEntretien
  .omit({ niveau: true })
  .refine(noGoMotive.verifier, noGoMotive.message);

// -----------------------------------------------------------------------------
//  Lot 10e — sourcing éclair et information RGPD
// -----------------------------------------------------------------------------

/** Ce qu'on a tapé dans le champ unique du sourcing : un nom, un téléphone, un email. */
export const schemaRechercheSourcing = z.object({
  saisie: z.string().trim().max(200, "200 caractères maximum."),
});

/** Le modèle de l'email d'information, tel que le COSMIC FOUNDER le reformule. */
export const schemaModeleInformationRgpd = z.object({
  objet: z.string().trim().min(1, "L'objet est obligatoire.").max(200, "200 caractères maximum."),
  corps: z
    .string()
    .trim()
    .min(1, "Le texte est obligatoire.")
    .max(8000, "8 000 caractères maximum.")
    // Les cinq mentions de l'article 14 tiennent à ces deux repères : sans
    // eux, le texte ne dit ni d'où viennent les données, ni à qui écrire.
    .refine((texte) => texte.includes("{{source}}"), {
      message: "Le texte doit contenir {{source}} : la personne doit savoir d'où viennent ses données.",
    })
    .refine((texte) => texte.includes("{{contact}}"), {
      message: "Le texte doit contenir {{contact}} : l'adresse où exercer ses droits.",
    }),
  contactRgpd: z.preprocess(
    normaliserVide,
    z
      .string()
      .trim()
      .toLowerCase()
      .transform((valeur) => (valeur === "" ? null : valeur))
      .refine((valeur) => valeur === null || z.email().safeParse(valeur).success, {
        message: "Adresse email invalide.",
      }),
  ),
});

/**
 * L'envoi, confirmé après l'aperçu. Le destinataire est RENVOYÉ par l'écran :
 * le service vérifie que c'est bien l'adresse de la fiche à ce moment-là —
 * si quelqu'un l'a corrigée entre-temps, on ne part pas vers l'ancienne.
 */
export const schemaEnvoiInformationRgpd = z.object({
  destinataire: adresseEmail,
});

/** Ce qu'il s'est passé avec un candidat qu'on vient de sourcer. */
/**
 * Ce qui s'est passé avec un candidat sourcé. « FICHE » (09/12/2026) : le
 * sourcing éclair est devenu LA porte de création d'un candidat — une
 * candidature reçue, une cooptation n'ont pas d'échange à noter, et l'ancien
 * formulaire de création seul n'est plus accessible.
 */
export const ISSUES_SOURCING = ["ECHANGE", "ENTRETIEN", "FICHE"] as const;

export const schemaSourcing = z
  .object({
    issue: z.enum(ISSUES_SOURCING, { message: "Choisissez ce qui s'est passé." }),
    /** Pour un échange : appel ou SMS. */
    typeEchange: z.preprocess(
      (valeur) => (normaliserVide(valeur) === "" ? "APPEL" : valeur),
      z.enum(["APPEL", "SMS"], { message: "Appel ou SMS." }),
    ),
    noteEchange: texteOptionnel,
    /** Ce que la personne qui source a vérifié et corrigé, lu ou non dans le CV. */
    candidat: z.record(z.string(), z.unknown()),
    /** Pour un entretien : l'EC1 lui-même. */
    entretien: z.record(z.string(), z.unknown()).nullable().default(null),
    /** Le parcours lu dans le CV et gardé (09/12/2026) ; chaque ligne est revalidée par son service. */
    experiences: z.array(z.unknown()).default([]),
  })
  .refine((donnees) => donnees.issue !== "ENTRETIEN" || donnees.entretien !== null, {
    message: "Décrivez l'entretien : qui l'a mené, le compte rendu et l'avis.",
    path: ["entretien"],
  });

/** « Planifier l'EC » : une tâche datée, pour la personne qui le mènera. */
export const schemaPlanificationEntretien = z.object({
  echeanceLe: dateHeureObligatoire("Choisissez une date."),
  assigneAId: texteOptionnel,
});

/**
 * Ce que le formulaire envoie pour vérifier, pendant la saisie, qu'aucune
 * fiche ne ressemble déjà à celle qu'on remplit. Tout est facultatif : on
 * vérifie avec ce qui est déjà tapé.
 */
export const schemaRechercheDoublons = z.object({
  email: emailOptionnel,
  telephone: texteOptionnel,
  linkedinUrl: texteOptionnel,
  prenom: texteOptionnel,
  nom: texteOptionnel,
  /** La fiche en cours de modification, qui ne doit pas se signaler elle-même. */
  idExclu: texteOptionnel,
});

/** Le RT : présenter un candidat sur un besoin. */
export const schemaPositionnement = z.object({
  besoinId: z.string().trim().min(1, "Choisissez un besoin."),
  candidatId: z.string().trim().min(1, "Choisissez un candidat."),
  /**
   * LOT 10a : on peut d'abord SHOOTER le CV (il part chez le client), puis
   * passer en RT. Absente, l'étape reste le RT, comme avant : un appelant qui
   * l'ignore présente le candidat — et le CV, forcément, est parti aussi.
   */
  etape: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? "RT" : valeur),
    parmiValeurs(["SHOOTE", "RT"]),
  ),
  proprietaireId: texteOptionnel,
  notes: texteOptionnel,
});

/** Ce qui se modifie sur un positionnement existant : jamais son besoin ni son candidat. */
export const schemaModificationPositionnement = z.object({
  tjmVendu: entierOptionnel(5000, "Le TJM"),
  demarragePrevuLe: dateOptionnelle,
  proprietaireId: texteOptionnel,
  notes: texteOptionnel,
});

/**
 * Réponse du client : R+ ou refus. La forme est vérifiée ici ; les
 * conditions du R+ (TJM vendu, date de démarrage) le sont par le service,
 * qui peut les trouver déjà renseignées sur le positionnement.
 */
export const schemaEtapePositionnement = z
  .object({
    etape: parmiReferentiel(ETAPES_POSITIONNEMENT),
    tjmVendu: entierOptionnel(5000, "Le TJM"),
    demarragePrevuLe: dateOptionnelle,
    motifRefus: enumOptionnel(valeursAutorisees(MOTIFS_REFUS)),
    commentaireRefus: texteOptionnel,
  })
  // Un refus sans motif ne sert à rien : c'est le motif qui dit, dans trois
  // mois, si l'on perd sur le tarif ou sur le profil.
  .refine((donnees) => donnees.etape !== "REFUSE" || donnees.motifRefus !== null, {
    message: "Indiquez le motif du refus.",
    path: ["motifRefus"],
  });

// -----------------------------------------------------------------------------
//  Confirmation d'un import
// -----------------------------------------------------------------------------

const CLES_IMPORTABLES = new Set<string>([
  COLONNE_IGNOREE,
  ...CHAMPS_IMPORTABLES.map((champ) => champ.cle),
  // Le service vérifie en plus que le champ appartient bien à l'objet du lot.
  ...CHAMPS_CANDIDATS.map((champ) => champ.cle),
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
  /**
   * La société où naissent les comptes et les contacts (correctif « import
   * des panels ») : obligatoire pour des contacts, revérifiée par
   * `choisirSocietePorteuse`, qui refuse le Groupe.
   */
  entite: texteOptionnel,
  /** Les cases de la porte de la liste (18/12/2026) ; absentes, leur défaut. */
  filtresListe: schemaFiltresComposition,
  /**
   * « Rapprocher par nom » (20/12/2026) : candidats seulement, OPT-IN, faux
   * par défaut. Un vrai booléen — « oui » ou « 1 » sont refusés.
   */
  rapprocherParNom: z.boolean().optional().default(false),
  /**
   * Ce que désigne chaque valeur de la colonne « BM » : un collaborateur, ou
   * `NON_ATTRIBUE`. Mémorisé pour les imports suivants.
   */
  correspondancesResponsables: z
    .array(
      z.object({
        valeur: z.string().trim().min(1).max(200),
        choix: z.string().trim().min(1).max(100),
      }),
    )
    .max(200)
    .optional(),
});

// -----------------------------------------------------------------------------
//  Synchronisation financière (lot 7)
// -----------------------------------------------------------------------------

/**
 * Ce qu'une demande de synchronisation doit porter.
 *
 * LA FENÊTRE DÉPEND DE L'OBJET, et c'est la seule subtilité : la paie ne
 * connaît que des mois (l'endpoint de Payfit prend un `AAAAMM`, pas un
 * intervalle), la facturation connaît des dates. Demander un mois pour des
 * factures, ou un intervalle pour un CRA, n'a pas de sens — et le dire ici
 * évite à chaque appelant de le redécouvrir.
 *
 * AUCUN CHEMIN DE FICHIER N'ENTRE PAR CE SCHÉMA. Un export déposé arrive au
 * service sous forme d'OCTETS, comme pour l'import de contacts, et le service
 * reconstruit lui-même le nom du fichier depuis un identifiant interne. Un
 * chemin accepté d'un appelant d'API serait une lecture arbitraire du disque.
 */
export const schemaSynchroFinance = z
  .object({
    objet: parmiReferentiel(OBJETS_FINANCIERS),

    /** Mois au format « AAAA-MM », pour le CRA et les coûts. */
    mois: z.preprocess(
      normaliserVide,
      z
        .string()
        .trim()
        .transform((valeur) => (valeur === "" ? null : valeur))
        .refine((valeur) => valeur === null || /^\d{4}-(0[1-9]|1[0-2])$/.test(valeur), {
          message: "Mois attendu au format AAAA-MM, par exemple 2026-09.",
        }),
    ),

    /** Période d'émission, pour les factures et les encaissements. */
    du: dateOptionnelle,
    au: dateOptionnelle,
  })
  .refine((valeurs) => !estObjetDePaie(valeurs.objet) || valeurs.mois !== null, {
    message: "Indiquez le mois à synchroniser : l'outil de paie ne raisonne qu'en mois.",
    path: ["mois"],
  })
  .refine(
    (valeurs) => estObjetDePaie(valeurs.objet) || (valeurs.du !== null && valeurs.au !== null),
    {
      message: "Indiquez la période à synchroniser (du … au …).",
      path: ["du"],
    },
  )
  .refine((valeurs) => valeurs.du === null || valeurs.au === null || valeurs.du <= valeurs.au, {
    message: "La date de fin doit suivre la date de début.",
    path: ["au"],
  });

/**
 * Confirmer une correspondance entre une clé extérieure et une fiche du CRM.
 *
 * `cibleId` EST VOLONTAIREMENT UN SEUL CHAMP, et non trois (`candidatId`,
 * `compteId`, `missionId`) : le type dit déjà vers quoi l'on pointe, et trois
 * champs dont deux doivent rester vides est une invitation à en remplir deux.
 * Le service traduit, et vérifie au passage que la fiche existe.
 */
/**
 * Les valeurs admises de l'explorateur, en ensembles : elles servent à
 * ÉCARTER ce qu'on ne reconnaît pas plutôt qu'à refuser l'URL entière.
 */
const CLES_INDICATEURS = new Set(
  TOUS_LES_INDICATEURS_EXPLORABLES.map((indicateur) => indicateur.valeur),
);
const CLES_DIMENSIONS = new Set<string>(
  DIMENSIONS_EXPLORABLES.map((dimension) => dimension.valeur),
);
const CLES_COMPARAISONS = new Set<string>(COMPARAISONS.map((entree) => entree.valeur));

/**
 * Les dimensions et les comparaisons ne sont PAS des référentiels : elles ne
 * s'affichent pas en badge et n'ont donc pas de `ton`. On en tire les valeurs
 * à la main plutôt que de leur ajouter un champ dont personne ne se servirait.
 */
const VALEURS_DIMENSIONS = DIMENSIONS_EXPLORABLES.map((entree) => entree.valeur) as [
  Dimension,
  ...Dimension[],
];
const VALEURS_COMPARAISONS = COMPARAISONS.map((entree) => entree.valeur) as [
  Comparaison,
  ...Comparaison[],
];

/**
 * Une exploration d'indicateurs. TOUT VIENT DE L'URL, donc tout est revalidé
 * (règle 3) : c'est ce qui rend une vue partageable par lien — et c'est aussi
 * pourquoi aucun de ces champs n'est digne de confiance.
 *
 * LES INDICATEURS ARRIVENT EN UNE SEULE CHAÎNE séparée par des virgules, pour
 * que l'URL reste lisible et bookmarkable (`?indicateurs=CA_FACTURE,MARGE_REELLE`).
 * Un tableau répété (`indicateurs=a&indicateurs=b`) se lit mal et se recopie
 * mal dans un message.
 *
 * LES VALEURS INCONNUES SONT ÉCARTÉES, pas refusées : un lien partagé par
 * quelqu'un qui avait accès à un indicateur réservé doit s'ouvrir quand même,
 * en montrant ce que le lecteur a le droit de voir. Le service refuse
 * seulement s'il ne reste rien.
 */
export const schemaExploration = z.object({
  indicateurs: z.preprocess(
    (valeur) => {
      const brut = typeof valeur === "string" ? valeur : "";
      const demandes = brut
        .split(",")
        .map((entree) => entree.trim().toUpperCase())
        .filter((entree) => CLES_INDICATEURS.has(entree));
      // À défaut, le chiffre d'affaires facturé : l'indicateur qu'on vient
      // regarder en premier.
      return demandes.length > 0 ? [...new Set(demandes)] : ["CA_FACTURE"];
    },
    z.array(z.string()).min(1),
  ),

  dimension: z.preprocess(
    (valeur) => (CLES_DIMENSIONS.has(String(valeur)) ? valeur : "MOIS"),
    parmiValeurs(VALEURS_DIMENSIONS),
  ),

  comparaison: z.preprocess(
    (valeur) => (CLES_COMPARAISONS.has(String(valeur)) ? valeur : "AUCUNE"),
    parmiValeurs(VALEURS_COMPARAISONS),
  ),

  portee: z.preprocess(
    (valeur) => (valeur === "groupe" || valeur === "consulting" ? valeur : "mistral"),
    z.enum(["mistral", "consulting", "groupe"]),
  ),

  du: dateObligatoire("La date de début"),
  au: dateObligatoire("La date de fin"),

  agenceId: texteOptionnel,
  proprietaireId: texteOptionnel,
});

/**
 * Le détail derrière un chiffre : le même filtrage que l'exploration, plus
 * l'indicateur et la ligne cliquée.
 *
 * LES LISTES D'IDENTIFIANTS SONT BORNÉES. Elles viennent de l'URL, donc de
 * n'importe qui : sans borne, un lien pourrait demander dix mille comptes et
 * fabriquer une requête qui occupe la base. Cinq cents couvrent largement un
 * groupe client ou un secteur.
 */
const LISTE_IDS_MAX = 500;

/**
 * « a,b,c », « a » ou ["a","b"] → ["a","b","c"], borné, ou `null` si vide.
 *
 * Écrite À PART pour servir aux DEUX listes d'identifiants : celle d'un
 * filtre, où l'absence est légitime (`listeIdentifiants`), et celle d'une
 * ÉCRITURE, où elle ne l'est pas (`schemaAttributionComptes`). Recopier la
 * normalisation dans la seconde l'aurait fait diverger de la première au
 * premier correctif.
 */
function normaliserIdentifiants(valeur: unknown): string[] | null {
  if (valeur === undefined || valeur === null || valeur === "") return null;
  const brut = Array.isArray(valeur) ? valeur.map(String) : String(valeur).split(",");
  const nettoyes = brut.map((entree) => entree.trim()).filter((entree) => entree !== "");
  return nettoyes.length === 0 ? null : nettoyes.slice(0, LISTE_IDS_MAX);
}

export const listeIdentifiants = z.preprocess(
  normaliserIdentifiants,
  z.array(z.string().min(1).max(64)).nullable(),
);

/**
 * L'attribution en cascade d'un ou plusieurs comptes (lot 9b).
 *
 * SA DIFFÉRENCE AVEC `schemaReattribution` : celle-ci déplace TOUT ce que
 * porte quelqu'un, d'un bloc, et sert aux départs. Celle-là désigne les
 * comptes un par un, et sert à répartir un marché — un Founder confie une
 * région à un Directeur, qui en confie une part à ses Responsables.
 *
 * `avecContacts` DÉFAUT À VRAI, et c'est le sens du mot « cascade » : un
 * compte dont les interlocuteurs restent chez quelqu'un d'autre n'est pas
 * attribué, il est coupé en deux. Le formulaire laisse décocher, parce qu'un
 * transfert commercial se fait parfois en gardant la relation d'un contact
 * historique.
 */
export const schemaAttributionComptes = z.object({
  // PAS `listeIdentifiants` : celui-là admet `null` — c'est juste pour un
  // filtre, et faux pour une écriture. Ici, zéro compte n'est pas une
  // attribution, c'est une erreur de saisie.
  compteIds: z.preprocess(
    (valeur) => normaliserIdentifiants(valeur) ?? [],
    z
      .array(z.string().min(1).max(64))
      .min(1, "Choisissez au moins un compte à attribuer.")
      .max(LISTE_IDS_MAX),
  ),
  proprietaireId: z
    .string()
    .trim()
    .min(1, "Choisissez le collaborateur qui reprend ces comptes."),
  avecContacts: z.preprocess(
    (valeur) => (valeur === undefined || valeur === null || valeur === "" ? true : valeur),
    z
      .union([z.boolean(), z.string()])
      .transform((valeur) =>
        typeof valeur === "boolean" ? valeur : valeur === "on" || valeur === "true",
      ),
  ),
});

export const schemaDetailIndicateur = z.object({
  indicateur: z.string().trim().min(1, "Indicateur attendu.").max(64),
  portee: z.preprocess(
    (valeur) => (valeur === "groupe" || valeur === "consulting" ? valeur : "mistral"),
    z.enum(["mistral", "consulting", "groupe"]),
  ),
  du: dateObligatoire("La date de début"),
  au: dateObligatoire("La date de fin"),
  agenceId: texteOptionnel,
  proprietaireId: texteOptionnel,
  compteIds: listeIdentifiants,
  candidatIds: listeIdentifiants,
});

export const schemaVueFinanciere = z.object({
  nom: z.string().trim().min(1, "Donnez un nom à cette vue.").max(80, "80 caractères maximum."),
  /** La chaîne de requête de l'explorateur, sans le « ? » ni le chemin. */
  requete: z.string().trim().min(1, "Adresse de la vue manquante.").max(2000),
});

export const schemaRapprochement = z.object({
  typeRapprochement: parmiReferentiel(TYPES_RAPPROCHEMENT),
  sourceExterne: parmiReferentiel(SOURCES_FINANCIERES),
  /** Identifiant de contrat, identifiant client, ou référence de commande. */
  cleExterne: z.string().trim().min(1, "La clé extérieure est obligatoire.").max(200),
  /** Ce que l'outil écrit en face, pour que l'écran reste lisible. */
  libelleExterne: texteOptionnel,
  cibleId: z.string().trim().min(1, "Choisissez la fiche à rapprocher."),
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
  | {
      succes: true;
      id?: string;
      /**
       * Ce qui s'est passé, quand le résultat ne se lit pas sur l'écran.
       *
       * LA PLUPART DES ACTIONS N'EN ONT PAS BESOIN : on enregistre une fiche,
       * on la voit changer. Une attribution en masse, si — elle touche des
       * fiches qu'on ne regarde pas (lot 9b), et elle a une nuance à dire :
       * les contacts restés chez un porteur hors périmètre. Un succès muet
       * laisserait croire que tout a suivi.
       */
      message?: string;
    }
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
      /** Lot 9d : le compte existe dans une autre société — voir `EchecService`. */
      compteDejaOuvert?: { id: string; phrase: string };
      /** Lot « Intelligence de compte » : des comptes au nom voisin — voir `EchecService`. */
      ressemblances?: { id: string; nom: string }[];
      /** Lot « Débloquer en un clic » : ce qui manque, et comment le lever. */
      manques?: ManqueAffiche[];
      /** 19/12/2026 : un rendez-vous proche existe déjà — « consigner quand même ? ». */
      rdvExistant?: { id: string; le: Date; sujet: string };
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

// -----------------------------------------------------------------------------
//  Sociétés et accès partagés (lot 9d, règle 32)
// -----------------------------------------------------------------------------

/**
 * Une société du groupe. Le CODE est sa clé définitive — recopié sur chaque
 * fiche et dans le journal, il ne change jamais (règle 14) : des minuscules,
 * sans espace ni accent, pour qu'il se tape et se lise dans une adresse.
 */
export const schemaSociete = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9-]{1,39}$/, "Le code : des minuscules sans accent, chiffres ou tirets."),
  nom: z.string().trim().min(1, "Le nom de la société est obligatoire.").max(100),
  ordre: z.coerce.number().int().min(0).max(999).optional(),
});

/**
 * Les coordonnées légales d'une société (lot 11b). Toutes facultatives : une
 * coordonnée absente s'imprime « [à compléter] » dans un contrat. Le SIREN
 * a neuf chiffres et une clé de Luhn valide.
 */
const texteSocieteFacultatif = (max: number) =>
  z.preprocess((v) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v), z.string().trim().max(max).nullable());
export const schemaCoordonneesSociete = z.object({
  raisonSociale: texteSocieteFacultatif(160),
  formeJuridique: texteSocieteFacultatif(60),
  adresseSiege: texteSocieteFacultatif(300),
  siren: z.preprocess(
    (v) => (typeof v === "string" ? (v.replace(/\s+/g, "") === "" ? null : v.replace(/\s+/g, "")) : (v ?? null)),
    z.string().regex(/^\d{9}$/, "Un SIREN compte neuf chiffres.").nullable(),
  ),
  representantNom: texteSocieteFacultatif(120),
  representantQualite: texteSocieteFacultatif(80),
});

/** Les Founders référents d'une société. */
export const schemaReferentsSociete = z.object({
  utilisateurIds: z.array(z.string().trim().min(1)).max(20),
});

/** Les sociétés d'un utilisateur : une au moins. */
export const schemaSocietesUtilisateur = z.object({
  codes: z.array(z.string().trim().min(1)).min(1, "Rattachez la personne à une société au moins."),
});

/** Demander l'accès à un compte d'une autre société. */
export const schemaDemandeAcces = z.object({
  compteId: z.string().trim().min(1, "Le compte est obligatoire."),
  niveau: z.enum(["LECTURE", "ECRITURE"]).default("LECTURE"),
  motif: texteOptionnel,
});

/**
 * Accorder un accès — en réponse à une demande, ou d'office depuis la fiche
 * du compte. La date de fin est facultative : sans elle, l'accès dure jusqu'à
 * sa révocation.
 */
export const schemaAccordAcces = z.object({
  compteId: z.string().trim().min(1, "Le compte est obligatoire."),
  utilisateurId: z.string().trim().min(1, "Choisissez la personne."),
  niveau: z.enum(["LECTURE", "ECRITURE"]),
  expireLe: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
    z.coerce.date().optional(),
  ),
  motif: texteOptionnel,
});

// -----------------------------------------------------------------------------
//  Objectifs en cascade et réglages du pilotage (lot 10a)
// -----------------------------------------------------------------------------

const debutPeriode = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date de début attendue au format AAAA-MM-JJ.");

/** Une période : sa périodicité et son premier jour. */
export const schemaPeriodeObjectifs = z.object({
  periodicite: parmiReferentiel(PERIODICITES_OBJECTIF),
  debutPeriode,
});

/**
 * « Reconduire l'année précédente » : l'année qui RECOIT les objectifs.
 */
export const schemaReconductionObjectifs = z.object({
  annee: z.coerce.number().int().min(2000).max(2100),
});

/**
 * « Reconduire le mois précédent » (audit « moins de clics », ligne 11) : le
 * premier jour du mois à remplir, « AAAA-MM-01 ».
 */
export const schemaReconductionMois = z.object({
  debutPeriode: z
    .string()
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])-01$/, "Le premier jour d'un mois est attendu (AAAA-MM-01)."),
});

/** Le lundi de Pentecôte d'une année : férié ou travaillé. */
export const schemaPentecote = z.object({
  annee: z.coerce.number().int().min(2000).max(2100),
  lundiPentecoteFerie: z.preprocess(
    (valeur) => (valeur === "true" || valeur === "on" ? true : valeur === "false" ? false : valeur),
    z.boolean(),
  ),
});

/**
 * LOT 10b — Le tableau de bord. Tout est facultatif : sans rien, c'est le
 * mois en cours, moi et toute mon équipe, toutes mes sociétés. Une API
 * appelée sans paramètre doit répondre la même chose que l'écran ouvert sans
 * filtre.
 *
 * `equipe` : « moi » (moi seul), « equipe » (moi et toute ma cascade), ou
 * l'identifiant d'une personne de mon équipe (elle et sa cascade). Le
 * service vérifie qu'elle est bien sous moi.
 */
export const schemaTableauDeBord = z.object({
  periodicite: parmiReferentiel(PERIODICITES_OBJECTIF).optional().nullable(),
  debutPeriode: debutPeriode.optional().nullable(),
  equipe: z.string().trim().max(64).optional().nullable(),
  portee: z.string().trim().max(32).optional().nullable(),
});

/**
 * LOT 10d — Le tableau « RT & besoins » : BM (« moi », un identifiant, ou
 * vide pour moi et mon équipe), société, besoins à réveiller, recherche, et
 * les colonnes finales au complet plutôt que les trente derniers jours.
 */
/** Un drapeau d'adresse (« ?reveiller=1 ») : absent = faux. */
const drapeauDAdresse = z
  .union([z.boolean(), z.string()])
  .optional()
  .nullable()
  .transform((valeur) => valeur === true || valeur === "1" || valeur === "true");

export const schemaTableauBesoins = z.object({
  bm: z.string().trim().max(64).optional().nullable(),
  portee: z.string().trim().max(32).optional().nullable(),
  reveiller: drapeauDAdresse,
  recherche: z.string().trim().max(200).optional().nullable(),
  anciens: drapeauDAdresse,
  archives: z.string().trim().max(16).optional().nullable(),
});

/** LOT 10b — Une case de la grille d'activité : qui, quoi, quelle semaine. */
/**
 * 09/12/2026 — Le DÉTAIL d'une carte ou d'une case de « Mon équipe » : les
 * filtres du tableau (mêmes personnes, même période), le bloc, l'indicateur,
 * et, pour une ligne de « Mon équipe », la personne.
 */
export const schemaDetailTableauDeBord = schemaTableauDeBord.extend({
  bloc: z.enum(["BUSINESS", "RECRUTEMENT"]),
  indicateur: z.string().trim().min(1).max(32),
  personneId: z.string().trim().max(64).optional().nullable(),
  prospectsSeulement: z.boolean().optional(),
});

export const schemaCaseTableauDeBord = z.object({
  personneId: z.string().trim().min(1, "Pour qui ?"),
  indicateur: z.enum(["COLD_CALL", "P_PLUS", "RDV_PLANIFIE", "RDV", "BESOIN", "SHOOTE", "RT", "R_PLUS", "D_PLUS"]),
  semaine: debutPeriode,
  portee: z.string().trim().max(32).optional().nullable(),
});

/**
 * Un objectif. La CIBLE arrive en texte ou en nombre, telle qu'on l'écrit :
 * un nombre de rendez-vous, des EUROS pour le CA et la marge, des ETP
 * (« 12,5 ») — c'est le service qui la convertit en centimes ou en
 * centièmes, par les seuls lecteurs de valeurs du CRM (règle 27). VIDE, elle
 * retire l'objectif.
 */
export const schemaObjectif = z.object({
  utilisateurId: z.string().trim().min(1, "Pour qui ?"),
  periodicite: parmiReferentiel(PERIODICITES_OBJECTIF),
  debutPeriode,
  indicateur: parmiReferentiel(INDICATEURS_OBJECTIF),
  prospectsSeulement: z.preprocess(
    (valeur) =>
      valeur === undefined || valeur === null || valeur === "" || valeur === "false"
        ? false
        : valeur === "true" || valeur === "on"
          ? true
          : valeur,
    z.boolean(),
  ),
  cible: z.preprocess(
    (valeur) =>
      valeur === undefined || valeur === null
        ? null
        : typeof valeur === "number"
          ? String(valeur)
          : typeof valeur === "string" && valeur.trim() === ""
            ? null
            : valeur,
    z.string().trim().max(30).nullable(),
  ),
  // Lot 16 : « 8 » sur mai vaut aussi pour juin… décembre. Absent = ce mois seul.
  jusquALaFinDeLAnnee: z.preprocess(
    (valeur) => valeur === true || valeur === "true" || valeur === "on",
    z.boolean(),
  ),
});

/**
 * OBJECTIFS EN CASCADE (09/12/2026) : la PART PERSO que l'on garde pour soi,
 * sur une colonne de l'entonnoir, au mois (ou jusqu'en décembre) ou à la
 * semaine. Vide = de nouveau proposée par le CRM.
 */
export const schemaPartPerso = schemaObjectif
  .pick({ periodicite: true, debutPeriode: true, cible: true, jusquALaFinDeLAnnee: true })
  .extend({
    indicateur: z.enum(COLONNES_CASCADE),
    // Absent = la sienne. Celle d'un autre : les Founders seulement (service).
    utilisateurId: z.string().trim().min(1).optional().nullable(),
  });

/** L'objectif d'une SOCIÉTÉ sur une colonne de l'entonnoir, au mois. */
export const schemaObjectifSociete = schemaObjectif
  .pick({ debutPeriode: true, cible: true, jusquALaFinDeLAnnee: true })
  .extend({
    societe: z.string().trim().min(1, "Quelle société ?"),
    indicateur: z.enum(COLONNES_CASCADE),
    // La vue où l'objectif est tapé (10/12/2026) ; absente = le mois.
    periodicite: parmiReferentiel(PERIODICITES_OBJECTIF).optional().nullable(),
  });

/** Un taux de l'entonnoir, tapé en POURCENTAGE (« 30 », « 2,5 »). Vide = taux réel ou par défaut. */
export const schemaTauxEntonnoir = z.object({
  societe: z.string().trim().min(1, "Quelle société ?"),
  transition: z.enum(TRANSITIONS_ENTONNOIR.map((t) => t.valeur) as [TransitionEntonnoir, ...TransitionEntonnoir[]]),
  pourcentage: z.preprocess(
    (valeur) =>
      valeur === undefined || valeur === null || (typeof valeur === "string" && valeur.trim() === "")
        ? null
        : typeof valeur === "number"
          ? String(valeur)
          : valeur,
    z
      .string()
      .trim()
      .regex(/^\d{1,5}([.,]\d)?$/, "Un pourcentage, par exemple 30 ou 2,5.")
      .nullable(),
  ),
  // 23/12/2026 (taux à double sens) : la période AFFICHÉE. Donnée, la valeur
  // tapée de l'étape aval pour cette période se retire — le taux tapé fait
  // foi, elle se déduit de nouveau. Absente (API d'avant), rien n'est retiré.
  periodicite: parmiReferentiel(PERIODICITES_OBJECTIF).optional().nullable(),
  debutPeriode: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Une date AAAA-MM-JJ.").optional().nullable(),
});

/**
 * Les RÉGLAGES GÉNÉRAUX. Depuis le 23/12/2026, ni les seuils de charge ni les
 * probabilités d'aboutir : leurs colonnes dorment en base, et une clé encore
 * envoyée par un ancien appel d'API est simplement ignorée (Zod l'écarte).
 */
export const schemaParametresPilotage = z.object({
  jourPointHebdo: z.coerce.number().int().min(1, "Du lundi au vendredi.").max(5, "Du lundi au vendredi."),
  // Audit du 16/11/2026 : ABSENT, il ne change pas — un appel d'API qui ne
  // le connaît pas ne le remet pas à zéro.
  annoncerOuverturesAuGroupe: z.boolean().optional(),
  // Lot 14 : les délais de réservation d'un contact. ABSENTS, ils ne changent
  // pas. Au moins un jour : zéro ferait
  // disparaître la règle sans le dire.
  joursReservationEchange: z.coerce.number().int().min(1, "Au moins un jour.").max(365, "Un an au plus.").optional(),
  joursReservationSansReponse: z.coerce.number().int().min(1, "Au moins un jour.").max(365, "Un an au plus.").optional(),
  // Lot 20 : le plafond des appels à Claude, en dollars entiers par mois, et
  // le montant qui déclenche l'alerte. ABSENTS, ils ne changent pas. Zéro
  // est permis : c'est couper Claude sans livraison.
  plafondIaDollarsMois: z.coerce.number().int().min(0, "Zéro au moins.").max(10_000, "10 000 $ au plus.").optional(),
  alerteIaDollarsMois: z.coerce.number().int().min(0, "Zéro au moins.").max(10_000, "10 000 $ au plus.").optional(),
}).refine(
  (r) => r.plafondIaDollarsMois === undefined || r.alerteIaDollarsMois === undefined || r.alerteIaDollarsMois <= r.plafondIaDollarsMois,
  { message: "L'alerte doit venir avant le plafond.", path: ["alerteIaDollarsMois"] },
);



/**
 * Le taux d'occupation d'une mission à temps partiel, en pourcent. VIDE =
 * plein temps : c'est aussi ce qui le remet à zéro.
 */
/** LOT 10b — l'accueil du consultant chez le client, confirmé ou non. */
export const schemaAccueilClient = z.object({
  confirme: z.boolean(),
});

export const schemaTauxOccupation = z.object({
  tauxOccupation: z.preprocess(
    (valeur) => (valeur === undefined || valeur === null || normaliserVide(valeur) === "" ? null : valeur),
    z.coerce
      .number({ error: "Un pourcentage entier, de 1 à 100." })
      .int("Un pourcentage entier, de 1 à 100.")
      .min(1, "Au moins 1 %.")
      .max(100, "Au plus 100 % : au-delà, c'est une seconde mission.")
      .nullable(),
  ),
});


/**
 * LOT A — LES HNO D'UN MOIS (décision de Louis du 08/12/2026) : deux montants
 * en euros, « facturé en plus au client » et « payé en plus à l'intervenant »,
 * et un commentaire facultatif. Un montant vide vaut zéro : on peut ne
 * renseigner qu'un côté. Remplace les majorations par type du lot « Finance
 * au jour et HNO », trop longues à régler pour ce qu'elles rapportaient.
 */
const MONTANT_HNO = z.preprocess(
  (v) => (v === undefined || v === null ? "" : String(v)),
  z.string().trim().transform((texte, ctx) => {
    if (texte === "") return 0;
    const centimes = lireMontantCentimes(texte);
    if (centimes === null || centimes < 0) {
      ctx.addIssue({ code: "custom", message: "Un montant en euros, par exemple 400 ou 125,50." });
      return z.NEVER;
    }
    return centimes;
  }),
);

export const schemaHnoDuMois = z.object({
  mois: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choisissez un mois."),
  factureEnPlus: MONTANT_HNO,
  payeEnPlus: MONTANT_HNO,
  commentaire: z.preprocess(
    (v) => (v === undefined || v === null ? "" : String(v)),
    z.string().trim().max(500, "Au plus 500 caractères."),
  ).transform((texte) => (texte === "" ? null : texte)),
});

// -----------------------------------------------------------------------------
//  Point hebdo (lot 10f)
// -----------------------------------------------------------------------------

/** Au-delà, un point n'est plus un point : c'est un rapport. */
const TEXTE_POINT_MAX = 4000;

const textePoint = (libelle: string) =>
  z.preprocess(
    normaliserVide,
    z
      .string()
      .trim()
      .max(TEXTE_POINT_MAX, `${libelle} : ${TEXTE_POINT_MAX} caractères au plus.`)
      .transform((valeur) => (valeur === "" ? null : valeur))
      .nullable()
      .optional(),
  );

/** Quel point : de qui (soi par défaut), quelle semaine (son lundi). */
/** Absent, `null` ou vide : « par défaut » (soi, la semaine écoulée). */
const versNull = (valeur: unknown) => (valeur === undefined || valeur === null || valeur === "" ? null : valeur);

export const schemaDesignationPoint = z.object({
  personneId: z.preprocess(versNull, z.string().trim().max(64).nullable()),
  semaine: z.preprocess(versNull, debutPeriode.nullable()),
});

/** Ce que la personne écrit. Toujours SON point : aucun `personneId` n'est lu. */
export const schemaTextesPoint = z.object({
  semaine: debutPeriode,
  reussites: textePoint("Réussites"),
  blocages: textePoint("Blocages"),
  priorites: textePoint("Priorités"),
});

/** Un geste du responsable sur le point de quelqu'un de sa ligne. */
const pointDe = {
  personneId: z.string().trim().min(1, "De qui ?").max(64),
  semaine: debutPeriode,
};

export const schemaCommentairePoint = z.object({
  ...pointDe,
  commentaire: textePoint("Commentaire"),
});

export const schemaReouverturePoint = z.object({
  ...pointDe,
  /** Facultatif depuis le 07/12/2026 (décision de Louis : aucune justification exigée). */
  motif: z.preprocess(versNull, z.string().trim().max(300, "300 caractères au plus.").nullable()),
});

export const schemaNonConcerne = z.object({
  ...pointDe,
  /** Facultatif depuis le 07/12/2026 : « non concerné » se dit d'un clic. */
  motif: enumOptionnel(valeursAutorisees(MOTIFS_NON_CONCERNE)),
  precision: z.preprocess(
    versNull,
    z.string().trim().max(80, "Une précision courte : 80 caractères au plus.").nullable(),
  ),
});

export const schemaPointDe = z.object(pointDe);

// -----------------------------------------------------------------------------
//  Challenge (lot 10g)
// -----------------------------------------------------------------------------

const identifiantsChallenge = (message: string) =>
  z.preprocess(
    (valeur) => normaliserIdentifiants(valeur) ?? [],
    z.array(z.string().min(1).max(64)).min(1, message).max(LISTE_IDS_MAX),
  );

export const schemaBaremeChallenge = z.object({
  indicateur: parmiReferentiel(INDICATEURS_CHALLENGE),
  points: z.coerce.number().int().min(1, "Un point au moins.").max(1000),
  prospectsSeulement: z.preprocess(
    (valeur) =>
      valeur === undefined || valeur === null || valeur === "" || valeur === "false"
        ? false
        : valeur === "true" || valeur === "on"
          ? true
          : valeur,
    z.boolean(),
  ),
});

export const schemaEquipeChallenge = z.object({
  nom: z.string().trim().min(1, "Nommez l'équipe.").max(80),
  utilisateurIds: identifiantsChallenge("Une équipe a besoin d'au moins un membre."),
});

/**
 * `periodeFin` est obligatoire pour ENTRE_DEUX_DATES, absente des deux
 * autres — vérifié par `.refine`, pas par le schéma seul : Zod ne sait pas
 * croiser deux champs autrement.
 */
export const schemaChallenge = z
  .object({
    nom: z.string().trim().min(1, "Donnez un nom au challenge.").max(120),
    visibilite: parmiReferentiel(VISIBILITES_CHALLENGE),
    mode: parmiReferentiel(MODES_CHALLENGE),
    calculEquipe: z.preprocess(versNull, parmiReferentiel(CALCULS_EQUIPE_CHALLENGE).nullable()),
    periodeType: parmiReferentiel(PERIODES_CHALLENGE),
    periodeDebut: debutPeriode,
    periodeFin: z.preprocess(versNull, debutPeriode.nullable()),
    recompense: z.preprocess(versNull, z.string().trim().max(200).nullable()),
    bareme: z
      .array(schemaBaremeChallenge)
      .min(1, "Choisissez au moins un indicateur.")
      .max(INDICATEURS_CHALLENGE.length),
    // Mode INDIVIDUEL.
    utilisateurIds: z.preprocess(
      (valeur) => normaliserIdentifiants(valeur) ?? [],
      z.array(z.string().min(1).max(64)).max(LISTE_IDS_MAX),
    ),
    // Mode EQUIPE.
    equipes: z.array(schemaEquipeChallenge).max(50).default([]),
  })
  .refine((valeur) => valeur.periodeType !== "ENTRE_DEUX_DATES" || valeur.periodeFin !== null, {
    message: "Donnez la date de fin.",
    path: ["periodeFin"],
  })
  .refine((valeur) => valeur.mode !== "INDIVIDUEL" || valeur.utilisateurIds.length > 0, {
    message: "Choisissez au moins un participant.",
    path: ["utilisateurIds"],
  })
  .refine((valeur) => valeur.mode !== "EQUIPE" || valeur.equipes.length > 0, {
    message: "Composez au moins une équipe.",
    path: ["equipes"],
  })
  .refine((valeur) => valeur.mode !== "EQUIPE" || valeur.calculEquipe !== null, {
    message: "Choisissez comment le score d'une équipe se calcule.",
    path: ["calculEquipe"],
  });

export const schemaModificationChallenge = schemaChallenge;

export const schemaVisibiliteChallenge = z.object({
  visibilite: parmiReferentiel(VISIBILITES_CHALLENGE),
});

/** Pré-remplir une équipe à partir d'une branche de l'organigramme. */
export const schemaBrancheChallenge = z.object({
  responsableId: z.string().trim().min(1, "Choisissez un responsable."),
});

// -----------------------------------------------------------------------------
//  Lot « Variable » — postes et affectations
// -----------------------------------------------------------------------------

/** Un jour « AAAA-MM-JJ » qui existe vraiment (pas un 31 avril). */
const jourCalendaire = z
  .string()
  .trim()
  .refine(estCleJour, "Date attendue au format AAAA-MM-JJ.");

/** Créer un poste. Le code est la clé : il ne changera plus (règle 14). */
export const schemaPoste = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,39}$/, "Le code : des majuscules sans accent, chiffres ou soulignés."),
  libelle: z.string().trim().min(1, "Le libellé du poste est obligatoire.").max(80),
  ordre: z.coerce.number().int().min(0).max(999).optional(),
});

/** Renommer ou réordonner un poste : le code, lui, ne bouge pas. */
export const schemaModificationPoste = z.object({
  libelle: z.string().trim().min(1, "Le libellé du poste est obligatoire.").max(80),
  ordre: z.coerce.number().int().min(0).max(999).optional(),
});

/**
 * Le poste d'une personne à partir d'un jour. Un poste VIDE veut dire « sans
 * variable à partir de ce jour » : la personne reste dans le CRM, mais ne
 * relève plus d'aucun barème.
 */
export const schemaPosteUtilisateur = z.object({
  posteId: z.preprocess((valeur) => (normaliserVide(valeur) === "" ? null : valeur), z.string().trim().min(1).nullable()),
  du: jourCalendaire,
});

// -----------------------------------------------------------------------------
//  Lot « Variable » — un barème et sa date d'effet
// -----------------------------------------------------------------------------

/** Une valeur saisie (texte du formulaire ou nombre de l'API), en texte. */
const saisieLibre = z.preprocess(
  (valeur) => (valeur === null || valeur === undefined ? "" : typeof valeur === "number" ? String(valeur) : valeur),
  z.string().trim().max(40),
);

const caseCochee = z.preprocess(
  (valeur) => valeur === true || valeur === "true" || valeur === "on",
  z.boolean(),
);

const schemaPalierSaisi = z.object({ seuil: saisieLibre, montant: saisieLibre.optional(), taux: saisieLibre.optional() });

const schemaComposanteSaisie = z.object({
  type: parmiReferentiel(TYPES_COMPOSANTE_VARIABLE),
  active: caseCochee.optional(),
  montant: saisieLibre.optional(),
  taux: saisieLibre.optional(),
  seuil: saisieLibre.optional(),
  joursAcquisition: saisieLibre.optional(),
  delaiMois: saisieLibre.optional(),
  seuilJours: saisieLibre.optional(),
  moisAcquisition: saisieLibre.optional(),
  pasConsultants: saisieLibre.optional(),
  paliers: z.array(schemaPalierSaisi).max(12).optional(),
});

/**
 * Un barème saisi : sa date d'effet et ses composantes. LES MONTANTS SE
 * LISENT EN EUROS ET SE STOCKENT EN CENTIMES, les pourcentages en centièmes de
 * point (règle 27), par les SEULS lecteurs de `finance/valeurs.ts` : ils
 * refusent « 12,3,4 » au lieu de recoller des chiffres. Un champ que le type
 * ne lit pas est ignoré ; un champ qu'il lit doit être lisible.
 */
export const schemaBareme = z
  .object({
    dateEffet: jourCalendaire,
    composantes: z.array(schemaComposanteSaisie).max(TYPES_COMPOSANTE_VARIABLE.length),
  })
  .transform((saisie, ctx): { dateEffet: string; composantes: ComposanteLue[] } => {
    const vus = new Set<string>();
    const composantes: ComposanteLue[] = [];
    saisie.composantes.forEach((brute, rang) => {
      if (vus.has(brute.type)) {
        ctx.addIssue({ code: "custom", path: ["composantes", rang, "type"], message: "Cette composante figure deux fois." });
        return;
      }
      vus.add(brute.type);
      const champs = CHAMPS_DU_TYPE[brute.type];
      const lire = (
        valeur: string | undefined,
        lecteur: (texte: string) => number | null,
        champ: string,
        libelle: string,
      ): number | null => {
        if (!valeur) return null;
        const lu = lecteur(valeur);
        if (lu === null || lu < 0) {
          ctx.addIssue({ code: "custom", path: ["composantes", rang, champ], message: `${libelle} illisible : « ${valeur} ».` });
        }
        return lu;
      };
      const entier = (texte: string) => (/^\d{1,6}$/.test(texte) ? Number(texte) : null);

      const paliers = champs.paliers
        ? (brute.paliers ?? [])
            .filter((palier) => palier.seuil !== "")
            .map((palier, n) => ({
              seuil:
                lire(
                  palier.seuil,
                  champs.paliers === "NOMBRE" ? entier : lireTauxCentiemes,
                  `paliers.${n}.seuil`,
                  "Seuil du palier",
                ) ?? 0,
              montantCentimes: lire(palier.montant, lireMontantCentimes, `paliers.${n}.montant`, "Montant du palier"),
              tauxCentiemes: lire(palier.taux, lireTauxCentiemes, `paliers.${n}.taux`, "Pourcentage du palier"),
            }))
        : [];
      if (new Set(paliers.map((palier) => palier.seuil)).size !== paliers.length) {
        ctx.addIssue({ code: "custom", path: ["composantes", rang, "paliers"], message: "Deux paliers ont le même seuil." });
      }
      if (paliers.some((palier) => (palier.montantCentimes === null) === (palier.tauxCentiemes === null))) {
        ctx.addIssue({
          code: "custom",
          path: ["composantes", rang, "paliers"],
          message: "Chaque palier paie soit un montant, soit un pourcentage de la marge — l'un des deux, pas les deux.",
        });
      }

      // Une composante ACTIVE doit dire ce qu'elle paie : une prime sans
      // montant serait une ligne à zéro que personne ne comprendrait.
      const active = brute.active ?? false;
      const manque = (valeur: string | undefined, champ: string, libelle: string) => {
        if (active && !valeur) {
          ctx.addIssue({ code: "custom", path: ["composantes", rang, champ], message: `${libelle} : à renseigner pour une composante active.` });
        }
      };
      if (champs.montant) manque(brute.montant, "montant", "Montant");
      if (champs.taux) manque(brute.taux, "taux", "Pourcentage");
      if (champs.seuilJours) manque(brute.seuilJours, "seuilJours", "Jours d'intercontrat");
      // La durée en mois reste facultative : vide, la prime suit l'ancienne
      // règle des jours travaillés (barèmes d'avant le lot B).
      if (champs.pas) manque(brute.pasConsultants, "pasConsultants", "Écart entre deux paliers");

      composantes.push({
        type: brute.type,
        active,
        montantCentimes: champs.montant ? lire(brute.montant, lireMontantCentimes, "montant", "Montant") : null,
        tauxCentiemes: champs.taux ? lire(brute.taux, lireTauxCentiemes, "taux", "Pourcentage") : null,
        seuilCentimes: champs.seuil ? lire(brute.seuil, lireMontantCentimes, "seuil", "Seuil") : null,
        joursAcquisition: champs.jours ? lire(brute.joursAcquisition, entier, "joursAcquisition", "Jours") : null,
        delaiMois: champs.delai ? lire(brute.delaiMois, entier, "delaiMois", "Délai") : null,
        seuilJours: champs.seuilJours ? lire(brute.seuilJours, entier, "seuilJours", "Jours d'intercontrat") : null,
        moisAcquisition: champs.mois ? lire(brute.moisAcquisition, entier, "moisAcquisition", "Durée de mission") : null,
        pasConsultants: champs.pas ? lire(brute.pasConsultants, entier, "pasConsultants", "Écart entre deux paliers") : null,
        paliers,
      });
    });
    return { dateEffet: saisie.dateEffet, composantes };
  });

/** La date de signature d'une lettre d'objectifs. Vide = pas encore signée. */
export const schemaLettreObjectifs = z.object({
  annee: z.coerce.number().int().min(2000).max(2100),
  signeeLe: z.preprocess((valeur) => (normaliserVide(valeur) === "" ? null : valeur), jourCalendaire.nullable()),
});


/** Lire un variable : le sien par défaut, l'année en cours par défaut. */
export const schemaLectureVariable = z.object({
  personneId: z.preprocess((valeur) => (normaliserVide(valeur) === "" ? undefined : valeur), z.string().trim().min(1).optional()),
  annee: z.preprocess(
    (valeur) => (normaliserVide(valeur) === "" ? undefined : valeur),
    z.coerce.number().int().min(2000).max(2100).optional(),
  ),
});

/** Un mois de variable à prévisualiser, valider ou exporter : « AAAA-MM ». */
export const schemaMoisVariable = z.object({
  mois: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mois attendu au format AAAA-MM."),
});


/** Une décision sur une prime payée devenue non due : motif obligatoire. */
export const schemaDecisionPrimeNonDue = z.object({
  utilisateurId: z.string().trim().min(1),
  cle: z.string().trim().min(1).max(200),
  decision: parmiReferentiel(DECISIONS_PRIME_NON_DUE),
  /** Facultatif depuis le 07/12/2026 (décision de Louis : aucune justification exigée). */
  motif: z.preprocess(versNull, z.string().trim().max(500, "500 caractères au plus.").nullable()),
});

/**
 * Une erreur née dans le navigateur, envoyée par l'écran d'erreur (audit
 * I13, 17/11/2026). Des longueurs bornées : la route est appelée par du code
 * du CRM, mais un appel fabriqué à la main ne doit pas remplir la table.
 */
export const schemaErreurNavigateur = z.object({
  message: z.string().max(2000).default(""),
  page: z.string().trim().min(1).max(500),
  version: z.string().trim().max(80).default(""),
  typeErreur: z.string().trim().max(80).default("Error"),
});

/**
 * Les filtres d'Administration › Traces d'accès (17/11/2026). Tout vient de
 * l'adresse : un champ vide vaut « pas de filtre ».
 */
const videVersNull = (valeur: unknown) =>
  valeur === undefined || valeur === null || (typeof valeur === "string" && valeur.trim() === "") ? null : valeur;

export const schemaFiltresTracesAcces = z.object({
  personneId: z.preprocess(videVersNull, z.string().trim().max(64).nullable()).default(null),
  type: z
    .preprocess(videVersNull, z.enum(valeursAutorisees(TYPES_TRACE_ACCES)).nullable())
    .default(null),
  du: z.preprocess(videVersNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Une date AAAA-MM-JJ.").nullable()).default(null),
  au: z.preprocess(videVersNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Une date AAAA-MM-JJ.").nullable()).default(null),
});

// -----------------------------------------------------------------------------
//  Lot 3b — « Signaler un problème » et « Nouveautés »
// -----------------------------------------------------------------------------

/** Longueur maximale d'un signalement : de quoi décrire, pas de quoi coller un fichier. */
export const LONGUEUR_MAX_SIGNALEMENT = 2000;

/**
 * Ce que le FORMULAIRE envoie : le message et la page. La personne, la date
 * et la version sont posées par le serveur. Le chemin est coupé de sa requête
 * par le service, quoi que le navigateur envoie.
 */
export const schemaSignalement = z.object({
  message: z.preprocess(
    normaliserVide,
    z
      .string()
      .trim()
      .min(5, "Décrivez le problème en quelques mots.")
      .max(LONGUEUR_MAX_SIGNALEMENT, `${LONGUEUR_MAX_SIGNALEMENT} caractères au plus.`),
  ),
  chemin: z.preprocess(normaliserVide, z.string().trim().max(500)),
});

/** Longueur maximale d'une ligne de nouveautés : elle doit tenir dans la bannière. */
export const LONGUEUR_MAX_LIGNE_NOUVEAUTE = 140;

const ligneNouveaute = z.preprocess(
  normaliserVide,
  z
    .string()
    .trim()
    .max(LONGUEUR_MAX_LIGNE_NOUVEAUTE, `${LONGUEUR_MAX_LIGNE_NOUVEAUTE} caractères au plus.`)
    .transform((valeur) => (valeur === "" ? null : valeur)),
);

export const schemaNouveautes = z
  .object({
    version: z.preprocess(normaliserVide, z.string().trim().min(1, "La version est obligatoire.").max(80)),
    ligne1: ligneNouveaute,
    ligne2: ligneNouveaute,
    ligne3: ligneNouveaute,
  })
  // Une ligne au moins : une bannière vide n'annonce rien, et se fermerait
  // pour rien chez chacun.
  .refine((saisie) => saisie.ligne1 || saisie.ligne2 || saisie.ligne3, {
    message: "Écrivez au moins une ligne.",
    path: ["ligne1"],
  });

// -----------------------------------------------------------------------------
//  Qualité ISO 9001 — le registre des réclamations
// -----------------------------------------------------------------------------

/** Longueur maximale d'une description ou d'une cause au registre. */
export const LONGUEUR_MAX_TEXTE_QUALITE = 4000;

const texteQualite = (message: string) =>
  z.preprocess(
    normaliserVide,
    z.string().trim().min(3, message).max(LONGUEUR_MAX_TEXTE_QUALITE, `${LONGUEUR_MAX_TEXTE_QUALITE} caractères au plus.`),
  );

/** Un identifiant de fiche facultatif : vide ou absent devient `null`. */
const identifiantFacultatif = z.preprocess(versNull, z.string().trim().max(64).nullable());

/**
 * La déclaration. Le pilote, l'auteur et le statut sont posés par le service,
 * jamais par le formulaire. Une seule fiche rattachée au plus : le service le
 * vérifie, avec le message qui dit laquelle garder.
 */
export const schemaDeclarationReclamation = z.object({
  type: parmiReferentiel(TYPES_RECLAMATION),
  origine: parmiReferentiel(ORIGINES_RECLAMATION),
  gravite: parmiReferentiel(GRAVITES_RECLAMATION),
  titre: z.preprocess(normaliserVide, z.string().trim().min(3, "Donnez un titre court.").max(160, "160 caractères au plus.")),
  description: texteQualite("Décrivez ce qui s'est passé."),
  constateeLe: dateObligatoire("La date à laquelle c'est arrivé est obligatoire."),
  compteId: identifiantFacultatif,
  missionId: identifiantFacultatif,
  candidatId: identifiantFacultatif,
});

/** Ce qu'on corrige d'une réclamation ouverte : la qualification et le pilote. */
export const schemaQualificationReclamation = z.object({
  type: parmiReferentiel(TYPES_RECLAMATION),
  origine: parmiReferentiel(ORIGINES_RECLAMATION),
  gravite: parmiReferentiel(GRAVITES_RECLAMATION),
  titre: z.preprocess(normaliserVide, z.string().trim().min(3, "Donnez un titre court.").max(160, "160 caractères au plus.")),
  description: texteQualite("Décrivez ce qui s'est passé."),
  piloteId: z.preprocess(normaliserVide, z.string().trim().min(1, "Choisissez qui pilote le traitement.").max(64)),
});

export const schemaAnalyseReclamation = z.object({
  cause: texteQualite("Écrivez la cause identifiée."),
});

/** Facultatif depuis le 07/12/2026 (décision de Louis : aucune justification exigée). */
export const schemaClotureSansSuite = z.object({
  motif: z.preprocess(versNull, z.string().trim().max(LONGUEUR_MAX_TEXTE_QUALITE, `${LONGUEUR_MAX_TEXTE_QUALITE} caractères au plus.`).nullable()),
});

export const schemaActionQualite = z.object({
  nature: parmiReferentiel(NATURES_ACTION_QUALITE),
  description: texteQualite("Décrivez l'action."),
  responsableId: z.preprocess(normaliserVide, z.string().trim().min(1, "Choisissez le responsable de l'action.").max(64)),
  echeanceLe: dateObligatoire("L'échéance est obligatoire."),
});

export const schemaRealisationAction = z.object({
  realiseeLe: dateObligatoire("La date de réalisation est obligatoire."),
});

export const schemaVerificationEfficacite = z.object({
  efficace: z.preprocess(
    (valeur) => (valeur === "oui" || valeur === true ? true : valeur === "non" || valeur === false ? false : valeur),
    z.boolean({ error: () => "Dites si l'action a été efficace." }),
  ),
  commentaire: texteQualite("Dites sur quoi repose ce jugement."),
});

// -----------------------------------------------------------------------------
//  Qualité ISO 9001 — suivi de mission et satisfaction (sous-lot Q2)
// -----------------------------------------------------------------------------

/** Texte libre facultatif du registre : vide devient `null`. */
const texteQualiteFacultatif = z.preprocess(
  normaliserVide,
  z
    .string()
    .trim()
    .max(LONGUEUR_MAX_TEXTE_QUALITE, `${LONGUEUR_MAX_TEXTE_QUALITE} caractères au plus.`)
    .transform((valeur) => (valeur === "" ? null : valeur)),
);

/** Un nombre entier de jours ou de mois, borné : un réglage absurde ne passe pas. */
const entierBorne = (libelle: string, min: number, max: number) =>
  z.coerce
    .number({ error: () => `${libelle} : un nombre est attendu.` })
    .int(`${libelle} : un nombre entier est attendu.`)
    .min(min, `${libelle} : au moins ${min}.`)
    .max(max, `${libelle} : au plus ${max}.`);

export const schemaParametresQualite = z.object({
  premierPointSuiviJours: entierBorne("Premier point de suivi", 1, 180),
  periodicitePointConsultantJours: entierBorne("Points avec le consultant", 7, 365),
  periodicitePointClientJours: entierBorne("Points avec le client", 7, 365),
  periodiciteEnqueteMois: entierBorne("Enquête en cours de mission", 1, 24),
  seuilNoteReclamation: entierBorne("Note qui propose une réclamation", 0, 4),
  delaiEnqueteFinJours: entierBorne("Enquête et évaluation de fin de mission", 7, 365),
  suiviQualiteAPartirDu: dateOptionnelle,
});

/**
 * Un point de suivi. Le service vérifie la cohérence : un point avec le
 * client exige une mission, le texte « consultant » n'existe que pour un
 * point avec le consultant, et un compte rendu au moins est écrit.
 */
export const schemaPointSuivi = z.object({
  candidatId: z.preprocess(normaliserVide, z.string().trim().min(1, "Le consultant est obligatoire.").max(64)),
  missionId: identifiantFacultatif,
  avecQui: parmiReferentiel(AVEC_QUI_POINT_SUIVI),
  contactId: identifiantFacultatif,
  faitLe: dateObligatoire("La date du point est obligatoire."),
  signal: parmiReferentiel(SIGNAUX_POINT_SUIVI),
  compteRenduMission: texteQualiteFacultatif,
  compteRenduPersonne: texteQualiteFacultatif,
});

export const schemaEnqueteSatisfaction = z.object({
  missionId: z.preprocess(normaliserVide, z.string().trim().min(1, "La mission est obligatoire.").max(64)),
  contactId: identifiantFacultatif,
  motif: parmiReferentiel(MOTIFS_ENQUETE),
  moyen: parmiReferentiel(MOYENS_RECUEIL_ENQUETE),
  reponduLe: dateObligatoire("La date de la réponse est obligatoire."),
  note: entierBorne("La note", 1, 5),
  commentaire: texteQualiteFacultatif,
});

// -----------------------------------------------------------------------------
//  Qualité ISO 9001 — évaluation des prestataires (sous-lot Q3a)
// -----------------------------------------------------------------------------

/** Les champs communs ; les notes, une par critère de la grille, sont lues par le service. */
export const schemaEvaluationPrestataire = z.object({
  candidatId: z.preprocess(normaliserVide, z.string().trim().min(1, "Le prestataire est obligatoire.").max(64)),
  missionId: identifiantFacultatif,
  motif: parmiReferentiel(MOTIFS_EVALUATION),
  evalueeLe: dateObligatoire("La date de l'évaluation est obligatoire."),
  conclusion: parmiReferentiel(CONCLUSIONS_EVALUATION),
  commentaire: texteQualiteFacultatif,
});

/** Une note de critère, de 1 à 5. */
export const schemaNoteCritere = entierBorne("La note", 1, 5);

/**
 * Une nouvelle version de la grille : un critère par ligne, et son aide
 * après « : » si l'on veut. Deux à dix critères — au-delà, on ne remplit
 * plus une évaluation, on la subit.
 */
export const schemaGrilleEvaluation = z.object({
  criteres: z.preprocess(
    normaliserVide,
    z
      .string()
      .transform((texte) =>
        texte
          .split("\n")
          .map((ligne) => ligne.trim())
          .filter(Boolean)
          .map((ligne) => {
            const [libelle, ...aide] = ligne.split(" : ");
            return { libelle: libelle.trim().slice(0, 120), aide: aide.join(" : ").trim().slice(0, 300) || null };
          }),
      )
      .refine((criteres) => criteres.length >= 2 && criteres.length <= 10, "Entre deux et dix critères, un par ligne.")
      .refine(
        (criteres) => new Set(criteres.map((critere) => critere.libelle.toLowerCase())).size === criteres.length,
        "Deux critères portent le même nom.",
      ),
  ),
});

// -----------------------------------------------------------------------------
//  Corrections terrain V1, point 4 — les paramètres financiers
// -----------------------------------------------------------------------------

/** Un texte lu par l'un des lecteurs de `finance/valeurs.ts`, ou un refus nommé. */
function lu(lecteur: (texte: string) => number | null, libelle: string, obligatoire: boolean) {
  return z.preprocess(
    (valeur) => (typeof valeur === "number" ? String(valeur) : valeur ?? ""),
    z
      .string()
      .trim()
      .transform((texte, ctx) => {
        if (texte === "") {
          if (obligatoire) ctx.addIssue({ code: "custom", message: `${libelle} est obligatoire.` });
          return obligatoire ? z.NEVER : 0;
        }
        const valeur = lecteur(texte);
        if (valeur === null || valeur < 0) {
          ctx.addIssue({ code: "custom", message: `${libelle} illisible : « ${texte} ».` });
          return z.NEVER;
        }
        return valeur;
      }),
  );
}

/** Comme `lu`, mais un champ vide (ou absent) prend la valeur par défaut. */
function luParDefaut(lecteur: (texte: string) => number | null, libelle: string, parDefaut: number) {
  return z.preprocess(
    (valeur) => (typeof valeur === "number" ? String(valeur) : valeur ?? ""),
    z
      .string()
      .trim()
      .transform((texte, ctx) => {
        if (texte === "") return parDefaut;
        const valeur = lecteur(texte);
        if (valeur === null || valeur < 0) {
          ctx.addIssue({ code: "custom", message: `${libelle} illisible : « ${texte} ».` });
          return z.NEVER;
        }
        return valeur;
      }),
  );
}

const joursParAn = (libelle: string) =>
  lu((texte) => (/^\d{1,3}$/.test(texte) && Number(texte) <= 366 ? Number(texte) : null), libelle, true);

/**
 * Une version des paramètres financiers. Les taux se tapent en pour cent
 * (« 45 », « 12,5 % ») et se stockent en centièmes ; les frais en euros et se
 * stockent en centimes (règle 27). Les frais vides valent zéro.
 */
export const schemaParametresFinanciers = z
  .object({
    dateEffet: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Date d'effet attendue au format AAAA-MM-JJ."),
    tauxCharges: lu(lireTauxCentiemes, "Le taux de charges patronales", true),
    tauxStructure: lu(lireTauxCentiemes, "Le taux de structure", true),
    // Saisis directement (décision de Louis du 03/12/2026), plus déduits des
    // jours ouvrés moins les congés et RTT.
    joursFacturablesParAn: joursParAn("Le nombre de jours facturables"),
    ticketsRestaurant: lu(lireMontantCentimes, "Les tickets restaurant", false),
    transport: lu(lireMontantCentimes, "Le transport", false),
    mutuelle: lu(lireMontantCentimes, "La mutuelle", false),
    // Lot « Moulinette TJM » : vides, ils prennent les valeurs de Louis.
    transportMois: lu(lireMontantCentimes, "Le transport mensuel", false),
    moisDeSalaire: luParDefaut(lireTauxCentiemes, "Le nombre de mois de salaire", 1200),
    heuresParJour: luParDefaut(lireTauxCentiemes, "Le nombre d'heures par jour", 700),
    objectifMargeSalarie: luParDefaut(lireTauxCentiemes, "L'objectif de marge salarié", 4000),
    objectifMargeFreelance: luParDefaut(lireTauxCentiemes, "L'objectif de marge freelance", 2500),
    // Lot F : les frais ajoutés par Louis. Le formulaire les envoie en UN champ
    // caché (texte JSON) ; l'API, en liste. Absent = aucun frais.
    frais: z.preprocess(
      (valeur) => {
        if (valeur === undefined || valeur === null || valeur === "") return [];
        if (typeof valeur !== "string") return valeur;
        try {
          return JSON.parse(valeur);
        } catch {
          return valeur;
        }
      },
      z
        .array(
          z.object({
            libelle: z.string().trim().min(1, "Donnez un nom au frais.").max(80, "80 caractères au plus."),
            montant: lu(lireMontantCentimes, "Le montant", true),
            periodicite: parmiReferentiel(PERIODICITES_FRAIS),
          }),
          { message: "La liste des frais ajoutés est illisible." },
        )
        .max(30, "30 frais ajoutés au plus.")
        .refine(
          (frais) => new Set(frais.map((f) => f.libelle.toLowerCase())).size === frais.length,
          "Deux frais portent le même nom.",
        ),
    ),
  })
  .refine((parametres) => parametres.joursFacturablesParAn > 0, {
    message: "Le nombre de jours facturables doit être positif.",
    path: ["joursFacturablesParAn"],
  })
  .refine((parametres) => parametres.moisDeSalaire > 0, {
    message: "Le nombre de mois de salaire doit être positif.",
    path: ["moisDeSalaire"],
  })
  .refine((parametres) => parametres.heuresParJour > 0 && parametres.heuresParJour <= 2400, {
    message: "Le nombre d'heures par jour est entre 1 et 24.",
    path: ["heuresParJour"],
  })
  .refine((parametres) => parametres.objectifMargeSalarie < 10_000 && parametres.objectifMargeFreelance < 10_000, {
    message: "Une marge sur le prix de vente reste sous 100 %.",
    path: ["objectifMargeSalarie"],
  });

// -----------------------------------------------------------------------------
//  Lot 17 — les saisies de l'espace Finance
// -----------------------------------------------------------------------------

const MOIS_AAAA_MM = z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Mois attendu au format AAAA-MM.");

/** Un montant en euros tapé à la main, en centimes ; vide → `null`. */
const montantFacultatifCentimes = z.preprocess(
  (valeur) => (typeof valeur === "number" ? String(valeur) : valeur ?? ""),
  z
    .string()
    .trim()
    .transform((texte, ctx) => {
      if (texte === "") return null;
      const centimes = lireMontantCentimes(texte);
      if (centimes === null || centimes < 0) {
        ctx.addIssue({ code: "custom", message: `Montant illisible : « ${texte} ».` });
        return z.NEVER;
      }
      return centimes;
    }),
);


// --- Lot « Charges détaillées » : des postes, par société --------------------

const TYPE_POSTE_CHARGE = z.enum(["EXPLOITATION", "AMORTISSEMENT"], { error: () => "Choisissez le type du poste : exploitation ou amortissement." });

/** Un nouveau poste de charges d'une société. */
export const schemaPosteChargeNouveau = z.object({
  entite: z.string().trim().min(1, "Société manquante."),
  libelle: z.string().trim().min(1, "Le libellé du poste est obligatoire.").max(80, "80 caractères au plus."),
  type: TYPE_POSTE_CHARGE,
});

/** Renommer un poste, ou changer son type. Un champ absent garde sa valeur. */
export const schemaPosteChargeModifie = z.object({
  posteId: z.string().trim().min(1),
  libelle: z.string().trim().min(1, "Le libellé du poste est obligatoire.").max(80, "80 caractères au plus.").optional(),
  type: TYPE_POSTE_CHARGE.optional(),
});

/** Retirer un poste À PARTIR d'un mois : les mois d'avant le gardent. */
export const schemaPosteChargeRetire = z.object({
  posteId: z.string().trim().min(1),
  mois: MOIS_AAAA_MM,
});

/** Le montant d'un poste pour un mois ; vide = rien ce mois-ci. */
export const schemaMontantCharge = z.object({
  posteId: z.string().trim().min(1),
  mois: MOIS_AAAA_MM,
  montant: montantFacultatifCentimes.optional(),
});

/** Un mois d'une société : confirmer la proposition, ou la recopier jusqu'en décembre. */
export const schemaMoisDeCharges = z.object({
  entite: z.string().trim().min(1, "Société manquante."),
  mois: MOIS_AAAA_MM,
});

/**
 * « Répartir » des prospects entre BM (lot « Listes par BM », 16/12/2026).
 * La sélection est l'adresse de l'onglet Contacts (`requete`), plusieurs
 * statuts permis ; le mode, des parts égales ou un nombre par BM.
 */
export const schemaRepartition = z.object({
  nom: z.string().trim().min(1, "Donnez un nom à la répartition.").max(80, "80 caractères au plus."),
  requete: z.string().max(4_000).default(""),
  statuts: z.array(z.string()).default([]),
  bmIds: z.array(z.string().min(1)).min(1, "Choisissez au moins un BM."),
  mode: z.enum(["EGAL", "NOMBRE"]).default("EGAL"),
  parBm: z.record(z.string(), z.coerce.number().int().min(0).max(20_000)).default({}),
  redistribuer: z.boolean().default(false),
});

/**
 * Réattribuer des comptes entre BM, en masse (16/12/2026). La sélection est
 * celle de l'onglet Comptes (`requete` : q, statut, type), restreinte à une
 * société et, au choix, à un porteur d'origine (`depuis` : un identifiant,
 * « sans » pour les comptes libres, vide pour tous).
 */
/**
 * Libérer des comptes en masse (18/12/2026) : les mêmes filtres que la
 * réattribution, sans BM — ou les fiches d'UN import (`importId`).
 */
export const schemaLiberationComptes = z.object({
  requete: z.string().max(4_000).default(""),
  societe: z.string().trim().min(1, "Choisissez la société des comptes."),
  depuis: z.string().max(64).default(""),
  importId: z.string().max(64).default(""),
  avecContacts: z.boolean().default(true),
});

export const schemaReattributionComptes = z.object({
  requete: z.string().max(4_000).default(""),
  societe: z.string().trim().min(1, "Choisissez la société des comptes."),
  depuis: z.string().max(64).default(""),
  bmIds: z.array(z.string().min(1)).min(1, "Choisissez au moins un BM."),
  avecContacts: z.boolean().default(true),
});

// -----------------------------------------------------------------------------
//  Recrutement chez un client et mail no go (23/12/2026, décision de Louis)
// -----------------------------------------------------------------------------

/**
 * Un pourcentage de fees, saisi « 20 » ou « 18,5 », lu en CENTIÈMES de point
 * (règle 27) : 20 % → 2000. Refusé hors de ]0 ; 100].
 */
const pourcentageEnCentiemes = z.preprocess(
  normaliserVide,
  z
    .union([z.string(), z.number()])
    .transform((valeur) => {
      if (valeur === "") return null;
      const texte = String(valeur).replace(/\s|%/g, "").replace(",", ".");
      if (!/^\d+(\.\d{1,2})?$/.test(texte)) return Number.NaN;
      return Math.round(Number(texte) * 100);
    })
    .refine((valeur): valeur is number => valeur !== null, { message: "Le pourcentage de fees est obligatoire." })
    .refine((valeur) => Number.isFinite(valeur) && valeur > 0 && valeur <= 10_000, {
      message: "Le pourcentage de fees se lit entre 0 et 100 (« 20 » ou « 18,5 »).",
    }),
);

export const schemaRecrutementClient = z
  .object({
    compteId: z.string().trim().min(1, "Choisissez le client qui recrute."),
    contactId: texteOptionnel,
    poste: z.string().trim().min(1, "Le poste est obligatoire.").max(200, "200 caractères au plus."),
    fourchetteMinCentimes: salaireEnCentimes("La fourchette basse"),
    fourchetteMaxCentimes: salaireEnCentimes("La fourchette haute"),
    candidatId: texteOptionnel,
    proprietaireId: texteOptionnel,
    notes: texteOptionnel,
  })
  .refine(
    (d) => d.fourchetteMinCentimes === null || d.fourchetteMaxCentimes === null || d.fourchetteMinCentimes <= d.fourchetteMaxCentimes,
    { message: "La fourchette basse dépasse la haute.", path: ["fourchetteMaxCentimes"] },
  );

/** Une correction : un champ ABSENT garde sa valeur. */
export const schemaCorrectionRecrutementClient = z.object({
  contactId: texteOptionnel.optional(),
  poste: z.string().trim().min(1, "Le poste est obligatoire.").max(200, "200 caractères au plus.").optional(),
  fourchetteMinCentimes: salaireEnCentimes("La fourchette basse").optional(),
  fourchetteMaxCentimes: salaireEnCentimes("La fourchette haute").optional(),
  candidatId: texteOptionnel.optional(),
  etape: parmiReferentiel(ETAPES_RECRUTEMENT_CLIENT).optional(),
  notes: texteOptionnel.optional(),
});

export const schemaConclusionRecrutementClient = z.object({
  salaireRecruteCentimes: entierObligatoire(2_000_000_000, "Le salaire d'embauche"),
  pourcentageFeesCentiemes: pourcentageEnCentiemes,
  recruteLe: dateOptionnelle,
});

export const schemaAbandonRecrutementClient = z.object({ motif: texteOptionnel });

export const schemaModeleMailNoGo = z.object({
  nom: z.string().trim().min(1, "Donnez un nom au modèle.").max(120, "120 caractères au plus."),
  objet: z.string().trim().min(1, "L'objet du mail est obligatoire.").max(200, "200 caractères au plus."),
  corps: z.string().trim().min(1, "Le texte du mail est obligatoire.").max(5_000, "5 000 caractères au plus."),
});
