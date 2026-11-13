/**
 * =============================================================================
 *  Lot 10h — ce que la refonte de la navigation a ajouté aux services
 * =============================================================================
 *  1. La page Candidats filtre par défaut sur « mon agence » : un candidat
 *     n'a pas d'agence à lui, il en hérite par la personne qui le suit
 *     (règle 21). Liste et colonnes doivent dire la même chose.
 *  2. La liste des challenges range « terminé » un challenge dont la dernière
 *     journée est passée, même si aucune lecture ne l'a encore figé.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import * as candidats from "@/lib/services/candidats";
import { challengeTermine } from "@/lib/services/challenges";
import { contexteDe, contexteDuCode, creerAgenceEnBase, creerCandidatEnBase, creerUtilisateur } from "../outils";

describe("candidats — filtre par l'agence de qui les suit", () => {
  it("la liste et les colonnes ne gardent que l'agence demandée", async () => {
    const lyon = await creerAgenceEnBase({ nom: "Lyon" });
    const paris = await creerAgenceEnBase({ nom: "Paris" });
    const recruteurLyon = await creerUtilisateur("RECRUTEUR", { agenceId: lyon.id });
    const recruteurParis = await creerUtilisateur("RECRUTEUR", { agenceId: paris.id });
    const deLyon = await creerCandidatEnBase({ proprietaireId: recruteurLyon.id, statut: "EN_PROCESS" });
    const deParis = await creerCandidatEnBase({ proprietaireId: recruteurParis.id, statut: "EN_PROCESS" });
    const contexte = contexteDe(recruteurLyon.id, { ...contexteDuCode("COSMIC_FOUNDER") });

    const liste = await candidats.listerCandidats({ agenceId: lyon.id, statut: "EN_PROCESS" }, contexte);
    const idsListe = liste.lignes.map((c) => c.id);
    expect(idsListe).toContain(deLyon.id);
    expect(idsListe).not.toContain(deParis.id);

    const colonnes = (await candidats.listerPipelineCandidats(contexte, { agenceId: lyon.id })).map((c) => c.id);
    expect(colonnes).toContain(deLyon.id);
    expect(colonnes).not.toContain(deParis.id);

    // Sans agence, tout le monde revient.
    const tous = (await candidats.listerPipelineCandidats(contexte)).map((c) => c.id);
    expect(tous).toEqual(expect.arrayContaining([deLyon.id, deParis.id]));
  });
});

describe("challenges — terminé ou en cours", () => {
  const maintenant = new Date(2026, 10, 13, 10);

  it("figé : terminé", () => {
    expect(challengeTermine({ clos: true, periodeFin: null }, maintenant)).toBe(true);
  });
  it("dernière journée passée sans clôture : terminé quand même", () => {
    expect(challengeTermine({ clos: false, periodeFin: "2026-11-12" }, maintenant)).toBe(true);
  });
  it("dernière journée aujourd'hui : encore en cours", () => {
    expect(challengeTermine({ clos: false, periodeFin: "2026-11-13" }, maintenant)).toBe(false);
  });
  it("sans fin : en cours", () => {
    expect(challengeTermine({ clos: false, periodeFin: null }, maintenant)).toBe(false);
  });
});
