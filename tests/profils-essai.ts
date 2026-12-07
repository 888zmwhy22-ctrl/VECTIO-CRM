/**
 * =============================================================================
 *  Les PROFILS D'ESSAI — quatre habilitations qui n'existent plus en base
 * =============================================================================
 *  Le 07/12/2026, Louis n'a gardé que trois habilitations (COSMIC FOUNDER,
 *  Founder, Business Manager) ; Directeur, Responsable, Recruteur et
 *  Alternant ont été archivés. Les TESTS les gardent, telles qu'elles étaient
 *  livrées : elles sont la façon la plus courte d'éprouver une portée GROUPE
 *  sans être Founder, une portée SOI, ou une habilitation sans tarif — ce que
 *  l'écran des habilitations permet toujours de composer. Supprimer ces tests
 *  laisserait sans garde les règles 15, 17, 19 et 32.
 *
 *  ILS NE SONT QU'ICI : `src/` ne les connaît pas, et le jeu de démonstration
 *  ne les crée pas. `creerUtilisateur` retrouve leur ligne ARCHIVÉE dans la
 *  base de test (la migration lot 8 les y a posées, celle du 07/12/2026 les
 *  y archive).
 * =============================================================================
 */

import type { HabilitationInitiale } from "@/lib/habilitations-initiales";
import type { Permission } from "@/lib/permissions";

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

export const PROFILS_ESSAI: readonly HabilitationInitiale[] = [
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
