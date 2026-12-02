/**
 * =============================================================================
 *  Mise en archive d'un export de données personnelles (audit I7)
 * =============================================================================
 *  Fonctions pures : le service (`services/export-personne.ts`) rassemble les
 *  données, celles-ci les rangent dans un .zip que la personne peut ouvrir
 *  sans aucun outil :
 *
 *    lisez-moi.html  — tout, en tableaux lisibles dans un navigateur
 *    donnees.json    — la même chose, pour la portabilité (article 20)
 *    documents/…     — les fichiers déposés sur sa fiche
 *
 *  Pas de PDF : il faudrait une bibliothèque de plus pour un document que le
 *  navigateur imprime déjà en PDF. Pas de couleur non plus : la page sort du
 *  CRM, la charte n'y a rien à faire (et la règle 1 refuse un code couleur
 *  écrit hors de `globals.css`).
 * =============================================================================
 */

import JSZip from "jszip";
import type { ExportPersonne, LigneExport, SectionExport } from "@/lib/services/export-personne";

const LIBELLES_GENRE: Record<ExportPersonne["genre"], string> = {
  CANDIDAT: "candidat ou consultant",
  CONTACT: "contact",
  UTILISATEUR: "collaborateur",
};

export function echapperHtml(texte: string): string {
  return texte
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cellule(valeur: LigneExport[string]): string {
  if (valeur === null || valeur === "") return "—";
  if (typeof valeur === "boolean") return valeur ? "oui" : "non";
  return echapperHtml(String(valeur)).replace(/\n/g, "<br>");
}

/** Une fiche (une seule ligne) se lit en « libellé : valeur », le reste en tableau. */
function sectionHtml(section: SectionExport): string {
  const titre = `<h2>${echapperHtml(section.titre)}</h2>`;
  if (section.lignes.length === 0) return `${titre}<p class="vide">Rien d'enregistré.</p>`;
  if (section.cle === "fiche") {
    const lignes = Object.entries(section.lignes[0])
      .map(([cle, valeur]) => `<tr><th>${echapperHtml(cle)}</th><td>${cellule(valeur)}</td></tr>`)
      .join("");
    return `${titre}<table class="fiche">${lignes}</table>`;
  }
  const colonnes = [...new Set(section.lignes.flatMap((ligne) => Object.keys(ligne)))];
  const entete = colonnes.map((c) => `<th>${echapperHtml(c)}</th>`).join("");
  const corps = section.lignes
    .map((ligne) => `<tr>${colonnes.map((c) => `<td>${cellule(ligne[c] ?? null)}</td>`).join("")}</tr>`)
    .join("");
  return `${titre}<p class="compte">${section.lignes.length} ligne${section.lignes.length > 1 ? "s" : ""}</p><table><thead><tr>${entete}</tr></thead><tbody>${corps}</tbody></table>`;
}

export function pageLisible(donnees: ExportPersonne): string {
  const produitLe = donnees.produitLe.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" });
  const nonInclus =
    donnees.nonInclus.length === 0
      ? ""
      : `<h2>Ce que cette archive ne contient pas</h2><ul>${donnees.nonInclus.map((n) => `<li>${echapperHtml(n)}</li>`).join("")}</ul>`;
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Données de ${echapperHtml(donnees.personne)}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 70rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.45; }
  h1 { font-size: 1.6rem; margin-bottom: .2rem; }
  h2 { font-size: 1.15rem; margin-top: 2rem; border-bottom: 1px solid; padding-bottom: .2rem; }
  table { border-collapse: collapse; width: 100%; font-size: .9rem; }
  th, td { border: 1px solid; padding: .3rem .5rem; text-align: left; vertical-align: top; }
  table.fiche th { width: 16rem; }
  .vide, .compte, .note { font-style: italic; }
</style>
</head>
<body>
<h1>Données de ${echapperHtml(donnees.personne)}</h1>
<p class="note">Fiche ${LIBELLES_GENRE[donnees.genre]} du CRM VECTIO — archive produite le ${echapperHtml(produitLe)} par ${echapperHtml(donnees.produitPar)}, en réponse à une demande d'accès (RGPD, articles 15 et 20). Le fichier <code>donnees.json</code> contient les mêmes informations dans un format réutilisable ; le dossier <code>documents</code>, les fichiers déposés.</p>
${nonInclus}
${donnees.sections.map(sectionHtml).join("\n")}
</body>
</html>
`;
}

/** Le nom de l'archive : sans accent ni espace, daté. */
export function nomArchive(donnees: ExportPersonne): string {
  const nom = donnees.personne
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
  return `donnees-${nom || "personne"}-${donnees.produitLe.toISOString().slice(0, 10)}.zip`;
}

export async function construireArchive(donnees: ExportPersonne): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file("lisez-moi.html", pageLisible(donnees));
  zip.file(
    "donnees.json",
    JSON.stringify(
      {
        personne: donnees.personne,
        genre: donnees.genre,
        produitLe: donnees.produitLe.toISOString(),
        produitPar: donnees.produitPar,
        nonInclus: donnees.nonInclus,
        sections: Object.fromEntries(donnees.sections.map((s) => [s.cle, { titre: s.titre, lignes: s.lignes }])),
      },
      null,
      2,
    ),
  );
  for (const fichier of donnees.fichiers) zip.file(fichier.chemin, fichier.contenu);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
