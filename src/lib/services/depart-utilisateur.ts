/**
 * =============================================================================
 *  Service — Le départ d'un utilisateur
 * =============================================================================
 *  Trois gestes, du plus léger au plus lourd, et le CRM choisit pour qui
 *  hésite :
 *
 *    1. SUPPRIMER, si la personne n'a laissé AUCUNE trace — une invitation
 *       faite par erreur, une adresse mal tapée. C'est la seule suppression
 *       du CRM, et elle n'est possible que parce qu'il n'y a rien à perdre.
 *    2. ORGANISER UN DÉPART dans tous les autres cas : ce qu'elle porte passe
 *       à quelqu'un d'autre, puis elle est désactivée. Son nom reste dans
 *       l'historique, parce que c'est elle qui a fait ce qui y est écrit.
 *    3. ANONYMISER, plus tard et à part (`rgpd-utilisateurs.ts`).
 *
 *  POURQUOI LA SUPPRESSION EST SI SURVEILLÉE. Presque toutes les tables qui
 *  désignent un utilisateur le font en `onDelete: SetNull` : la base ne
 *  refuserait donc PAS d'effacer quelqu'un qui a un historique, elle
 *  remplacerait son nom par du vide partout — l'auteur d'un échange, le porteur
 *  d'une mission, le signataire d'une ligne de journal. Rien ne protesterait.
 *  D'où la liste exhaustive ci-dessous, et le test qui la confronte au schéma
 *  (`tests/services/depart-utilisateur.test.ts`) : une table ajoutée demain
 *  sans y figurer rouvrirait l'effacement silencieux.
 *
 *  Ces trois fonctions restent HORS du catalogue d'API (règle 22) : ce sont
 *  des gestes qu'on ne défait pas, faits à l'écran, en retapant un nom.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { CHAMPS_SUIVIS } from "@/lib/journal";
import { OBJETS_JOURNALISES, type ObjetJournalise } from "@/lib/referentiels";
import { nomComplet, normaliser } from "@/lib/utils";
import { schemaConfirmationNom, schemaDepart } from "@/lib/validations";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import {
  journaliserModification,
  journaliserSuppression,
  type ClientTransaction,
} from "@/lib/services/journal";
import {
  compterPortefeuille,
  descendanceDe,
  perimetreDe,
  transfererPortefeuille,
} from "@/lib/services/perimetre";
import { refusDernierFondateur } from "@/lib/services/utilisateurs";
import { refusSurLeCreateur } from "@/lib/services/compte-createur";
import { refusSurAdminCrm } from "@/lib/services/habilitations";

// -----------------------------------------------------------------------------
//  Ce qui fait un historique
// -----------------------------------------------------------------------------

type Reference = {
  /** Modèle Prisma et colonne : c'est ce que le test confronte au schéma. */
  modele: string;
  colonne: string;
  /** Ce que l'écran dit quand la trace empêche une suppression. */
  libelle: string;
  /**
   * PERSONNELLE : une donnée qui n'appartient qu'à la personne et ne dit rien
   * de ce qu'elle a fait — sa connexion Microsoft, ses vues mises de côté.
   * Elle n'empêche pas la suppression, et part avec la fiche.
   */
  personnelle?: true;
  compter: (id: string) => Promise<number>;
};

/**
 * TOUTES les colonnes du schéma qui désignent un utilisateur, sans exception.
 * Le test lit `schema.prisma` et échoue s'il en trouve une qui manque ici.
 */
