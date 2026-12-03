/**
 * =============================================================================
 *  Les conseils de direction (lot 11c, décisions D1 et D2 de Louis)
 * =============================================================================
 *  Le CRM parle à trois publics, et ne doit pas les confondre :
 *
 *  - une ACTION REQUISE s'adresse à qui doit agir (une pièce manquante, un
 *    point de suivi à faire) : elle reste sous les yeux du BM concerné ;
 *  - une INFORMATION ou un REFUS s'adresse à qui fait le geste ;
 *  - un CONSEIL DE DIRECTION s'adresse à la direction seule : il juge un
 *    modèle, un objectif, la tenue du système qualité. Montré à un BM, il
 *    n'appelle aucun geste de sa part et brouille ce qu'il doit faire.
 *
 *  Ce fichier est le SEUL endroit où un message est déclaré conseil de
 *  direction. Chaque service qui en rend un appelle `voitLesConseils` et rend
 *  `null` à qui n'a pas la permission — cacher le message dans un écran ne
 *  suffirait pas (règle 15) : l'API et MCP lisent les mêmes services.
 * =============================================================================
 */

import { aLaPermission } from "@/lib/services/droits";
import type { Contexte } from "@/lib/services/contexte";

export type ConseilDirection = {
  code: string;
  libelle: string;
  /** Où le message apparaît, pour qui lit ce catalogue. */
  ou: string;
  /** Comment il est réservé : la permission dédiée, ou celle de son écran. */
  reserve: "VOIR_CONSEILS_DIRECTION" | "PERMISSION_DE_L_ECRAN";
};

export const CONSEILS_DIRECTION: readonly ConseilDirection[] = [
  {
    code: "C1",
    libelle: "Modèles à faire valider par un avocat",
    ou: "génération d'un document de mission ; Administration › Modèles de documents",
    reserve: "VOIR_CONSEILS_DIRECTION",
  },
  { code: "C2", libelle: "Formulations à risque d'un modèle déposé", ou: "dépôt et liste des modèles", reserve: "VOIR_CONSEILS_DIRECTION" },
  { code: "C3", libelle: "Section attendue absente d'un modèle", ou: "dépôt et liste des modèles", reserve: "VOIR_CONSEILS_DIRECTION" },
  { code: "C4", libelle: "Rubriques absentes d'un modèle de dossier", ou: "dépôt et liste des modèles", reserve: "VOIR_CONSEILS_DIRECTION" },
  {
    code: "C5",
    libelle: "Objectifs qualité tenus ou non ; dossier ISO et revue de direction",
    ou: "onglet Qualité du tableau de bord ; Administration › Dossier ISO 9001 (QUALITE_PILOTER, COSMIC FOUNDER seul)",
    reserve: "VOIR_CONSEILS_DIRECTION",
  },
  {
    code: "C8",
    libelle: "Où et comment déposer un modèle de contrat manquant (étape, conditions)",
    ou: "carte Contrat d'une fiche candidat, mission ou collaborateur",
    reserve: "VOIR_CONSEILS_DIRECTION",
  },
  {
    code: "C6",
    libelle: "Contrôles de mise en ligne",
    ou: "Administration › Contrôles de mise en ligne (CONSULTER_ERREURS)",
    reserve: "PERMISSION_DE_L_ECRAN",
  },
  {
    code: "C7",
    libelle: "Problèmes signalés et erreurs du serveur",
    ou: "Administration › Signalements, Erreurs (CONSULTER_SIGNALEMENTS, CONSULTER_ERREURS)",
    reserve: "PERMISSION_DE_L_ECRAN",
  },
];

/** Les permissions d'écran qui portent un conseil (C6, C7) : aucune autre habilitation livrée que COSMIC ne les a. */
export const PERMISSIONS_D_ECRAN_DE_CONSEIL = ["CONSULTER_ERREURS", "CONSULTER_SIGNALEMENTS"] as const;

/** La seule question : qui regarde lit-il les conseils de direction ? */
export function voitLesConseils(contexte: Contexte): boolean {
  return aLaPermission(contexte, "VOIR_CONSEILS_DIRECTION");
}
