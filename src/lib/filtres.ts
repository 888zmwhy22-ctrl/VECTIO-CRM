/**
 * =============================================================================
 *  Schémas des filtres de liste
 * =============================================================================
 *  Les filtres d'une liste n'arrivent pas comme les champs d'un formulaire.
 *  Ils viennent d'une CHAÎNE DE REQUÊTE — `?statut=CLIENT&page=2` — où tout
 *  est du texte : « 2 » n'est pas le nombre 2, « 1 » n'est pas `true`, et une
 *  date est une suite de caractères. Les services, eux, attendent des valeurs
 *  typées. Quelqu'un doit convertir, et ce quelqu'un est ici.
 *
 *  POURQUOI DANS UN FICHIER À PART, ET PAS DANS `validations.ts` : les schémas
 *  de ce dernier décrivent ce qu'on ÉCRIT, et les services les appliquent
 *  eux-mêmes avant d'écrire (règle 3). Ceux-ci décrivent ce qu'on DEMANDE, et
 *  personne ne les appliquait jusqu'ici : les écrans construisaient leur
 *  clause Prisma à la main. Au lot 6, l'API et le serveur MCP envoient les
 *  mêmes filtres sans écran pour les préparer — il leur faut un contrat.
 *
 *  Ces schémas servent trois fois : ils convertissent la requête, ils
 *  décrivent les paramètres dans le document OpenAPI, et ils deviennent le
 *  schéma d'entrée des outils MCP. Une seule définition, trois usages.
 * =============================================================================
 */

import { z } from "zod";
import { ENTITES, PORTEE_GROUPE } from "@/lib/entite";
import {
  ETAPES_POSITIONNEMENT,
  FILTRES_NATURE,
  MOBILITES,
  PERIODICITES_OBJECTIF,
  ETAPES_RECRUTEMENT,
  PRIORITES,
  SENIORITES,
  SENS_ACTIVITE,
  SOURCES_CANDIDAT,
  SOURCES_CONTACT,
  STATUTS_BESOIN,
  STATUTS_CANDIDAT,
  STATUTS_COMPTE,
  STATUTS_CONTACT_PROPOSES,
  STATUTS_MISSION,
  STATUTS_TACHE,
  TYPES_ACTIVITE,
  TYPES_COMPTE,
  TYPES_CONTRAT,
  VUES_ARCHIVES,
  valeursAutorisees,
} from "@/lib/referentiels";
import { PAR_PAGE_DEFAUT, PAR_PAGE_MAX } from "@/lib/services/liste";
import { dateObligatoire, listeIdentifiants, parmiValeurs } from "@/lib/validations";

// -----------------------------------------------------------------------------
//  Briques communes
// -----------------------------------------------------------------------------

/** Filtre texte : absent ou vide vaut « pas de filtre », donc `null`. */
const texte = z
  .string()
  .trim()
  .transform((valeur) => (valeur === "" ? null : valeur))
  .nullish()
  .transform((valeur) => valeur ?? null);

/**
 * Filtre facultatif sur une liste de valeurs. Le message en français vient de
 * `parmiReferentiel` (`validations.ts`) : une seule formulation pour ce que
 * l'on écrit et pour ce que l'on filtre.
 */
function parmi<T extends string>(valeurs: [T, ...T[]]) {
  return parmiValeurs(valeurs)
    .nullish()
    .transform((valeur) => valeur ?? null);
}

/** Drapeau : `?optOut=1` ou `?optOut=true` l'active, son absence ne l'active pas. */
const drapeau = z
  .union([z.boolean(), z.enum(["1", "0", "true", "false"])], {
    error: () => "Valeur attendue : 1, 0, true ou false.",
  })
  .nullish()
  .transform((valeur) => valeur === true || valeur === "1" || valeur === "true");

/** Nombre entier facultatif, reçu comme texte dans une chaîne de requête. */
const entier = z.coerce
  .number({ error: () => "Nombre entier attendu." })
  .int("Nombre entier attendu.")
  .nullish()
  .transform((valeur) => valeur ?? null);

