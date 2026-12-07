/**
 * =============================================================================
 *  Les sept habilitations livrées avec le produit
 * =============================================================================
 *  CE FICHIER N'EST PAS LA LOI, c'est un POINT DE DÉPART. Une habilitation est
 *  une donnée : celles d'ici sont créées à l'installation, puis le propriétaire
 *  du CRM les modifie, en ajoute et en archive depuis un écran. Le code ne les
 *  relit jamais pour décider quoi que ce soit — il ne lit que les permissions
 *  effectivement enregistrées.
 *
 *  POURQUOI ELLES VIVENT ICI PLUTÔT QUE DANS LE SEUL SQL DE LA MIGRATION :
 *  trois endroits en ont besoin — la migration (qui porte sa propre copie,
 *  parce qu'un fichier SQL doit se suffire à lui-même), le jeu de
 *  démonstration qui vide puis recharge la base, et les tests qui fabriquent
 *  un contexte sans passer par la base. `tests/architecture.test.ts` vérifie
 *  que cette liste et le SQL de la migration disent la même chose : deux
 *  descriptions des mêmes droits finissent toujours par diverger.
 *
 *  L'ORDRE EST CELUI DE L'ÉCRAN : du plus étendu au plus restreint.
 * =============================================================================
 */

import type { Permission, Portee } from "@/lib/permissions";

export type HabilitationInitiale = {
  /** Code stable, jamais renommé : c'est par lui qu'on la désigne. */
  code: string;
  nom: string;
  description: string;
  portee: Portee;
  accueil: "pilotage" | "jour" | "pipeline";
  vuePilotage: "affaires" | "equipe" | "direction";
  verrouillee: boolean;
  permissions: readonly Permission[];
};

/** Ce que tout le monde fait : consulter son domaine et consigner son travail. */
const SOCLE: readonly Permission[] = [
  "PROSPECTION_VOIR",
  "RECRUTEMENT_VOIR",
  "PLACEMENT_VOIR",
  "SAISIR_SON_ACTIVITE",
  // Lot 10f : chacun remplit son point de la semaine.
  "POINT_HEBDO_REMPLIR",
  // Lot « Qualité ISO 9001 » : la norme attend que chacun puisse signaler.
  "QUALITE_DECLARER",
];

