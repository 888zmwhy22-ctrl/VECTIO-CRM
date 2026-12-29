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
  AUTORISATIONS_TRAVAIL,
  DELAIS_DISPONIBILITE,
  NATIONALITES,
  TYPES_ACQUISITION,
  AVIS_ENTRETIEN,
  ETAPES_BUSINESS,
  ETAPES_POSITIONNEMENT,
  ETAPES_RECRUTEMENT,
  MOTIFS_ANNULATION_MISSION,
  MOTIFS_FIN_MISSION,
  MOTIFS_NO_GO,
  MOBILITES,
  MOTIFS_REFUS,
  PRIORITES,
  SENIORITES,
  SOURCES_CANDIDAT,
  REPONSES_AO,
  RESULTATS_AO,
  TYPES_ENQUETE_INTERNE,
  TYPES_REUNION_QUALITE,
  STATUTS_DECISION_QUALITE,
  STATUTS_CANDIDAT,
  STATUTS_MISSION,
  UNITES_ASTREINTE,
  TYPES_CONTRAT,
  TYPES_DOCUMENT,
  STATUTS_DOCUMENT,
  SENS_ACTIVITE,
  SOURCES_CONTACT,
  STATUTS_BESOIN,
  STATUTS_BESOIN_HISTORIQUES,
  MOTIFS_CLOTURE_BESOIN,
  ETATS_RENDEZ_VOUS,
  NATURES_COMPTE,
  ISSUES_APPEL,
  PERIODICITES_OBJECTIF,
  INDICATEURS_OBJECTIF,
  INDICATEURS_OBJECTIF_RETIRES,
  ECHELLES_SAISIE_OBJECTIF,
  ORIGINES_RYTHME_OBJECTIF,
  ORIGINES_OBJECTIF_MENSUEL,
  SOURCES_REGLEMENT,
  TYPES_POSTE_CHARGE,
  STATUTS_CRA,
  STATUTS_FACTURE,
  JOURS_POINT_HEBDO,
  STATUTS_POINT_HEBDO,
  MOTIFS_NON_CONCERNE,
  STATUTS_COMPTE,
  STATUTS_CONTACT,
  STATUTS_TACHE,
  TELETRAVAIL,
  TYPES_ACTIVITE,
  TYPES_COMPTE,
  libelle,
  DECISIONS_PRIME_NON_DUE,
  NIVEAUX_ACCES,
  STATUTS_ACCES,
  STATUTS_ACCORD_DEMARRAGE,
  VISIBILITES_CHALLENGE,
  MODES_CHALLENGE,
  CALCULS_EQUIPE_CHALLENGE,
  PERIODES_CHALLENGE,
  TYPES_RECLAMATION,
  ORIGINES_RECLAMATION,
  GRAVITES_RECLAMATION,
  STATUTS_RECLAMATION,
  NATURES_ACTION_QUALITE,
  AVEC_QUI_POINT_SUIVI,
  SIGNAUX_POINT_SUIVI,
  MOTIFS_ENQUETE,
  MOYENS_RECUEIL_ENQUETE,
  MOTIFS_EVALUATION,
  STATUTS_BILAN,
  TYPES_ENTRETIEN_PARCOURS,
  CONCLUSIONS_EVALUATION,
  ROLES_INFLUENCE,
  FAMILLES_DIRECTION,
  NIVEAUX_RELATION,
  ACCORDS_REFERENCE,
  STATUTS_REFERENCE,
  STATUTS_RECRUTEMENT_CLIENT,
  ETAPES_RECRUTEMENT_CLIENT,
  type EntreeReferentiel,
  type ObjetJournalise,
  CONDITIONS_STATUT,
  CONTRATS_TRAVAIL,
  ETAPES_MODELE,
  MOTIFS_CDD,
  STATUTS_CADRE,
} from "@/lib/referentiels";
import { ACCUEILS, PORTEES, VUES_PILOTAGE } from "@/lib/permissions";
import { formaterDate, formaterDateHeure } from "@/lib/utils";
import { euros } from "@/lib/baremes";

/** Fiche vers laquelle pointe un champ de rattachement. */
export type CibleLien =
  | "compte"
  | "contact"
  | "besoin"
  | "utilisateur"
  | "candidat"
  | "agence"
  | "mission"
  | "habilitation"
  /** Lot 9d : une société, désignée par son code (table `societes`). */
  | "societe"
  /** Lot « Variable » : un poste, nommé par son libellé actuel. */
  | "poste";

export type DescriptionChamp = { libelle: string } & (
  | { genre: "texte" | "nombre" | "montant" | "booleen" | "date" | "dateHeure" }
  | { genre: "referentiel"; referentiel: readonly EntreeReferentiel<string>[] }
  /**
   * `multiple` (18/12/2026) : la valeur est une LISTE d'identifiants, triés et
   * séparés par « , » — les participants d'un challenge. Chacun se traduit en
   * nom à l'affichage, comme un lien seul : un partant anonymisé change de nom
   * partout, jusque dans cette liste (règle 31).
   */
  | { genre: "lien"; vers: CibleLien; multiple?: boolean }
);

const texte = (libelleChamp: string): DescriptionChamp => ({ libelle: libelleChamp, genre: "texte" });