/** Date facultative, au format ISO (`2026-10-21` ou `2026-10-21T09:00`). */
const date = z
  .union([z.date(), z.string().trim()])
  .nullish()
  .transform((valeur, contexte) => {
    if (valeur === null || valeur === undefined || valeur === "") return null;
    const lue = valeur instanceof Date ? valeur : new Date(valeur);
    if (Number.isNaN(lue.getTime())) {
      contexte.addIssue({ code: "custom", message: "Date invalide." });
      return null;
    }
    return lue;
  });

/**
 * Pagination, commune à toutes les listes. Le plafond est rappelé dans le
 * message : un appelant qui demande 1 000 lignes doit comprendre pourquoi il
 * en reçoit 200, plutôt que de croire sa requête mal passée.
 */
const pagination = {
  page: entier,
  parPage: z.coerce
    .number({ error: () => "Nombre entier attendu." })
    .int("Nombre entier attendu.")
    .max(PAR_PAGE_MAX, `Au plus ${PAR_PAGE_MAX} lignes par page.`)
    .nullish()
    .transform((valeur) => valeur ?? null),
};

/** Vue d'archivage : l'absence de filtre vaut « fiches actives ». */
const vue = z
  .enum(["actifs", ...valeursAutorisees(VUES_ARCHIVES)], {
    error: () => "Vue attendue : actifs, archives ou tous.",
  })
  .nullish()
  .transform((valeur) => valeur ?? "actifs");

/** Portée d'entité : une entité, ou le groupe. */
const portee = z
  .enum([...valeursAutorisees(ENTITES), PORTEE_GROUPE], {
    error: () => `Portée attendue : ${[...valeursAutorisees(ENTITES), PORTEE_GROUPE].join(", ")}.`,
  })
  .nullish()
  .transform((valeur) => valeur ?? null);

// -----------------------------------------------------------------------------
//  Un schéma par liste
// -----------------------------------------------------------------------------

export const schemaFiltresComptes = z.object({
  vue,
  recherche: texte,
  statut: parmi(valeursAutorisees(STATUTS_COMPTE)),
  typeCompte: parmi(valeursAutorisees(TYPES_COMPTE)),
  ...pagination,
});

export const schemaFiltresContacts = z.object({
  vue,
  recherche: texte,
  statut: parmi(valeursAutorisees(STATUTS_CONTACT_PROPOSES)),
  seniorite: parmi(valeursAutorisees(SENIORITES)),
  source: parmi(valeursAutorisees(SOURCES_CONTACT)),
  compteId: texte,
  optOutSeulement: drapeau,
  ...pagination,
});

export const schemaFiltresBesoins = z.object({
  portee,
  vue,
  recherche: texte,
  statut: parmi(valeursAutorisees(STATUTS_BESOIN)),
  priorite: parmi(valeursAutorisees(PRIORITES)),
  seniorite: parmi(valeursAutorisees(SENIORITES)),
  proprietaireId: texte,
});

export const schemaFiltresCandidats = z.object({
  vue,
  recherche: texte,
  etape: parmi(valeursAutorisees(ETAPES_RECRUTEMENT)),
  statut: parmi(valeursAutorisees(STATUTS_CANDIDAT)),
  seniorite: parmi(valeursAutorisees(SENIORITES)),
  typeContrat: parmi(valeursAutorisees(TYPES_CONTRAT)),
  // 09/12/2026 : les sources vivent en base ; un code inconnu ne trouve rien.
  source: texte,
  sourceParId: texte,
  // 22/12/2026 : la mobilité déclarée (`MOBILITES`).
  mobilite: parmi(valeursAutorisees(MOBILITES)),
  disponibleSousJours: entier,
  conservation: parmi(["echue", "bientot"]),
  ...pagination,
});

export const schemaFiltresActivites = z.object({
  vue,
  type: parmi(valeursAutorisees(TYPES_ACTIVITE)),
  sens: parmi(valeursAutorisees(SENS_ACTIVITE)),
  etapeBusiness: texte,
  contactId: texte,
  compteId: texte,
  besoinId: texte,
  candidatId: texte,
  auteurId: texte,
  depuis: date,
  jusquA: date,
  ...pagination,
});

