/**
 * =============================================================================
 *  Les modèles Word — lire leurs champs, lire leur texte, les remplir
 * =============================================================================
 *  Lot « Documents de mission » (02/12/2026). Le SEUL fichier qui importe
 *  docxtemplater (licence MIT) et pizzip : un modèle est un .docx ordinaire
 *  dont les champs s'écrivent `{nom}`. Rien ne part sur le réseau ; tout se
 *  fait en mémoire, sur le serveur.
 *
 *  UN CHAMP SANS VALEUR S'IMPRIME « [à compléter] », jamais vide : un ordre
 *  de mission où l'adresse du collaborateur manque doit le MONTRER à qui le
 *  relit, pas laisser un blanc qu'on signe sans le voir.
 * =============================================================================
 */

import Docxtemplater from "docxtemplater";
import InspectModule from "docxtemplater/js/inspect-module.js";
import PizZip from "pizzip";

export const A_COMPLETER = "[à compléter]";

/** Une erreur de modèle, lisible : la balise et ce qui ne va pas. */
export class ModeleIllisible extends Error {}

function ouvrir(contenu: Uint8Array): PizZip {
  try {
    return new PizZip(contenu);
  } catch {
    throw new ModeleIllisible("Ce fichier n'est pas un document Word (.docx) lisible.");
  }
}

function decrireErreur(erreur: unknown): string {
  const details = (erreur as { properties?: { errors?: { properties?: { explanation?: string } }[] } })?.properties?.errors;
  const premieres = (details ?? [])
    .map((e) => e.properties?.explanation)
    .filter((texte): texte is string => Boolean(texte))
    .slice(0, 3);
  return premieres.length > 0 ? premieres.join(" ; ") : "les champs `{…}` du modèle sont mal formés";
}

function moteur(zip: PizZip, modules: unknown[] = []): Docxtemplater {
  try {
    return new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
      modules: modules as never[],
      nullGetter: () => A_COMPLETER,
    });
  } catch (erreur) {
    throw new ModeleIllisible(`Modèle illisible : ${decrireErreur(erreur)}.`);
  }
}

/**
 * Les champs d'un modèle, à plat : `{numero}` donne « numero », une boucle
 * `{#objet_details}…{/objet_details}` donne « objet_details ». Ce qui est à
 * l'intérieur d'une boucle n'est pas listé (`{.}` y désigne l'élément).
 */
export function lireChamps(contenu: Uint8Array): string[] {
  const inspection = new InspectModule();
  moteur(ouvrir(contenu), [inspection]);
  const balises = inspection.getAllTags() as Record<string, unknown>;
  return Object.keys(balises).sort();
}

/** Le texte du corps du document, paragraphe par paragraphe (pour le vocabulaire). */
export function texteDuDocx(contenu: Uint8Array): string {
  const zip = ouvrir(contenu);
  const xml = zip.file("word/document.xml")?.asText();
  if (!xml) throw new ModeleIllisible("Ce fichier Word n'a pas de corps de document.");
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [])
    .map((paragraphe) =>
      (paragraphe.match(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g) ?? [])
        .map((morceau) => morceau.replace(/<[^>]+>/g, ""))
        .join(""),
    )
    .map((ligne) => ligne.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&apos;/g, "'").replace(/&quot;/g, '"'))
    .join("\n");
}

export type ValeursModele = Record<string, string | string[] | null | Record<string, string> | boolean>;

/** Remplit le modèle ; rend le .docx produit. */
export function remplirModele(contenu: Uint8Array, valeurs: ValeursModele): Uint8Array {
  const document = moteur(ouvrir(contenu));
  try {
    document.render(valeurs);
  } catch (erreur) {
    throw new ModeleIllisible(`Le modèle n'a pas pu être rempli : ${decrireErreur(erreur)}.`);
  }
  return document.getZip().generate({ type: "uint8array", compression: "DEFLATE" });
}