export const REFERENCES_A_UN_UTILISATEUR: readonly Reference[] = [
  // L'organigramme : une équipe ou une agence à reprendre.
  { modele: "Utilisateur", colonne: "responsableId", libelle: "personne(s) dans son équipe", compter: (id) => db.utilisateur.count({ where: { responsableId: id } }) },
  { modele: "Utilisateur", colonne: "delegationSignatureAId", libelle: "délégation(s) de signature reçue(s)", compter: (id) => db.utilisateur.count({ where: { delegationSignatureAId: id } }) },
  { modele: "Agence", colonne: "responsableId", libelle: "agence(s) dirigée(s)", compter: (id) => db.agence.count({ where: { responsableId: id } }) },
  // Ce qu'elle porte.
  { modele: "Compte", colonne: "proprietaireId", libelle: "compte(s)", compter: (id) => db.compte.count({ where: { proprietaireId: id } }) },
  { modele: "Contact", colonne: "proprietaireId", libelle: "contact(s)", compter: (id) => db.contact.count({ where: { proprietaireId: id } }) },
  { modele: "Besoin", colonne: "proprietaireId", libelle: "besoin(s)", compter: (id) => db.besoin.count({ where: { proprietaireId: id } }) },
  { modele: "Candidat", colonne: "proprietaireId", libelle: "candidat(s) suivi(s)", compter: (id) => db.candidat.count({ where: { proprietaireId: id } }) },
  { modele: "Positionnement", colonne: "proprietaireId", libelle: "positionnement(s)", compter: (id) => db.positionnement.count({ where: { proprietaireId: id } }) },
  { modele: "Mission", colonne: "proprietaireId", libelle: "mission(s)", compter: (id) => db.mission.count({ where: { proprietaireId: id } }) },
  { modele: "Tache", colonne: "assigneAId", libelle: "tâche(s)", compter: (id) => db.tache.count({ where: { assigneAId: id } }) },
  { modele: "Liste", colonne: "creeParId", libelle: "liste(s) créée(s)", compter: (id) => db.liste.count({ where: { creeParId: id } }) },
  { modele: "Liste", colonne: "proprietaireId", libelle: "liste(s) à prospecter", compter: (id) => db.liste.count({ where: { proprietaireId: id } }) },
  { modele: "Liste", colonne: "termineeParId", libelle: "liste(s) terminée(s)", compter: (id) => db.liste.count({ where: { termineeParId: id } }) },
  { modele: "FiltreProspection", colonne: "auteurId", libelle: "filtre(s) de prospection enregistré(s)", compter: (id) => db.filtreProspection.count({ where: { auteurId: id } }) },
  // Ce qu'elle a fait.
  { modele: "Activite", colonne: "auteurId", libelle: "échange(s) saisi(s)", compter: (id) => db.activite.count({ where: { auteurId: id } }) },
  { modele: "Entretien", colonne: "intervieweurId", libelle: "entretien(s) mené(s)", compter: (id) => db.entretien.count({ where: { intervieweurId: id } }) },
  { modele: "Document", colonne: "deposeParId", libelle: "document(s) déposé(s)", compter: (id) => db.document.count({ where: { deposeParId: id } }) },
  // Lot 11b : un document DU collaborateur (annexe de variable, matériel) est
  // une pièce RH à conserver — il interdit la suppression, comme une trace.
  { modele: "Document", colonne: "utilisateurId", libelle: "document(s) de son dossier", compter: (id) => db.document.count({ where: { utilisateurId: id } }) },
  { modele: "Animation", colonne: "deposeParId", libelle: "animation(s) déposée(s)", compter: (id) => db.animation.count({ where: { deposeParId: id } }) },
  { modele: "SonAnimation", colonne: "deposeParId", libelle: "son(s) d'animation déposé(s)", compter: (id) => db.sonAnimation.count({ where: { deposeParId: id } }) },
  // Lot I : l'étape d'un candidat sur un besoin, et ce qu'on a demandé à Claude.
  { modele: "Positionnement", colonne: "etapeParId", libelle: "étape(s) de positionnement", compter: (id) => db.positionnement.count({ where: { etapeParId: id } }) },
  { modele: "RechercheProfilsIa", colonne: "faiteParId", libelle: "recherche(s) de profils par Claude", compter: (id) => db.rechercheProfilsIa.count({ where: { faiteParId: id } }) },
  { modele: "DossierCompetencesIa", colonne: "creeParId", libelle: "dossier(s) rédigé(s) par Claude", compter: (id) => db.dossierCompetencesIa.count({ where: { creeParId: id } }) },
  { modele: "RedactionDocumentsIa", colonne: "creeParId", libelle: "passage(s) de PTF rédigé(s) par Claude", compter: (id) => db.redactionDocumentsIa.count({ where: { creeParId: id } }) },
  { modele: "RedactionDocumentsIa", colonne: "modifieParId", libelle: "passage(s) de PTF corrigé(s)", compter: (id) => db.redactionDocumentsIa.count({ where: { modifieParId: id } }) },
  { modele: "ModeleDocumentVersion", colonne: "deposeParId", libelle: "modèle(s) de document déposé(s)", compter: (id) => db.modeleDocumentVersion.count({ where: { deposeParId: id } }) },
  // Hors l'histoire de SA PROPRE fiche : se connecter une première fois
  // écrit une ligne (le rattachement au compte Microsoft) dont la personne
  // est l'auteur, et cela ne dit rien de ce qu'elle a fait dans le CRM.
  { modele: "JournalModification", colonne: "auteurId", libelle: "ligne(s) de journal", compter: (id) => db.journalModification.count({ where: { auteurId: id, OR: [{ objet: { not: "UTILISATEUR" } }, { objetId: { not: id } }] } }) },
  { modele: "ImportBatch", colonne: "realiseParId", libelle: "import(s)", compter: (id) => db.importBatch.count({ where: { realiseParId: id } }) },
  // Correctif « import des panels » : « LDB » → lui. Supprimer la fiche ferait
  // de ces lignes des « non attribué » en silence (SetNull) ; une fois parti,
  // l'import les signale « collaborateur inactif ».
  { modele: "CorrespondanceResponsableImport", colonne: "utilisateurId", libelle: "correspondance(s) d'import", compter: (id) => db.correspondanceResponsableImport.count({ where: { utilisateurId: id } }) },
  { modele: "CorrespondanceResponsableImport", colonne: "modifieParId", libelle: "correspondance(s) d'import fixée(s)", compter: (id) => db.correspondanceResponsableImport.count({ where: { modifieParId: id } }) },
  // Lot 14 : lever une réservation est une décision ; en avoir eu une levée,
  // c'est avoir suivi un contact.
  { modele: "LiberationReservation", colonne: "libereParId", libelle: "réservation(s) de contact levée(s)", compter: (id) => db.liberationReservation.count({ where: { libereParId: id } }) },
  { modele: "LiberationReservation", colonne: "reservationDeId", libelle: "réservation(s) de contact levée(s) sur ses contacts", compter: (id) => db.liberationReservation.count({ where: { reservationDeId: id } }) },
  { modele: "OuvertureDeCompte", colonne: "ouvertParId", libelle: "ouverture(s) de compte", compter: (id) => db.ouvertureDeCompte.count({ where: { ouvertParId: id } }) },
  { modele: "ReunionTeams", colonne: "organisateurId", libelle: "réunion(s) analysée(s)", compter: (id) => db.reunionTeams.count({ where: { organisateurId: id } }) },
  { modele: "PropositionIA", colonne: "decideParId", libelle: "proposition(s) d'IA décidée(s)", compter: (id) => db.propositionIA.count({ where: { decideParId: id } }) },
  { modele: "AppelIa", colonne: "demandeParId", libelle: "appel(s) à l'IA", compter: (id) => db.appelIa.count({ where: { demandeParId: id } }) },
  { modele: "SynchroFinanciere", colonne: "demandeParId", libelle: "synchronisation(s) financière(s)", compter: (id) => db.synchroFinanciere.count({ where: { demandeParId: id } }) },
  { modele: "RapprochementFinancier", colonne: "confirmeParId", libelle: "rapprochement(s) confirmé(s)", compter: (id) => db.rapprochementFinancier.count({ where: { confirmeParId: id } }) },
  { modele: "Candidat", colonne: "anonymiseParId", libelle: "candidat(s) anonymisé(s)", compter: (id) => db.candidat.count({ where: { anonymiseParId: id } }) },
  { modele: "Contact", colonne: "anonymiseParId", libelle: "contact(s) anonymisé(s)", compter: (id) => db.contact.count({ where: { anonymiseParId: id } }) },
  { modele: "ParametresRgpd", colonne: "modifieParId", libelle: "réglage(s) de conservation modifié(s)", compter: (id) => db.parametresRgpd.count({ where: { modifieParId: id } }) },
  { modele: "Utilisateur", colonne: "anonymiseParId", libelle: "utilisateur(s) anonymisé(s)", compter: (id) => db.utilisateur.count({ where: { anonymiseParId: id } }) },
  // Ce qu'elle a archivé.
  { modele: "Habilitation", colonne: "archiveParId", libelle: "habilitation(s) archivée(s)", compter: (id) => db.habilitation.count({ where: { archiveParId: id } }) },
  { modele: "Compte", colonne: "archiveParId", libelle: "compte(s) archivé(s)", compter: (id) => db.compte.count({ where: { archiveParId: id } }) },
  { modele: "Contact", colonne: "archiveParId", libelle: "contact(s) archivé(s)", compter: (id) => db.contact.count({ where: { archiveParId: id } }) },
  { modele: "Besoin", colonne: "archiveParId", libelle: "besoin(s) archivé(s)", compter: (id) => db.besoin.count({ where: { archiveParId: id } }) },
  { modele: "Candidat", colonne: "archiveParId", libelle: "candidat(s) archivé(s)", compter: (id) => db.candidat.count({ where: { archiveParId: id } }) },
  { modele: "Entretien", colonne: "archiveParId", libelle: "entretien(s) archivé(s)", compter: (id) => db.entretien.count({ where: { archiveParId: id } }) },
  // Lot « Intelligence de compte » : le parcours passé des candidats.
  { modele: "ExperienceCandidat", colonne: "archiveParId", libelle: "expérience(s) de candidat archivée(s)", compter: (id) => db.experienceCandidat.count({ where: { archiveParId: id } }) },
  // 21/12/2026 : les références de candidats — créées, prises, archivées.
  { modele: "ReferenceCandidat", colonne: "creeParId", libelle: "référence(s) de candidat créée(s)", compter: (id) => db.referenceCandidat.count({ where: { creeParId: id } }) },
  { modele: "ReferenceCandidat", colonne: "prisParId", libelle: "référence(s) de candidat prise(s)", compter: (id) => db.referenceCandidat.count({ where: { prisParId: id } }) },
  { modele: "ReferenceCandidat", colonne: "archiveParId", libelle: "référence(s) de candidat archivée(s)", compter: (id) => db.referenceCandidat.count({ where: { archiveParId: id } }) },
  // 23/12/2026 : le recrutement chez un client et les modèles de mail no go.
  { modele: "RecrutementClient", colonne: "proprietaireId", libelle: "recrutement(s) chez un client porté(s)", compter: (id) => db.recrutementClient.count({ where: { proprietaireId: id } }) },
  { modele: "RecrutementClient", colonne: "creeParId", libelle: "recrutement(s) chez un client créé(s)", compter: (id) => db.recrutementClient.count({ where: { creeParId: id } }) },
  { modele: "RecrutementClient", colonne: "archiveParId", libelle: "recrutement(s) chez un client archivé(s)", compter: (id) => db.recrutementClient.count({ where: { archiveParId: id } }) },
  { modele: "ModeleMailNoGo", colonne: "creeParId", libelle: "modèle(s) de mail no go créé(s)", compter: (id) => db.modeleMailNoGo.count({ where: { creeParId: id } }) },
  { modele: "ModeleMailNoGo", colonne: "archiveParId", libelle: "modèle(s) de mail no go archivé(s)", compter: (id) => db.modeleMailNoGo.count({ where: { archiveParId: id } }) },
  { modele: "Candidat", colonne: "mailNoGoEnvoyeParId", libelle: "mail(s) no go marqué(s) envoyé(s)", compter: (id) => db.candidat.count({ where: { mailNoGoEnvoyeParId: id } }) },
  { modele: "Positionnement", colonne: "archiveParId", libelle: "positionnement(s) archivé(s)", compter: (id) => db.positionnement.count({ where: { archiveParId: id } }) },
  { modele: "Document", colonne: "archiveParId", libelle: "document(s) archivé(s)", compter: (id) => db.document.count({ where: { archiveParId: id } }) },
  { modele: "Mission", colonne: "archiveParId", libelle: "mission(s) archivée(s)", compter: (id) => db.mission.count({ where: { archiveParId: id } }) },
  { modele: "Renouvellement", colonne: "archiveParId", libelle: "renouvellement(s) archivé(s)", compter: (id) => db.renouvellement.count({ where: { archiveParId: id } }) },
  { modele: "Activite", colonne: "archiveParId", libelle: "échange(s) archivé(s)", compter: (id) => db.activite.count({ where: { archiveParId: id } }) },
  { modele: "Tache", colonne: "archiveParId", libelle: "tâche(s) archivée(s)", compter: (id) => db.tache.count({ where: { archiveParId: id } }) },
  // Les accès partagés aux comptes (lot 9d) : en avoir reçu, demandé, accordé
  // ou révoqué un, c'est avoir agi dans le CRM.
  { modele: "AccesCompte", colonne: "utilisateurId", libelle: "accès partagé(s) reçu(s)", compter: (id) => db.accesCompte.count({ where: { utilisateurId: id } }) },
  { modele: "AccesCompte", colonne: "demandeParId", libelle: "accès demandé(s)", compter: (id) => db.accesCompte.count({ where: { demandeParId: id } }) },
  { modele: "AccesCompte", colonne: "decideParId", libelle: "accès décidé(s)", compter: (id) => db.accesCompte.count({ where: { decideParId: id } }) },
  { modele: "AccordDemarrage", colonne: "demandeParId", libelle: "accord(s) de démarrage demandé(s)", compter: (id) => db.accordDemarrage.count({ where: { demandeParId: id } }) },
  { modele: "AccordDemarrage", colonne: "decideParId", libelle: "accord(s) de démarrage décidé(s)", compter: (id) => db.accordDemarrage.count({ where: { decideParId: id } }) },
  { modele: "AccesCompte", colonne: "revoqueParId", libelle: "accès révoqué(s)", compter: (id) => db.accesCompte.count({ where: { revoqueParId: id } }) },
  // Les objectifs (lot 10a) : en avoir reçu un, c'est avoir eu une place dans
  // la cascade ; en avoir fixé ou retiré, c'est avoir décidé pour d'autres.
  { modele: "Objectif", colonne: "utilisateurId", libelle: "objectif(s) reçu(s)", compter: (id) => db.objectif.count({ where: { utilisateurId: id } }) },
  { modele: "Objectif", colonne: "fixeParId", libelle: "objectif(s) fixé(s)", compter: (id) => db.objectif.count({ where: { fixeParId: id } }) },
  { modele: "Objectif", colonne: "archiveParId", libelle: "objectif(s) retiré(s)", compter: (id) => db.objectif.count({ where: { archiveParId: id } }) },
  // Lot « Objectifs : cohérence » : l'objectif annuel reçu, les versions
  // fixées, et un réglage du calendrier.
  { modele: "ObjectifAnnuel", colonne: "utilisateurId", libelle: "objectif(s) annuel(s) reçu(s)", compter: (id) => db.objectifAnnuel.count({ where: { utilisateurId: id } }) },
  { modele: "RythmeObjectif", colonne: "fixeParId", libelle: "rythme(s) d'objectif fixé(s)", compter: (id) => db.rythmeObjectif.count({ where: { fixeParId: id } }) },
  { modele: "ChargesMensuelles", colonne: "saisiParId", libelle: "charge(s) mensuelle(s) saisie(s)", compter: (id) => db.chargesMensuelles.count({ where: { saisiParId: id } }) },
  // Lot « Charges détaillées » : un poste créé, un montant saisi.
  { modele: "PosteCharge", colonne: "creeParId", libelle: "poste(s) de charges créé(s)", compter: (id) => db.posteCharge.count({ where: { creeParId: id } }) },
  { modele: "MontantCharge", colonne: "saisiParId", libelle: "montant(s) de charges saisi(s)", compter: (id) => db.montantCharge.count({ where: { saisiParId: id } }) },
  { modele: "ObjectifMensuel", colonne: "fixeParId", libelle: "objectif(s) mensuel(s) fixé(s)", compter: (id) => db.objectifMensuel.count({ where: { fixeParId: id } }) },
  { modele: "ObjectifHebdomadaire", colonne: "fixeParId", libelle: "objectif(s) de semaine fixé(s)", compter: (id) => db.objectifHebdomadaire.count({ where: { fixeParId: id } }) },
  // Objectifs en cascade (09/12/2026).
  { modele: "ObjectifMensuel", colonne: "partPersoFixeeParId", libelle: "part(s) perso choisie(s)", compter: (id) => db.objectifMensuel.count({ where: { partPersoFixeeParId: id } }) },
  { modele: "ObjectifHebdomadaire", colonne: "partPersoFixeeParId", libelle: "part(s) perso de semaine choisie(s)", compter: (id) => db.objectifHebdomadaire.count({ where: { partPersoFixeeParId: id } }) },
  { modele: "ObjectifSociete", colonne: "fixeParId", libelle: "objectif(s) de société fixé(s)", compter: (id) => db.objectifSociete.count({ where: { fixeParId: id } }) },
  { modele: "ObjectifSocietePeriode", colonne: "fixeParId", libelle: "objectif(s) de société fixé(s) en semaine, trimestre ou année", compter: (id) => db.objectifSocietePeriode.count({ where: { fixeParId: id } }) },
  { modele: "TauxEntonnoir", colonne: "fixeParId", libelle: "taux d'entonnoir fixé(s)", compter: (id) => db.tauxEntonnoir.count({ where: { fixeParId: id } }) },
  { modele: "CalendrierAnnee", colonne: "modifieParId", libelle: "réglage(s) du calendrier modifié(s)", compter: (id) => db.calendrierAnnee.count({ where: { modifieParId: id } }) },
  { modele: "ParametresPilotage", colonne: "modifieParId", libelle: "réglage(s) du pilotage modifié(s)", compter: (id) => db.parametresPilotage.count({ where: { modifieParId: id } }) },
  { modele: "ModeleInformationRgpd", colonne: "modifieParId", libelle: "modèle d'email RGPD modifié", compter: (id) => db.modeleInformationRgpd.count({ where: { modifieParId: id } }) },
  // Les points hebdo (lot 10f) : un point est une trace de travail, qu'on
  // l'ait rempli ou qu'on ait agi sur celui d'un autre.
  { modele: "PointHebdo", colonne: "utilisateurId", libelle: "point(s) hebdo", compter: (id) => db.pointHebdo.count({ where: { utilisateurId: id } }) },
  { modele: "PointHebdo", colonne: "commenteParId", libelle: "point(s) hebdo commenté(s)", compter: (id) => db.pointHebdo.count({ where: { commenteParId: id } }) },
  { modele: "PointHebdo", colonne: "valideParId", libelle: "point(s) hebdo validé(s)", compter: (id) => db.pointHebdo.count({ where: { valideParId: id } }) },
  { modele: "PointHebdo", colonne: "valideALaPlaceDeId", libelle: "point(s) hebdo validé(s) à sa place", compter: (id) => db.pointHebdo.count({ where: { valideALaPlaceDeId: id } }) },
  { modele: "PointHebdo", colonne: "nonConcerneParId", libelle: "point(s) hebdo déclaré(s) non concerné(s)", compter: (id) => db.pointHebdo.count({ where: { nonConcerneParId: id } }) },
  { modele: "PointHebdo", colonne: "rouvertParId", libelle: "point(s) hebdo rouvert(s)", compter: (id) => db.pointHebdo.count({ where: { rouvertParId: id } }) },
  // Les challenges (lot 10g) : les avoir créés ou archivés, en avoir fait
  // partie (individuellement ou dans une équipe) — un participant parti
  // reste dans le classement (règle 31), mais reste une trace pour autant.
  // Lot « Variable » : avoir porté une mission au jour de son D+ (donc une
  // prime), avoir eu un poste, en avoir fixé ou archivé un.
  { modele: "Mission", colonne: "porteurAuDPlusId", libelle: "mission(s) démarrée(s)", compter: (id) => db.mission.count({ where: { porteurAuDPlusId: id } }) },
  { modele: "PosteUtilisateur", colonne: "utilisateurId", libelle: "poste(s) occupé(s)", compter: (id) => db.posteUtilisateur.count({ where: { utilisateurId: id } }) },
  { modele: "PosteUtilisateur", colonne: "fixeParId", libelle: "poste(s) fixé(s)", compter: (id) => db.posteUtilisateur.count({ where: { fixeParId: id } }) },
  { modele: "Bareme", colonne: "modifieParId", libelle: "barème(s) modifié(s)", compter: (id) => db.bareme.count({ where: { modifieParId: id } }) },
  {
    modele: "ParametresFinanciers",
    colonne: "modifieParId",
    libelle: "version(s) des paramètres financiers",
    compter: (id) => db.parametresFinanciers.count({ where: { modifieParId: id } }),
  },
  { modele: "LettreObjectifs", colonne: "utilisateurId", libelle: "lettre(s) d'objectifs", compter: (id) => db.lettreObjectifs.count({ where: { utilisateurId: id } }) },
  { modele: "LettreObjectifs", colonne: "saisieParId", libelle: "lettre(s) d'objectifs saisie(s)", compter: (id) => db.lettreObjectifs.count({ where: { saisieParId: id } }) },
  { modele: "CoutSaisi", colonne: "saisiParId", libelle: "coût(s) de consultant saisi(s)", compter: (id) => db.coutSaisi.count({ where: { saisiParId: id } }) },
  { modele: "JoursVariable", colonne: "saisiParId", libelle: "correction(s) de jours du variable", compter: (id) => db.joursVariable.count({ where: { saisiParId: id } }) },
  { modele: "HnoMensuel", colonne: "saisiParId", libelle: "HNO de mission saisie(s)", compter: (id) => db.hnoMensuel.count({ where: { saisiParId: id } }) },
  { modele: "ValidationVariable", colonne: "valideParId", libelle: "mois de variable validé(s)", compter: (id) => db.validationVariable.count({ where: { valideParId: id } }) },
  { modele: "LigneVariableValidee", colonne: "utilisateurId", libelle: "ligne(s) de variable payée(s)", compter: (id) => db.ligneVariableValidee.count({ where: { utilisateurId: id } }) },
  { modele: "RepriseVariable", colonne: "utilisateurId", libelle: "décision(s) sur une prime non due le concernant", compter: (id) => db.repriseVariable.count({ where: { utilisateurId: id } }) },
  { modele: "RepriseVariable", colonne: "decideParId", libelle: "décision(s) sur une prime non due prise(s)", compter: (id) => db.repriseVariable.count({ where: { decideParId: id } }) },
  { modele: "Poste", colonne: "archiveParId", libelle: "poste(s) archivé(s)", compter: (id) => db.poste.count({ where: { archiveParId: id } }) },
  { modele: "Challenge", colonne: "creeParId", libelle: "challenge(s) créé(s)", compter: (id) => db.challenge.count({ where: { creeParId: id } }) },
  { modele: "Challenge", colonne: "archiveParId", libelle: "challenge(s) archivé(s)", compter: (id) => db.challenge.count({ where: { archiveParId: id } }) },
  { modele: "ChallengeParticipant", colonne: "utilisateurId", libelle: "participation(s) à un challenge", compter: (id) => db.challengeParticipant.count({ where: { utilisateurId: id } }) },
  { modele: "ChallengeEquipeMembre", colonne: "utilisateurId", libelle: "équipe(s) de challenge", compter: (id) => db.challengeEquipeMembre.count({ where: { utilisateurId: id } }) },
  { modele: "AjustementChallenge", colonne: "utilisateurId", libelle: "bonus ou malus de challenge reçu(s)", compter: (id) => db.ajustementChallenge.count({ where: { utilisateurId: id } }) },
  { modele: "AjustementChallenge", colonne: "creeParId", libelle: "bonus ou malus de challenge posé(s)", compter: (id) => db.ajustementChallenge.count({ where: { creeParId: id } }) },
  { modele: "AjustementChallenge", colonne: "archiveParId", libelle: "bonus ou malus de challenge retiré(s)", compter: (id) => db.ajustementChallenge.count({ where: { archiveParId: id } }) },
  // Lot 3b : un problème signalé ou traité, des nouveautés écrites.
  { modele: "Signalement", colonne: "auteurId", libelle: "problème(s) signalé(s)", compter: (id) => db.signalement.count({ where: { auteurId: id } }) },
  { modele: "Signalement", colonne: "traiteParId", libelle: "problème(s) signalé(s) traité(s)", compter: (id) => db.signalement.count({ where: { traiteParId: id } }) },
  { modele: "Nouveaute", colonne: "publieeParId", libelle: "annonce(s) de nouveautés écrite(s)", compter: (id) => db.nouveaute.count({ where: { publieeParId: id } }) },
  // Lot « Qualité ISO 9001 » : le registre des réclamations et des actions.
  { modele: "Reclamation", colonne: "declareeParId", libelle: "réclamation(s) déclarée(s)", compter: (id) => db.reclamation.count({ where: { declareeParId: id } }) },
  { modele: "Reclamation", colonne: "piloteId", libelle: "réclamation(s) pilotée(s)", compter: (id) => db.reclamation.count({ where: { piloteId: id } }) },
  { modele: "Reclamation", colonne: "clotureParId", libelle: "réclamation(s) close(s)", compter: (id) => db.reclamation.count({ where: { clotureParId: id } }) },
  { modele: "Reclamation", colonne: "archiveParId", libelle: "réclamation(s) archivée(s)", compter: (id) => db.reclamation.count({ where: { archiveParId: id } }) },
  { modele: "ActionQualite", colonne: "responsableId", libelle: "action(s) qualité confiée(s)", compter: (id) => db.actionQualite.count({ where: { responsableId: id } }) },
  { modele: "ActionQualite", colonne: "efficaciteVerifieeParId", libelle: "action(s) qualité vérifiée(s)", compter: (id) => db.actionQualite.count({ where: { efficaciteVerifieeParId: id } }) },
  { modele: "ActionQualite", colonne: "archiveParId", libelle: "action(s) qualité archivée(s)", compter: (id) => db.actionQualite.count({ where: { archiveParId: id } }) },
  { modele: "ParametresQualite", colonne: "modifieParId", libelle: "réglage(s) de la qualité modifié(s)", compter: (id) => db.parametresQualite.count({ where: { modifieParId: id } }) },
  { modele: "PointSuivi", colonne: "meneParId", libelle: "point(s) de suivi mené(s)", compter: (id) => db.pointSuivi.count({ where: { meneParId: id } }) },
  { modele: "PointSuivi", colonne: "archiveParId", libelle: "point(s) de suivi archivé(s)", compter: (id) => db.pointSuivi.count({ where: { archiveParId: id } }) },
  { modele: "EnqueteSatisfaction", colonne: "saisieParId", libelle: "enquête(s) de satisfaction saisie(s)", compter: (id) => db.enqueteSatisfaction.count({ where: { saisieParId: id } }) },
  { modele: "Candidat", colonne: "managerId", libelle: "consultant(s) managé(s)", compter: (id) => db.candidat.count({ where: { managerId: id } }) },
  // 09/12/2026 : qui a sourcé (un fait, il ne se transfère pas au départ) et
  // le collègue qui a coopté.
  { modele: "Candidat", colonne: "sourceParId", libelle: "candidat(s) sourcé(s)", compter: (id) => db.candidat.count({ where: { sourceParId: id } }) },
  { modele: "Candidat", colonne: "coopteParUtilisateurId", libelle: "candidat(s) coopté(s)", compter: (id) => db.candidat.count({ where: { coopteParUtilisateurId: id } }) },
  { modele: "ModeleBilan", colonne: "publieParId", libelle: "modèle(s) de bilan publié(s)", compter: (id) => db.modeleBilan.count({ where: { publieParId: id } }) },
  { modele: "BilanAnnuel", colonne: "utilisateurId", libelle: "bilan(s) annuel(s) le concernant", compter: (id) => db.bilanAnnuel.count({ where: { utilisateurId: id } }) },
  { modele: "BilanAnnuel", colonne: "responsableId", libelle: "bilan(s) annuel(s) en responsable", compter: (id) => db.bilanAnnuel.count({ where: { responsableId: id } }) },
  { modele: "BilanAnnuel", colonne: "valideCollaborateurParId", libelle: "validation(s) de bilan enregistrée(s)", compter: (id) => db.bilanAnnuel.count({ where: { valideCollaborateurParId: id } }) },
  { modele: "BilanAnnuel", colonne: "valideResponsableParId", libelle: "bilan(s) validé(s)", compter: (id) => db.bilanAnnuel.count({ where: { valideResponsableParId: id } }) },
  { modele: "BilanAnnuel", colonne: "rouvertParId", libelle: "bilan(s) rouvert(s)", compter: (id) => db.bilanAnnuel.count({ where: { rouvertParId: id } }) },
  { modele: "ReponseBilan", colonne: "auteurId", libelle: "rubrique(s) de bilan écrite(s)", compter: (id) => db.reponseBilan.count({ where: { auteurId: id } }) },
  { modele: "EntretienParcours", colonne: "utilisateurId", libelle: "entretien(s) de parcours le concernant", compter: (id) => db.entretienParcours.count({ where: { utilisateurId: id } }) },
  { modele: "EntretienParcours", colonne: "meneParId", libelle: "entretien(s) de parcours mené(s)", compter: (id) => db.entretienParcours.count({ where: { meneParId: id } }) },
  { modele: "EntretienParcours", colonne: "archiveParId", libelle: "entretien(s) de parcours archivé(s)", compter: (id) => db.entretienParcours.count({ where: { archiveParId: id } }) },
  { modele: "Formation", colonne: "utilisateurId", libelle: "formation(s) suivie(s)", compter: (id) => db.formation.count({ where: { utilisateurId: id } }) },
  { modele: "Formation", colonne: "saisieParId", libelle: "formation(s) saisie(s)", compter: (id) => db.formation.count({ where: { saisieParId: id } }) },
  { modele: "Formation", colonne: "archiveParId", libelle: "formation(s) archivée(s)", compter: (id) => db.formation.count({ where: { archiveParId: id } }) },
  // 09/12/2026 — indicateurs qualité MGT-TAB-001.
  { modele: "VisiteMedicale", colonne: "utilisateurId", libelle: "visite(s) médicale(s) le concernant", compter: (id) => db.visiteMedicale.count({ where: { utilisateurId: id } }) },
  { modele: "VisiteMedicale", colonne: "saisieParId", libelle: "visite(s) médicale(s) saisie(s)", compter: (id) => db.visiteMedicale.count({ where: { saisieParId: id } }) },
  { modele: "EnqueteInterne", colonne: "saisieParId", libelle: "enquête(s) interne(s) saisie(s)", compter: (id) => db.enqueteInterne.count({ where: { saisieParId: id } }) },
  { modele: "ReunionQualite", colonne: "creeParId", libelle: "réunion(s) qualité saisie(s)", compter: (id) => db.reunionQualite.count({ where: { creeParId: id } }) },
  { modele: "ParticipantReunionQualite", colonne: "utilisateurId", libelle: "participation(s) à une réunion qualité", compter: (id) => db.participantReunionQualite.count({ where: { utilisateurId: id } }) },
  { modele: "DecisionQualite", colonne: "responsableId", libelle: "décision(s) qualité à mener", compter: (id) => db.decisionQualite.count({ where: { responsableId: id } }) },
  { modele: "MiseAJourRisques", colonne: "saisieParId", libelle: "mise(s) à jour du registre des risques", compter: (id) => db.miseAJourRisques.count({ where: { saisieParId: id } }) },
  { modele: "ReglageIndicateurQualite", colonne: "piloteId", libelle: "indicateur(s) qualité pilotés", compter: (id) => db.reglageIndicateurQualite.count({ where: { piloteId: id } }) },
  { modele: "ReglageIndicateurQualite", colonne: "modifieParId", libelle: "réglage(s) d'indicateur qualité", compter: (id) => db.reglageIndicateurQualite.count({ where: { modifieParId: id } }) },
  { modele: "SaisieIndicateurQualite", colonne: "saisieParId", libelle: "chiffre(s) mensuel(s) qualité saisi(s)", compter: (id) => db.saisieIndicateurQualite.count({ where: { saisieParId: id } }) },
  { modele: "PieceDossierIso", colonne: "modifieParId", libelle: "pièce(s) du dossier ISO modifiée(s)", compter: (id) => db.pieceDossierIso.count({ where: { modifieParId: id } }) },
  { modele: "PieceDossierIso", colonne: "archiveParId", libelle: "pièce(s) du dossier ISO archivée(s)", compter: (id) => db.pieceDossierIso.count({ where: { archiveParId: id } }) },
  { modele: "GrilleEvaluation", colonne: "creeParId", libelle: "grille(s) d'évaluation publiée(s)", compter: (id) => db.grilleEvaluation.count({ where: { creeParId: id } }) },
  { modele: "EvaluationPrestataire", colonne: "evaluateurId", libelle: "évaluation(s) de prestataire faite(s)", compter: (id) => db.evaluationPrestataire.count({ where: { evaluateurId: id } }) },
  { modele: "EvaluationPrestataire", colonne: "archiveParId", libelle: "évaluation(s) de prestataire archivée(s)", compter: (id) => db.evaluationPrestataire.count({ where: { archiveParId: id } }) },
  { modele: "EnqueteSatisfaction", colonne: "archiveParId", libelle: "enquête(s) de satisfaction archivée(s)", compter: (id) => db.enqueteSatisfaction.count({ where: { archiveParId: id } }) },
  // Personnelles : elles partent avec la fiche. Les sociétés d'une personne
  // et ses référents disent QUI elle est, pas ce qu'elle a fait — la base les
  // emporte d'ailleurs avec elle (`onDelete: Cascade`).
  { modele: "UtilisateurSociete", colonne: "utilisateurId", libelle: "rattachement(s) à une société", personnelle: true, compter: (id) => db.utilisateurSociete.count({ where: { utilisateurId: id } }) },
  { modele: "SocieteReferent", colonne: "utilisateurId", libelle: "société(s) dont il est référent", personnelle: true, compter: (id) => db.societeReferent.count({ where: { utilisateurId: id } }) },
  { modele: "ConnexionMicrosoft", colonne: "utilisateurId", libelle: "connexion Microsoft", personnelle: true, compter: (id) => db.connexionMicrosoft.count({ where: { utilisateurId: id } }) },
  { modele: "VueFinanciere", colonne: "creeParId", libelle: "vue(s) financière(s) mise(s) de côté", personnelle: true, compter: (id) => db.vueFinanciere.count({ where: { creeParId: id } }) },
  // Lot « Flunter » : sa dernière relecture d'appels et ses campagnes d'appel
  // — des outils de travail à lui ; l'envoi lui-même reste au journal.
  { modele: "LectureFlunter", colonne: "utilisateurId", libelle: "relecture Flunter", personnelle: true, compter: (id) => db.lectureFlunter.count({ where: { utilisateurId: id } }) },
  { modele: "AppelFlunterInconnu", colonne: "utilisateurId", libelle: "appel(s) Flunter à rattacher", personnelle: true, compter: (id) => db.appelFlunterInconnu.count({ where: { utilisateurId: id } }) },
  // 18/12/2026 : les rendez-vous Outlook qu'il a écartés de SON agenda.
  { modele: "RdvOutlookTraite", colonne: "utilisateurId", libelle: "rendez-vous Outlook écarté(s)", personnelle: true, compter: (id) => db.rdvOutlookTraite.count({ where: { utilisateurId: id } }) },
  { modele: "CampagneFlunter", colonne: "utilisateurId", libelle: "campagne(s) Flunter", personnelle: true, compter: (id) => db.campagneFlunter.count({ where: { utilisateurId: id } }) },
  // Lot « Listes par BM » 3 (16/12/2026) : à qui correspondent ses appels
  // Flunter — un réglage qui part avec lui ; les appels relus pour l'équipe et
  // leur provenance, eux, sont des faits.
  { modele: "CorrespondanceFlunter", colonne: "utilisateurId", libelle: "correspondance Flunter", personnelle: true, compter: (id) => db.correspondanceFlunter.count({ where: { utilisateurId: id } }) },
  // 19/12/2026 : référent d'une région — un réglage d'information, qui part
  // avec lui (au journal, la trace de qui l'a posé reste).
  { modele: "ReferentRegion", colonne: "utilisateurId", libelle: "région(s) dont il est référent", personnelle: true, compter: (id) => db.referentRegion.count({ where: { utilisateurId: id } }) },
  { modele: "ReservationTerritoire", colonne: "utilisateurId", libelle: "département(s) qui lui sont réservés", personnelle: true, compter: (id) => db.reservationTerritoire.count({ where: { utilisateurId: id } }) },
  { modele: "AppelFlunterSansAuteur", colonne: "traiteParId", libelle: "appel(s) Flunter dont il a confirmé l'auteur", compter: (id) => db.appelFlunterSansAuteur.count({ where: { traiteParId: id } }) },
  { modele: "AppelFlunterSansAuteur", colonne: "auteurId", libelle: "appel(s) Flunter dont il est l'auteur confirmé", compter: (id) => db.appelFlunterSansAuteur.count({ where: { auteurId: id } }) },
  { modele: "ProvenanceAppelFlunter", colonne: "bmId", libelle: "appel(s) Flunter passés sur une de ses listes", compter: (id) => db.provenanceAppelFlunter.count({ where: { bmId: id } }) },
];

