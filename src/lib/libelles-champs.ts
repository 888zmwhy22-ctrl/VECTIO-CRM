/**
 * =============================================================================
 *  Le nom lisible d'un champ refusé (correctif du 08/12/2026)
 * =============================================================================
 *  « Plus jamais de message sans détail » : un refus de validation NOMME ses
 *  champs, dans le bandeau d'un formulaire comme dans le message du service
 *  (`echecValidation`), que lisent aussi les écrans qui n'affichent que lui et
 *  l'API. La table vivait dans le composant du bandeau : le service ne pouvait
 *  pas la lire.
 * =============================================================================
 */

/**
 * Traduction des noms techniques de champs en libellés lisibles, pour le
 * récapitulatif ci-dessus. Un champ absent de cette table s'affiche tel quel :
 * l'oubli dégrade la lisibilité, il ne casse rien.
 */
export const LIBELLES_CHAMPS: Record<string, string> = {
  _global: "Formulaire",
  prenom: "Prénom",
  nom: "Nom",
  email: "Email professionnel",
  emailPerso: "Email secondaire",
  telephone: "Téléphone",
  mobile: "Mobile",
  linkedinUrl: "LinkedIn",
  intitulePoste: "Intitulé de poste",
  departement: "Département",
  localisation: "Localisation",
  seniorite: "Séniorité",
  compteId: "Entreprise",
  contactId: "Contact",
  besoinId: "Besoin",
  managerId: "Manager",
  statut: "Statut",
  priorite: "Priorité",
  source: "Source",
  scoreIcp: "Score ICP",
  proprietaireId: "Propriétaire",
  notes: "Notes",
  siteWeb: "Site web",
  siren: "SIREN",
  secteur: "Secteur",
  effectif: "Effectif",
  chiffreAffaires: "Chiffre d'affaires",
  adresse: "Adresse",
  codePostal: "Code postal",
  ville: "Ville",
  pays: "Pays",
  compteParentId: "Maison-mère",
  titre: "Titre",
  description: "Description",
  couleur: "Couleur",
  competences: "Compétences",
  tjmMin: "TJM minimum",
  tjmMax: "TJM maximum",
  dateDebut: "Date de démarrage",
  dureeMois: "Durée",
  lieu: "Lieu",
  teletravail: "Télétravail",
  motifPerte: "Motif de la perte",
  sujet: "Objet",
  compteRendu: "Compte rendu",
  dateActivite: "Date de l'échange",
  auteurId: "Auteur",
  type: "Type",
  sens: "Sens",
  echeanceLe: "Échéance",
  assigneAId: "Assignée à",
  prochaineActionTitre: "Prochaine action",
  prochaineActionEcheanceLe: "Échéance de la prochaine action",
  // Missions (lot 5)
  tjmVendu: "TJM vendu",
  coutJournalier: "Coût journalier",
  demarragePrevuLe: "Démarrage prévu",
  demarrageReelLe: "Démarrage réel",
  finPrevueLe: "Fin prévue",
  finReelleLe: "Fin réelle",
  motifAnnulation: "Motif d'annulation",
  motifFin: "Motif de fin",
  commentaireFin: "Précision",
  prendEffetLe: "Prise d'effet",
  signeLe: "Date de signature",
  // Organisation (lot 5)
  responsableId: "Responsable",
  agenceId: "Agence",
};

/**
 * « dossier.formations.1.annee » → « Formation 2 › Année » : chaque morceau
 * connu est traduit, un rang commence à 1, un inconnu s'affiche tel quel —
 * l'oubli dégrade la lisibilité, il ne cache jamais le champ.
 */
export function libelleDuChamp(chemin: string): string {
  if (chemin in LIBELLES_CHAMPS) return LIBELLES_CHAMPS[chemin];
  // « dossier.… » : le préfixe d'un sous-objet n'apprend rien au lecteur.
  const morceaux = chemin.split(".").filter((morceau, i, tous) => !(i === 0 && morceau === "dossier" && tous.length > 1));
  const lisibles: string[] = [];
  for (const morceau of morceaux) {
    if (/^\d+$/.test(morceau) && lisibles.length > 0) {
      lisibles[lisibles.length - 1] += ` ${Number(morceau) + 1}`;
    } else {
      lisibles.push(LIBELLES_CHAMPS[morceau] ?? MORCEAUX[morceau] ?? morceau);
    }
  }
  return lisibles.join(" › ");
}

/** Les morceaux de chemins composés (listes, sous-objets) qui ne sont pas des champs de formulaire. */
const MORCEAUX: Record<string, string> = {
  intitule: "Intitulé",
  entite: "Société",
  poste: "Intitulé du poste",
  anneesExperience: "Ancienneté",
  langues: "Langue",
  langue: "Langue",
  niveau: "Niveau",
  formations: "Formation",
  annee: "Année",
  diplome: "Diplôme",
  etablissement: "Établissement",
  experiences: "Expérience",
  periode: "Période",
  entreprise: "Entreprise",
  contexte: "Contexte",
  missions: "Mission",
  environnement: "Environnement",
  lignes: "Ligne",
  // Lot F : « frais.0.montant » → « Frais ajouté 1 › Montant ».
  frais: "Frais ajouté",
  libelle: "Libellé",
  montant: "Montant",
  periodicite: "Périodicité",
};
