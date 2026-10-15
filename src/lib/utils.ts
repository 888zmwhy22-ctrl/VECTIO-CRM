/**
 * =============================================================================
 *  Petites fonctions utilitaires transverses
 * =============================================================================
 */

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Assemble des classes CSS conditionnelles en résolvant les conflits Tailwind.
 *
 * Sans `twMerge`, écrire `cn("px-4", "px-6")` produirait `"px-4 px-6"` et c'est
 * l'ordre dans la feuille de style — et non l'ordre d'écriture — qui
 * l'emporterait. Avec, on obtient `"px-6"` : la dernière classe gagne, ce qui
 * est le comportement attendu quand un composant accepte une prop `className`.
 */
export function cn(...entrees: ClassValue[]) {
  return twMerge(clsx(entrees));
}

/** Formate une date en français : « 15 sept. 2026 ». */
export function formaterDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

/** Formate une date avec l'heure : « 15 sept. 2026 à 14:32 ». */
export function formaterDateHeure(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

/** Formate un nombre à la française : 12 345. */
export function formaterNombre(n: number): string {
  return new Intl.NumberFormat("fr-FR").format(n);
}

/**
 * Construit les initiales affichées dans les pastilles d'avatar.
 * « Louis Dubarry » → « LD »
 */
export function initiales(prenom?: string | null, nom?: string | null): string {
  const a = prenom?.trim()?.[0] ?? "";
  const b = nom?.trim()?.[0] ?? "";
  const resultat = `${a}${b}`.toUpperCase();
  return resultat || "?";
}

/** Nom complet lisible, robuste aux champs vides. */
export function nomComplet(prenom?: string | null, nom?: string | null): string {
  return [prenom, nom].filter(Boolean).join(" ").trim() || "Sans nom";
}

/**
 * Normalise une chaîne pour la comparaison : minuscules, sans accents,
 * sans espaces superflus. Indispensable pour dédoublonner « SOCIÉTÉ Générale »
 * et « Societe Generale » lors des imports.
 */
export function normaliser(valeur: string): string {
  return valeur
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // retire les accents
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Nettoie une URL saisie à la main ou issue d'un export.
 * Ajoute « https:// » si le protocole manque, renvoie null si la valeur est vide.
 */
export function normaliserUrl(valeur: string | null | undefined): string | null {
  const brut = valeur?.trim();
  if (!brut) return null;
  if (/^https?:\/\//i.test(brut)) return brut;
  return `https://${brut}`;
}

/** Affiche un domaine court à partir d'une URL : « https://www.vectio.com/a » → « vectio.com ». */
export function domaineLisible(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const hote = new URL(normaliserUrl(url)!).hostname;
    return hote.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * Clause de recherche « contient ce texte », insensible à la casse.
 *
 * POURQUOI PASSER PAR CETTE FONCTION plutôt qu'écrire `{ contains: q }` :
 * SQLite comparait les chaînes ASCII sans tenir compte de la casse, PostgreSQL
 * non. Chercher « societe generale » ne retrouvait plus « SOCIETE GENERALE ».
 * Le remède, `mode: "insensitive"`, devait être répété sur chaque champ de
 * chaque page de liste : treize endroits, dont huit n'étaient signalés par
 * aucun commentaire. Centralisé ici, un champ de recherche ajouté demain
 * héritera du bon comportement sans que personne n'ait à y penser.
 */
export function contientTexte(valeur: string) {
  return { contains: valeur, mode: "insensitive" } as const;
}