/**
 * Les champs du journal dont la VALEUR est un utilisateur — « Propriétaire :
 * Camille → Thomas ». Une personne qui n'a plus aucune fiche peut encore y
 * figurer comme ancienne propriétaire : la supprimer ferait afficher un
 * identifiant à la place de son nom. Calculés depuis `CHAMPS_SUIVIS`, pour
 * qu'un champ ajouté demain soit compté sans qu'on y pense.
 */
function champsQuiDesignentUnUtilisateur(): { objet: ObjetJournalise; champ: string; multiple: boolean }[] {
  return OBJETS_JOURNALISES.flatMap(({ valeur: objet }) =>
    Object.entries(CHAMPS_SUIVIS[objet]).flatMap(([champ, description]) =>
      description.genre === "lien" && description.vers === "utilisateur"
        ? [{ objet, champ, multiple: description.multiple === true }]
        : [],
    ),
  );
}

export type Trace = { libelle: string; nombre: number };

/** Tout ce qui désigne cette personne ailleurs que sur sa propre fiche. */
export async function lireTraces(id: string): Promise<Trace[]> {
  const parReference = await Promise.all(
    REFERENCES_A_UN_UTILISATEUR.filter((reference) => !reference.personnelle).map(
      async (reference) => ({ libelle: reference.libelle, nombre: await reference.compter(id) }),
    ),
  );

  const citations = await db.journalModification.count({
    where: {
      // Une liste d'identifiants (`multiple`, les participants d'un challenge)
      // le cite aussi : on y cherche l'identifiant, qui ne se confond avec
      // aucun autre (cuid).
      OR: champsQuiDesignentUnUtilisateur().map(({ objet, champ, multiple }) =>
        multiple
          ? { objet, champ, OR: [{ ancienneValeur: { contains: id } }, { nouvelleValeur: { contains: id } }] }
          : { objet, champ, OR: [{ ancienneValeur: id }, { nouvelleValeur: id }] },
      ),
    },
  });

  return [...parReference, { libelle: "mention(s) au journal", nombre: citations }].filter(
    (trace) => trace.nombre > 0,
  );
}

