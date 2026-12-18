/**
 * =============================================================================
 *  Catalogue des opérations
 * =============================================================================
 *  Ce que le CRM expose à l'extérieur, déclaré UNE SEULE FOIS.
 *
 *  POURQUOI UN CATALOGUE PLUTÔT QUE DES ROUTES ÉCRITES À LA MAIN
 *  ------------------------------------------------------------
 *  Trois consommateurs doivent exposer exactement les mêmes opérations :
 *  l'API HTTP, le serveur MCP, et le document OpenAPI qui les décrit. Trois
 *  listes écrites séparément divergeraient au premier ajout — on créerait un
 *  outil MCP sans route, ou une route absente de la documentation, et
 *  personne ne le verrait avant qu'un appel échoue. Il n'y a donc qu'une
 *  liste, et les trois la parcourent.
 *
 *  CE QUE CE FICHIER NE FAIT PAS
 *  -----------------------------
 *  Il ne vérifie aucun droit, ne valide aucune écriture, n'applique aucun
 *  périmètre. Tout cela vit dans les services (règles 7, 15 et 17), et c'est
 *  précisément ce qui rend ce catalogue sûr : il ne peut pas oublier une
 *  règle qu'il n'a pas le droit d'appliquer. Chaque entrée n'est qu'un
 *  aiguillage vers une fonction de service.
 *
 *  DEUX GARDE-FOUS, VÉRIFIÉS PAR `tests/services/api.test.ts`
 *  ---------------------------------------------------------
 *    1. Seules les fonctions de service qui REÇOIVENT UN CONTEXTE peuvent
 *       entrer ici. Celles qui n'en prennent pas ne vérifient aucun droit —
 *       `listerConsultants`,
 *       `lireTableauRecrutement` — et les exposer brutes ouvrirait tout le
 *       CRM à qui a un jeton. Au lot 7 s'y ajoute `appliquerRapprochements`,
 *       mécanique interne de la synchronisation.
 *    2. Aucune opération de suppression. Les données métier s'archivent
 *       (règle 8) ; une API qui proposerait DELETE inviterait à contourner
 *       cette règle.
 *
 *  LECTURES ET ÉCRITURES NE SONT PAS TRAITÉES PAREIL
 *  -------------------------------------------------
 *  Pour une ÉCRITURE, le corps de la requête est transmis BRUT au service :
 *  c'est lui qui le valide avec son propre schéma Zod (règle 3), et le
 *  revalider ici casserait les champs que ses `transform` normalisent.
 *  Pour une LECTURE, les filtres arrivent en texte dans la chaîne de requête
 *  et aucun service ne les valide : ils sont donc convertis ici, par les
 *  schémas de `src/lib/filtres.ts`.
 * =============================================================================
 */

