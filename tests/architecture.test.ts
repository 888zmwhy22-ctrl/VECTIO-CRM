/**
 * =============================================================================
 *  Tests d'architecture
 * =============================================================================
 *  Ces tests ne vérifient pas un comportement mais une RÈGLE DE CONSTRUCTION
 *  d'AGENTS.md. Ils échouent dès qu'un ajout de code la contourne — y compris
 *  un ajout fait des mois plus tard par quelqu'un qui ne la connaît pas.
 *
 *  Ils lisent le code source comme du texte : c'est rudimentaire, mais suffit
 *  à attraper l'erreur la plus probable, un `db.contact.update(...)` écrit
 *  directement dans une page.
 * =============================================================================
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { CHAMPS_SUIVIS } from "@/lib/journal";

/** Tous les fichiers .ts/.tsx d'un dossier, récursivement. */
function fichiersSource(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return fichiersSource(chemin);
    return /\.tsx?$/.test(nom) ? [chemin] : [];
  });
}

/** Lignes d'un ensemble de fichiers qui correspondent à un motif. */
function occurrences(fichiers: string[], motif: RegExp): string[] {
  return fichiers.flatMap((fichier) =>
    readFileSync(fichier, "utf8")
      .split("\n")
      .map((ligne, index) => ({ ligne, index }))
      .filter(({ ligne }) => motif.test(ligne))
      .map(({ ligne, index }) => `${path.relative(".", fichier)}:${index + 1} ${ligne.trim()}`),
  );
}

const INTERFACE = [...fichiersSource("src/app"), ...fichiersSource("src/components")];
const BIBLIOTHEQUE = fichiersSource("src/lib");

describe("règle 7 — les écritures passent par la couche de services", () => {
  it("aucune page ni aucun composant n'écrit directement en base", () => {
    // Une écriture dans une page échapperait aux validations, aux garde-fous
    // RGPD et au journal des modifications.
    const ecritures = occurrences(
      INTERFACE,
      /\b(db|transaction)\.\w+\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(|\$transaction/,
    );

    expect(ecritures).toEqual([]);
  });
});

describe("règle 8 — aucune suppression des données métier", () => {
  it("aucun code applicatif ne supprime un compte, un contact, un besoin, un échange ou une tâche", () => {
    const suppressions = occurrences(
      [...BIBLIOTHEQUE, ...INTERFACE],
      /\.(compte|contact|besoin|activite|tache)\.(delete|deleteMany)\(/,
    );

    expect(suppressions).toEqual([]);
  });
});

describe("règle 9 — tout champ d'un objet journalisé est suivi par le journal", () => {
  /**
   * Champs volontairement absents du journal : identifiant, dates techniques,
   * archivage (qui a ses propres actions ARCHIVAGE / RESTAURATION) et
   * provenance d'import (fixée à la création, jamais modifiée).
   */
  const TECHNIQUES = new Set([
    "id",
    "creeLe",
    "modifieLe",
    "archiveLe",
    "archiveParId",
    "importBatchId",
  ]);

  const CHAMPS_DU_SCHEMA = {
    COMPTE: Prisma.CompteScalarFieldEnum,
    CONTACT: Prisma.ContactScalarFieldEnum,
    BESOIN: Prisma.BesoinScalarFieldEnum,
    ACTIVITE: Prisma.ActiviteScalarFieldEnum,
    TACHE: Prisma.TacheScalarFieldEnum,
  } as const;

  for (const [objet, champs] of Object.entries(CHAMPS_DU_SCHEMA)) {
    it(`${objet} : chaque champ du schéma figure dans CHAMPS_SUIVIS`, () => {
      const suivis = new Set(Object.keys(CHAMPS_SUIVIS[objet as keyof typeof CHAMPS_DU_SCHEMA]));
      const oublies = Object.values(champs).filter(
        (champ) => !TECHNIQUES.has(champ) && !suivis.has(champ),
      );

      // Un champ oublié ici serait modifiable sans laisser aucune trace.
      expect(oublies).toEqual([]);
    });
  }
});
