/**
 * Règle 40 — les interrupteurs de fonction (`src/lib/interrupteurs.ts`).
 *
 *   - sur le poste tout est allumé, de sorte que la suite exerce chaque
 *     fonction, éteinte en production ou non ;
 *   - une valeur d'`ENVIRONNEMENT` inconnue se lit comme la production : dans
 *     le doute, on éteint ;
 *   - rien n'est allumé en production sans l'être en recette ;
 *   - chaque interrupteur est vérifié par au moins un SERVICE, code sans
 *     commentaires : un interrupteur qu'on ne vérifie pas est une case qui ne
 *     fait rien, et cacher un bouton ne protège pas une requête POST ;
 *   - « Contrôles de mise en ligne » montre chacun, avec son état ici.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluerControles } from "@/lib/controles-mise-en-ligne";
import {
  INTERRUPTEURS,
  environnementDeLivraison,
  etatDesInterrupteurs,
  interrupteurAllume,
  type Interrupteur,
} from "@/lib/interrupteurs";

const CHANTIER: Interrupteur = { libelle: "Fonction en chantier", chantier: "Lot d'essai", recette: true, production: false };
const CATALOGUE: Record<string, Interrupteur> = { EN_CHANTIER: CHANTIER };

function fichiersSource(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom);
    if (statSync(chemin).isDirectory()) return fichiersSource(chemin);
    return /\.tsx?$/.test(nom) ? [chemin] : [];
  });
}

/** Le code sans ses commentaires : un nom cité dans un commentaire ne vérifie rien. */
function codeSansCommentaires(chemin: string): string {
  return readFileSync(chemin, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

describe("l'environnement qui répond", () => {
  it("absent : le poste ; « recette » : la recette ; « prod » ou inconnu : la production", () => {
    expect(environnementDeLivraison({})).toBe("poste");
    expect(environnementDeLivraison({ ENVIRONNEMENT: "recette" })).toBe("recette");
    expect(environnementDeLivraison({ ENVIRONNEMENT: "prod" })).toBe("production");
    expect(environnementDeLivraison({ ENVIRONNEMENT: "Recette " })).toBe("production");
  });
});

describe("le jugement d'un interrupteur", () => {
  it("sur le poste, une fonction éteinte partout reste allumée : les tests l'exercent", () => {
    expect(interrupteurAllume({ ...CHANTIER, recette: false, production: false }, "poste")).toBe(true);
  });

  it("en ligne, il suit sa colonne", () => {
    expect(interrupteurAllume(CHANTIER, "recette")).toBe(true);
    expect(interrupteurAllume(CHANTIER, "production")).toBe(false);
  });
});

describe("le catalogue livré", () => {
  const entrees = Object.entries(INTERRUPTEURS as Record<string, Interrupteur>);

  it("rien n'est allumé en production sans l'être en recette", () => {
    for (const [cle, interrupteur] of entrees) {
      // Seule exception : un coupe-circuit COUPÉ EN RECETTE avec sa raison
      // (service extérieur partagé avec la production, 18/12/2026).
      if (interrupteur.production && !interrupteur.coupeEnRecette) expect(interrupteur.recette, cle).toBe(true);
      if (interrupteur.coupeEnRecette) {
        expect(interrupteur.recette, cle).toBe(false);
        expect(interrupteur.coupeEnRecette.trim().length, cle).toBeGreaterThan(20);
      }
    }
  });

  it("chaque interrupteur est vérifié par au moins un service", () => {
    const services = fichiersSource("src/lib/services").map(codeSansCommentaires).join("\n");
    for (const [cle] of entrees) {
      const motif = new RegExp(`(refusFonctionEteinte|fonctionActive)\\(\\s*["']${cle}["']`);
      expect(services, `${cle} n'est vérifié par aucun service`).toMatch(motif);
    }
  });
});

describe("« Contrôles de mise en ligne » montre les interrupteurs", () => {
  const constats = { baseJoignable: true, mfa: true, fuseau: "Europe/Paris" };

  it("une ligne par fonction, avec son état ici et en ligne", () => {
    const enProduction = evaluerControles({ ENVIRONNEMENT: "prod" }, constats, CATALOGUE);
    const ligne = enProduction.find((controle) => controle.cle === "interrupteur-EN_CHANTIER");
    expect(ligne?.etat).toBe("info");
    expect(ligne?.detail).toMatch(/^Éteinte ici\. Recette : ouverte · production : éteinte/);

    const enRecette = evaluerControles({ ENVIRONNEMENT: "recette" }, constats, CATALOGUE);
    expect(enRecette.find((controle) => controle.cle === "interrupteur-EN_CHANTIER")?.detail).toMatch(/^Ouverte ici\./);
  });

  it("sans interrupteur, une seule ligne le dit", () => {
    const controles = evaluerControles({ ENVIRONNEMENT: "prod" }, constats, {});
    expect(controles.find((controle) => controle.cle === "interrupteurs")?.detail).toMatch(/Aucun/);
    expect(etatDesInterrupteurs({}, {})).toEqual([]);
  });
});
