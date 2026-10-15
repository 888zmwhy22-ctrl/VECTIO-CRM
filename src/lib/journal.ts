/**
 * =============================================================================
 *  Journal des modifications — description des champs suivis
 * =============================================================================
 *  Ce fichier dit, pour chaque objet journalisé, QUELS champs sont suivis et
 *  COMMENT afficher leurs valeurs. C'est la source unique :
 *    - la couche de services compare ces champs avant / après écriture ;
 *    - la fiche affiche « Statut : Prospect → Client » plutôt que
 *      « statut : PROSPECT → CLIENT ».
 *
 *  Un champ absent d'ici n'est pas journalisé. C'est voulu pour les dates
 *  techniques (`creeLe`, `modifieLe`) qui changent à chaque écriture sans rien
 *  dire, et pour l'archivage, qui a ses propres actions (ARCHIVAGE,
 *  RESTAURATION) plutôt que deux lignes « archiveLe » et « archiveParId ».
 *
 *  ⚠️ Ajouter un champ au schéma Prisma d'un objet journalisé = l'ajouter
 *  ici, sinon ses modifications ne laisseront aucune trace.
 *
 *  Ce fichier ne dépend pas de Next.js : il sert aux services comme aux pages.
 * =============================================================================
 */

import {
  PRIORITES,
  ROLES,
  SENIORITES,
  SENS_ACTIVITE,
  SOURCES_CONTACT,
  STATUTS_BESOIN,
  STATUTS_COMPTE,
  STATUTS_CONTACT,
  STATUTS_TACHE,
  TELETRAVAIL,
  TYPES_ACTIVITE,
  TYPES_COMPTE,
  libelle,
  type EntreeReferentiel,
  type ObjetJournalise,
} from "@/lib/referentiels";
import { formaterDate, formaterDateHeure } from "@/lib/utils";
import { ENTITES } from "@/lib/entite";

/** Fiche vers laquelle pointe un champ de rattachement. */
export type CibleLien = "compte" | "contact" | "besoin" | "utilisateur";

export type DescriptionChamp = { libelle: string } & (
  | { genre: "texte" | "nombre" | "booleen" | "date" | "dateHeure" }
  | { genre: "referentiel"; referentiel: readonly EntreeReferentiel<string>[] }
  | { genre: "lien"; vers: CibleLien }
);

const texte = (libelleChamp: string): DescriptionChamp => ({ libelle: libelleChamp, genre: "texte" });
const nombre = (libelleChamp: string): DescriptionChamp => ({ libelle: libelleChamp, genre: "nombre" });
const lien = (libelleChamp: string, vers: CibleLien): DescriptionChamp => ({
  libelle: libelleChamp,
  genre: "lien",
  vers,
});
const referentiel = (
  libelleChamp: string,
  valeurs: readonly EntreeReferentiel<string>[],
): DescriptionChamp => ({ libelle: libelleChamp, genre: "referentiel", referentiel: valeurs });