// -----------------------------------------------------------------------------
//  Garde-fous communs
// -----------------------------------------------------------------------------

/**
 * Le nom retapé doit être celui de la fiche. Comparé sans tenir compte des
 * majuscules, des accents ni des espaces : on veut s'assurer que la personne
 * sait QUI elle touche, pas lui faire échouer une dictée.
 */
function confirmationValide(confirmation: string, fiche: { prenom: string; nom: string }): boolean {
  return normaliser(confirmation) === normaliser(nomComplet(fiche.prenom, fiche.nom));
}

function refusConfirmation(fiche: { prenom: string; nom: string }): EchecService {
  return echec(
    `Le nom retapé ne correspond pas : tapez « ${nomComplet(fiche.prenom, fiche.nom)} » pour confirmer.`,
    { confirmation: ["Le nom ne correspond pas."] },
  );
}

function refusSoiMeme(id: string, contexte: Contexte): EchecService | null {
  if (id !== contexte.utilisateurId) return null;
  return echec("Vous ne pouvez pas organiser votre propre départ : demandez-le à quelqu'un qui gère les utilisateurs.");
}

// -----------------------------------------------------------------------------
//  Ce que l'écran montre avant de confirmer
// -----------------------------------------------------------------------------

/** Ce que l'assistant de départ déplace, dans l'ordre de l'écran. */
export type PortefeuilleAuDepart = {
  COMPTE: number;
  CONTACT: number;
  BESOIN: number;
  CANDIDAT: number;
  POSITIONNEMENT: number;
  /** Missions À DÉMARRER et EN COURS : une mission close garde son porteur. */
  MISSION: number;
  /** Tâches À FAIRE : une tâche faite ou annulée est de l'histoire. */
  TACHE: number;
  /** Ses n-1 dans l'organigramme. */
  EQUIPE: number;
  AGENCE: number;
  /** Lot « Qualité ISO 9001 » : réclamations non closes qu'il pilote, actions pas faites qu'il porte. */
  RECLAMATION: number;
  ACTION_QUALITE: number;
};

