/**
 * Correctif du 03/12/2026 — Un modèle choisi part aussitôt.
 *
 * En recette, des modèles glissés dans Administration › Modèles de documents
 * semblaient déposés (la zone affichait leur nom) mais n'étaient jamais
 * partis : le dépôt attendait un clic sur un bouton « Déposer » à part. La
 * base n'en gardait ni ligne ni journal. Ce test tient la règle dans le
 * composant : le choix d'un fichier SOUMET le formulaire, et il n'y a plus de
 * second geste à oublier.
 *
 * Pas d'environnement de navigateur dans la suite : le test lit le composant
 * (sans ses commentaires, comme `architecture.test.ts`). Le parcours réel a
 * été vérifié à l'écran : fichier posé, « Version 1 déposée », ligne en base
 * après avoir quitté la page.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function codeSansCommentaires(fichier: string): string {
  return readFileSync(path.join(process.cwd(), fichier), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
}

describe("le dépôt d'un modèle de document", () => {
  const code = codeSansCommentaires("src/app/administration/modeles-documents/depot-modele.tsx");

  it("soumet le formulaire dès qu'un fichier est choisi", () => {
    expect(code).toMatch(/surChoix=\{[\s\S]*?requestSubmit\(\)/);
  });

  it("n'a plus de bouton « Déposer » qu'on pourrait oublier", () => {
    expect(code).not.toMatch(/type="submit"/);
    expect(code).not.toMatch(/>\s*Déposer\s*</);
  });
});

describe("la nouvelle version d'un modèle de la bibliothèque (lot 11a)", () => {
  const code = codeSansCommentaires("src/app/bibliotheque/gestion.tsx");
  const nouvelleVersion = code.slice(code.indexOf("export function NouvelleVersion"), code.indexOf("export function BoutonRetrait"));

  it("part dès que le fichier est choisi, sans bouton à part", () => {
    expect(nouvelleVersion).toMatch(/surChoix=\{[\s\S]*?requestSubmit\(\)/);
    expect(nouvelleVersion).not.toMatch(/type="submit"/);
  });
});