/** Les identifiants d'une valeur de lien `multiple`, dans l'ordre stocké. */
export const SEPARER_LIENS = (valeur: string): string[] => valeur.split(",").map((id) => id.trim()).filter(Boolean);
/** L'écriture d'une liste d'identifiants : triée, pour qu'un même ensemble donne la même valeur. */
export const JOINDRE_LIENS = (ids: readonly string[]): string => [...new Set(ids)].sort().join(", ");
const nombre = (libelleChamp: string): DescriptionChamp => ({ libelle: libelleChamp, genre: "nombre" });
/** Un entier de CENTIMES, lu en euros (« 52 000 € ») — règle 27. */
const montant = (libelleChamp: string): DescriptionChamp => ({ libelle: libelleChamp, genre: "montant" });
const date = (libelleChamp: string): DescriptionChamp => ({ libelle: libelleChamp, genre: "date" });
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
    siret: texte("SIRET"),
    linkedinId: texte("Identifiant LinkedIn"),
    statut: referentiel("Statut", STATUTS_COMPTE),
    typeCompte: referentiel("Type", TYPES_COMPTE),
    secteur: texte("Secteur"),
    // Aide à l'appel : « même secteur » = même code NAF.
    codeNaf: texte("Code NAF"),
    referenceCitable: { libelle: "Référence citable", genre: "booleen" },
    effectif: texte("Effectif"),
    chiffreAffaires: texte("Chiffre d'affaires"),
    adresse: texte("Adresse"),
    codePostal: texte("Code postal"),
    ville: texte("Ville"),
    pays: texte("Pays"),
    compteParentId: lien("Maison-mère", "compte"),
    proprietaireId: lien("Propriétaire", "utilisateur"),
    // Lot 9d : la société décide de qui voit la fiche (règle 32).
    entite: lien("Société", "societe"),
    notes: texte("Notes"),
    // Lot 10a : elle change l'étiquette de tous les rendez-vous à venir.
    dejaClientAvantCrm: { libelle: "Déjà client avant le CRM", genre: "booleen" },
    // Lot « Intelligence de compte » : sortent le compte du classement.
    marchesPublics: { libelle: "Secteur public ou marchés publics", genre: "booleen" },
    exceptionMarchesPublics: { libelle: "Exception : à travailler malgré les marchés publics", genre: "booleen" },
    // Pas une colonne : la DÉCISION prise devant un compte au nom voisin
    // (action DECISION, `journaliserDecision`). Son libellé vit ici.
    ressemblance: texte("Ressemblance avec un compte existant"),
    // Correctif « import des panels » : pas une colonne mais la liste triée
    // des étiquettes, que l'import compare avant et après en posant
    // « Recours à la prestation constaté ».
    etiquettes: texte("Étiquettes"),
  },
  CONTACT: {
    prenom: texte("Prénom"),
    nom: texte("Nom"),
    email: texte("Email"),
    emailPerso: texte("Email personnel"),
    telephone: texte("Téléphone"),
    mobile: texte("Mobile"),
    mobilePerso: texte("Mobile personnel"),
    enrichiSansResultatLe: { libelle: "Enrichissement sans résultat le", genre: "dateHeure" },
    linkedinUrl: texte("LinkedIn"),
    intitulePoste: texte("Poste"),
    departement: texte("Département"),
    seniorite: referentiel("Séniorité", SENIORITES),
    localisation: texte("Localisation"),
    codePostal: texte("Code postal"),
    compteId: lien("Entreprise", "compte"),
    managerId: lien("Manager", "contact"),
    statut: referentiel("Statut", STATUTS_CONTACT),
    scoreIcp: nombre("Score ICP"),
    proprietaireId: lien("Propriétaire", "utilisateur"),
    // Lot 9d : la société décidait de qui voit la fiche (règle 32). Gardée
    // pour relire les anciennes lignes ; depuis le 11/12/2026, la liaison
    // `contacts_societes` décide, et elle se journalise ci-dessous.
    entite: lien("Société", "societe"),
    // Pas une colonne : les sociétés du contact, codes triés, avant et après
    // (`modifierSocietesContact`), comme les étiquettes et les listes.
    societesContact: texte("Sociétés"),
    notes: texte("Notes"),
    source: referentiel("Source", SOURCES_CONTACT),
    dateCollecte: { libelle: "Date de collecte", genre: "dateHeure" },
    optOut: { libelle: "Opposition au démarchage", genre: "booleen" },
    optOutLe: { libelle: "Date d'opposition", genre: "dateHeure" },
    // Lot « Intelligence de compte » : la chaîne d'influence.
    roleInfluence: referentiel("Rôle d'influence", ROLES_INFLUENCE),
    familleDirection: referentiel("Famille de direction", FAMILLES_DIRECTION),
    relationDeclaree: referentiel("Relation déclarée", NIVEAUX_RELATION),
    // Voir COMPTE : la liste triée des étiquettes, posées par l'import.
    etiquettes: texte("Étiquettes"),
    // Pas une colonne non plus : les listes du contact, triées, avant et
    // après un déplacement en masse (`deplacerContactsDeLImport`).
    listes: texte("Listes"),
    // Lot I6 : la prolongation de conservation, décision d'un administrateur.
    conservationJusquau: { libelle: "Conservation prolongée jusqu'au", genre: "date" },
    conservationMotif: texte("Motif de la prolongation"),
  },
  // Une liste est journalisée à sa CRÉATION (11/12/2026, liste depuis une
  // sélection) ; ses membres le sont sur chaque contact (champ « Listes »).
  // Depuis le 16/12/2026 (lot « Listes par BM »), aussi son BM et sa fin.
  LISTE: {
    nom: texte("Nom"),
    proprietaireId: lien("BM de la liste", "utilisateur"),
    termineeLe: { libelle: "Terminée le", genre: "dateHeure" },
  },
  BESOIN: {
    // Lot 10d : attribué par la base, il ne change jamais — suivi quand même,
    // pour que rien ne le change sans trace si un jour quelqu'un l'essayait.
    numero: nombre("Numéro"),
    titre: texte("Titre"),
    description: texte("Description"),
    compteId: lien("Entreprise", "compte"),
    contactId: lien("Demandeur", "contact"),
    seniorite: referentiel("Séniorité", SENIORITES),
    competences: texte("Compétences"),
    tjmMin: nombre("TJM minimum"),
    tjmMax: nombre("TJM maximum"),
    dateDebut: { libelle: "Date de début", genre: "date" },
    dureeMois: nombre("Durée (mois)"),
    lieu: texte("Lieu"),
    teletravail: referentiel("Télétravail", TELETRAVAIL),
    entite: lien("Société porteuse", "societe"),
    // Les anciens statuts restent lisibles dans l'historique d'avant le lot 10a.
    statut: referentiel("Statut", [...STATUTS_BESOIN, ...STATUTS_BESOIN_HISTORIQUES]),
    priorite: referentiel("Priorité", PRIORITES),
    motifCloture: referentiel("Motif de clôture", MOTIFS_CLOTURE_BESOIN),
    commentaireCloture: texte("Commentaire de clôture"),
    // Colonne retirée au lot 10a : décrite pour que l'historique antérieur
    // reste lisible. Aucune fiche ne la porte plus.
    motifPerte: texte("Motif de perte (avant le lot 10a)"),
    proprietaireId: lien("Propriétaire", "utilisateur"),
    notes: texte("Notes"),
    // 09/12/2026 : l'origine (code de `listes_besoin`) et l'appel d'offres.
    origine: texte("Origine"),
    plateformeCode: texte("Plateforme"),
    appelOffres: { libelle: "Appel d'offres", genre: "booleen" },
    aoReponse: referentiel("Réponse à l'appel d'offres", REPONSES_AO),
    aoReponseLe: { libelle: "Répondu le", genre: "date" },
    aoResultat: referentiel("Issue de l'appel d'offres", RESULTATS_AO),
    aoResultatLe: { libelle: "Issue connue le", genre: "dateHeure" },
  },
  ACTIVITE: {
    type: referentiel("Type", TYPES_ACTIVITE),
    sens: referentiel("Sens", SENS_ACTIVITE),
    // Posée par le service d'après le statut du compte au moment de
    // l'échange : une correction manuelle doit se voir, puisqu'elle déplace
    // une marche de l'entonnoir.
    etapeBusiness: referentiel("Étape business", ETAPES_BUSINESS),
    // Lot 10a : le passage d'un P+ en RDV réalisé, annulé ou non honoré.
    etatRendezVous: referentiel("État du rendez-vous", ETATS_RENDEZ_VOUS),
    natureCompte: referentiel("Prospect ou client", NATURES_COMPTE),
    // Lot 10c : ce qu'a donné l'appel, et où se tient le rendez-vous.
    issueAppel: referentiel("Issue de l'appel", ISSUES_APPEL),
    lieu: texte("Lieu"),
    sujet: texte("Sujet"),
    compteRendu: texte("Compte rendu"),
    dateActivite: { libelle: "Date de l'échange", genre: "dateHeure" },
    contactId: lien("Contact", "contact"),
    compteId: lien("Entreprise", "compte"),
    besoinId: lien("Besoin", "besoin"),
    candidatId: lien("Candidat", "candidat"),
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
    candidatId: lien("Candidat", "candidat"),
    missionId: lien("Mission", "mission"),
    assigneAId: lien("Assignée à", "utilisateur"),
  },
  UTILISATEUR: {
    email: texte("Adresse e-mail"),
    prenom: texte("Prénom"),
    nom: texte("Nom"),
    // Le champ le plus sensible du CRM : il décide de ce que la personne peut
    // faire. Un changement d'habilitation doit être attribuable.
    habilitationId: lien("Habilitation", "habilitation"),
    // Descriptif, sans effet sur les droits — mais c'est ce que les gens
    // lisent sur une fiche, et une correction silencieuse serait trompeuse.
    intitulePoste: texte("Intitulé de poste"),
    // Lot « Documents de mission » : imprimé sur l'ordre de mission.
    telephone: texte("Téléphone professionnel"),
    // Q3b : la date d'entrée fait courir les entretiens de parcours.
    entreeLe: { libelle: "Date d'entrée", genre: "date" },
    rhNonConcerneMotif: texte("Hors bilans et entretiens (motif)"),
    actif: { libelle: "Compte actif", genre: "booleen" },
    // 11/12/2026 : hors « Mon équipe » et sans objectif commercial.
    horsPilotageCommercial: { libelle: "Hors pilotage commercial", genre: "booleen" },
    profilNonCommercial: texte("Profil non commercial"),
    entraOid: texte("Compte Microsoft"),
    // 09/12/2026 : la protection du compte créateur, levée ou remise.
    createurDuCrm: { libelle: "Compte créateur protégé", genre: "booleen" },
    // Depuis le lot 5, ces deux champs décident de QUI VOIT QUOI (règle 17) :
    // déplacer quelqu'un dans la pyramide change le périmètre de toute une
    // branche. Sans trace, un cloisonnement deviendrait inexplicable.
    responsableId: lien("Responsable", "utilisateur"),
    agenceId: lien("Agence", "agence"),
    // 09/12/2026 : à qui elle délègue la signature de la PTF, de l'ordre de
    // mission et des entretiens (src/lib/signataires.ts).
    delegationSignatureAId: lien("Délègue sa signature à", "utilisateur"),
    // Lot 9d : ses sociétés décident de ce qu'elle voit (règle 32). Ce n'est
    // pas une colonne — c'est la liste de ses rattachements, recopiée ici à
    // chaque changement, comme « consulting, mistral ».
    societes: texte("Sociétés"),
    // Lot « Variable » : le jour où son variable a été consulté par un autre.
    jourConsultationVariable: texte("Variable consulté le"),
    // Lot 10a : ses seuils de charge personnels, réglés par un autre.
    seuilBesoinsPause: nombre("Seuil personnel : besoins qui mettent la prospection en pause"),
    seuilRdvTroisSemaines: nombre("Seuil personnel : RDV minimum sur trois semaines"),
    seuilAppelsParJour: nombre("Seuil personnel : appels par jour"),
  },
  HABILITATION: {
    nom: texte("Nom"),
    description: texte("Description"),
    portee: referentiel("Portée", PORTEES),
    accueil: referentiel("Page d'accueil", ACCUEILS),
    vuePilotage: referentiel("Vue de pilotage", VUES_PILOTAGE),
    /**
     * LES PERMISSIONS SE JOURNALISENT EN DIFFÉRENCE, et non en liste complète.
     * Elles ne sont pas une colonne — elles vivent dans une table fille
     * (règle 2) —, et recopier les vingt-quatre cases cochées à chaque
     * enregistrement dépasserait les 500 caractères d'une valeur de journal :
     * la ligne serait tronquée, donc illisible, au moment précis où l'on
     * cherche ce qui a changé. « Permissions ajoutées : Explorer les
     * indicateurs financiers » dit tout, et tient.
     */
    permissionsAjoutees: texte("Permissions ajoutées"),
    permissionsRetirees: texte("Permissions retirées"),
    /** Jamais modifiée par l'application — un changement serait un signal. */
    verrouillee: { libelle: "Verrouillée", genre: "booleen" },
    // 09/12/2026 (voie A) : le nom qu'on lit, « Founder » pour COSMIC FOUNDER.
    nomAffiche: texte("Nom d'affichage"),
  },
  AGENCE: {
    nom: texte("Nom"),
    entite: lien("Société", "societe"),
    responsableId: lien("Responsable", "utilisateur"),
    actif: { libelle: "Agence active", genre: "booleen" },
  },
  CANDIDAT: {
    // Lot 11a : posée par la base, jamais écrite par un service (comme celle d'un besoin).
    numero: nombre("Référence"),
    // Lot S4 (parcours express) : pas une colonne, mais la DÉCISION de sauter
    // des étapes (action DECISION, `changerEtapeCandidat`). Son libellé vit ici.
    etapesSautees: texte("Étapes sautées"),
    // 11/12/2026 : la société qui porte le candidat ou le consultant.
    // 23/12/2026 : le mail no go marqué « envoyé » (le CRM n'envoie rien).
    mailNoGoEnvoyeLe: { libelle: "Mail de no go ouvert le", genre: "dateHeure" },
    mailNoGoEnvoyeParId: lien("Mail de no go ouvert par", "utilisateur"),
    entite: lien("Société", "societe"),
    prenom: texte("Prénom"),
    nom: texte("Nom"),
    email: texte("Email"),
    telephone: texte("Téléphone"),
    linkedinUrl: texte("LinkedIn"),
    titre: texte("Poste"),
    competences: texte("Compétences"),
    seniorite: referentiel("Séniorité", SENIORITES),
    anneesExperience: nombre("Années d'expérience"),
    disponibleLe: { libelle: "Disponible le", genre: "date" },
    // 29/12/2026 : le délai de disponibilité et le jour où il a été saisi.
    delaiDisponibilite: referentiel("Délai de disponibilité", DELAIS_DISPONIBILITE),
    delaiDisponibilitePoseLe: { libelle: "Délai de disponibilité saisi le", genre: "date" },
    autorisationTravail: referentiel("Autorisation de travail", AUTORISATIONS_TRAVAIL),
    titreSejourJusquau: { libelle: "Titre de séjour valide jusqu'au", genre: "date" },
    typeContrat: referentiel("Type de contrat", TYPES_CONTRAT),
    pretentionSalaire: nombre("Prétention salariale (k€, ancienne saisie)"),
    pretentionSalaireCentimes: montant("Prétention salariale (brut annuel)"),
    pretentionTjm: nombre("Prétention TJM (€)"),
    // Les leviers vivent dans une table de liaison : le service les passe ici
    // sous forme de texte (« Salaire, Télétravail ») pour que leurs
    // changements laissent une trace comme n'importe quel autre champ.
    leviers: texte("Leviers"),
    levierCommentaire: texte("Commentaire sur les leviers"),
    localisation: texte("Localisation"),
    // 29/12/2026 : le texte libre d'avant (gardé, plus saisi) et le choix.
    nationalite: texte("Nationalité (texte d'origine)"),
    nationaliteCategorie: referentiel("Nationalité", NATIONALITES),
    typeAcquisition: referentiel("Type d'acquisition", TYPES_ACQUISITION),
    mobilite: referentiel("Mobilité", MOBILITES),
    mobiliteDetail: texte("Précision de mobilité"),
    teletravail: referentiel("Télétravail", TELETRAVAIL),
    etape: referentiel("Étape", ETAPES_RECRUTEMENT),
    statut: referentiel("Statut", STATUTS_CANDIDAT),
    source: referentiel("Source", SOURCES_CANDIDAT),
    sourceParId: lien("Sourcé par", "utilisateur"),
    coopteParUtilisateurId: lien("Coopté par (collègue)", "utilisateur"),
    coopteParCandidatId: lien("Coopté par (consultant)", "candidat"),
    coopteParNom: texte("Coopté par"),
    propositionContrat: referentiel("Contrat proposé", TYPES_CONTRAT),
    propositionMontant: nombre("Montant proposé (ancienne saisie)"),
    propositionSalaireCentimes: montant("Salaire proposé (brut annuel)"),
    propositionTjm: nombre("TJM proposé (€)"),
    proprietaireId: lien("Responsable", "utilisateur"),
    notes: texte("Notes"),
    dateCollecte: { libelle: "Date de collecte", genre: "dateHeure" },
    optOut: { libelle: "Opposition au démarchage", genre: "booleen" },
    optOutLe: { libelle: "Date d'opposition", genre: "dateHeure" },
    consentementLe: { libelle: "Consentement recueilli le", genre: "date" },
    consentementMoyen: texte("Moyen du consentement"),
    informationRgpdAvantLe: { libelle: "À informer (RGPD) avant le", genre: "date" },
    informationRgpdEnvoyeeLe: { libelle: "Information RGPD envoyée le", genre: "dateHeure" },
    informationRgpdEnvoyeeA: texte("Information RGPD envoyée à"),
    conservationJusquau: { libelle: "Conservation prolongée jusqu'au", genre: "date" },
    conservationMotif: texte("Motif de la prolongation"),
    consultantDepuisLe: { libelle: "Consultant depuis le", genre: "date" },
    // Q3b : date d'entrée et manager — la ligne qui voit et valide ses bilans.
    entreeLe: { libelle: "Date d'entrée", genre: "date" },
    managerId: lien("Manager", "utilisateur"),
    // Journalisée comme le reste — savoir QU'UN salaire a changé, par qui et
    // quand, relève de la traçabilité. Les MONTANTS, eux, sont masqués à la
    // lecture pour qui n'a pas le droit de les voir (`CHAMPS_SENSIBLES`).
    salaireAnnuel: nombre("Rémunération annuelle (k€, ancienne saisie)"),
    salaireAnnuelCentimes: montant("Rémunération (brut annuel)"),
    // Lot 11b : les données d'un contrat (jamais la naissance ni la sécurité sociale, D3).
    statutCadre: referentiel("Cadre / non cadre", STATUTS_CADRE),
    contratTravail: referentiel("Contrat de travail", CONTRATS_TRAVAIL),
    cddFinLe: { libelle: "Fin du CDD", genre: "date" },
    cddMotif: referentiel("Motif du CDD", MOTIFS_CDD),
    essaiDureeMois: nombre("Période d'essai (mois)"),
    essaiFinLe: { libelle: "Fin de la période d'essai", genre: "date" },
    essaiRenouvelleJusquAu: { libelle: "Période d'essai renouvelée jusqu'au", genre: "date" },
    adressePostale: texte("Adresse postale"),
    portageRaisonSociale: texte("Société de portage"),
    portageSiren: texte("SIREN de la société de portage"),
    portageAdresse: texte("Adresse de la société de portage"),
    syntecPosition: texte("Position Syntec"),
    syntecCoefficient: nombre("Coefficient Syntec"),
  },
  ENTRETIEN: {
    candidatId: lien("Candidat", "candidat"),
    niveau: nombre("Niveau (EC)"),
    dateEntretien: { libelle: "Date de l'entretien", genre: "dateHeure" },
    intervieweurId: lien("Mené par", "utilisateur"),
    compteRendu: texte("Compte rendu"),
    avis: referentiel("Avis", AVIS_ENTRETIEN),
    motifNoGo: referentiel("Motif du no go", MOTIFS_NO_GO),
  },
  POSITIONNEMENT: {
    besoinId: lien("Besoin", "besoin"),
    candidatId: lien("Candidat", "candidat"),
    etape: referentiel("Étape", ETAPES_POSITIONNEMENT),
    tjmVendu: nombre("TJM vendu"),
    demarragePrevuLe: { libelle: "Démarrage prévu le", genre: "date" },
    motifRefus: referentiel("Motif de refus", MOTIFS_REFUS),
    commentaireRefus: texte("Commentaire de refus"),
    proprietaireId: lien("Responsable", "utilisateur"),
    notes: texte("Notes"),
  },
  DOCUMENT: {
    candidatId: lien("Candidat", "candidat"),
    missionId: lien("Mission", "mission"),
    type: referentiel("Type", TYPES_DOCUMENT),
    nomFichier: texte("Fichier"),
    typeMime: texte("Format"),
    tailleOctets: nombre("Taille (octets)"),
    deposeParId: lien("Déposé par", "utilisateur"),
    // Lot « Documents de mission » : le besoin d'une PTC, et la version du
    // modèle qui a produit un document généré (son numéro, en clair).
    besoinId: lien("Besoin", "besoin"),
    modeleVersionId: texte("Version du modèle"),
    // Lot 11a : le classement ISO, posé au dépôt ; le statut change d'un geste.
    entite: texte("Société"),
    processusCode: texte("Processus"),
    cheminClassement: texte("Rangé sous"),
    statut: referentiel("Statut", STATUTS_DOCUMENT),
    signeLe: { libelle: "Signé le", genre: "dateHeure" },
    // Lot 11b : les fiches d'un document sans candidat, le brouillon d'une
    // pièce signée, la date portée par une pièce, l'échéance d'un contrat client.
    compteId: lien("Compte", "compte"),
    utilisateurId: lien("Collaborateur", "utilisateur"),
    brouillonId: texte("Brouillon d'origine"),
    datePiece: { libelle: "Date de la pièce", genre: "date" },
    echeanceLe: { libelle: "Échéance", genre: "date" },
  },
  MISSION: {
    candidatId: lien("Consultant", "candidat"),
    compteId: lien("Client", "compte"),
    contactId: lien("Contact client", "contact"),
    besoinId: lien("Besoin d'origine", "besoin"),
    positionnementId: texte("Positionnement d'origine"),
    entite: lien("Société porteuse", "societe"),
    agenceId: lien("Agence", "agence"),
    proprietaireId: lien("Ingénieur d'affaires", "utilisateur"),
    // Figé au D+ : à qui reviennent les primes de ce démarrage.
    porteurAuDPlusId: lien("Porteur au D+", "utilisateur"),
    // Les deux champs qui font la marge : toute correction doit être
    // attribuable, c'est le chiffre le plus regardé du CRM.
    tjmVendu: nombre("TJM vendu (€)"),
    coutJournalier: nombre("Coût journalier (€)"),
    demarragePrevuLe: { libelle: "Démarrage prévu le", genre: "date" },
    demarrageReelLe: { libelle: "Démarrage réel le", genre: "date" },
    finPrevueLe: { libelle: "Fin prévue le", genre: "date" },
    finReelleLe: { libelle: "Fin réelle le", genre: "date" },
    // Il pèse dans les ETP en mission, donc dans les objectifs.
    tauxOccupation: nombre("Taux d'occupation (%)"),
    // Lot « Finance au jour et HNO » : les conditions d'heures non ouvrées.
    // `majorationsHno` n'est pas une colonne : le service la résume en texte.
    uniteAstreinte: referentiel("Astreinte comptée", UNITES_ASTREINTE),
    astreintesPlanifiees: nombre("Astreintes planifiées par mois"),
    majorationsHno: texte("Majorations HNO"),
    // Lot A : les HNO d'un mois (`hno_mensuels`), résumées en texte par le
    // service — les anciennes lignes ci-dessus restent lisibles au journal.
    hnoDuMois: texte("HNO du mois"),
    lieu: texte("Lieu"),
    teletravail: referentiel("Télétravail", TELETRAVAIL),
    // Lot « Documents de mission » : les cases « FRAIS » de l'ordre de mission.
    fraisTransportsEnCommun: { libelle: "Frais : transports en commun", genre: "booleen" },
    fraisForfaitSite: { libelle: "Frais : forfait de 4 € par jour sur site", genre: "booleen" },
    fraisTicketRestaurant: { libelle: "Frais : ticket restaurant", genre: "booleen" },
    accueilClientConfirmeLe: { libelle: "Accueil client confirmé le", genre: "date" },
    statut: referentiel("Statut", STATUTS_MISSION),
    annuleeLe: { libelle: "Annulée le", genre: "dateHeure" },
    motifAnnulation: referentiel("Motif d'annulation", MOTIFS_ANNULATION_MISSION),
    motifFin: referentiel("Motif de fin", MOTIFS_FIN_MISSION),
    commentaireFin: texte("Commentaire de fin"),
    notes: texte("Notes"),
  },
  RENOUVELLEMENT: {
    missionId: lien("Mission", "mission"),
    prendEffetLe: { libelle: "Prend effet le", genre: "date" },
    finPrevueLe: { libelle: "Nouvelle fin prévue", genre: "date" },
    tjmVendu: nombre("TJM vendu (€)"),
    coutJournalier: nombre("Coût journalier (€)"),
    signeLe: { libelle: "Signé le", genre: "date" },
    notes: texte("Notes"),
  },
  /**
   * Un rapprochement financier (lot 7). TROIS CHAMPS SEULEMENT, et ce sont les
   * trois qui comptent : vers QUOI la règle pointe.
   *
   * Le type, la source et la clé extérieure n'y sont pas : ils IDENTIFIENT la
   * règle et ne changent jamais — les journaliser reviendrait à tracer un
   * identifiant, comme `alerteJours` sur une tâche de renouvellement. Le
   * libellé extérieur non plus : il est recopié de l'outil à chaque lecture,
   * et son historique dirait seulement que le fournisseur a changé une
   * orthographe.
   */
  RAPPROCHEMENT: {
    candidatId: lien("Consultant", "candidat"),
    compteId: lien("Entreprise", "compte"),
    missionId: lien("Mission", "mission"),
  },
  // Lot 9d (règle 32).
  ACCES_COMPTE: {
    compteId: lien("Compte", "compte"),
    utilisateurId: lien("Bénéficiaire", "utilisateur"),
    niveau: referentiel("Niveau", NIVEAUX_ACCES),
    statut: referentiel("Statut", STATUTS_ACCES),
    motif: texte("Motif"),
    expireLe: { libelle: "Fin de l'accès", genre: "date" },
    demandeParId: lien("Demandé par", "utilisateur"),
    decideParId: lien("Décidé par", "utilisateur"),
    decideLe: { libelle: "Décidé le", genre: "dateHeure" },
    revoqueParId: lien("Révoqué par", "utilisateur"),
    revoqueLe: { libelle: "Révoqué le", genre: "dateHeure" },
  },
  // Lot 11b.
  ACCORD_DEMARRAGE: {
    missionId: lien("Mission", "mission"),
    statut: referentiel("Statut", STATUTS_ACCORD_DEMARRAGE),
    conflits: texte("Engagements ailleurs"),
    motif: texte("Motif du refus"),
    demandeParId: lien("Demandé par", "utilisateur"),
    decideParId: lien("Décidé par", "utilisateur"),
    decideLe: { libelle: "Décidé le", genre: "dateHeure" },
  },
  // Des TRACES, pas des fiches : rien ne s'y modifie, ces champs ne servent
  // qu'à relire ce qu'une ligne d'export ou de lecture a consigné.
  EXPLORATEUR: {
    filtres: texte("Filtres"),
    lignes: nombre("Lignes exportées"),
  },
  // Lot « Flunter » : à quelle issue du CRM répond une issue Flunter.
  // 09/12/2026 : la liste des sources se règle à l'écran ; le code ne change pas.
  // 09/12/2026 : ce que Claude a rédigé pour un besoin, puis ce qu'on y corrige.
  REDACTION_DOCUMENTS: {
    besoinId: lien("Besoin", "besoin"),
    contexte: texte("1.1 Contexte"),
    objectifs: texte("1.2 Objectifs"),
    methodologie: texte("Méthodologie"),
    objetMission: texte("Objet de la mission"),
  },
  SOURCE_CANDIDAT: {
    libelle: texte("Libellé"),
    ordre: nombre("Ordre"),
    archiveLe: { libelle: "Archivée le", genre: "dateHeure" },
  },
  // 09/12/2026 — indicateurs qualité MGT-TAB-001.
  VALEUR_LISTE_BESOIN: {
    liste: texte("Liste"),
    libelle: texte("Libellé"),
    ordre: nombre("Ordre"),
    archiveLe: { libelle: "Archivée le", genre: "dateHeure" },
  },
  VISITE_MEDICALE: {
    utilisateurId: lien("Collaborateur", "utilisateur"),
    candidatId: lien("Consultant", "candidat"),
    faiteLe: { libelle: "Visite faite le", genre: "date" },
    prochaineLe: { libelle: "Prochaine visite", genre: "date" },
  },
  ENQUETE_INTERNE: {
    type: referentiel("Enquête", TYPES_ENQUETE_INTERNE),
    societe: lien("Société", "societe"),
    realiseeLe: { libelle: "Réalisée le", genre: "date" },
    noteCentiemes: nombre("Note moyenne (centièmes)"),
    repondants: nombre("Répondants"),
    lienSharePoint: texte("Lien SharePoint"),
  },
  REUNION_QUALITE: {
    type: referentiel("Réunion", TYPES_REUNION_QUALITE),
    tenueLe: { libelle: "Tenue le", genre: "date" },
    compteRendu: texte("Compte rendu"),
    lienSharePoint: texte("Lien SharePoint"),
    participants: texte("Participants"),
  },
  DECISION_QUALITE: {
    reunionId: texte("Réunion"),
    libelle: texte("Décision"),
    responsableId: lien("Responsable", "utilisateur"),
    echeanceLe: { libelle: "Échéance", genre: "date" },
    statut: referentiel("Statut", STATUTS_DECISION_QUALITE),
    realiseeLe: { libelle: "Faite le", genre: "date" },
  },
  AUDIT_INTERNE: {
    intitule: texte("Intitulé"),
    processus: texte("Processus"),
    prevuLe: { libelle: "Prévu le", genre: "date" },
    realiseLe: { libelle: "Réalisé le", genre: "date" },
    constats: texte("Constats"),
    lienSharePoint: texte("Lien SharePoint"),
  },
  MISE_A_JOUR_RISQUES: {
    faiteLe: { libelle: "Mis à jour le", genre: "date" },
    prochaineLe: { libelle: "Prochaine mise à jour", genre: "date" },
    lienSharePoint: texte("Lien SharePoint"),
  },
  REGLAGE_INDICATEUR_QUALITE: {
    cibleCentiemes: nombre("Cible (centièmes)"),
    frequence: texte("Fréquence"),
    piloteId: lien("Pilote", "utilisateur"),
    commentaire: texte("Commentaire / action"),
  },
  SAISIE_INDICATEUR_QUALITE: {
    code: texte("Indicateur"),
    societe: lien("Société", "societe"),
    mois: texte("Mois"),
    valeurCentiemes: nombre("Valeur (centièmes)"),
  },
  ISSUE_FLUNTER: {
    libelleFlunter: texte("Issue Flunter"),
    issueAppel: texte("Issue du CRM"),
  },
  // 14/12/2026 : une vue partagée de l'onglet Contacts (un nom, des filtres).
  VUE_CONTACTS: {
    nom: texte("Nom"),
    parametres: texte("Filtres"),
  },
  CORRESPONDANCE_FLUNTER: {
    utilisateurId: lien("Utilisateur du CRM", "utilisateur"),
  },
  // 19/12/2026 (retours de Sophie) : les référents d'une région — information.
  REFERENT_REGION: {
    referents: texte("Référents"),
  },
  // 21/12/2026 (lot « Territoires ») : les départements réservés à un BM.
  RESERVATION_TERRITOIRE: {
    departements: texte("Départements réservés"),
  },
  STATUT_FLUNTER: {
    libelleFlunter: texte("Statut Flunter"),
    statutContact: texte("Statut du CRM"),
  },
  // Lot « Flunter » : une liste envoyée en campagne d'appel.
  FLUNTER: {
    format: texte("Format"),
    lignes: nombre("Contacts envoyés"),
  },
  EXPORT_DONNEES: {
    format: texte("Format"),
    filtres: texte("Filtres"),
    lignes: nombre("Lignes exportées"),
  },
  API: {
    nature: texte("Nature des données"),
    parametres: texte("Paramètres de l'appel"),
  },
  TRACES_ACCES: {
    filtres: texte("Filtres"),
    lignes: nombre("Lignes exportées"),
  },
  OBJECTIF: {
    utilisateurId: lien("Pour", "utilisateur"),
    // Colonne retirée le 12/11/2026 (objectifs répartis de haut en bas) :
    // décrite pour que l'historique antérieur reste lisible.
    niveau: texte("Niveau (avant la répartition en cascade)"),
    periodicite: referentiel("Période", PERIODICITES_OBJECTIF),
    debutPeriode: texte("Début de période"),
    indicateur: referentiel("Indicateur", [...INDICATEURS_OBJECTIF, ...INDICATEURS_OBJECTIF_RETIRES]),
    prospectsSeulement: { libelle: "Prospects seulement", genre: "booleen" },
    cible: nombre("Cible"),
    fixeParId: lien("Fixé par", "utilisateur"),
  },
  // Lot « Objectifs : cohérence » : l'objectif annuel et ses versions. La
  // FRACTION exacte s'écrit au journal telle quelle (numérateur et
  // dénominateur) : c'est elle qui fait foi, l'affichage n'en est qu'un
  // arrondi.
  OBJECTIF_ANNUEL: {
    utilisateurId: lien("Pour", "utilisateur"),
    annee: nombre("Année"),
    indicateur: referentiel("Indicateur", INDICATEURS_OBJECTIF),
  },
  OBJECTIF_RYTHME: {
    objectifId: texte("Objectif annuel"),
    appliqueDepuis: texte("Appliqué depuis le"),
    rythmeNumerateur: texte("Rythme · numérateur"),
    rythmeDenominateur: texte("Rythme · dénominateur"),
    saisieNumerateur: texte("Saisie · numérateur"),
    saisieDenominateur: texte("Saisie · dénominateur"),
    echelleSaisie: referentiel("Saisi par", ECHELLES_SAISIE_OBJECTIF),
    prospectsSeulement: { libelle: "Prospects seulement", genre: "booleen" },
    origine: referentiel("Origine", ORIGINES_RYTHME_OBJECTIF),
    fixeParId: lien("Fixé par", "utilisateur"),
  },
  // Lot 16 : un objectif est un nombre entier par mois.
  OBJECTIF_MENSUEL: {
    objectifId: texte("Objectif annuel"),
    mois: nombre("Mois"),
    valeur: texte("Valeur"),
    prospectsSeulement: { libelle: "Prospects seulement", genre: "booleen" },
    origine: referentiel("Origine", ORIGINES_OBJECTIF_MENSUEL),
    fixeParId: lien("Fixé par", "utilisateur"),
    // Objectifs en cascade (09/12/2026) : la part que la personne garde.
    partPerso: texte("Part perso"),
    partPersoFixeeParId: lien("Part perso choisie par", "utilisateur"),
    originePartPerso: referentiel("Origine de la part perso", ORIGINES_OBJECTIF_MENSUEL),
  },
  // Lot C : l'objectif d'une semaine, un nombre entier.
  OBJECTIF_HEBDO: {
    objectifId: texte("Objectif annuel"),
    semaine: texte("Semaine du"),
    valeur: texte("Valeur"),
    prospectsSeulement: { libelle: "Prospects seulement", genre: "booleen" },
    fixeParId: lien("Fixé par", "utilisateur"),
    partPerso: texte("Part perso"),
    partPersoFixeeParId: lien("Part perso choisie par", "utilisateur"),
  },
  // Objectifs en cascade (09/12/2026) : l'objectif d'une société, par mois.
  OBJECTIF_SOCIETE: {
    societeCode: texte("Société"),
    annee: nombre("Année"),
    mois: nombre("Mois"),
    indicateur: texte("Indicateur"),
    valeur: texte("Valeur"),
    fixeParId: lien("Fixé par", "utilisateur"),
  },
  // L'objectif d'une société tapé en vue Semaine, Trimestre ou Année (10/12/2026).
  OBJECTIF_SOCIETE_PERIODE: {
    societeCode: texte("Société"),
    periodicite: texte("Période"),
    debutPeriode: texte("À partir du"),
    indicateur: texte("Indicateur"),
    valeur: texte("Valeur"),
    fixeParId: lien("Fixé par", "utilisateur"),
  },
  // Un taux de l'entonnoir, en pour mille.
  TAUX_ENTONNOIR: {
    societeCode: texte("Société"),
    transition: texte("Étape"),
    pourMille: nombre("Taux (pour mille)"),
    fixeParId: lien("Fixé par", "utilisateur"),
  },
  // Lot 17 : ce que les Founders saisissent dans l'espace Finance. Les
  // lignes venues de Payfit ou de Qonto restent hors du journal (règle 26).
  CRA_SAISI: {
    missionId: lien("Mission", "mission"),
    mois: texte("Mois"),
    quantiteCentiemes: nombre("Jours (centièmes)"),
    statut: referentiel("Statut", STATUTS_CRA),
    recuLe: date("Reçu le"),
    // Lot « Finance au jour et HNO » : résumé des lignes HNO (pas une colonne).
    hno: texte("Heures non ouvrées"),
  },
  FACTURE_SAISIE: {
    missionId: lien("Mission", "mission"),
    numero: texte("Numéro"),
    montantHtCentimes: montant("Montant HT"),
    montantTtcCentimes: montant("Montant TTC"),
    emiseLe: date("Émise le"),
    echeanceLe: date("Échéance"),
    envoyeeLe: date("Envoyée le"),
    payeeLe: date("Réglée le"),
    statut: referentiel("Statut", STATUTS_FACTURE),
    reglementSource: referentiel("Réglée selon", SOURCES_REGLEMENT),
  },
  CHARGES_MENSUELLES: {
    entite: texte("Société"),
    mois: texte("Mois"),
    chargesExploitationCentimes: montant("Charges d'exploitation"),
    amortissementsCentimes: montant("Dotations aux amortissements"),
  },
  POSTE_CHARGE: {
    entite: texte("Société"),
    libelle: texte("Libellé"),
    type: referentiel("Type", TYPES_POSTE_CHARGE),
    retireDepuis: texte("Retiré à partir de"),
  },
  MONTANT_CHARGE: {
    posteId: texte("Poste"),
    mois: texte("Mois"),
    montantCentimes: montant("Montant"),
  },
  CALENDRIER: {
    annee: nombre("Année"),
    lundiPentecoteFerie: { libelle: "Lundi de Pentecôte férié", genre: "booleen" },
    modifieParId: lien("Modifié par", "utilisateur"),
  },
  PARAMETRES_PILOTAGE: {
    seuilBesoinsPause: nombre("Besoins qui mettent la prospection en pause"),
    seuilRdvTroisSemaines: nombre("RDV minimum sur trois semaines"),
    seuilAppelsParJour: nombre("Appels par jour"),
    jourPointHebdo: referentiel("Jour du point hebdo", JOURS_POINT_HEBDO),
    probabiliteOuvert: nombre("Probabilité · besoin ouvert (%)"),
    probabiliteShoote: nombre("Probabilité · shooté (%)"),
    probabiliteRt: nombre("Probabilité · RT (%)"),
    probabiliteRPlus: nombre("Probabilité · R+ (%)"),
    annoncerOuverturesAuGroupe: { libelle: "Annoncer les ouvertures à tout le groupe", genre: "booleen" },
    // Lot 14 : les deux délais de réservation d'un contact.
    joursReservationEchange: nombre("Réservation après un vrai échange (jours)"),
    joursReservationSansReponse: nombre("Réservation après un échange sans réponse (jours)"),
    // Lot 20 : ce que Claude peut coûter par mois.
    plafondIaDollarsMois: nombre("Plafond mensuel des appels à Claude ($)"),
    alerteIaDollarsMois: nombre("Alerte de consommation de Claude ($)"),
    claudeDossierActif: { libelle: "Claude pour le dossier de compétences", genre: "booleen" },
    claudeProfilsActif: { libelle: "Claude pour la détection des profils", genre: "booleen" },
    claudeDocumentsActif: { libelle: "Claude pour la PTF et l'ordre de mission", genre: "booleen" },
    claudeReunionsActif: { libelle: "Claude pour l'analyse de réunion", genre: "booleen" },
    claudeActualitesActif: { libelle: "Claude pour les actualités d'une entreprise", genre: "booleen" },
    // Lot « Intelligence de compte » : les poids du score de compte, et la
    // liste des directions attendues (une table à part, journalisée ici en
    // clair : « DSI, Achats → DSI, Achats, Data »).
    poidsSignaux: nombre("Score de compte · signaux reçus"),
    poidsRelation: nombre("Score de compte · relation avec les décideurs"),
    poidsCouverture: nombre("Score de compte · couverture de la carte"),
    poidsNosGens: nombre("Score de compte · nos gens chez ce client"),
    poidsBesoins: nombre("Score de compte · historique de besoins"),
    poidsDsi: nombre("Score de compte · DSI en place"),
    directionsAttendues: texte("Directions attendues sur la carte d'un compte"),
    objectifsConvertisLe: { libelle: "Objectifs du lot 10a convertis le", genre: "dateHeure" },
    modifieParId: lien("Modifié par", "utilisateur"),
  },
  PARAMETRES_RGPD: {
    dureeConservationContactsMois: nombre("Conservation des contacts (mois)"),
    modifieParId: lien("Modifié par", "utilisateur"),
  },
  // Lot « Documents de mission » : une ligne par version déposée. Le fichier
  // n'est pas recopié ; son nom, son numéro et ce qu'il a fait signaler, si.
  MODELE_DOCUMENT: {
    version: nombre("Version"),
    nomFichier: texte("Fichier"),
    commentaire: texte("Commentaire"),
    alertes: texte("Formulations signalées"),
    // Lot 11a : la fiche ISO du modèle et l'indice de révision de sa version.
    indiceIso: texte("Indice de révision"),
    code: texte("Code"),
    intitule: texte("Intitulé"),
    processusCode: texte("Processus"),
    natureCode: texte("Nature"),
    retireLe: { libelle: "Retiré le", genre: "dateHeure" },
    // Lot 11b : où le modèle est proposé, et pour qui.
    etape: referentiel("Étape", ETAPES_MODELE),
    conditionStatut: referentiel("Pour le statut", CONDITIONS_STATUT),
    conditionCadre: referentiel("Pour", STATUTS_CADRE),
    conditionContrat: referentiel("Pour le contrat", CONTRATS_TRAVAIL),
  },
  // Lot 11a : le plan de classement. Le code ne change jamais, il n'est donc
  // journalisé qu'à la création ; le reste, champ par champ.
  PROCESSUS_DOCUMENTAIRE: {
    code: texte("Code"),
    libelle: texte("Libellé"),
    ordre: nombre("Ordre"),
    actif: { libelle: "Actif", genre: "booleen" },
  },
  TYPE_DOCUMENTAIRE: {
    code: texte("Code"),
    libelle: texte("Libellé"),
    nature: texte("Nature"),
    processusCode: texte("Processus"),
    dureeConservationMois: nombre("Conservation (mois)"),
    departConservation: texte("Conservation à partir de"),
    ordre: nombre("Ordre"),
    actif: { libelle: "Actif", genre: "booleen" },
  },
  REGLE_CLASSEMENT: {
    dateEffet: texte("Date d'effet"),
    gabaritChemin: texte("Chemin de rangement"),
    gabaritCode: texte("Codification"),
  },
  MODELE_ACCROCHE: {
    phraseMission: texte("Phrase : consultant en mission"),
    phraseRencontre: texte("Phrase : collègue rencontré"),
    phraseSignal: texte("Phrase : signal"),
    phraseReference: texte("Phrase : référence du secteur"),
    phraseHistorique: texte("Phrase : historique du compte"),
    phraseGenerique: texte("Phrase : question d'ouverture"),
  },
  MODELE_INFORMATION_RGPD: {
    objet: texte("Objet"),
    corps: texte("Texte"),
    contactRgpd: texte("Contact pour exercer ses droits"),
    modifieParId: lien("Modifié par", "utilisateur"),
  },
  POINT_HEBDO: {
    utilisateurId: lien("De", "utilisateur"),
    semaine: texte("Semaine du"),
    statut: referentiel("Statut", STATUTS_POINT_HEBDO),
    reussites: texte("Réussites"),
    blocages: texte("Blocages"),
    priorites: texte("Priorités"),
    envoyeLe: { libelle: "Envoyé le", genre: "dateHeure" },
    chiffresArretesLe: { libelle: "Chiffres arrêtés le", genre: "dateHeure" },
    commentaire: texte("Commentaire du responsable"),
    commenteParId: lien("Commenté par", "utilisateur"),
    valideLe: { libelle: "Validé le", genre: "dateHeure" },
    valideParId: lien("Validé par", "utilisateur"),
    valideALaPlaceDeId: lien("À la place de", "utilisateur"),
    nonConcerneMotif: referentiel("Non concerné · motif", MOTIFS_NON_CONCERNE),
    nonConcernePrecision: texte("Non concerné · précision"),
    nonConcerneParId: lien("Déclaré non concerné par", "utilisateur"),
    rouvertLe: { libelle: "Rouvert le", genre: "dateHeure" },
    rouvertParId: lien("Rouvert par", "utilisateur"),
    motifReouverture: texte("Motif de réouverture"),
    envoiAutomatique: { libelle: "Envoyé automatiquement, non relu", genre: "booleen" },
  },
  CHALLENGE: {
    nom: texte("Nom"),
    creeParId: lien("Créé par", "utilisateur"),
    entite: lien("Société porteuse", "societe"),
    // 18/12/2026 (lot « Éditer un challenge en cours ») : ajouter ou retirer un
    // participant, ou changer le barème, laisse une trace. Valeurs CALCULÉES
    // par `etatJournaliseDuChallenge` (`services/challenges.ts`), pas des colonnes.
    participants: { libelle: "Participants", genre: "lien", vers: "utilisateur", multiple: true },
    equipes: texte("Équipes"),
    bareme: texte("Barème"),
    visibilite: referentiel("Visibilité", VISIBILITES_CHALLENGE),
    mode: referentiel("Mode", MODES_CHALLENGE),
    calculEquipe: referentiel("Calcul d'équipe", CALCULS_EQUIPE_CHALLENGE),
    periodeType: referentiel("Période", PERIODES_CHALLENGE),
    periodeDebut: texte("Début de période"),
    periodeFin: texte("Fin de période"),
    recompense: texte("Récompense"),
    // Posée par la clôture elle-même (origine SYSTEME) : c'est le seul champ
    // de cette fiche qu'une personne ne modifie jamais directement.
    clotureLe: { libelle: "Clôturé le", genre: "dateHeure" },
  },
  AJUSTEMENT_CHALLENGE: {
    challengeId: texte("Challenge"),
    utilisateurId: lien("Participant", "utilisateur"),
    points: nombre("Points"),
    motif: texte("Motif"),
    creeParId: lien("Posé par", "utilisateur"),
    archiveLe: { libelle: "Retiré le", genre: "dateHeure" },
    archiveParId: lien("Retiré par", "utilisateur"),
  },
  POSTE: {
    code: texte("Code"),
    libelle: texte("Libellé"),
    ordre: nombre("Ordre d'affichage"),
  },
  POSTE_UTILISATEUR: {
    utilisateurId: lien("Personne", "utilisateur"),
    posteId: lien("Poste", "poste"),
    du: texte("À partir du"),
    fixeParId: lien("Fixé par", "utilisateur"),
  },
  BAREME: {
    posteId: lien("Poste", "poste"),
    dateEffet: texte("Date d'effet"),
    // Le barème entier en clair (`resumerBareme`) : qui a changé quelle prime,
    // et quand, se relit sans reconstituer cinq tables.
    contenu: texte("Contenu"),
  },
  // Corrections terrain V1, point 4 : chaque version, champ par champ.
  PARAMETRES_FINANCIERS: {
    dateEffet: texte("Date d'effet"),
    tauxChargesCentiemes: nombre("Charges patronales (centièmes de %)"),
    tauxStructureCentiemes: nombre("Frais de structure (centièmes de %)"),
    joursFacturablesParAn: nombre("Jours facturables par an"),
    // Anciennes colonnes (avant le 03/12/2026) : gardées pour relire l'historique.
    joursOuvresParAn: nombre("Jours ouvrés par an"),
    joursCongesParAn: nombre("Jours de congés et RTT par an"),
    ticketsRestaurantCentimesParJour: montant("Tickets restaurant par jour"),
    transportCentimesParJour: montant("Transport par jour"),
    mutuelleCentimesParJour: montant("Mutuelle par jour"),
    transportCentimesParMois: montant("Transport par mois"),
    moisDeSalaireCentiemes: nombre("Mois de salaire par an (centièmes)"),
    heuresParJourCentiemes: nombre("Heures par jour (centièmes)"),
    objectifMargeSalarieCentiemes: nombre("Objectif de marge salarié (centièmes de %)"),
    objectifMargeFreelanceCentiemes: nombre("Objectif de marge freelance (centièmes de %)"),
    // Lot F : la liste des frais ajoutés, décrite en clair (« Logiciel :
    // 27,00 € par mois ; … ») — elle vit dans sa propre table.
    fraisAjoutes: texte("Frais ajoutés"),
  },
  // Lot G : une animation déposée, puis retirée.
  ANIMATION: {
    evenement: texte("Événement"),
    nomFichier: texte("Fichier"),
    tailleOctets: nombre("Poids (octets)"),
    retireLe: texte("Retirée le"),
  },
  // Lot K : le son d'un événement, déposé puis retiré.
  SON_ANIMATION: {
    evenement: texte("Événement"),
    nomFichier: texte("Fichier"),
    tailleOctets: nombre("Poids (octets)"),
    dureeMs: nombre("Durée (ms)"),
    retireLe: texte("Retiré le"),
  },
  COUT_SAISI: {
    candidatId: lien("Consultant", "candidat"),
    mois: texte("Mois"),
    // Masqué à la lecture pour qui ne voit pas les coûts (`CHAMPS_SENSIBLES`).
    coutCentimes: nombre("Coût du mois (centimes)"),
    saisiParId: lien("Saisi par", "utilisateur"),
  },
  JOURS_VARIABLE: {
    missionId: lien("Mission", "mission"),
    mois: texte("Mois"),
    joursCentiemes: nombre("Jours retenus pour le variable (centièmes)"),
    saisiParId: lien("Saisi par", "utilisateur"),
  },
  REPRISE_VARIABLE: {
    utilisateurId: lien("Personne", "utilisateur"),
    cle: texte("Prime"),
    decision: referentiel("Décision", DECISIONS_PRIME_NON_DUE),
    montantCentimes: nombre("Montant (centimes)"),
    payeCentimes: nombre("Déjà payé (centimes)"),
    motif: texte("Motif"),
    libelle: texte("Libellé"),
    compte: texte("Compte"),
    consultant: texte("Consultant"),
    decideParId: lien("Décidé par", "utilisateur"),
  },
  VALIDATION_VARIABLE: {
    mois: texte("Mois"),
    totalCentimes: nombre("Total payé (centimes)"),
    lignes: nombre("Lignes"),
  },
  LETTRE_OBJECTIFS: {
    utilisateurId: lien("Personne", "utilisateur"),
    annee: nombre("Année"),
    signeeLe: texte("Signée le"),
  },
  // Lot 3b : un problème signalé se marque traité — qui, et quand.
  SIGNALEMENT: {
    traiteLe: { libelle: "Traité le", genre: "dateHeure" },
    traiteParId: lien("Traité par", "utilisateur"),
  },
  // Lot 3b : les trois lignes « Nouveautés » d'une version.
  NOUVEAUTE: {
    ligne1: texte("Ligne 1"),
    ligne2: texte("Ligne 2"),
    ligne3: texte("Ligne 3"),
    publieeParId: lien("Écrite par", "utilisateur"),
  },
  // Lot « Qualité ISO 9001 » : chaque décision du registre est une preuve
  // d'audit — l'analyse, la clôture, la vérification d'une action.
  RECLAMATION: {
    type: referentiel("Type", TYPES_RECLAMATION),
    origine: referentiel("Origine", ORIGINES_RECLAMATION),
    gravite: referentiel("Gravité", GRAVITES_RECLAMATION),
    titre: texte("Titre"),
    description: texte("Description"),
    constateeLe: { libelle: "Constatée le", genre: "date" },
    compteId: lien("Compte", "compte"),
    missionId: lien("Mission", "mission"),
    candidatId: lien("Consultant", "candidat"),
    declareeParId: lien("Déclarée par", "utilisateur"),
    piloteId: lien("Pilote", "utilisateur"),
    cause: texte("Cause"),
    analyseeLe: { libelle: "Analysée le", genre: "dateHeure" },
    statut: referentiel("Statut", STATUTS_RECLAMATION),
    motifSansSuite: texte("Motif de clôture sans action"),
    clotureLe: { libelle: "Close le", genre: "dateHeure" },
    clotureParId: lien("Close par", "utilisateur"),
  },
  ACTION_QUALITE: {
    reclamationId: texte("Réclamation"),
    nature: referentiel("Nature", NATURES_ACTION_QUALITE),
    description: texte("Description"),
    responsableId: lien("Responsable", "utilisateur"),
    echeanceLe: { libelle: "Échéance", genre: "date" },
    realiseeLe: { libelle: "Réalisée le", genre: "date" },
    efficaciteVerifieeLe: { libelle: "Efficacité vérifiée le", genre: "dateHeure" },
    efficaciteVerifieeParId: lien("Vérifiée par", "utilisateur"),
    efficace: { libelle: "Efficace", genre: "booleen" },
    commentaireVerification: texte("Commentaire de vérification"),
  },
  POINT_SUIVI: {
    candidatId: lien("Consultant", "candidat"),
    missionId: lien("Mission", "mission"),
    avecQui: referentiel("Avec qui", AVEC_QUI_POINT_SUIVI),
    contactId: lien("Interlocuteur", "contact"),
    faitLe: { libelle: "Fait le", genre: "date" },
    meneParId: lien("Mené par", "utilisateur"),
    signal: referentiel("Signal", SIGNAUX_POINT_SUIVI),
    compteRenduMission: texte("Compte rendu — mission"),
    compteRenduPersonne: texte("Compte rendu — consultant"),
  },
  ENQUETE_SATISFACTION: {
    missionId: lien("Mission", "mission"),
    contactId: lien("Interlocuteur", "contact"),
    motif: referentiel("Motif", MOTIFS_ENQUETE),
    moyen: referentiel("Recueillie", MOYENS_RECUEIL_ENQUETE),
    reponduLe: { libelle: "Réponse du", genre: "date" },
    note: nombre("Note sur 5"),
    commentaire: texte("Commentaire"),
    saisieParId: lien("Saisie par", "utilisateur"),
  },
  EVALUATION_PRESTATAIRE: {
    candidatId: lien("Prestataire", "candidat"),
    missionId: lien("Mission", "mission"),
    grilleId: texte("Grille"),
    motif: referentiel("Motif", MOTIFS_EVALUATION),
    evalueeLe: { libelle: "Évaluée le", genre: "date" },
    evaluateurId: lien("Évaluée par", "utilisateur"),
    conclusion: referentiel("Conclusion", CONCLUSIONS_EVALUATION),
    commentaire: texte("Commentaire"),
  },
  GRILLE_EVALUATION: {
    version: nombre("Version"),
    effetLe: { libelle: "En vigueur depuis", genre: "date" },
    creeParId: lien("Créée par", "utilisateur"),
  },
  BILAN_ANNUEL: {
    utilisateurId: lien("Collaborateur", "utilisateur"),
    candidatId: lien("Consultant", "candidat"),
    annee: nombre("Année"),
    modeleId: texte("Modèle"),
    responsableId: lien("Responsable", "utilisateur"),
    statut: referentiel("Statut", STATUTS_BILAN),
    soumisLe: { libelle: "Soumis le", genre: "dateHeure" },
    valideCollaborateurLe: { libelle: "Validé par le collaborateur le", genre: "dateHeure" },
    valideCollaborateurParId: lien("Validation du collaborateur enregistrée par", "utilisateur"),
    documentSigneId: texte("Bilan signé"),
    valideResponsableLe: { libelle: "Validé par le responsable le", genre: "dateHeure" },
    valideResponsableParId: lien("Validé par", "utilisateur"),
    rouvertLe: { libelle: "Rouvert le", genre: "dateHeure" },
    rouvertParId: lien("Rouvert par", "utilisateur"),
    motifReouverture: texte("Motif de réouverture"),
  },
  REPONSE_BILAN: {
    bilanId: texte("Bilan"),
    rubriqueId: texte("Rubrique"),
    texte: texte("Texte"),
    auteurId: lien("Écrit par", "utilisateur"),
  },
  ENTRETIEN_PARCOURS: {
    utilisateurId: lien("Collaborateur", "utilisateur"),
    candidatId: lien("Consultant", "candidat"),
    type: referentiel("Type", TYPES_ENTRETIEN_PARCOURS),
    tenuLe: { libelle: "Tenu le", genre: "date" },
    meneParId: lien("Mené par", "utilisateur"),
    compteRenduRemisLe: { libelle: "Compte rendu remis le", genre: "date" },
    documentId: texte("Compte rendu signé"),
  },
  FORMATION: {
    utilisateurId: lien("Collaborateur", "utilisateur"),
    candidatId: lien("Consultant", "candidat"),
    // 22/12/2026 : formation RH ou diplôme (`NATURES_FORMATION`), et l'année
    // d'un diplôme. Posés à la création, jamais changés ensuite.
    nature: texte("Nature"),
    annee: texte("Année"),
    intitule: texte("Intitulé"),
    organisme: texte("Organisme"),
    debutLe: { libelle: "Début", genre: "date" },
    finLe: { libelle: "Fin", genre: "date" },
    dureeHeures: nombre("Durée (heures)"),
    obligatoire: { libelle: "Obligatoire", genre: "booleen" },
    saisieParId: lien("Saisie par", "utilisateur"),
  },
  // 22/12/2026 : le diplôme d'un candidat — une ligne de `formations` de
  // nature « DIPLOME », journalisée sous son propre objet pour être lue comme
  // la fiche du candidat, jamais comme le dossier RH.
  DIPLOME: {
    candidatId: lien("Candidat", "candidat"),
    intitule: texte("Diplôme"),
    organisme: texte("École"),
    annee: texte("Année"),
    saisieParId: lien("Saisi par", "utilisateur"),
  },
  MODELE_BILAN: {
    version: nombre("Version"),
    effetLe: { libelle: "En vigueur depuis", genre: "date" },
    publieParId: lien("Publié par", "utilisateur"),
  },
  PIECE_DOSSIER_ISO: {
    exigence: texte("Exigence"),
    libelle: texte("Pièce"),
    emplacement: texte("Emplacement"),
    revisionLe: { libelle: "Dernière révision", genre: "date" },
    modifieParId: lien("Modifiée par", "utilisateur"),
  },
  // L'export du dossier n'a pas de champ : une ligne EXPORT dit qui, quand.
  DOSSIER_ISO: {},
  // Lot « Intelligence de compte » : le parcours passé d'un candidat. Les
  // champs de l'interlocuteur cité sont des données d'un TIERS : la ligne du
  // journal est vidée avec eux à l'anonymisation du candidat.
  // 21/12/2026 : une référence de candidat. Données d'un TIERS : ses lignes
  // sont vidées avec elles à l'anonymisation du candidat.
  REFERENCE_CANDIDAT: {
    candidatId: lien("Candidat", "candidat"),
    nom: texte("Nom de la référence"),
    relation: texte("Relation au candidat"),
    telephone: texte("Téléphone"),
    email: texte("Email"),
    statut: referentiel("Statut", STATUTS_REFERENCE),
    note: texte("Note"),
    accordReference: referentiel("Accord du candidat", ACCORDS_REFERENCE),
    accordReferenceLe: { libelle: "Accord recueilli le", genre: "dateHeure" },
    prisParId: lien("Prise par", "utilisateur"),
    prisLe: { libelle: "Prise le", genre: "dateHeure" },
    contactId: lien("Contact", "contact"),
  },
  // 23/12/2026 : un recrutement chez un client (chasse de tête). Le salaire
  // d'embauche et le pourcentage sont des CHIFFRES : la ligne se lit comme la
  // fiche, qui ne s'ouvre qu'au périmètre de son porteur.
  RECRUTEMENT_CLIENT: {
    compteId: lien("Client", "compte"),
    contactId: lien("Qui recrute", "contact"),
    poste: texte("Poste"),
    fourchetteMinCentimes: montant("Fourchette basse (brut annuel)"),
    fourchetteMaxCentimes: montant("Fourchette haute (brut annuel)"),
    candidatId: lien("Candidat présenté", "candidat"),
    statut: referentiel("Statut", STATUTS_RECRUTEMENT_CLIENT),
    etape: referentiel("Étape", ETAPES_RECRUTEMENT_CLIENT),
    salaireRecruteCentimes: montant("Salaire d'embauche (brut annuel)"),
    pourcentageFeesCentiemes: nombre("Fees (centièmes de %)"),
    recruteLe: { libelle: "Recruté le", genre: "date" },
    motifAbandon: texte("Motif d'abandon"),
    notes: texte("Notes"),
    proprietaireId: lien("Porteur", "utilisateur"),
    entite: lien("Société", "societe"),
  },
  // 23/12/2026 : les modèles de mail de réponse négative (no go).
  MODELE_MAIL_NO_GO: {
    nom: texte("Nom du modèle"),
    objet: texte("Objet du mail"),
    corps: texte("Texte du mail"),
  },
  EXPERIENCE: {
    candidatId: lien("Candidat", "candidat"),
    entreprise: texte("Entreprise citée"),
    entiteCitee: texte("Entité ou filiale"),
    direction: texte("Direction ou service"),
    familleDirection: referentiel("Famille de direction", FAMILLES_DIRECTION),
    debut: texte("Début"),
    fin: texte("Fin"),
    role: texte("Rôle"),
    compteId: lien("Compte rattaché", "compte"),
    interlocuteurNom: texte("Interlocuteur cité"),
    interlocuteurFonction: texte("Fonction de l'interlocuteur"),
    interlocuteurContactId: lien("Contact de l'interlocuteur", "contact"),
    accordReference: referentiel("Accord pour une référence", ACCORDS_REFERENCE),
    accordReferenceLe: { libelle: "Accord recueilli le", genre: "dateHeure" },
    accordReferenceMoyen: texte("Accord recueilli par"),
  },
  PARAMETRES_QUALITE: {
    premierPointSuiviJours: nombre("Premier point de suivi (jours après le D+)"),
    periodicitePointConsultantJours: nombre("Points consultant (tous les … jours)"),
    periodicitePointClientJours: nombre("Points client (tous les … jours)"),
    periodiciteEnqueteMois: nombre("Enquête en cours de mission (tous les … mois)"),
    seuilNoteReclamation: nombre("Note qui propose une réclamation"),
    delaiEnqueteFinJours: nombre("Enquête de fin de mission attendue pendant (jours)"),
    suiviQualiteAPartirDu: { libelle: "Suivi qualité à partir du", genre: "date" },
    delaiPremierEntretienMois: nombre("Premier entretien de parcours (mois après l'entrée)"),
    periodiciteEntretienMois: nombre("Entretien de parcours (tous les … mois)"),
    periodiciteEtatDesLieuxMois: nombre("État des lieux récapitulatif (tous les … mois)"),
    alerteEntretienAvantMois: nombre("Alerte avant l'échéance (mois)"),
    delaiSaisieIndicateursJours: nombre("Saisie des chiffres du mois (jours après la fin du mois)"),
    alerteVisiteMedicaleJours: nombre("Alerte avant une visite médicale (jours)"),
    modifieParId: lien("Modifié par", "utilisateur"),
  },
  SOCIETE: {
    nom: texte("Nom"),
    raisonSociale: texte("Raison sociale"),
    formeJuridique: texte("Forme juridique"),
    adresseSiege: texte("Adresse du siège"),
    siren: texte("SIREN"),
    representantNom: texte("Représentant légal"),
    representantQualite: texte("Qualité du représentant"),
    ordre: nombre("Ordre d'affichage"),
    couvreLeGroupe: { libelle: "Couvre tout le groupe", genre: "booleen" },
    // La liste de ses Founders référents, recopiée à chaque changement.
    referents: texte("Founders référents"),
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
    case "montant": {
      const centimes = Number(valeur);
      return Number.isInteger(centimes) ? euros(centimes) : valeur;
    }
    case "date":
      return formaterDate(valeur);
    case "dateHeure":
      return formaterDateHeure(valeur);
    case "referentiel":
      return libelle(description.referentiel, valeur);
    case "lien":
      if (description.multiple) {
        return valeur === "" ? "aucun" : SEPARER_LIENS(valeur).map((id) => noms.get(id) ?? id).join(", ");
      }
      return noms.get(valeur) ?? valeur;
    default:
      return valeur;
  }
}