/** Statuts d'une mission qui passe au repreneur. */
const MISSIONS_VIVANTES = ["A_DEMARRER", "EN_COURS"];

export type FicheDepart = {
  utilisateur: {
    id: string;
    prenom: string;
    nom: string;
    email: string;
    actif: boolean;
    anonymiseLe: Date | null;
  };
  portefeuille: PortefeuilleAuDepart;
  traces: Trace[];
  /** Le refus qui s'appliquerait à tout geste : soi-même, dernier fondateur. */
  refus: string | null;
  repreneurs: { id: string; libelle: string }[];
};

export async function lireDepart(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<FicheDepart>> {
  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  const utilisateur = await db.utilisateur.findUnique({
    where: { id },
    select: { id: true, prenom: true, nom: true, email: true, actif: true, anonymiseLe: true },
  });
  if (!utilisateur) return echecIntrouvable("Cet utilisateur n'existe plus.");

  const [portefeuille, traces, refus, repreneurs] = await Promise.all([
    compterAuDepart(id),
    lireTraces(id),
    refusCommun(id, contexte),
    db.utilisateur.findMany({
      where: { actif: true, id: { not: id } },
      orderBy: [{ nom: "asc" }, { prenom: "asc" }],
      select: { id: true, prenom: true, nom: true, intitulePoste: true },
    }),
  ]);

  return reussite({
    utilisateur,
    portefeuille,
    traces,
    refus: refus?.message ?? null,
    repreneurs: repreneurs.map((personne) => ({
      id: personne.id,
      libelle: personne.intitulePoste
        ? `${nomComplet(personne.prenom, personne.nom)} — ${personne.intitulePoste}`
        : nomComplet(personne.prenom, personne.nom),
    })),
  });
}

/**
 * Les refus communs aux trois gestes. Dans l'ordre : soi-même, le compte
 * créateur (lui seul le touche, 09/12/2026), Admin CRM (désactiver, faire
 * partir ou supprimer qui la porte est réservé au créateur, sans quoi ce
 * serait un détour pour la lui retirer), puis le dernier fondateur. Les deux
 * derniers garde-fous sont DISTINCTS : le compte créateur protège une
 * personne, le dernier fondateur protège le CRM.
 */
async function refusCommun(id: string, contexte: Contexte): Promise<EchecService | null> {
  const soiMeme = refusSoiMeme(id, contexte);
  if (soiMeme) return soiMeme;
  const createur = await refusSurLeCreateur(id, contexte);
  if (createur) return createur;
  const fiche = await db.utilisateur.findUnique({ where: { id }, select: { habilitationId: true } });
  const admin = await refusSurAdminCrm([fiche?.habilitationId], contexte);
  if (admin) return admin;
  return refusDernierFondateur(id, contexte);
}

async function compterAuDepart(id: string): Promise<PortefeuilleAuDepart> {
  const [base, missions, taches, equipe, agences, reclamations, actions] = await Promise.all([
    compterPortefeuille(id),
    db.mission.count({ where: { proprietaireId: id, statut: { in: MISSIONS_VIVANTES } } }),
    db.tache.count({ where: { assigneAId: id, statut: "A_FAIRE" } }),
    db.utilisateur.count({ where: { responsableId: id } }),
    db.agence.count({ where: { responsableId: id } }),
    db.reclamation.count({ where: { piloteId: id, statut: { in: RECLAMATIONS_OUVERTES } } }),
    db.actionQualite.count({ where: { responsableId: id, realiseeLe: null, archiveLe: null } }),
  ]);
  return { ...base, MISSION: missions, TACHE: taches, EQUIPE: equipe, AGENCE: agences, RECLAMATION: reclamations, ACTION_QUALITE: actions };
}

// -----------------------------------------------------------------------------
//  1. Supprimer
// -----------------------------------------------------------------------------

/**
 * Supprime DÉFINITIVEMENT une fiche qui n'a laissé aucune trace.
 *
 * Une personne active peut l'être : c'est le cas d'une invitation faite par
 * erreur, qu'on n'a pas à désactiver d'abord. Seule trace tolérée, l'histoire
 * de sa propre fiche — qui l'a invitée, et quand — : elle reste au journal,
 * suivie d'une ligne « Suppression » qui porte son nom.
 */
export async function supprimerUtilisateur(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaConfirmationNom.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  const fiche = await db.utilisateur.findUnique({
    where: { id },
    select: { id: true, prenom: true, nom: true, email: true },
  });
  if (!fiche) return echecIntrouvable("Cet utilisateur n'existe plus.");

  const refus = await refusCommun(id, contexte);
  if (refus) return refus;

  const traces = await lireTraces(id);
  if (traces.length > 0) {
    return echecEtat(
      `${nomComplet(fiche.prenom, fiche.nom)} a un historique (${traces
        .map((trace) => `${trace.nombre} ${trace.libelle}`)
        .join(", ")}) : organisez son départ plutôt que de le supprimer.`,
    );
  }

  if (!confirmationValide(analyse.data.confirmation, fiche)) return refusConfirmation(fiche);

  await db.$transaction(async (transaction) => {
    // Ses données personnelles d'abord : la connexion Microsoft est en
    // `Restrict`, et ses vues mises de côté ne servent à personne d'autre.
    await transaction.connexionMicrosoft.deleteMany({ where: { utilisateurId: id } });
    await transaction.vueFinanciere.deleteMany({ where: { creeParId: id } });
    await transaction.lectureFlunter.deleteMany({ where: { utilisateurId: id } });
    await transaction.appelFlunterInconnu.deleteMany({ where: { utilisateurId: id } });
    await transaction.rdvOutlookTraite.deleteMany({ where: { utilisateurId: id } });
    await transaction.campagneFlunter.deleteMany({ where: { utilisateurId: id } });
    await transaction.correspondanceFlunter.updateMany({ where: { utilisateurId: id }, data: { utilisateurId: null } });
    await transaction.utilisateur.delete({ where: { id } });
    await journaliserSuppression(
      transaction,
      "UTILISATEUR",
      id,
      `${nomComplet(fiche.prenom, fiche.nom)} <${fiche.email}>`,
      contexte,
    );
  });

  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  2. Organiser un départ
// -----------------------------------------------------------------------------

/**
 * Passe à `versId` tout ce que porte la personne, puis la désactive. En UNE
 * transaction : un départ à moitié fait laisserait des fiches à quelqu'un qui
 * ne peut plus se connecter, sans dire lesquelles.
 *
 * Une fiche DÉJÀ désactivée passe aussi par ici : c'est ainsi qu'on rend ce
 * qu'elle portait encore — le cas des comptes désactivés avant ce lot.
 */
export async function organiserDepart(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<PortefeuilleAuDepart>> {
  const analyse = schemaDepart.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  const { versId } = analyse.data;
  if (versId === id) return echec("Choisissez une autre personne que celle qui part.");

  // Relue COMPLÈTE : c'est elle que le journal compare à la désactivation.
  const fiche = await db.utilisateur.findUnique({ where: { id } });
  if (!fiche) return echecIntrouvable("Cet utilisateur n'existe plus.");
  if (fiche.anonymiseLe) return echecEtat("Cette fiche a été anonymisée : elle ne porte plus rien.");

  const refus = await refusCommun(id, contexte);
  if (refus) return refus;

  const repreneur = await db.utilisateur.findUnique({
    where: { id: versId },
    select: { id: true, prenom: true, nom: true, actif: true, responsableId: true },
  });
  if (!repreneur) return echecIntrouvable("La personne qui reprend n'existe plus.");
  if (!repreneur.actif) {
    return echec(`${nomComplet(repreneur.prenom, repreneur.nom)} est désactivé : choisissez quelqu'un en poste.`);
  }

  // Même règle que la réattribution d'un portefeuille : on ne transfère
  // qu'entre deux personnes de son périmètre (règle 17).
  const perimetre = await perimetreDe(contexte);
  const dansLePerimetre = (cible: string) => perimetre.total || perimetre.utilisateurIds.includes(cible);
  if (!dansLePerimetre(id) || !dansLePerimetre(versId)) {
    return echec("Vous ne pouvez organiser un départ qu'entre deux personnes de votre périmètre.");
  }

  // L'équipe passe sous le repreneur. Si le repreneur est lui-même SOUS l'un
  // de ces n-1, le rattachement fermerait une boucle (règle 17) : on le dit
  // avant d'écrire quoi que ce soit.
  const equipe = await db.utilisateur.findMany({ where: { responsableId: id } });
  // Le départ change le responsable de chaque n-1 : celui du compte créateur
  // ne change que par lui-même (09/12/2026).
  for (const membre of equipe) {
    const refusCreateur = await refusSurLeCreateur(membre.id, contexte);
    if (refusCreateur) {
      return echec(
        `${nomComplet(membre.prenom, membre.nom)} dépend de cette personne, et son responsable ne change que par lui-même : demandez-lui de changer son rattachement d'abord.`,
      );
    }
  }
  for (const membre of equipe) {
    if (membre.id === versId) continue;
    if ((await descendanceDe(membre.id)).includes(versId)) {
      return echec(
        `${nomComplet(repreneur.prenom, repreneur.nom)} dépend de ${nomComplet(membre.prenom, membre.nom)} : choisissez quelqu'un qui n'est pas dans son équipe, ou réorganisez d'abord l'organigramme.`,
      );
    }
  }

  if (!confirmationValide(analyse.data.confirmation, fiche)) return refusConfirmation(fiche);

  const bilan = await db.$transaction(async (transaction) => {
    const base = await transfererPortefeuille(transaction, id, versId, contexte);
    const missions = await transfererMissions(transaction, id, versId, contexte);
    const taches = await transfererTaches(transaction, id, versId, contexte);
    const agences = await transfererAgences(transaction, id, versId, contexte);
    const qualite = await transfererQualite(transaction, id, versId, contexte);

    let membres = 0;
    for (const membre of equipe) {
      // Le repreneur qui était lui-même n-1 prend la place de celui qui part
      // dans la pyramide : il remonte d'un cran, au lieu de dépendre d'une
      // personne qui n'est plus là.
      const nouveauResponsable = membre.id === versId ? fiche.responsableId : versId;
      const modifie = await transaction.utilisateur.update({
        where: { id: membre.id },
        data: { responsableId: nouveauResponsable },
      });
      await journaliserModification(transaction, "UTILISATEUR", membre.id, membre, modifie, contexte);
      membres += 1;
    }

    // Le jeton chiffré d'une personne partie n'a plus de raison d'exister :
    // c'est une donnée technique, ni archivée ni journalisée (règle 25).
    await transaction.connexionMicrosoft.deleteMany({ where: { utilisateurId: id } });

    if (fiche.actif) {
      const desactivee = await transaction.utilisateur.update({ where: { id }, data: { actif: false } });
      await journaliserModification(transaction, "UTILISATEUR", id, fiche, desactivee, contexte);
    }

    return { ...base, MISSION: missions, TACHE: taches, EQUIPE: membres, AGENCE: agences, ...qualite };
  });

  return reussite(bilan);
}

async function transfererMissions(
  transaction: ClientTransaction,
  deId: string,
  versId: string,
  contexte: Contexte,
): Promise<number> {
  // UNE MISSION CLOSE GARDE SON PORTEUR : la changer ferait passer à un autre
  // le chiffre d'affaires qu'elle a rapporté, dans tous les tableaux de bord
  // par ingénieur d'affaires. Elle reste visible de son responsable, puisqu'un
  // désactivé reste dans la pyramide.
  const missions = await transaction.mission.findMany({
    where: { proprietaireId: deId, statut: { in: MISSIONS_VIVANTES } },
  });
  for (const mission of missions) {
    const modifiee = await transaction.mission.update({
      where: { id: mission.id },
      data: { proprietaireId: versId },
    });
    await journaliserModification(transaction, "MISSION", mission.id, mission, modifiee, contexte);
  }
  return missions.length;
}

async function transfererTaches(
  transaction: ClientTransaction,
  deId: string,
  versId: string,
  contexte: Contexte,
): Promise<number> {
  // Les tâches À FAIRE seulement : une tâche faite dit qui l'a faite.
  const taches = await transaction.tache.findMany({ where: { assigneAId: deId, statut: "A_FAIRE" } });
  for (const tache of taches) {
    const modifiee = await transaction.tache.update({
      where: { id: tache.id },
      data: { assigneAId: versId },
    });
    await journaliserModification(transaction, "TACHE", tache.id, tache, modifiee, contexte);
  }
  return taches.length;
}

async function transfererAgences(
  transaction: ClientTransaction,
  deId: string,
  versId: string,
  contexte: Contexte,
): Promise<number> {
  const agences = await transaction.agence.findMany({ where: { responsableId: deId } });
  for (const agence of agences) {
    const modifiee = await transaction.agence.update({
      where: { id: agence.id },
      data: { responsableId: versId },
    });
    await journaliserModification(transaction, "AGENCE", agence.id, agence, modifiee, contexte);
  }
  return agences.length;
}

/** Les réclamations qu'on ne considère pas closes. */
const RECLAMATIONS_OUVERTES = ["OUVERTE", "ANALYSEE"];

/**
 * Lot « Qualité ISO 9001 » : ce qui RESTE À FAIRE au registre passe au
 * repreneur — le pilotage des réclamations non closes, et les actions pas
 * encore faites. Une réclamation close et une action faite gardent leur
 * auteur : elles disent qui a décidé, qui a agi.
 */
async function transfererQualite(
  transaction: ClientTransaction,
  deId: string,
  versId: string,
  contexte: Contexte,
): Promise<{ RECLAMATION: number; ACTION_QUALITE: number }> {
  const reclamations = await transaction.reclamation.findMany({
    where: { piloteId: deId, statut: { in: RECLAMATIONS_OUVERTES } },
  });
  for (const reclamation of reclamations) {
    const modifiee = await transaction.reclamation.update({ where: { id: reclamation.id }, data: { piloteId: versId } });
    await journaliserModification(transaction, "RECLAMATION", reclamation.id, reclamation, modifiee, contexte);
  }
  const actions = await transaction.actionQualite.findMany({
    where: { responsableId: deId, realiseeLe: null, archiveLe: null },
  });
  for (const action of actions) {
    const modifiee = await transaction.actionQualite.update({ where: { id: action.id }, data: { responsableId: versId } });
    await journaliserModification(transaction, "ACTION_QUALITE", action.id, action, modifiee, contexte);
  }
  // Q3b : les consultants qu'il manageait, et les bilans qu'il devait encore
  // valider. Un bilan validé garde son responsable : il dit qui a signé.
  const consultants = await transaction.candidat.findMany({ where: { managerId: deId } });
  for (const consultant of consultants) {
    const modifie = await transaction.candidat.update({ where: { id: consultant.id }, data: { managerId: versId } });
    await journaliserModification(transaction, "CANDIDAT", consultant.id, consultant, modifie, contexte);
  }
  const bilans = await transaction.bilanAnnuel.findMany({ where: { responsableId: deId, statut: { not: "VALIDE" } } });
  for (const bilan of bilans) {
    const modifie = await transaction.bilanAnnuel.update({ where: { id: bilan.id }, data: { responsableId: versId } });
    await journaliserModification(transaction, "BILAN_ANNUEL", bilan.id, bilan, modifie, contexte);
  }
  return { RECLAMATION: reclamations.length, ACTION_QUALITE: actions.length };
}
