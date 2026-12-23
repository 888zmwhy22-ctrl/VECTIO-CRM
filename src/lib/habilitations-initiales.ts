/**
 * =============================================================================
 *  Les trois habilitations livrées avec le produit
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
 *
 *  TROIS DEPUIS LE 07/12/2026, QUATRE DEPUIS LE 09/12/2026 (Admin CRM) — décisions de Louis : COSMIC FOUNDER, Founder
 *  et Business Manager (code MANAGER). Directeur, Responsable, Recruteur et
 *  Alternant ont été ARCHIVÉS par la migration `trois_habilitations`, leurs
 *  porteurs passés sur Business Manager. Les tests gardent ces quatre profils
 *  comme PROFILS D'ESSAI (`tests/profils-essai.ts`) : ils éprouvent les
 *  portées et les permissions qu'un écran peut toujours composer.
 * =============================================================================
 */

import { TOUTES_LES_PERMISSIONS, type Permission, type Portee } from "@/lib/permissions";

export type HabilitationInitiale = {
  /** Code stable, jamais renommé : c'est par lui qu'on la désigne. */
  code: string;
  nom: string;
  /**
   * Nom d'AFFICHAGE, facultatif (voie A du 09/12/2026) : COSMIC FOUNDER se
   * lit « Founder ». Le `nom` reste le nom de gestion, unique en base.
   */
  nomAffiche?: string;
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
    nomAffiche: "Founder",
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
      // Lot C : l'écran Direction, aux deux Founders seulement.
      "VOIR_DIRECTION",
      "VOIR_INDICATEURS_QUALITE",
      // 09/12/2026 : le Mode appel des Founders garde les contacts réservés aux autres.
      "VOIR_CONTACTS_RESERVES",
      // 14/12/2026 : les vues partagées de l'onglet Contacts, gérées par les Founders.
      "GERER_VUES_CONTACTS",
      // 23/12/2026 : changer l'auteur d'un échange mal attribué, aux Founders.
      "REATTRIBUER_ACTIVITES",
      // 23/12/2026 : les modèles de mail no go, aux Founders.
      "GERER_MODELES_MAILS",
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
      // Lot G : les animations de R+, D+ et ouverture, aux deux Founders.
      "GERER_ANIMATIONS",
      // 09/12/2026 : les sources des candidats et « Sourcé par », aux deux Founders.
      "GERER_SOURCING",
      // 09/12/2026 : les origines et plateformes d'un besoin, aux deux Founders.
      "GERER_ORIGINES_BESOIN",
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
      // Lot J : la suppression définitive, aux deux Founders seulement.
      "SUPPRIMER_DEFINITIVEMENT",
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
    // ADMIN CRM (décisions de Louis du 09/12/2026, passation section 5.3) :
    // TOUT le catalogue, comme COSMIC FOUNDER, mais NI verrouillée NI
    // rattachée au Groupe d'office — on la rattache dans ses sociétés. Elle se
    // donne, se modifie et se retire par le CRÉATEUR seul (`refusSurAdminCrm`).
    // `TOUTES_LES_PERMISSIONS` et non une liste : une permission ajoutée au
    // catalogue lui revient d'office ici, et la migration qui l'ajoute à COSMIC
    // FOUNDER doit l'ajouter à Admin CRM — `tests/admin-crm.test.ts` le vérifie.
    code: "ADMIN_CRM",
    nom: "Admin CRM",
    description:
      "Toutes les permissions. S'attribue, se modifie et se retire par le créateur du CRM seulement. À rattacher au Groupe dans ses sociétés.",
    portee: "GROUPE",
    accueil: "pilotage",
    vuePilotage: "direction",
    verrouillee: false,
    permissions: TOUTES_LES_PERMISSIONS,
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
      // Lot C : l'écran Direction, aux deux Founders seulement.
      "VOIR_DIRECTION",
      "VOIR_INDICATEURS_QUALITE",
      // 09/12/2026 : le Mode appel des Founders garde les contacts réservés aux autres.
      "VOIR_CONTACTS_RESERVES",
      // 14/12/2026 : les vues partagées de l'onglet Contacts, gérées par les Founders.
      "GERER_VUES_CONTACTS",
      // 23/12/2026 : changer l'auteur d'un échange mal attribué, aux Founders.
      "REATTRIBUER_ACTIVITES",
      // 23/12/2026 : les modèles de mail no go, aux Founders.
      "GERER_MODELES_MAILS",
      "VOIR_REMUNERATIONS_RECRUTEMENT",
      "VOIR_REMUNERATIONS_MISSIONS",
      "VOIR_VARIABLES_DE_TOUS",
      // Lot 17 : la saisie de l'espace Finance, aux deux Founders seulement.
      "SAISIR_FINANCE",
      // Corrections terrain V1 : les paramètres financiers sont réservés aux Founders.
      "GERER_PARAMETRES_FINANCIERS",
      "GERER_MODELES_ACCROCHE",
      // Lot G : les animations de R+, D+ et ouverture, aux deux Founders.
      "GERER_ANIMATIONS",
      // 09/12/2026 : les sources des candidats et « Sourcé par », aux deux Founders.
      "GERER_SOURCING",
      // 09/12/2026 : les origines et plateformes d'un besoin, aux deux Founders.
      "GERER_ORIGINES_BESOIN",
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
      // Lot J : la suppression définitive, aux deux Founders seulement.
      "SUPPRIMER_DEFINITIVEMENT",
      "JOURNAL_COMPLET",
    ],
  },
  {
    // Le CODE reste « MANAGER » (règle 14 : il est stocké, recopié au journal
    // et lu par les tests) ; seul le nom affiché change — décision de Louis
    // du 07/12/2026, qui ne garde que trois habilitations.
    code: "MANAGER",
    nom: "Business Manager",
    description:
      "Son portefeuille et celui des personnes qu'il encadre : prospection, recrutement, missions. Aucun tableau financier, aucune rémunération hors de ses recrutements et de ses missions.",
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
      // Lot 15, puis la bascule du 07/12/2026 : les rémunérations de SES
      // recrutements et de SES missions, jamais « toutes » (FINANCE_VOIR_COUTS),
      // ni la finance (VOIR_FINANCE), ni rien pour Claude.
      "VOIR_REMUNERATIONS_RECRUTEMENT",
      "VOIR_REMUNERATIONS_MISSIONS",
      "FIXER_OBJECTIFS",
      "POINT_HEBDO_VALIDER",
    ],
  },
];

export type CodeHabilitation = (typeof HABILITATIONS_INITIALES)[number]["code"];

export function habilitationInitiale(code: string): HabilitationInitiale {
  const trouvee = HABILITATIONS_INITIALES.find((habilitation) => habilitation.code === code);
  if (!trouvee) throw new Error(`Habilitation initiale inconnue : ${code}`);
  return trouvee;
}