export const CHAMPS_SUIVIS: Record<ObjetJournalise, Record<string, DescriptionChamp>> = {
  COMPTE: {
    nom: texte("Nom"),
    siteWeb: texte("Site web"),
    linkedinUrl: texte("LinkedIn"),
    siren: texte("SIREN"),
    linkedinId: texte("Identifiant LinkedIn"),
    statut: referentiel("Statut", STATUTS_COMPTE),
    typeCompte: referentiel("Type", TYPES_COMPTE),
    secteur: texte("Secteur"),
    effectif: texte("Effectif"),
    chiffreAffaires: texte("Chiffre d'affaires"),
    adresse: texte("Adresse"),
    codePostal: texte("Code postal"),
    ville: texte("Ville"),
    pays: texte("Pays"),
    compteParentId: lien("Maison-mère", "compte"),
    proprietaireId: lien("Propriétaire", "utilisateur"),
    notes: texte("Notes"),
  },
  CONTACT: {
    prenom: texte("Prénom"),
    nom: texte("Nom"),
    email: texte("Email"),
    emailPerso: texte("Email personnel"),
    telephone: texte("Téléphone"),
    mobile: texte("Mobile"),
    linkedinUrl: texte("LinkedIn"),
    intitulePoste: texte("Poste"),
    departement: texte("Département"),
    seniorite: referentiel("Séniorité", SENIORITES),
    localisation: texte("Localisation"),
    compteId: lien("Entreprise", "compte"),
    managerId: lien("Manager", "contact"),
    statut: referentiel("Statut", STATUTS_CONTACT),
    scoreIcp: nombre("Score ICP"),
    proprietaireId: lien("Propriétaire", "utilisateur"),
    notes: texte("Notes"),
    source: referentiel("Source", SOURCES_CONTACT),
    dateCollecte: { libelle: "Date de collecte", genre: "dateHeure" },
    optOut: { libelle: "Opposition au démarchage", genre: "booleen" },
    optOutLe: { libelle: "Date d'opposition", genre: "dateHeure" },
  },
  BESOIN: {
    titre: texte("Titre"),
    description: texte("Description"),
    compteId: lien("Entreprise", "compte"),
    contactId: lien("Demandeur", "contact"),
    seniorite: referentiel("Séniorité", SENIORITES),
    competences: texte("Compétences"),
    tjmMin: nombre("TJM minimum"),
    tjmMax: nombre("TJM maximum"),
    nbPostes: nombre("Nombre de postes"),
    dateDebut: { libelle: "Date de début", genre: "date" },
    dureeMois: nombre("Durée (mois)"),
    lieu: texte("Lieu"),
    teletravail: referentiel("Télétravail", TELETRAVAIL),
    entite: referentiel("Entité porteuse", ENTITES),
    statut: referentiel("Statut", STATUTS_BESOIN),
    priorite: referentiel("Priorité", PRIORITES),
    motifPerte: texte("Motif de perte"),
    proprietaireId: lien("Propriétaire", "utilisateur"),
    notes: texte("Notes"),
  },
  ACTIVITE: {
    type: referentiel("Type", TYPES_ACTIVITE),
    sens: referentiel("Sens", SENS_ACTIVITE),
    sujet: texte("Sujet"),
    compteRendu: texte("Compte rendu"),
    dateActivite: { libelle: "Date de l'échange", genre: "dateHeure" },
    contactId: lien("Contact", "contact"),
    compteId: lien("Entreprise", "compte"),
    besoinId: lien("Besoin", "besoin"),
    auteurId: lien("Auteur", "utilisateur"),
  },
  TACHE: {
    titre: texte("Titre"),
    description: texte("Description"),
    echeanceLe: { libelle: "Échéance", genre: "dateHeure" },
    statut: referentiel("Statut", STATUTS_TACHE),
    priorite: referentiel("Priorité", PRIORITES),
    termineeLe: { libelle: "Réalisée le", genre: "dateHeure" },
    contactId: lien("Contact", "contact"),
    compteId: lien("Entreprise", "compte"),
    besoinId: lien("Besoin", "besoin"),
    assigneAId: lien("Assignée à", "utilisateur"),
  },
  UTILISATEUR: {
    email: texte("Adresse e-mail"),
    prenom: texte("Prénom"),
    nom: texte("Nom"),
    // Le champ le plus sensible du CRM : il décide de ce que la personne peut
    // faire. Un changement de rôle doit être attribuable.
    role: referentiel("Rôle", ROLES),
    actif: { libelle: "Compte actif", genre: "booleen" },
    entraOid: texte("Compte Microsoft"),
  },
};

// -----------------------------------------------------------------------------
//  Sérialisation : une valeur de fiche → le texte stocké au journal
// -----------------------------------------------------------------------------

/**
 * Au-delà de cette longueur, la valeur stockée est tronquée. Un compte rendu
 * de trois pages recopié à chaque correction transformerait le journal en
 * dépôt de texte ; le début suffit à reconnaître la version.
 */
export const LONGUEUR_MAX_VALEUR = 500;

/** Forme comparable et stockable d'une valeur : texte, ou `null` si vide. */
export function serialiserValeur(valeur: unknown): string | null {
  if (valeur === null || valeur === undefined || valeur === "") return null;
  if (valeur instanceof Date) return valeur.toISOString();
  if (typeof valeur === "string") return valeur;
  return String(valeur);
}

export function tronquer(valeur: string | null): string | null {
  if (valeur === null || valeur.length <= LONGUEUR_MAX_VALEUR) return valeur;
  return `${valeur.slice(0, LONGUEUR_MAX_VALEUR)}…`;
}

// -----------------------------------------------------------------------------
//  Affichage : le texte stocké → ce que lit l'utilisateur
// -----------------------------------------------------------------------------

/**
 * Description d'un champ, y compris d'un champ qui n'est plus suivi (renommé
 * ou retiré du schéma) : l'historique doit rester lisible, même ancien.
 */
export function decrireChamp(objet: string, champ: string): DescriptionChamp {
  return CHAMPS_SUIVIS[objet as ObjetJournalise]?.[champ] ?? texte(champ);
}

/**
 * Valeur lisible. `noms` traduit les identifiants de fiches liées (entreprise,
 * manager…) en noms ; un identifiant inconnu est affiché tel quel plutôt que
 * masqué.
 */
export function formaterValeurJournal(
  description: DescriptionChamp,
  valeur: string | null,
  noms: ReadonlyMap<string, string>,
): string {
  if (valeur === null) return "vide";

  switch (description.genre) {
    case "booleen":
      return valeur === "true" ? "Oui" : "Non";
    case "date":
      return formaterDate(valeur);
    case "dateHeure":
      return formaterDateHeure(valeur);
    case "referentiel":
      return libelle(description.referentiel, valeur);
    case "lien":
      return noms.get(valeur) ?? valeur;
    default:
      return valeur;
  }
}
