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

/**
 * Formate une date avec l'heure : « 15 sept. 2026 à 14:32 ».
 *
 * LA LIAISON « à » EST ÉCRITE ICI, pas laissée à `Intl`. Selon la version des
 * données de langue, `Intl` écrit « 15 sept. 2026 à 14:32 » (Node) ou
 * « 15 sept. 2026, 14:32 » (un navigateur) : la page rendue par le serveur et
 * celle que reconstruit le navigateur ne disaient pas la même chose, et React
 * refusait l'écran (« Hydration failed », vu sur la relance du lendemain de
 * « Ma journée », 13/11/2026). La date et l'heure, prises séparément, ne
 * varient pas.
 */
export function formaterDateHeure(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  const heure = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${formaterDate(d)} à ${heure}`;
}

/**
 * Durée écoulée entre deux instants : « 12 min », « 1 h 05 », « 3 j 02 h ».
 *
 * UNE DURÉE ÉCOULÉE SE CALCULE BIEN EN MILLISECONDES, à la différence d'un
 * écart en JOURS CIVILS (`joursEntre`, dans `missions.ts`) : ici on ne compte
 * pas des dates mais du temps passé, et une nuit de changement d'heure dure
 * réellement 25 heures.
 *
 * `null` en fin de période rend « — » : c'est le cas d'une consultation
 * « voir comme » que personne n'a close, et inventer une durée serait pire que
 * de le dire.
 */
export function formaterDuree(
  debut: Date | string,
  fin: Date | string | null | undefined,
): string {
  if (!fin) return "—";
  const depart = typeof debut === "string" ? new Date(debut) : debut;
  const arrivee = typeof fin === "string" ? new Date(fin) : fin;
  if (Number.isNaN(depart.getTime()) || Number.isNaN(arrivee.getTime())) return "—";

  const minutes = Math.round((arrivee.getTime() - depart.getTime()) / 60_000);
  if (minutes < 0) return "—";
  if (minutes < 1) return "moins d'une minute";
  if (minutes < 60) return `${minutes} min`;

  const heures = Math.floor(minutes / 60);
  const reste = minutes % 60;
  if (heures < 24) return `${heures} h ${String(reste).padStart(2, "0")}`;

  const jours = Math.floor(heures / 24);
  return `${jours} j ${String(heures % 24).padStart(2, "0")} h`;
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
 * Le prénom suivi de l'initiale du nom : « Louis D. » (21/12/2026). Pour une
 * liste dense où le nom complet serait coupé ; le nom complet reste au survol.
 * Sans prénom, le nom entier ; sans nom, le prénom seul.
 */
export function nomCourt(prenom?: string | null, nom?: string | null): string {
  const p = prenom?.trim() ?? "";
  const n = nom?.trim() ?? "";
  if (!p) return nomComplet(null, n);
  const initiale = Array.from(n)[0];
  return initiale ? `${p} ${initiale.toLocaleUpperCase("fr-FR")}.` : p;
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
export function contientTexte(valeur: string, options: { sansAccents?: boolean } = {}) {
  return { contains: options.sansAccents ? sansAccents(valeur) : valeur, mode: "insensitive" } as const;
}

/**
 * RECHERCHE INSENSIBLE AUX ACCENTS (18/12/2026, décision de Louis) : « Neomi »
 * trouve « Néomi ». PostgreSQL tient, sur les comptes et les contacts, des
 * colonnes GÉNÉRÉES en minuscules et sans accents (`…SansAccents`, migration
 * `recherche_sans_accents`) ; la saisie y est cherchée passée par la MÊME
 * table de correspondance. `contientTexte(mot, SANS_ACCENTS)` ne s'emploie
 * que sur ces colonnes-là. Un test confronte les deux tables.
 */
export const SANS_ACCENTS = { sansAccents: true } as const;

/** Les accents qu'on retire, et ce qu'ils deviennent — la table de la migration. */
export const ACCENTS_RETIRES = "àáâãäåāăąçćčďđèéêëēėęěìíîïīįłñńňòóôõöøōőŕřśšşťţùúûüūůűųýÿžźż";
export const LETTRES_SANS_ACCENT = "aaaaaaaaacccddeeeeeeeeiiiiiilnnnoooooooorrsssttuuuuuuuuyyzzz";

/** Minuscules, accents retirés : ce que la base range dans `…SansAccents`. */
export function sansAccents(texte: string): string {
  let resultat = "";
  for (const lettre of texte.toLowerCase()) {
    const rang = ACCENTS_RETIRES.indexOf(lettre);
    resultat += rang === -1 ? lettre : LETTRES_SANS_ACCENT[rang];
  }
  return resultat.replaceAll("œ", "oe").replaceAll("æ", "ae");
}

/**
 * LES MOTS D'UNE SAISIE DE RECHERCHE (16/12/2026) : séparés par les blancs,
 * les vides ignorés. « Jean Dupont » donne deux mots.
 */
export function motsDeRecherche(saisie: string | null | undefined): string[] {
  return (saisie ?? "").split(/\s+/).filter((mot) => mot.length > 0);
}

/**
 * UNE RECHERCHE PAR MOTS, ÉCRITE UNE FOIS (décision de Louis du 16/12/2026).
 * Chercher la saisie ENTIÈRE dans un seul champ ne trouvait pas « Jean
 * Dupont » : ni le prénom ni le nom ne contiennent les deux mots. Ici, CHAQUE
 * mot doit se trouver dans au moins un des champs — un ET sur les mots, un OU
 * sur les champs —, donc l'ordre ne compte pas. `champs` rend, pour un mot,
 * les conditions à essayer, écrites avec `contientTexte` (règle 2). Le
 * résultat se pose sous `AND`, jamais à la place d'un `AND` existant.
 */
export function clausesRechercheMots<T>(saisie: string | null | undefined, champs: (mot: string) => T[]): { OR: T[] }[] {
  return motsDeRecherche(saisie).map((mot) => ({ OR: champs(mot) }));
}

/**
 * La même recherche, en UNE clause prête à poser (21/12/2026) : `{ AND: […] }`
 * — chaque mot dans au moins un champ —, ou `{}` quand la saisie est vide. On
 * la pousse dans une liste de conditions, ou on l'étale dans un `where` qui
 * n'a pas déjà son propre `AND`. « Jean Dupont », « Dupont Jean » et
 * « dupont » trouvent la même fiche ; un mot absent partout l'exclut.
 */
export function rechercheMultiMots<T>(
  recherche: string | null | undefined,
  champs: (mot: string) => T[],
): { AND: { OR: T[] }[] } | Record<string, never> {
  const clauses = clausesRechercheMots(recherche, champs);
  return clauses.length > 0 ? { AND: clauses } : {};
}