import type { z } from "zod";
import {
  schemaAlertesFinancieres,
  schemaFiltresActivites,
  schemaFiltresBesoins,
  schemaFiltresCandidats,
  schemaFiltresComptes,
  schemaFiltresContacts,
  schemaFiltresFinanciers,
  schemaFiltresMissions,
  schemaFiltresPositionnements,
  schemaFiltresTaches,
  schemaLectureFiche,
  schemaPreparation,
  schemaSansFiltre,
  schemaTachesDuJour,
  schemaFiltresIndicateurs,
  schemaFiltresProspection,
} from "@/lib/filtres";
import { lireFiltresBase } from "@/lib/filtres-prospection";
import {
  schemaActivite,
  schemaBasculeTache,
  schemaDecisionAccord,
  schemaDemarrage,
  schemaBesoin,
  schemaBesoinACreer,
  schemaCandidat,
  schemaClientHistorique,
  schemaMarchesPublics,
  schemaInfluenceContact,
  schemaExperience,
  schemaAccordReference,
  schemaReconductionObjectifs,
  schemaReconductionMois,
  schemaPentecote,
  schemaIssueRendezVous,
  schemaCorrectionActivite,
  schemaObjectif,
  schemaParametresPilotage,
  schemaPeriodeObjectifs,
  schemaLectureVariable,
  schemaTableauDeBord,
  schemaDesignationPoint,
  schemaTextesPoint,
  schemaCommentairePoint,
  schemaReouverturePoint,
  schemaNonConcerne,
  schemaPointDe,
  schemaChallenge,
  schemaModificationChallenge,
  schemaVisibiliteChallenge,
  schemaBrancheChallenge,
  schemaTableauBesoins,
  schemaCaseTableauDeBord,
  schemaAccueilClient,
  schemaSeuilsPersonnels,
  schemaTauxOccupation,
  schemaCompte,
  schemaCompteACreer,
  schemaContact,
  schemaContactACreer,
  schemaDetailIndicateur,
  schemaEtapePositionnement,
  schemaExploration,
  schemaModificationPositionnement,
  schemaPassageEtape,
  schemaPositionnement,
  schemaRapprochement,
  schemaStatutBesoin,
  schemaStatutCandidat,
  schemaStatutContact,
  schemaSynchroFinance,
  schemaCorrectionTache,
  schemaTache,
  schemaTacheACreer,
  schemaResultatAppel,
  schemaFiltreProspection,
} from "@/lib/validations";
import { reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { tracerLectureApi, type NatureLectureSensible } from "@/lib/services/journal";
import type { ObjetProtege } from "@/lib/services/droits";
import * as activites from "@/lib/services/activites";
import * as variables from "@/lib/services/variables";
import * as appels from "@/lib/services/appels";
import * as filtresProspection from "@/lib/services/filtres-prospection";
import * as prospection from "@/lib/services/prospection";
import * as recherche from "@/lib/services/recherche";
import * as alertes from "@/lib/services/alertes";
import * as besoins from "@/lib/services/besoins";
import * as candidats from "@/lib/services/candidats";
import * as comptes from "@/lib/services/comptes";
import * as consultants from "@/lib/services/consultants";
import * as contacts from "@/lib/services/contacts";
import * as experiences from "@/lib/services/experiences";
import * as intelligence from "@/lib/services/intelligence-compte";
import * as explorateur from "@/lib/services/explorateur";
import * as indicateurs from "@/lib/services/indicateurs";
import * as objectifs from "@/lib/services/objectifs";
import * as maJournee from "@/lib/services/ma-journee";
import * as tableauDeBord from "@/lib/services/tableau-de-bord";
import * as pointsHebdo from "@/lib/services/points-hebdo";
import * as challenges from "@/lib/services/challenges";
import * as tableauBesoins from "@/lib/services/tableau-besoins";
import * as reglages from "@/lib/services/reglages-pilotage";
import * as calendrierService from "@/lib/services/calendrier";
import * as synchro from "@/lib/services/finance-synchro";
import * as missions from "@/lib/services/missions";
import * as demarrage from "@/lib/services/demarrage";
import * as pilotage from "@/lib/services/pilotage";
import * as positionnements from "@/lib/services/positionnements";
import * as preparation from "@/lib/services/preparation";
import * as rapprochements from "@/lib/services/rapprochements";
import * as recrutement from "@/lib/services/recrutement";
import * as taches from "@/lib/services/taches";

export type MethodeHttp = "GET" | "POST" | "PATCH";

/** Ce que l'aiguilleur remet à une opération. */
export type AppelOperation = {
  /**
   * Identifiant lu dans le chemin, chaîne vide pour les opérations qui n'en
   * portent pas (`POST /comptes`, `GET /contacts`).
   */
  id: string;
  /** Filtres convertis (lecture) ou corps brut de la requête (écriture). */
  entree: unknown;
};

export type Operation = {
  /** Nom de l'outil MCP correspondant, en minuscules et sans accent. */
  nom: string;
  methode: MethodeHttp;
  /** Chemin sous `/api/v1`, avec `{id}` là où un identifiant est attendu. */
  chemin: string;
  /** Une phrase : titre dans l'OpenAPI, description de l'outil MCP. */
  resume: string;
  /** Objet concerné — pour la documentation ; le droit reste au service. */
  objet: ObjetProtege;
  ecrit: boolean;
  /**
   * LECTURE SENSIBLE (audit du 16/11/2026, I5) : l'opération rend de
   * l'argent du groupe (CA, marge, coûts, TJM de mission) ou la paie d'une
   * personne (salaire, prétentions, variable). Chaque appel réussi laisse
   * alors une ligne au journal (`executerOperation`). À poser sur toute
   * nouvelle lecture qui rend ce genre de données.
   */
  trace?: NatureLectureSensible;
  /** Corps attendu (écriture) ou filtres acceptés (lecture). */
  entree: z.ZodType;
  appeler: (appel: AppelOperation, contexte: Contexte) => Promise<ResultatService<unknown>>;
};

/**
 * `{ archives }` tel que les lectures de fiche l'attendent. Le schéma a déjà
 * converti « 1 » en `true` ; ce lecteur ne fait que nommer la forme, pour
 * qu'aucune conversion aveugle ne traverse ce fichier.
 */
function lectureFiche(entree: unknown): { archives: boolean } {
  return { archives: (entree as z.infer<typeof schemaLectureFiche>).archives };
}

/**
 * Enveloppe une lecture qui renvoie ses données brutes.
 *
 * Les lectures de LISTE des services ne renvoient pas de `ResultatService` :
 * elles rendent les lignes, et lèvent en cas de panne. L'aiguilleur, lui, ne
 * veut qu'une seule forme à traduire en HTTP.
 */
async function donnees<T>(lecture: Promise<T>): Promise<ResultatService<T>> {
  return reussite(await lecture);
}

/**
 * Les opérations attendent une portée explicite ; une requête qui n'en donne
 * pas parle de l'entité de celui qui appelle, comme un écran sans sélecteur.
 */
function porteeDe(filtres: { portee?: string | null }, contexte: Contexte) {
  return (filtres.portee ?? contexte.entite) as Parameters<
    typeof besoins.listerBesoins
  >[0]["portee"];
}

/**
 * LA SEULE FAÇON D'APPELER UNE OPÉRATION, pour la route HTTP comme pour le
 * serveur MCP : l'appel, puis — s'il a réussi et que l'opération est marquée
 * sensible — la trace (I5). Écrite une fois, elle ne peut pas exister pour
 * une porte et manquer à l'autre.
 *
 * La trace est ATTENDUE : si elle échoue, l'appel échoue. Des chiffres qui
 * sortent sans ligne au journal sont exactement ce qu'on veut empêcher.
 */
export async function executerOperation(
  operation: Operation,
  appel: AppelOperation,
  contexte: Contexte,
): Promise<ResultatService<unknown>> {
  const resultat = await operation.appeler(appel, contexte);
  if (resultat.succes && operation.trace) {
    await tracerLectureApi(
      operation.nom,
      operation.trace,
      appel.id ? { id: appel.id, ...(appel.entree as object) } : appel.entree,
      contexte,
    );
  }
  return resultat;
}

export const OPERATIONS: readonly Operation[] = [
  // ---------------------------------------------------------------------------
  //  Comptes (entreprises)
  // ---------------------------------------------------------------------------
  {
    nom: "chercher_comptes",
    methode: "GET",
    chemin: "/comptes",
    resume: "Cherche des entreprises par nom, secteur, ville ou SIREN.",
    objet: "COMPTE",
    ecrit: false,
    entree: schemaFiltresComptes,
    appeler: ({ entree }, contexte) =>
      donnees(comptes.listerComptes(entree as z.infer<typeof schemaFiltresComptes>, contexte)),
  },
  {
    nom: "lire_compte",
    methode: "GET",
    chemin: "/comptes/{id}",
    resume: "Lit la fiche d'une entreprise : contacts, besoins, échanges, tâches.",
    objet: "COMPTE",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id, entree }, contexte) =>
      comptes.lireFicheCompte(id, lectureFiche(entree), contexte),
  },
  {
    nom: "preparer_rendez_vous",
    methode: "GET",
    chemin: "/comptes/{id}/preparation",
    resume:
      "Assemble tout ce qu'il faut savoir avant un rendez-vous chez un client : interlocuteurs, besoins, candidats présentés, consultants en poste, derniers échanges et points d'attention.",
    objet: "COMPTE",
    ecrit: false,
    entree: schemaPreparation,
    appeler: ({ id, entree }, contexte) =>
      preparation.preparerRendezVous(
        { compteId: id, portee: (entree as z.infer<typeof schemaPreparation>).portee },
        contexte,
      ),
  },
  {
    nom: "creer_compte",
    methode: "POST",
    chemin: "/comptes",
    resume: "Crée une entreprise.",
    objet: "COMPTE",
    ecrit: true,
    entree: schemaCompteACreer,
    appeler: ({ entree }, contexte) => comptes.creerCompte(entree, contexte),
  },
  {
    nom: "mettre_a_jour_compte",
    methode: "PATCH",
    chemin: "/comptes/{id}",
    resume: "Remplace la fiche d'une entreprise.",
    objet: "COMPTE",
    ecrit: true,
    entree: schemaCompte,
    appeler: ({ id, entree }, contexte) => comptes.modifierCompte(id, entree, contexte),
  },
  {
    nom: "declarer_client_historique",
    methode: "POST",
    chemin: "/comptes/{id}/client-historique",
    resume:
      "Coche ou décoche « Déjà client avant le CRM » : le compte compte alors comme client pour l'étiquette des rendez-vous. Permission dédiée.",
    objet: "COMPTE",
    ecrit: true,
    entree: schemaClientHistorique,
    appeler: ({ id, entree }, contexte) => comptes.declarerClientHistorique(id, entree, contexte),
  },
  {
    nom: "changer_marches_publics",
    methode: "POST",
    chemin: "/comptes/{id}/marches-publics",
    resume:
      "Coche ou décoche « Secteur public ou marchés publics » et son exception : un compte public sort du classement des comptes à travailler, sauf exception. Chaque case absente reste telle quelle.",
    objet: "COMPTE",
    ecrit: true,
    entree: schemaMarchesPublics,
    appeler: ({ id, entree }, contexte) => comptes.changerMarchesPublics(id, entree, contexte),
  },
  {
    nom: "archiver_compte",
    methode: "POST",
    chemin: "/comptes/{id}/archiver",
    resume: "Archive une entreprise. Rien n'est effacé, la fiche est restaurable.",
    objet: "COMPTE",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => comptes.archiverCompte(id, contexte),
  },
  {
    nom: "restaurer_compte",
    methode: "POST",
    chemin: "/comptes/{id}/restaurer",
    resume: "Remet une entreprise archivée dans les vues courantes.",
    objet: "COMPTE",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => comptes.restaurerCompte(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Contacts (personnes)
  // ---------------------------------------------------------------------------
  {
    nom: "chercher_contacts",
    methode: "GET",
    chemin: "/contacts",
    resume: "Cherche des contacts par nom, email, poste ou entreprise.",
    objet: "CONTACT",
    ecrit: false,
    entree: schemaFiltresContacts,
    appeler: ({ entree }, contexte) =>
      donnees(contacts.listerContacts(entree as z.infer<typeof schemaFiltresContacts>, contexte)),
  },
  {
    nom: "lire_contact",
    methode: "GET",
    chemin: "/contacts/{id}",
    resume: "Lit la fiche d'un contact : entreprise, hiérarchie, échanges, tâches.",
    objet: "CONTACT",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id, entree }, contexte) =>
      contacts.lireFicheContact(id, lectureFiche(entree), contexte),
  },
  {
    nom: "creer_contact",
    methode: "POST",
    chemin: "/contacts",
    resume: "Crée un contact. La source et la date de collecte sont obligatoires (RGPD).",
    objet: "CONTACT",
    ecrit: true,
    entree: schemaContactACreer,
    appeler: ({ entree }, contexte) => contacts.creerContact(entree, contexte),
  },
  {
    nom: "mettre_a_jour_contact",
    methode: "PATCH",
    chemin: "/contacts/{id}",
    resume: "Remplace la fiche d'un contact.",
    objet: "CONTACT",
    ecrit: true,
    entree: schemaContact,
    appeler: ({ id, entree }, contexte) =>
      donnees(contacts.modifierContact(id, entree, contexte)),
  },
  {
    nom: "changer_statut_contact",
    methode: "POST",
    chemin: "/contacts/{id}/statut",
    resume: "Fait avancer un contact dans son statut de prospection.",
    objet: "CONTACT",
    ecrit: true,
    entree: schemaStatutContact,
    appeler: ({ id, entree }, contexte) =>
      contacts.changerStatutContact(id, entree, contexte),
  },
  {
    nom: "changer_influence_contact",
    methode: "POST",
    chemin: "/contacts/{id}/influence",
    resume:
      "Change la place d'un contact dans la chaîne d'influence de son compte : rôle, famille de direction, confiance déclarée. Chaque champ absent reste tel quel.",
    objet: "CONTACT",
    ecrit: true,
    entree: schemaInfluenceContact,
    appeler: ({ id, entree }, contexte) => contacts.changerInfluenceContact(id, entree, contexte),
  },
  {
    nom: "archiver_contact",
    methode: "POST",
    chemin: "/contacts/{id}/archiver",
    resume: "Archive un contact.",
    objet: "CONTACT",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => contacts.archiverContact(id, contexte),
  },
  {
    nom: "restaurer_contact",
    methode: "POST",
    chemin: "/contacts/{id}/restaurer",
    resume: "Remet un contact archivé dans les vues courantes.",
    objet: "CONTACT",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => contacts.restaurerContact(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Besoins — objet CLOISONNÉ : le service n'en montre que le périmètre
  // ---------------------------------------------------------------------------
  {
    nom: "chercher_besoins",
    methode: "GET",
    chemin: "/besoins",
    resume: "Cherche des besoins clients dans votre périmètre.",
    objet: "BESOIN",
    ecrit: false,
    entree: schemaFiltresBesoins,
    appeler: ({ entree }, contexte) => {
      const filtres = entree as z.infer<typeof schemaFiltresBesoins>;
      return donnees(
        besoins.listerBesoins({ ...filtres, portee: porteeDe(filtres, contexte) }, contexte),
      );
    },
  },
  {
    nom: "lire_besoin",
    methode: "GET",
    chemin: "/besoins/{id}",
    resume: "Lit la fiche d'un besoin : positionnements, échanges, tâches.",
    objet: "BESOIN",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id, entree }, contexte) =>
      besoins.lireFicheBesoin(id, lectureFiche(entree), contexte),
  },
  {
    nom: "creer_besoin",
    methode: "POST",
    chemin: "/besoins",
    resume: "Crée un besoin chez une entreprise. Trois champs suffisent.",
    objet: "BESOIN",
    ecrit: true,
    entree: schemaBesoinACreer,
    appeler: ({ entree }, contexte) => besoins.creerBesoin(entree, contexte),
  },
  {
    nom: "mettre_a_jour_besoin",
    methode: "PATCH",
    chemin: "/besoins/{id}",
    resume: "Remplace la fiche d'un besoin.",
    objet: "BESOIN",
    ecrit: true,
    entree: schemaBesoin,
    appeler: ({ id, entree }, contexte) => besoins.modifierBesoin(id, entree, contexte),
  },
  {
    nom: "changer_statut_besoin",
    methode: "POST",
    chemin: "/besoins/{id}/statut",
    resume:
      "Perd ou abandonne un besoin, avec son motif (statut PERDU ou ANNULE), ou le rouvre (OUVERT). Les autres statuts — Shooté, RT, R+, D+ — se calculent d'après les positionnements et les missions.",
    objet: "BESOIN",
    ecrit: true,
    entree: schemaStatutBesoin,
    appeler: ({ id, entree }, contexte) =>
      besoins.changerStatutBesoin(id, entree, contexte),
  },
  {
    nom: "archiver_besoin",
    methode: "POST",
    chemin: "/besoins/{id}/archiver",
    resume: "Archive un besoin.",
    objet: "BESOIN",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => besoins.archiverBesoin(id, contexte),
  },
  {
    nom: "restaurer_besoin",
    methode: "POST",
    chemin: "/besoins/{id}/restaurer",
    resume: "Remet un besoin archivé dans les vues courantes.",
    objet: "BESOIN",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => besoins.restaurerBesoin(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Candidats
  // ---------------------------------------------------------------------------
  {
    nom: "chercher_candidats",
    methode: "GET",
    chemin: "/candidats",
    resume: "Cherche des candidats par nom, compétences, étape ou disponibilité.",
    objet: "CANDIDAT",
    ecrit: false,
    entree: schemaFiltresCandidats,
    appeler: ({ entree }, contexte) =>
      donnees(candidats.listerCandidats(entree as z.infer<typeof schemaFiltresCandidats>, contexte)),
  },
  {
    nom: "lire_candidat",
    methode: "GET",
    trace: "SALARIALE",
    chemin: "/candidats/{id}",
    resume: "Lit la fiche d'un candidat : parcours, entretiens, documents.",
    objet: "CANDIDAT",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id, entree }, contexte) =>
      candidats.lireFicheCandidat(id, lectureFiche(entree), contexte),
  },
  {
    nom: "creer_candidat",
    methode: "POST",
    chemin: "/candidats",
    resume: "Crée un candidat. Le dédoublonnage signale s'il est déjà connu.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaCandidat,
    appeler: ({ entree }, contexte) => candidats.creerCandidat(entree, contexte),
  },
  {
    nom: "mettre_a_jour_candidat",
    methode: "PATCH",
    chemin: "/candidats/{id}",
    resume: "Remplace la fiche d'un candidat.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaCandidat,
    appeler: ({ id, entree }, contexte) =>
      candidats.modifierCandidat(id, entree, contexte),
  },
  {
    nom: "changer_statut_candidat",
    methode: "POST",
    chemin: "/candidats/{id}/statut",
    resume: "Change le statut d'un candidat (en process, en veille, écarté…).",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaStatutCandidat,
    appeler: ({ id, entree }, contexte) =>
      candidats.changerStatutCandidat(id, entree, contexte),
  },
  {
    nom: "changer_etape_candidat",
    methode: "POST",
    chemin: "/candidats/{id}/etape",
    resume: "Fait passer un candidat à l'étape suivante, si ses conditions sont réunies.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaPassageEtape,
    appeler: ({ id, entree }, contexte) =>
      recrutement.changerEtapeCandidat(id, entree, contexte),
  },
  {
    nom: "archiver_candidat",
    methode: "POST",
    chemin: "/candidats/{id}/archiver",
    resume: "Archive un candidat.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => candidats.archiverCandidat(id, contexte),
  },
  {
    nom: "restaurer_candidat",
    methode: "POST",
    chemin: "/candidats/{id}/restaurer",
    resume: "Remet un candidat archivé dans les vues courantes.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => candidats.restaurerCandidat(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Lot « Intelligence de compte » : le parcours passé d'un candidat
  // ---------------------------------------------------------------------------
  {
    nom: "lister_experiences_candidat",
    methode: "GET",
    chemin: "/candidats/{id}/experiences",
    resume:
      "Le parcours passé d'un candidat : entreprises, entités, directions, périodes, interlocuteurs cités, accord pour une référence, et les comptes proposés au rattachement.",
    objet: "CANDIDAT",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => experiences.listerExperiences(id, contexte),
  },
  {
    nom: "ajouter_experience_candidat",
    methode: "POST",
    chemin: "/candidats/{id}/experiences",
    resume:
      "Ajoute une expérience au parcours d'un candidat. L'entreprise se rattache d'office au compte de même nom ; aucun compte n'est jamais créé.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaExperience,
    appeler: ({ id, entree }, contexte) => experiences.creerExperience(id, entree, contexte),
  },
  {
    nom: "changer_accord_reference",
    methode: "POST",
    chemin: "/experiences/{id}/accord",
    resume: "Note l'accord du candidat pour qu'on contacte l'interlocuteur cité en référence (oui, non, à demander), daté.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaAccordReference,
    appeler: ({ id, entree }, contexte) => experiences.changerAccordReference(id, entree, contexte),
  },
  {
    nom: "archiver_experience",
    methode: "POST",
    chemin: "/experiences/{id}/archiver",
    resume: "Archive une expérience de candidat saisie par erreur. Rien n'est effacé.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => experiences.archiverExperience(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Activités (échanges passés)
  // ---------------------------------------------------------------------------
  {
    nom: "chercher_activites",
    methode: "GET",
    chemin: "/activites",
    resume: "Cherche des échanges consignés, par rattachement, type ou période.",
    objet: "ACTIVITE",
    ecrit: false,
    entree: schemaFiltresActivites,
    appeler: ({ entree }, contexte) =>
      donnees(activites.listerActivites(entree as z.infer<typeof schemaFiltresActivites>, contexte)),
  },
  {
    nom: "creer_activite",
    methode: "POST",
    chemin: "/activites",
    resume:
      "Consigne un échange. Un rendez-vous exige un compte rendu et une prochaine action datée.",
    objet: "ACTIVITE",
    ecrit: true,
    entree: schemaActivite,
    appeler: ({ entree }, contexte) => activites.creerActivite(entree, contexte),
  },
  // ---------------------------------------------------------------------------
  //  Lot 10c — base de prospection, mode appel, recherche
  // ---------------------------------------------------------------------------
  {
    nom: "lire_base_prospection",
    methode: "GET",
    chemin: "/prospection",
    resume:
      "La base de prospection : les prospects qui répondent aux critères (métier, secteur, compte, localisation, séniorité, statut, clients d'abord, liste, porteur), regroupés par compte dans l'ordre d'appel. « portee=BASE » ajoute, en nombre seulement, les comptes de ses sociétés suivis par un collègue.",
    objet: "CONTACT",
    ecrit: false,
    entree: schemaFiltresProspection,
    appeler: ({ entree }, contexte) => {
      const { page, ...criteres } = entree as { page?: number | null } & Record<string, string | string[]>;
      return prospection.lireBaseProspection(lireFiltresBase(criteres), { page: page ?? 1 }, contexte);
    },
  },
  {
    nom: "enregistrer_resultat_appel",
    methode: "POST",
    chemin: "/appels",
    resume:
      "Consigne un appel et ce qu'il a donné, en une transaction : Répondeur / Ne répond pas (NRP), Pas intéressé, Rappeler le… (une relance datée), RDV pris (un P+ à venir, avec lieu ; le contact reste « Contacté », et passe « Rencontré » une fois le RDV effectué). « Besoin détecté » n'est plus accepté : un besoin se crée par POST /besoins.",
    objet: "ACTIVITE",
    ecrit: true,
    entree: schemaResultatAppel,
    appeler: ({ entree }, contexte) => appels.enregistrerResultatAppel(entree, contexte),
  },
  {
    nom: "lister_filtres_prospection",
    methode: "GET",
    chemin: "/prospection/filtres",
    resume: "Ses filtres enregistrés de la base de prospection, et ceux qu'on partage avec ses sociétés.",
    objet: "CONTACT",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: async (_, contexte) => reussite(await filtresProspection.listerFiltresProspection(contexte)),
  },
  {
    nom: "enregistrer_filtre_prospection",
    methode: "POST",
    chemin: "/prospection/filtres",
    resume: "Enregistre un filtre de la base de prospection, pour soi ou pour ses sociétés. On partage des critères, pas des contacts.",
    objet: "CONTACT",
    ecrit: true,
    entree: schemaFiltreProspection,
    appeler: ({ entree }, contexte) => filtresProspection.enregistrerFiltreProspection(entree, contexte),
  },
  {
    nom: "rechercher",
    methode: "GET",
    chemin: "/recherche",
    resume: "La recherche universelle (⌘K) : comptes, contacts, besoins, missions et candidats, chacun dans son périmètre et selon l'habilitation.",
    objet: "COMPTE",
    ecrit: false,
    entree: recherche.schemaRecherche,
    appeler: ({ entree }, contexte) => recherche.rechercherPartout(entree, contexte),
  },
  {
    nom: "conclure_rendez_vous",
    methode: "POST",
    chemin: "/activites/{id}/issue",
    resume:
      "Donne son issue à un rendez-vous pris : REALISE (compte rendu et prochaine action datée exigés), ANNULE ou NON_HONORE.",
    objet: "ACTIVITE",
    ecrit: true,
    entree: schemaIssueRendezVous,
    appeler: ({ id, entree }, contexte) => activites.conclureRendezVous(id, entree, contexte),
  },
  {
    nom: "corriger_activite",
    methode: "PATCH",
    chemin: "/activites/{id}",
    resume:
      "Corrige un échange SAISI À LA MAIN : objet, compte rendu, date, lieu, et type, sens ou résultat d'appel sans changer ce qu'il compte dans l'entonnoir. Un champ absent garde sa valeur. Un échange remonté (Flunter, Outlook) est refusé : il se corrige dans l'outil d'origine.",
    objet: "ACTIVITE",
    ecrit: true,
    entree: schemaCorrectionActivite,
    appeler: ({ id, entree }, contexte) => activites.modifierActivite(id, entree, contexte),
  },
  {
    nom: "lister_rendez_vous_a_conclure",
    methode: "GET",
    chemin: "/activites/a-conclure",
    resume: "Mes rendez-vous encore « pris » dont le jour est passé : la relance du lendemain.",
    objet: "ACTIVITE",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: (_appel, contexte) => donnees(activites.listerRendezVousAConclure(contexte)),
  },
  {
    nom: "archiver_activite",
    methode: "POST",
    chemin: "/activites/{id}/archiver",
    resume: "Archive un échange consigné.",
    objet: "ACTIVITE",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => activites.archiverActivite(id, contexte),
  },
  {
    nom: "restaurer_activite",
    methode: "POST",
    chemin: "/activites/{id}/restaurer",
    resume: "Remet un échange archivé dans l'historique courant.",
    objet: "ACTIVITE",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => activites.restaurerActivite(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Tâches (actions à faire)
  // ---------------------------------------------------------------------------
  {
    nom: "chercher_taches",
    methode: "GET",
    chemin: "/taches",
    resume: "Cherche des tâches par statut, échéance, assigné ou rattachement.",
    objet: "TACHE",
    ecrit: false,
    entree: schemaFiltresTaches,
    appeler: ({ entree }, contexte) => {
      const filtres = entree as z.infer<typeof schemaFiltresTaches>;
      return donnees(
        taches.listerTaches({ ...filtres, portee: porteeDe(filtres, contexte) }, contexte),
      );
    },
  },
  {
    nom: "lire_taches_du_jour",
    methode: "GET",
    chemin: "/taches/du-jour",
    resume: "Les tâches groupées par urgence : en retard, aujourd'hui, à venir.",
    objet: "TACHE",
    ecrit: false,
    entree: schemaTachesDuJour,
    appeler: ({ entree }, contexte) => {
      const filtres = entree as z.infer<typeof schemaTachesDuJour>;
      return donnees(
        taches.listerTachesDuJour({ portee: porteeDe(filtres, contexte) }, contexte),
      );
    },
  },
  {
    nom: "creer_tache",
    methode: "POST",
    chemin: "/taches",
    resume: "Crée une tâche avec son échéance. Refusée sur un candidat opposé au démarchage.",
    objet: "TACHE",
    ecrit: true,
    entree: schemaTacheACreer,
    appeler: ({ entree }, contexte) => taches.creerTache(entree, contexte),
  },
  {
    nom: "mettre_a_jour_tache",
    methode: "PATCH",
    chemin: "/taches/{id}",
    resume: "Remplace une tâche.",
    objet: "TACHE",
    ecrit: true,
    entree: schemaTache,
    appeler: ({ id, entree }, contexte) =>
      donnees(taches.modifierTache(id, entree, contexte)),
  },
  {
    // CÔTE À CÔTE AVEC LE REMPLACEMENT, et ce n'est pas un doublon. `PATCH
    // /taches/{id}` remplace la fiche entière : c'est le bon contrat pour qui
    // envoie tout ce qu'il connaît, et un piège pour qui ne connaît que ce
    // qu'il veut changer — un assistant qui corrigerait un titre sans
    // renvoyer les rattachements les effacerait. Cette opération-ci ne
    // connaît que quatre champs, et le code qui effacerait les autres
    // n'existe pas (`corrigerTache`).
    nom: "corriger_tache",
    methode: "POST",
    chemin: "/taches/{id}/correction",
    resume:
      "Corrige l'énoncé d'une tâche — titre, précision, échéance, priorité — sans toucher à ses rattachements ni à la personne assignée.",
    objet: "TACHE",
    ecrit: true,
    entree: schemaCorrectionTache,
    appeler: ({ id, entree }, contexte) => taches.corrigerTache(id, entree, contexte),
  },
  {
    nom: "basculer_tache",
    methode: "POST",
    chemin: "/taches/{id}/bascule",
    resume: "Marque une tâche faite, ou la rouvre.",
    objet: "TACHE",
    ecrit: true,
    entree: schemaBasculeTache,
    appeler: ({ id, entree }, contexte) => taches.basculerTache(id, entree, contexte),
  },
  {
    nom: "archiver_tache",
    methode: "POST",
    chemin: "/taches/{id}/archiver",
    resume: "Archive une tâche.",
    objet: "TACHE",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => taches.archiverTache(id, contexte),
  },
  {
    nom: "restaurer_tache",
    methode: "POST",
    chemin: "/taches/{id}/restaurer",
    resume: "Remet une tâche archivée dans « À faire ».",
    objet: "TACHE",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => taches.restaurerTache(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Positionnements — objet CLOISONNÉ (deux porteurs possibles)
  // ---------------------------------------------------------------------------
  {
    nom: "chercher_positionnements",
    methode: "GET",
    chemin: "/positionnements",
    resume: "Les candidats présentés, dans votre périmètre.",
    objet: "POSITIONNEMENT",
    ecrit: false,
    entree: schemaFiltresPositionnements,
    appeler: ({ entree }, contexte) => {
      const filtres = entree as z.infer<typeof schemaFiltresPositionnements>;
      return donnees(
        positionnements.listerPositionnements(
          { ...filtres, portee: porteeDe(filtres, contexte) },
          contexte,
        ),
      );
    },
  },
  {
    nom: "positionner_candidat",
    methode: "POST",
    chemin: "/positionnements",
    resume:
      "Envoie le CV d'un candidat sur un besoin (etape SHOOTE) ou le présente directement (RT, par défaut). Exige un CV et une fiche validée.",
    objet: "POSITIONNEMENT",
    ecrit: true,
    entree: schemaPositionnement,
    appeler: ({ entree }, contexte) =>
      positionnements.positionnerCandidat(entree, contexte),
  },
  {
    nom: "changer_etape_positionnement",
    methode: "POST",
    chemin: "/positionnements/{id}/etape",
    resume: "Conclut un positionnement : retenu (R+) ou refusé, avec son motif.",
    objet: "POSITIONNEMENT",
    ecrit: true,
    entree: schemaEtapePositionnement,
    appeler: ({ id, entree }, contexte) =>
      positionnements.changerEtapePositionnement(id, entree, contexte),
  },
  {
    nom: "mettre_a_jour_positionnement",
    methode: "PATCH",
    chemin: "/positionnements/{id}",
    resume: "Corrige le TJM vendu, la date de démarrage prévue ou les notes.",
    objet: "POSITIONNEMENT",
    ecrit: true,
    entree: schemaModificationPositionnement,
    appeler: ({ id, entree }, contexte) =>
      positionnements.modifierPositionnement(id, entree, contexte),
  },
  {
    nom: "suggerer_candidats",
    methode: "GET",
    chemin: "/besoins/{id}/suggestions",
    resume: "Les candidats du vivier dont les compétences correspondent à un besoin.",
    objet: "POSITIONNEMENT",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => positionnements.suggererCandidats(id, contexte),
  },
  {
    nom: "archiver_positionnement",
    methode: "POST",
    chemin: "/positionnements/{id}/archiver",
    resume: "Archive un positionnement.",
    objet: "POSITIONNEMENT",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => positionnements.archiverPositionnement(id, contexte),
  },
  {
    nom: "restaurer_positionnement",
    methode: "POST",
    chemin: "/positionnements/{id}/restaurer",
    resume: "Remet un positionnement archivé dans les vues courantes.",
    objet: "POSITIONNEMENT",
    ecrit: true,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => positionnements.restaurerPositionnement(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Missions et consultants — LECTURE SEULE
  //
  //  Une mission naît d'un besoin, au R+, jamais d'une saisie (règle 18) : le
  //  service de missions n'expose volontairement aucune création, et l'API
  //  n'en invente pas une.
  // ---------------------------------------------------------------------------
  {
    nom: "chercher_missions",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/missions",
    resume: "Les missions de votre périmètre : consultant, client, TJM, dates.",
    objet: "MISSION",
    ecrit: false,
    entree: schemaFiltresMissions,
    appeler: ({ entree }, contexte) => {
      const filtres = entree as z.infer<typeof schemaFiltresMissions>;
      return donnees(
        missions.listerMissions({ ...filtres, portee: porteeDe(filtres, contexte) }, contexte),
      );
    },
  },
  {
    nom: "lire_mission",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/missions/{id}",
    resume: "Lit une mission, sa marge et ses avenants.",
    objet: "MISSION",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => missions.lireFicheMission(id, contexte),
  },
  {
    nom: "changer_taux_occupation_mission",
    methode: "POST",
    chemin: "/missions/{id}/taux-occupation",
    resume:
      "Le taux d'occupation d'une mission à temps partiel, en pourcent (1 à 100) ; vide = plein temps. Il pèse dans les ETP en mission.",
    objet: "MISSION",
    ecrit: true,
    entree: schemaTauxOccupation,
    appeler: ({ id, entree }, contexte) => missions.changerTauxOccupation(id, entree, contexte),
  },
  {
    nom: "confirmer_accueil_client_mission",
    methode: "POST",
    chemin: "/missions/{id}/accueil-client",
    resume:
      "Confirme (ou retire la confirmation de) l'accueil du consultant chez le client : dernier point de la checklist du D+. Ne conditionne pas le D+.",
    objet: "MISSION",
    ecrit: true,
    entree: schemaAccueilClient,
    appeler: ({ id, entree }, contexte) => missions.confirmerAccueilClient(id, entree, contexte),
  },
  // Lot 11b — le démarrage R+ → (Propal) → RH+ → D+. Par l'API, les pièces
  // doivent déjà être jointes : un fichier n'y entre pas (règle 26, même
  // raison que pour les exports financiers).
  {
    nom: "lire_demarrage_mission",
    methode: "GET",
    chemin: "/missions/{id}/demarrage",
    resume:
      "L'état du démarrage d'une mission « À démarrer » : étape du candidat, pièces présentes, engagements ailleurs, accord éventuel, ce qui reste à régler.",
    objet: "MISSION",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: ({ id }, contexte) => demarrage.lireDemarrage(id, contexte),
  },
  {
    nom: "demarrer_mission",
    methode: "POST",
    chemin: "/missions/{id}/demarrage",
    resume:
      "Fait démarrer le consultant (D+), avec la Propal et le RH+ s'ils manquent. Exige le droit sur la mission (placement), les pièces déjà jointes, et un accord si le candidat est engagé ailleurs. Énumère tout ce qui manque.",
    objet: "MISSION",
    ecrit: true,
    entree: schemaDemarrage,
    appeler: ({ id, entree }, contexte) => demarrage.demarrer(id, entree, {}, contexte),
  },
  {
    nom: "demander_accord_demarrage",
    methode: "POST",
    chemin: "/missions/{id}/accord-demarrage",
    resume:
      "Demande l'accord de la personne qui suit le candidat (ou de sa ligne hiérarchique) pour le faire démarrer alors qu'il est engagé ailleurs : RT actif sur un autre besoin, ou autre mission.",
    objet: "MISSION",
    ecrit: true,
    entree: schemaSansFiltre,
    appeler: ({ id }, contexte) => demarrage.demanderAccordDemarrage(id, contexte),
  },
  {
    nom: "decider_accord_demarrage",
    methode: "POST",
    chemin: "/accords-demarrage/{id}/decision",
    resume:
      "Accorde ou refuse une demande d'accord de démarrage (decision ACCORDE ou REFUSE ; un refus exige un motif). Réservé à qui suit le candidat et à sa ligne hiérarchique.",
    objet: "CANDIDAT",
    ecrit: true,
    entree: schemaDecisionAccord,
    appeler: ({ id, entree }, contexte) => demarrage.deciderAccordDemarrage(id, entree, contexte),
  },
  {
    nom: "lire_consultant",
    methode: "GET",
    trace: "SALARIALE",
    chemin: "/consultants/{id}",
    resume:
      "Lit la fiche d'un consultant : occupation, intercontrat, missions visibles. La rémunération est réservée.",
    objet: "CANDIDAT",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => consultants.lireFicheConsultant(id, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Pilotage financier (lot 7)
  //
  //  AUCUNE ÉCRITURE VERS PAYFIT OU QONTO N'EXISTE ICI, et pas par omission :
  //  les connecteurs n'en exposent aucune (règle 26). Ce que l'API offre est
  //  ce que le CRM sait faire — lire les miroirs, rapprocher, calculer.
  //
  //  DEUX NIVEAUX DE DROIT, et c'est voulu. Les chiffres, les contrôles et la
  //  date de la dernière lecture sont OUVERTS À TOUT LE MONDE, bornés par le
  //  périmètre et masqués par le rôle (règle 21) : un ingénieur d'affaires doit
  //  voir ses CRA manquants et ses factures en retard, et savoir si le chiffre
  //  qu'il lit a trois jours. L'explorateur, le rapprochement et la
  //  synchronisation exigent `SYNCHRO_FINANCE`, une permission des
  //  habilitations de pilotage. L'`objet` ne dit PAS lequel : il ne sert qu'à ranger la
  //  documentation, et les sept opérations se lisent ensemble sous « Pilotage
  //  financier ». Le droit, lui, reste dans le service appelé.
  //
  //  `affecterMissionAFacture` RESTE DEHORS, et ce n'est pas un oubli : elle
  //  ne mémorise aucune règle (la facture n'a pas de référence stable), elle
  //  pose une décision sur une seule ligne, et sa signature prend deux
  //  identifiants positionnels qu'aucun schéma ne valide. L'API attache
  //  durablement par `confirmer_rapprochement`, qui vaut pour les mois
  //  suivants ; le cas isolé se traite à l'écran.
  // ---------------------------------------------------------------------------
  {
    nom: "lire_chiffres_financiers",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/finance/chiffres",
    resume:
      "Les indicateurs financiers d'une période : CA facturé, réalisé et prévisionnel, marges, jours produits, encours et DSO. La marge réelle et les coûts sont réservés.",
    objet: "SYNCHRO_FINANCE",
    ecrit: false,
    entree: schemaFiltresFinanciers,
    appeler: ({ entree }, contexte) => {
      const filtres = entree as z.infer<typeof schemaFiltresFinanciers>;
      return pilotage.consulterChiffresFinanciers({ ...filtres, portee: porteeDe(filtres, contexte) }, contexte);
    },
  },
  {
    nom: "lire_alertes_financieres",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/finance/alertes",
    resume:
      "Les cinq contrôles du dernier mois clos : CRA manquant, mois travaillé non facturé, écart de facturation, facture impayée, mission sans CRA depuis deux mois.",
    objet: "SYNCHRO_FINANCE",
    ecrit: false,
    entree: schemaAlertesFinancieres,
    appeler: ({ entree }, contexte) => {
      const filtres = entree as z.infer<typeof schemaAlertesFinancieres>;
      return donnees(
        alertes.lireAlertesFinancieres({ portee: porteeDe(filtres, contexte) }, contexte),
      );
    },
  },
  {
    nom: "explorer_indicateurs",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/finance/indicateurs",
    resume:
      "Croise un ou plusieurs indicateurs avec une dimension (entité, agence, ingénieur d'affaires, client, secteur, consultant, mois, trimestre, année) sur une période, avec comparaison.",
    objet: "SYNCHRO_FINANCE",
    ecrit: false,
    entree: schemaExploration,
    appeler: ({ entree }, contexte) => explorateur.explorerIndicateurs(entree, contexte),
  },
  {
    nom: "lire_detail_indicateur",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/finance/indicateurs/detail",
    resume: "Les lignes derrière un chiffre : les factures, les CRA ou les missions qui le composent.",
    objet: "SYNCHRO_FINANCE",
    ecrit: false,
    entree: schemaDetailIndicateur,
    appeler: ({ entree }, contexte) => explorateur.lireDetailIndicateur(entree, contexte),
  },
  {
    nom: "lister_a_rapprocher",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/finance/a-rapprocher",
    resume:
      "Ce que les outils financiers ont remonté sans qu'on sache à quoi le rattacher : salariés, clients et factures, avec les correspondances proposées et leur motif.",
    objet: "SYNCHRO_FINANCE",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: (_appel, contexte) => rapprochements.listerARapprocher(contexte),
  },
  {
    nom: "lire_etat_synchro",
    methode: "GET",
    chemin: "/finance/synchronisations",
    resume: "Quand chaque objet financier a été synchronisé pour la dernière fois, et si c'est périmé.",
    objet: "SYNCHRO_FINANCE",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: (_appel, contexte) => donnees(synchro.lireEtatSynchro(contexte)),
  },
  {
    nom: "synchroniser_finance",
    methode: "POST",
    chemin: "/finance/synchronisations",
    resume:
      "Relit un objet financier chez son outil source — CRA et coûts par mois, factures et encaissements par période. Lecture seule : rien n'est écrit chez Payfit ni chez Qonto.",
    objet: "SYNCHRO_FINANCE",
    ecrit: true,
    entree: schemaSynchroFinance,
    // SANS LE TROISIÈME ARGUMENT, volontairement : un export déposé arrive en
    // octets depuis un écran (règle 26), et aucun chemin de fichier n'entre
    // par l'API. Un appelant d'API passe donc par un connecteur configuré.
    appeler: ({ entree }, contexte) => synchro.synchroniserFinance(entree, contexte),
  },
  {
    nom: "confirmer_rapprochement",
    methode: "POST",
    chemin: "/finance/rapprochements",
    resume:
      "Confirme qu'une clé extérieure désigne une fiche du CRM. La décision est mémorisée et s'applique aux lignes des synchronisations suivantes.",
    objet: "SYNCHRO_FINANCE",
    ecrit: true,
    entree: schemaRapprochement,
    appeler: ({ entree }, contexte) => rapprochements.confirmerRapprochement(entree, contexte),
  },
  // ---------------------------------------------------------------------------
  //  Indicateurs d'activité et objectifs en cascade (lot 10a)
  // ---------------------------------------------------------------------------
  {
    nom: "lire_indicateurs_activite",
    methode: "GET",
    chemin: "/indicateurs/activite",
    resume:
      "Cold calls, P+, RDV, besoins, CV envoyés, RT, R+ et D+ par personne et par semaine ou mois, avec le détail prospect / client. Dans le périmètre de qui demande.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaFiltresIndicateurs,
    appeler: ({ entree }, contexte) => {
      const filtres = entree as z.infer<typeof schemaFiltresIndicateurs>;
      return donnees(
        indicateurs.lireIndicateursActivite(contexte, { ...filtres, portee: porteeDe(filtres, contexte) }),
      );
    },
  },
  {
    nom: "lire_objectifs",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/objectifs",
    resume:
      "Les objectifs d'une période (semaine, mois, trimestre ou année), pour soi et toute sa descendance : la cible à cette échelle — un rythme par jour ouvré, fériés retirés, donc des semaines qui retombent exactement sur le mois et l'année —, ce qui a été saisi et à quelle échelle, ce qui est réparti aux n-1, la part de chacun (calculée), le réalisé, et les répartitions qui dépassent l'objectif.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaPeriodeObjectifs,
    appeler: ({ entree }, contexte) => objectifs.lireObjectifs(entree, contexte),
  },
  {
    nom: "lire_variable",
    methode: "GET",
    trace: "SALARIALE",
    chemin: "/variable",
    resume:
      "Le variable d'une année : le sien, ou celui d'une personne placée sous soi dans l'organigramme (jamais un pair ni une autre branche). Rend l'acquis, l'en-attente, ce que rapporterait le prochain D+, les primes mois par mois, les quatre trimestres et le détail ligne par ligne. Consulter celui d'un autre est consigné au journal, une fois par jour. Montants en centimes.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaLectureVariable,
    appeler: ({ entree }, contexte) => variables.lireVariable(entree, contexte),
  },
  {
    nom: "lire_variable_equipe",
    methode: "GET",
    trace: "SALARIALE",
    chemin: "/variable/equipe",
    resume: "Le variable de toute sa descendance qui a un poste business : poste, base de calcul, acquis, en attente, D+ de l'année contre l'objectif. Montants en centimes.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaLectureVariable,
    appeler: ({ entree }, contexte) => variables.lireVariableEquipe(entree, contexte),
  },
  {
    nom: "fixer_objectif",
    methode: "POST",
    chemin: "/objectifs",
    resume:
      "Fixe, change ou retire (cible vide) l'objectif d'un n-1 direct — ou le sien si l'on n'a pas de responsable — à l'échelle de la période donnée : « 3 » sur une semaine = 3 par semaine pleine, « 8 » sur un mois = 8 par mois moyen, une valeur sur l'année = le total de l'année. S'applique à partir du lundi de la semaine en cours ; le passé ne change pas. Montants en euros, ETP et croissance en ETP.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaObjectif,
    appeler: ({ entree }, contexte) => objectifs.fixerObjectif(entree, contexte),
  },
  {
    nom: "reconduire_objectifs_annee_precedente",
    methode: "POST",
    chemin: "/objectifs/reconduire",
    resume:
      "Reprend pour l'année donnée les objectifs de l'année précédente que l'on peut fixer, tels qu'ils avaient été saisis (« 8 / mois » reste « 8 / mois »), sans remplacer ceux déjà posés.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaReconductionObjectifs,
    appeler: ({ entree }, contexte) => objectifs.reconduireObjectifsAnneePrecedente(entree, contexte),
  },
  {
    nom: "reconduire_objectifs_mois_precedent",
    methode: "POST",
    chemin: "/objectifs/reconduire-mois",
    resume:
      "Reprend sur le mois donné (« AAAA-MM-01 ») les objectifs du mois précédent que l'on peut fixer, sans remplacer un mois déjà fixé ni remplir un mois passé.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaReconductionMois,
    appeler: ({ entree }, contexte) => objectifs.reconduireObjectifsMoisPrecedent(entree, contexte),
  },
  // ---------------------------------------------------------------------------
  //  Ma journée et tableau de bord (lot 10b)
  // ---------------------------------------------------------------------------
  {
    nom: "lire_ma_journee",
    methode: "GET",
    chemin: "/ma-journee",
    resume:
      "La journée de qui demande : charge business et état (équilibré, agenda à remplir, focus besoins), rendez-vous des trois semaines, objectifs de la semaine (sa part), démarrages de la semaine, RT à closer, besoins à staffer, rendez-vous à préparer, prospection du jour.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: (_, contexte) => maJournee.lireMaJournee(contexte),
  },
  // Lot « Intelligence de compte » : la carte, le score, le classement.
  {
    nom: "lire_cartographie_compte",
    methode: "GET",
    chemin: "/comptes/{id}/cartographie",
    resume:
      "La carte d'un compte : groupe et filiales, directions, personnes (rôle d'influence, niveau de relation calculé, dernière interaction), nos gens qui y sont passés, références possibles et trous de la carte — selon les droits de qui demande.",
    objet: "COMPTE",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => intelligence.lireCartographie(id, contexte),
  },
  {
    nom: "lire_score_compte",
    methode: "GET",
    chemin: "/comptes/{id}/score",
    resume:
      "Le score d'un compte sur 100, critère par critère avec la raison de chaque point, et la prochaine personne à approcher avec la raison. Le score est le même pour tous les lecteurs.",
    objet: "COMPTE",
    ecrit: false,
    entree: schemaLectureFiche,
    appeler: ({ id }, contexte) => intelligence.lireScoreCompte(id, contexte),
  },
  {
    nom: "lister_comptes_a_travailler",
    methode: "GET",
    chemin: "/comptes-a-travailler",
    resume:
      "Les 10 comptes à travailler cette semaine dans le portefeuille de qui demande, classés par score, avec la prochaine personne à approcher. Les comptes du secteur public sont écartés sauf exception.",
    objet: "COMPTE",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: (_, contexte) => intelligence.lireComptesATravailler(contexte),
  },
  {
    nom: "lire_tableau_de_bord",
    methode: "GET",
    trace: "FINANCIERE",
    chemin: "/tableau-de-bord",
    resume:
      "Jauges des objectifs de la période (équipe face à l'objectif, réparti et part du responsable, ETP en mission) et grille d'activité (4 semaines passées, la semaine en cours, 8 à venir) pour soi et ses n-1 en cascade.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaTableauDeBord,
    appeler: ({ entree }, contexte) => tableauDeBord.lireTableauDeBord(entree, contexte),
  },
  {
    nom: "lire_case_tableau_de_bord",
    methode: "GET",
    chemin: "/tableau-de-bord/case",
    resume:
      "Le détail d'une case de la grille d'activité : pour une personne de son équipe, un indicateur et une semaine, les faits datés avec compte et contact.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaCaseTableauDeBord,
    appeler: ({ entree }, contexte) => tableauDeBord.lireCaseTableauDeBord(entree, contexte),
  },
  // ---------------------------------------------------------------------------
  //  RT & besoins en colonnes (lot 10d)
  // ---------------------------------------------------------------------------
  {
    nom: "lire_tableau_besoins",
    methode: "GET",
    chemin: "/tableau-besoins",
    resume:
      "Les besoins du périmètre en six colonnes (ouvert, shooté, RT, R+, démarré, perdu ou abandonné) : nombre, montant mensuel (TJM × 20 jours) et montant pondéré par la probabilité de l'étape ; pour chaque besoin, sa référence, son état, son BM, sa prochaine relance et ses alertes (« sans action depuis », « pas de prochaine action »). Filtres : bm (« moi » ou un identifiant), portee, reveiller, recherche, anciens, archives. Le déplacement d'un besoin passe par les opérations de positionnement, de mission et de clôture.",
    objet: "BESOIN",
    ecrit: false,
    entree: schemaTableauBesoins,
    appeler: ({ entree }, contexte) => tableauBesoins.lireTableauBesoins(entree, contexte),
  },
  {
    nom: "lire_reglages_pilotage",
    methode: "GET",
    chemin: "/reglages-pilotage",
    resume: "Les seuils de charge (général et personnels), le jour du point hebdo et les probabilités d'aboutir d'un besoin par étape (en pourcents).",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: (_appel, contexte) => reglages.lireReglagesPilotage(contexte),
  },
  {
    nom: "modifier_reglages_pilotage",
    methode: "PATCH",
    chemin: "/reglages-pilotage",
    resume: "Change les seuils de charge généraux et le jour du point hebdo (1 = lundi … 5 = vendredi).",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaParametresPilotage,
    appeler: ({ entree }, contexte) => reglages.modifierParametresPilotage(entree, contexte),
  },
  {
    nom: "modifier_seuils_personnels",
    methode: "PATCH",
    chemin: "/utilisateurs/{id}/seuils",
    resume: "Les seuils de charge propres à une personne ; vides, elle suit le réglage général.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaSeuilsPersonnels,
    appeler: ({ id, entree }, contexte) => reglages.modifierSeuilsPersonnels(id, entree, contexte),
  },
  {
    nom: "regler_pentecote",
    methode: "PATCH",
    chemin: "/calendrier/pentecote",
    resume:
      "Dit si le lundi de Pentecôte d'une année est férié (le défaut) ou travaillé. Refusé une fois la Pentecôte passée : les jours ouvrés de semaines closes ne changent plus.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaPentecote,
    appeler: ({ entree }, contexte) => calendrierService.reglerPentecote(entree, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Point hebdo (lot 10f)
  // ---------------------------------------------------------------------------
  {
    nom: "lire_point_hebdo",
    methode: "GET",
    chemin: "/points-hebdo",
    resume:
      "Le point hebdo d'une personne pour une semaine (son lundi, AAAA-MM-JJ) — le sien et la semaine écoulée par défaut : statut, chiffres de la semaine contre les objectifs (ceux de la grille d'activité, figés à l'envoi), faits marquants, réussites, blocages, priorités, commentaire et validation. Visible de la personne et de sa ligne hiérarchique seulement.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaDesignationPoint,
    appeler: ({ entree }, contexte) => pointsHebdo.lirePointHebdo(entree, contexte),
  },
  {
    nom: "enregistrer_mon_point_hebdo",
    methode: "PATCH",
    chemin: "/points-hebdo/moi",
    resume: "Enregistre le brouillon de SON point (réussites, blocages, priorités), ou corrige un point envoyé et pas encore validé. Un point validé est verrouillé.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaTextesPoint,
    appeler: ({ entree }, contexte) => pointsHebdo.enregistrerMonPoint(entree, contexte),
  },
  {
    nom: "envoyer_mon_point_hebdo",
    methode: "POST",
    chemin: "/points-hebdo/moi/envoi",
    resume: "Envoie SON point à sa ligne hiérarchique, à partir du vendredi de la semaine. Les chiffres et les faits marquants sont figés à cet instant.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaTextesPoint,
    appeler: ({ entree }, contexte) => pointsHebdo.envoyerMonPoint(entree, contexte),
  },
  {
    nom: "commenter_point_hebdo",
    methode: "POST",
    chemin: "/points-hebdo/commentaire",
    resume: "Commente le point envoyé d'une personne de sa ligne hiérarchique (personneId, semaine), sans le valider.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaCommentairePoint,
    appeler: ({ entree }, contexte) => pointsHebdo.commenterPoint(entree, contexte),
  },
  {
    nom: "valider_point_hebdo",
    methode: "POST",
    chemin: "/points-hebdo/validation",
    resume: "Valide — et verrouille — le point envoyé d'une personne de sa ligne. Le n+1 valide ; plus haut dans la ligne, on valide à sa place, et le point le dit.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaCommentairePoint,
    appeler: ({ entree }, contexte) => pointsHebdo.validerPoint(entree, contexte),
  },
  {
    nom: "rouvrir_point_hebdo",
    methode: "POST",
    chemin: "/points-hebdo/reouverture",
    resume: "Rouvre un point validé, avec un motif obligatoire inscrit au journal. Il repasse « rempli » ; ses chiffres restent ceux de l'envoi.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaReouverturePoint,
    appeler: ({ entree }, contexte) => pointsHebdo.rouvrirPoint(entree, contexte),
  },
  {
    nom: "declarer_point_hebdo_non_concerne",
    methode: "POST",
    chemin: "/points-hebdo/non-concerne",
    resume: "Déclare une semaine non concernée pour une personne de sa ligne (congés, absence, formation, arrivée, autre) : le point n'est pas dû et ne compte jamais en retard.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaNonConcerne,
    appeler: ({ entree }, contexte) => pointsHebdo.declarerNonConcerne(entree, contexte),
  },
  {
    nom: "annuler_point_hebdo_non_concerne",
    methode: "POST",
    chemin: "/points-hebdo/non-concerne/annulation",
    resume: "Revient sur « non concerné » : le point redevient à remplir.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaPointDe,
    appeler: ({ entree }, contexte) => pointsHebdo.annulerNonConcerne(entree, contexte),
  },

  // ---------------------------------------------------------------------------
  //  Challenge (lot 10g)
  // ---------------------------------------------------------------------------
  //
  //  AUCUNE ENTRÉE DÉDIÉE DANS `ObjetProtege` (règle 15 bis — « pour la
  //  documentation, le droit reste au service ») : comme le point hebdo, un
  //  challenge n'est pas un objet de périmètre protégé par `exigerDroit`,
  //  mais une permission transversale (`GERER_CHALLENGES`) vérifiée par
  //  `exigerPermission` à l'intérieur de `services/challenges.ts`.
  {
    nom: "chercher_challenges",
    methode: "GET",
    chemin: "/challenges",
    resume: "Les challenges visibles : tous pour qui gère les challenges, les publics dont on est participant pour les autres. Un challenge privé n'apparaît ici pour personne d'autre.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: (_appel, contexte) => donnees(challenges.lireChallengesVisibles(contexte)),
  },
  {
    // Chemin STATIQUE, déclaré AVANT `/challenges/{id}` : l'aiguillage
    // retient la première correspondance, et `{id}` matcherait sinon
    // « branche » comme un identifiant de challenge.
    nom: "preremplir_equipe_challenge",
    methode: "GET",
    chemin: "/challenges/branche",
    resume: "Les membres actifs d'une branche de l'organigramme (un responsable et sa descendance), dans son propre périmètre — pour pré-remplir une équipe de challenge, modifiable ensuite.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaBrancheChallenge,
    appeler: ({ entree }, contexte) => challenges.membresDeLaBranche(entree, contexte),
  },
  {
    nom: "lire_classement_challenge",
    methode: "GET",
    chemin: "/challenges/{id}",
    resume: "Le classement d'un challenge : podium, ex æquo compris, détail par indicateur, évolution des places sur 7 jours. Les valeurs financières sont masquées (rang et barre seulement) sans le droit de les voir ou hors du périmètre du lecteur.",
    objet: "OBJECTIF",
    ecrit: false,
    entree: schemaSansFiltre,
    appeler: ({ id }, contexte) => challenges.lireClassementChallenge(id, contexte),
  },
  {
    nom: "creer_challenge",
    methode: "POST",
    chemin: "/challenges",
    resume: "Crée un challenge : nom, barème d'indicateurs (CA et marge ne se combinent pas avec d'autres), période, participants ou équipes, visibilité, récompense. Réservé à qui gère les challenges.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaChallenge,
    appeler: ({ entree }, contexte) => challenges.creerChallenge(entree, contexte),
  },
  {
    nom: "modifier_challenge",
    methode: "PATCH",
    chemin: "/challenges/{id}",
    resume: "Remplace la fiche d'un challenge non clôturé.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaModificationChallenge,
    appeler: ({ id, entree }, contexte) => challenges.modifierChallenge(id, entree, contexte),
  },
  {
    nom: "changer_visibilite_challenge",
    methode: "POST",
    chemin: "/challenges/{id}/visibilite",
    resume: "Rend un challenge public ou privé, à tout moment.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaVisibiliteChallenge,
    appeler: ({ id, entree }, contexte) => challenges.changerVisibiliteChallenge(id, entree, contexte),
  },
  {
    nom: "archiver_challenge",
    methode: "POST",
    chemin: "/challenges/{id}/archiver",
    resume: "Archive un challenge. Rien n'est effacé.",
    objet: "OBJECTIF",
    ecrit: true,
    entree: schemaSansFiltre,
    appeler: ({ id }, contexte) => challenges.archiverChallenge(id, contexte),
  },
];

// -----------------------------------------------------------------------------
//  Aiguillage
// -----------------------------------------------------------------------------

/** Les segments d'un chemin, sans les vides : « /comptes/{id} » → ["comptes","{id}"]. */
function segments(chemin: string): string[] {
  return chemin.split("/").filter(Boolean);
}

/**
 * Trouve l'opération correspondant à une méthode et à un chemin, et extrait
 * l'identifiant qu'il porte.
 *
 * La comparaison se fait segment par segment, et non par expression
 * régulière : « /comptes/{id}/archiver » et « /comptes/{id} » ne doivent pas
 * se confondre, et un identifiant ne doit jamais avaler un verbe.
 */
export function trouverOperation(
  methode: string,
  chemin: readonly string[],
): { operation: Operation; id: string } | null {
  for (const operation of OPERATIONS) {
    if (operation.methode !== methode) continue;

    const attendus = segments(operation.chemin);
    if (attendus.length !== chemin.length) continue;

    let id = "";
    let correspond = true;
    for (const [index, attendu] of attendus.entries()) {
      if (attendu === "{id}") {
        id = chemin[index];
        continue;
      }
      if (attendu !== chemin[index]) {
        correspond = false;
        break;
      }
    }

    if (correspond) return { operation, id };
  }

  return null;
}

/** Retrouve une opération par son nom d'outil MCP. */
export function operationParNom(nom: string): Operation | null {
  return OPERATIONS.find((operation) => operation.nom === nom) ?? null;
}

/** Les méthodes HTTP acceptées pour un chemin donné, pour l'en-tête `Allow`. */
export function methodesDuChemin(chemin: readonly string[]): MethodeHttp[] {
  return OPERATIONS.filter((operation) => {
    const attendus = segments(operation.chemin);
    if (attendus.length !== chemin.length) return false;
    return attendus.every((attendu, index) => attendu === "{id}" || attendu === chemin[index]);
  }).map((operation) => operation.methode);
}
