/**
 * Lot K — la carte qui restait ouverte. Une célébration se ferme SEULE à son
 * échéance, posée UNE fois quand elle s'affiche : ni la même annonce reçue une
 * seconde fois (réponse de l'action PUIS flux), ni un nouveau rendu ne la
 * repoussent. Et un délai suspendu (onglet en arrière-plan, portable en
 * veille) est rattrapé au retour.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { echeance, fermer, fileVide, recevoir } from "@/lib/file-celebrations";

const T0 = 1_000_000;

describe("l'échéance d'une célébration", () => {
  it("se ferme seule à la fin de sa durée, pas avant", () => {
    const etat = recevoir(fileVide<string>(), "a", "R+", 5000, T0);
    expect(etat.file[0].finLe).toBe(T0 + 5000);
    expect(echeance(etat, T0 + 4999).file).toHaveLength(1);
    expect(echeance(etat, T0 + 5000).file).toHaveLength(0);
  });

  it("la même annonce reçue une seconde fois ne repousse PAS l'échéance (la cause de la carte restée ouverte)", () => {
    const premiere = recevoir(fileVide<string>(), "a", "R+", 5000, T0);
    const seconde = recevoir(premiere, "a", "R+", 5000, T0 + 3000);
    expect(seconde).toBe(premiere);
    expect(echeance(seconde, T0 + 5000).file).toHaveLength(0);
  });

  it("dans l'autre sens : une annonce DIFFÉRENTE attend son tour et compte son propre temps", () => {
    let etat = recevoir(fileVide<string>(), "a", "R+", 5000, T0);
    etat = recevoir(etat, "b", "ouverture", 8000, T0 + 1000);
    expect(etat.file.map((a) => a.finLe)).toEqual([T0 + 5000, null]);
    etat = echeance(etat, T0 + 5000);
    expect(etat.file.map((a) => [a.id, a.finLe])).toEqual([["b", T0 + 13000]]);
  });

  it("rattrape un délai suspendu : au retour, tout ce qui est échu se ferme d'un coup", () => {
    let etat = recevoir(fileVide<string>(), "a", "R+", 5000, T0);
    etat = recevoir(etat, "b", "R+", 5000, T0);
    // La seconde démarre au moment du rattrapage : on la voit en entier.
    etat = echeance(etat, T0 + 60_000);
    expect(etat.file.map((a) => [a.id, a.finLe])).toEqual([["b", T0 + 65_000]]);
  });

  it("un clic ferme ; la fermée ne revient pas si elle est reçue de nouveau", () => {
    let etat = recevoir(fileVide<string>(), "a", "R+", 5000, T0);
    etat = fermer(etat, T0 + 10);
    expect(etat.file).toHaveLength(0);
    expect(recevoir(etat, "a", "R+", 5000, T0 + 20).file).toHaveLength(0);
  });
});

describe("les trois célébrations passent par la même file", () => {
  it("chaque composant utilise le crochet commun, aucun ne pose son propre délai", () => {
    for (const fichier of ["celebration-geste.tsx", "annonce-rplus.tsx", "annonce-ouverture.tsx"]) {
      const code = readFileSync(`src/components/layout/${fichier}`, "utf8");
      expect(code, fichier).toContain("useFileCelebrations");
      expect(code, fichier).not.toContain("setTimeout");
    }
  });
});