export const schemaFiltresTaches = z.object({
  portee,
  vue,
  statut: parmi(valeursAutorisees(STATUTS_TACHE)),
  priorite: parmi(valeursAutorisees(PRIORITES)),
  assigneAId: texte,
  contactId: texte,
  compteId: texte,
  besoinId: texte,
  candidatId: texte,
  echeanceAvant: date,
  ...pagination,
});

export const schemaFiltresPositionnements = z.object({
  portee,
  etape: parmi(valeursAutorisees(ETAPES_POSITIONNEMENT)),
  toutLePerimetre: drapeau,
});

export const schemaFiltresMissions = z.object({
  portee,
  vue,
  recherche: texte,
  statut: parmi(valeursAutorisees(STATUTS_MISSION)),
  proprietaireId: texte,
  agenceId: texte,
  candidatId: texte,
  activesSeulement: drapeau,
});

/** Une lecture de fiche : rien à filtrer, sinon l'affichage des archives. */
export const schemaLectureFiche = z.object({
  archives: drapeau,
});

/** Une préparation de rendez-vous : la portée, et rien d'autre. */
export const schemaPreparation = z.object({ portee });

/** Les quatre groupes de l'écran « À faire ». */
export const schemaTachesDuJour = z.object({ portee });

// -----------------------------------------------------------------------------
//  Lectures financières (lot 7)
// -----------------------------------------------------------------------------

/**
 * Les chiffres financiers d'une période.
 *
 * LA PÉRIODE EST OBLIGATOIRE, SANS DÉFAUT, pour la raison qui vaut déjà dans
 * le service (`FiltresFinanciers`) : « le chiffre d'affaires » ne veut rien
 * dire sans fenêtre, et un défaut implicite — le mois ? l'année ? — ferait
 * répondre deux montants différents à la même question.
 *
 * `compteIds` et `candidatIds` RESTREIGNENT, ils n'élargissent jamais : ils se
 * croisent avec le périmètre de l'appelant (règle 21). Ils arrivent en une
 * seule chaîne séparée par des virgules, comme dans l'explorateur, et la borne
 * de `listeIdentifiants` les empêche de fabriquer une requête démesurée.
 */
export const schemaFiltresFinanciers = z.object({
  portee,
  du: dateObligatoire("La date de début est obligatoire."),
  au: dateObligatoire("La date de fin est obligatoire."),
  agenceId: texte,
  proprietaireId: texte,
  compteIds: listeIdentifiants,
  candidatIds: listeIdentifiants,
});

/**
 * Les indicateurs d'activité (lot 10a) : une période, un découpage, et au
 * besoin des personnes — qui restreignent, jamais n'élargissent (règle 21).
 */
export const schemaFiltresIndicateurs = z.object({
  portee,
  debut: dateObligatoire("La date de début est obligatoire."),
  fin: dateObligatoire("La date de fin est obligatoire."),
  periodicite: parmiValeurs(valeursAutorisees(PERIODICITES_OBJECTIF)),
  nature: parmi(valeursAutorisees(FILTRES_NATURE)),
  agenceId: texte,
  utilisateurIds: listeIdentifiants,
});

/** Les cinq contrôles financiers : la portée, et rien d'autre. */
export const schemaAlertesFinancieres = z.object({ portee });

/**
 * Une lecture qui ne se filtre pas. Elle existe pour que le catalogue n'ait
 * pas à emprunter le schéma d'une autre opération : `schemaLectureFiche`
 * documenterait un paramètre `archives` que l'état des synchronisations et la
 * liste « à rapprocher » n'ont jamais regardé.
 */
export const schemaSansFiltre = z.object({});

export { PAR_PAGE_DEFAUT, PAR_PAGE_MAX };

/**
 * LOT 10c — les critères de la base de prospection, tels que l'adresse les
 * porte (`metier=DATA_IA&seniorite=C_LEVEL…`). Le schéma ne fait que les
 * laisser passer : c'est `lireFiltresBase` qui les lit, et qui écarte une
 * valeur inconnue — la même fonction que l'écran, pour que l'API sélectionne
 * exactement ce que l'écran aurait sélectionné.
 */
export const schemaFiltresProspection = z
  .object({ page: entier })
  .catchall(z.union([z.string(), z.array(z.string())]));
