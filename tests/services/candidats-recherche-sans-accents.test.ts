/**
 * =============================================================================
 *  Recherche des candidats SANS ACCENTS (22/12/2026, partie A)
 * =============================================================================
 *  « metrologie » trouve « Métrologie », et l'inverse, la casse ne compte pas.
 *  Même mécanisme que les contacts (règle 2) : une colonne GÉNÉRÉE par
 *  PostgreSQL, `candidats.rechercheSansAccents`, que la liste Candidats et
 *  les colonnes du pipeline lisent avec `contientTexte(mot, SANS_ACCENTS)`.
 * =============================================================================
 */

import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { listerCandidats, listerPipelineCandidats } from "@/lib/services/candidats";
import { ACCENTS_RETIRES, sansAccents } from "@/lib/utils";
import { contexteDUn, creerCandidatEnBase, creerUtilisateur, unique } from "../outils";

const ids = (lignes: { id: string }[]) => lignes.map((l) => l.id);

describe("la colonne du candidat suit la table du code", () => {
  it("chaque lettre accentuée, majuscules, œ et æ compris, dans chaque champ cherché", async () => {
    const competences = `${ACCENTS_RETIRES} ${ACCENTS_RETIRES.toUpperCase()} Œuvre Ærodrome`;
    const candidat = await creerCandidatEnBase({ prenom: "Zoë", nom: `Çağlar-${unique()}`, competences });
    const lu = await db.candidat.findUniqueOrThrow({ where: { id: candidat.id }, select: { rechercheSansAccents: true, prenom: true, nom: true } });
    expect(lu.rechercheSansAccents).toContain(sansAccents(competences));
    expect(lu.rechercheSansAccents).toContain(sansAccents(`${lu.prenom} ${lu.nom}`));
  });
});

describe("« metrologie » trouve « Métrologie »", () => {
  it("dans la liste Candidats, dans les deux sens, la casse n'importe pas", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const marque = unique();
    const accentue = await creerCandidatEnBase({ competences: `Métrologie, Qualité ${marque}`, proprietaireId: moi.id });
    const sansAccent = await creerCandidatEnBase({ competences: `metrologie, qualite ${marque}`, proprietaireId: moi.id });
    const autre = await creerCandidatEnBase({ competences: `Électronique ${marque}`, proprietaireId: moi.id });
    const ctx = contexteDUn(moi);

    for (const saisie of [`metrologie ${marque}`, `MÉTROLOGIE ${marque}`, `Metrologie qualité ${marque}`]) {
      const trouves = ids((await listerCandidats({ recherche: saisie }, ctx)).lignes);
      expect(trouves, saisie).toEqual(expect.arrayContaining([accentue.id, sansAccent.id]));
      expect(trouves, saisie).not.toContain(autre.id);
    }
    // Un mot absent écarte toujours : c'est un ET.
    expect(ids((await listerCandidats({ recherche: `metrologie zzz${marque}` }, ctx)).lignes)).not.toContain(accentue.id);
  });

  it("le nom, le titre et la nationalité aussi, et les colonnes du pipeline", async () => {
    const moi = await creerUtilisateur("MANAGER");
    const marque = unique();
    const candidat = await creerCandidatEnBase({ prenom: "Hélène", nom: `Lefèvre${marque}`, statut: "EN_PROCESS", proprietaireId: moi.id });
    await db.candidat.update({ where: { id: candidat.id }, data: { titre: "Ingénieure Métrologie", nationalite: "Française" } });
    const ctx = contexteDUn(moi);

    for (const saisie of [`helene lefevre${marque}`, `LEFEVRE${marque} ingenieure`, `francaise lefevre${marque}`]) {
      expect(ids((await listerCandidats({ recherche: saisie }, ctx)).lignes), saisie).toContain(candidat.id);
    }
    expect(ids(await listerPipelineCandidats(ctx, { recherche: `metrologie lefevre${marque}` }))).toContain(candidat.id);
    expect(ids(await listerPipelineCandidats(ctx, { recherche: `chimie lefevre${marque}` }))).not.toContain(candidat.id);
  });
});