export const HABILITATIONS_INITIALES: readonly HabilitationInitiale[] = [
  {
    code: "COSMIC_FOUNDER",
    nom: "COSMIC FOUNDER",
    description:
      "Toutes les permissions, sans exception. Verrouillée : ni modifiable, ni archivable.",
    portee: "GROUPE",
    accueil: "pilotage",
    vuePilotage: "direction",
    verrouillee: true,
    permissions: [
      ...SOCLE,
      "PROSPECTION_MODIFIER",
      "PROSPECTION_IMPORTER",
      "RECRUTEMENT_MODIFIER",
      "RECRUTEMENT_IMPORTER",
      "PLACEMENT_MODIFIER",
      "PLACEMENT_SAISIR_TJM_VENDU",
      "FINANCE_VOIR_COUTS",
      // Lot 15 : finance, rémunérations et variable de tous (décision de Louis).
      "VOIR_FINANCE",
      "VOIR_REMUNERATIONS_RECRUTEMENT",
      "VOIR_REMUNERATIONS_MISSIONS",
      "VOIR_VARIABLES_DE_TOUS",
      // Lot 17 : la saisie de l'espace Finance, aux deux Founders seulement.
      "SAISIR_FINANCE",
      "FINANCE_MODIFIER_COUTS",
      "FINANCE_EXPLORER",
      "FINANCE_RAPPROCHER",
      "FINANCE_SYNCHRONISER",
      "REPARTIR_SES_COMPTES",
      "ACCORDER_ACCES_COMPTES",
      "FIXER_OBJECTIFS",
      "GERER_CHALLENGES",
      "POINT_HEBDO_VALIDER",
      "DECLARER_CLIENT_HISTORIQUE",
      "DECLARER_REFERENCE_CITABLE",
      "EXPORTER_DONNEES",
      "JOURNAL_COMPLET",
      "GERER_UTILISATEURS",
      "GERER_HABILITATIONS",
      "GERER_ORGANIGRAMME",
      "GERER_VARIABLES",
      "GERER_PARAMETRES_FINANCIERS",
      "GERER_MODELES_ACCROCHE",
      "GERER_MODELES_DOCUMENTS",
      // Lot 11c : les conseils de direction ne s'adressent qu'à lui.
      "VOIR_CONSEILS_DIRECTION",
      // Lot 13 : le journal des modifications ne se lit que par lui.
      "VOIR_JOURNAL",
      // Lot 14 : lever la réservation d'un contact que l'on ne suit pas.
      "LIBERER_RESERVATIONS",
      // Lot 20 : allumer Claude, sans livraison.
      "ACTIVER_CLAUDE",
      "VALIDER_VARIABLES",
      "GERER_REGLAGES",
      "REGLER_PILOTAGE",
      "GERER_RGPD",
      "EXPORTER_DONNEES_PERSONNE",
      "VOIR_COMME",
      "ENVOYER_DOCUMENTS_SHAREPOINT",
      "CONSULTER_ERREURS",
      "CONSULTER_TRACES_ACCES",
      "CONSULTER_SIGNALEMENTS",
      "PUBLIER_NOUVEAUTES",
      "QUALITE_TRAITER",
      "QUALITE_PILOTER",
      "RH_ENTRETIENS",
    ],
  },
  {
    code: "FOUNDER",
    nom: "Founder",
    description:
      "Toutes les données métier du groupe, salaires compris. Ni gestion des utilisateurs, ni réglages techniques.",
    portee: "GROUPE",
    accueil: "pilotage",
    vuePilotage: "direction",
    verrouillee: false,
    permissions: [
      ...SOCLE,
      "PROSPECTION_MODIFIER",
      "PROSPECTION_IMPORTER",
      "RECRUTEMENT_MODIFIER",
      "RECRUTEMENT_IMPORTER",
      "PLACEMENT_MODIFIER",
      "PLACEMENT_SAISIR_TJM_VENDU",
      "FINANCE_VOIR_COUTS",
      // Lot 15 : finance, rémunérations et variable de tous (décision de Louis).
      "VOIR_FINANCE",
      "VOIR_REMUNERATIONS_RECRUTEMENT",
      "VOIR_REMUNERATIONS_MISSIONS",
      "VOIR_VARIABLES_DE_TOUS",
      // Lot 17 : la saisie de l'espace Finance, aux deux Founders seulement.
      "SAISIR_FINANCE",
      // Corrections terrain V1 : les paramètres financiers sont réservés aux Founders.
      "GERER_PARAMETRES_FINANCIERS",
      "GERER_MODELES_ACCROCHE",
      // Lot 11c (décision D1 de Louis) : seul le COSMIC FOUNDER dépose les
      // modèles de documents — GERER_MODELES_DOCUMENTS n'est plus ici.
      "FINANCE_MODIFIER_COUTS",
      "FINANCE_EXPLORER",
      "FINANCE_RAPPROCHER",
      // Lot 10h : « Synchronisations » est devenue une tuile sous SA permission ;
      // le Founder la voyait dans le menu avec « À rapprocher », il la garde.
      "FINANCE_SYNCHRONISER",
      "REPARTIR_SES_COMPTES",
      "ACCORDER_ACCES_COMPTES",
      "FIXER_OBJECTIFS",
      "POINT_HEBDO_VALIDER",
      "QUALITE_TRAITER",
      // Lot 11c (décision D2 de Louis) : le pilotage qualité — indicateurs,
      // revue de direction, réglages — est réservé au COSMIC FOUNDER.
      "RH_ENTRETIENS",
      "DECLARER_CLIENT_HISTORIQUE",
      "DECLARER_REFERENCE_CITABLE",
      "EXPORTER_DONNEES",
      // Lot 12 : le droit d'accès RGPD va aux deux Founders (décision de Louis).
      "EXPORTER_DONNEES_PERSONNE",
      "JOURNAL_COMPLET",
    ],
  },
  {
    code: "DIRECTEUR",
    nom: "Directeur",
    description:
      "Pilote le groupe : toutes les affaires, les deux entités, les coûts et l'organigramme.",
    portee: "GROUPE",
    accueil: "pilotage",
    vuePilotage: "direction",
    verrouillee: false,
    permissions: [
      ...SOCLE,
      "PROSPECTION_MODIFIER",
      "PROSPECTION_IMPORTER",
      "RECRUTEMENT_MODIFIER",
      "RECRUTEMENT_IMPORTER",
      "PLACEMENT_MODIFIER",
      "PLACEMENT_SAISIR_TJM_VENDU",
      "FINANCE_VOIR_COUTS",
      "FINANCE_MODIFIER_COUTS",
      "FINANCE_EXPLORER",
      "FINANCE_RAPPROCHER",
      "FINANCE_SYNCHRONISER",
      "REPARTIR_SES_COMPTES",
      "FIXER_OBJECTIFS",
      "POINT_HEBDO_VALIDER",
      "QUALITE_TRAITER",
      // Lot 11c (décision D2 de Louis) : le pilotage qualité — indicateurs,
      // revue de direction, réglages — est réservé au COSMIC FOUNDER.
      "RH_ENTRETIENS",
      "JOURNAL_COMPLET",
      "GERER_ORGANIGRAMME",
    ],
  },
  {
    code: "RESPONSABLE",
    nom: "Responsable",
    description:
      "Son équipe et celles qui en dépendent : les affaires, les coûts de son périmètre, la répartition des comptes.",
    portee: "EQUIPE",
    accueil: "pilotage",
    vuePilotage: "equipe",
    verrouillee: false,
    permissions: [
      ...SOCLE,
      "PROSPECTION_MODIFIER",
      "PROSPECTION_IMPORTER",
      "RECRUTEMENT_MODIFIER",
      "RECRUTEMENT_IMPORTER",
      "PLACEMENT_MODIFIER",
      "PLACEMENT_SAISIR_TJM_VENDU",
      "FINANCE_VOIR_COUTS",
      "REPARTIR_SES_COMPTES",
      "FIXER_OBJECTIFS",
      "POINT_HEBDO_VALIDER",
      "QUALITE_TRAITER",
    ],
  },
  {
    code: "MANAGER",
    nom: "Manager",
    description:
      "Ingénieur d'affaires : son portefeuille et celui des personnes qu'il encadre.",
    portee: "EQUIPE",
    accueil: "jour",
    vuePilotage: "affaires",
    verrouillee: false,
    permissions: [
      ...SOCLE,
      "PROSPECTION_MODIFIER",
      "PROSPECTION_IMPORTER",
      "RECRUTEMENT_MODIFIER",
      "RECRUTEMENT_IMPORTER",
      "PLACEMENT_MODIFIER",
      "PLACEMENT_SAISIR_TJM_VENDU",
      "FINANCE_VOIR_COUTS",
      "FIXER_OBJECTIFS",
      "POINT_HEBDO_VALIDER",
    ],
  },
  {
    code: "RECRUTEUR",
    nom: "Recruteur",
    description:
      "Le vivier, les entretiens et le suivi des candidats. Ne négocie pas les tarifs.",
    portee: "EQUIPE",
    accueil: "pipeline",
    vuePilotage: "affaires",
    verrouillee: false,
    permissions: [
      ...SOCLE,
      "RECRUTEMENT_MODIFIER",
      "RECRUTEMENT_IMPORTER",
      "PLACEMENT_MODIFIER",
    ],
  },
  {
    code: "ALTERNANT",
    nom: "Alternant",
    description:
      "Consulte et saisit son activité sur son propre portefeuille. Aucun tarif, aucun coût.",
    portee: "SOI",
    accueil: "jour",
    vuePilotage: "affaires",
    verrouillee: false,
    permissions: [...SOCLE, "PROSPECTION_MODIFIER", "RECRUTEMENT_MODIFIER"],
  },
];

export type CodeHabilitation = (typeof HABILITATIONS_INITIALES)[number]["code"];

export function habilitationInitiale(code: string): HabilitationInitiale {
  const trouvee = HABILITATIONS_INITIALES.find((habilitation) => habilitation.code === code);
  if (!trouvee) throw new Error(`Habilitation initiale inconnue : ${code}`);
  return trouvee;
}
