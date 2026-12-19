/**
 * =============================================================================
 *  Les régions (19/12/2026, retours de Sophie)
 * =============================================================================
 *  Une région se DÉDUIT, elle ne se saisit pas : les deux premiers chiffres du
 *  code postal donnent le département, le département donne l'une des treize
 *  régions de métropole (Corse comprise). La ville ne sert que de secours, et
 *  seulement quand elle ne laisse aucun doute ; sinon, pas de région.
 *
 *  UNE INFORMATION, JAMAIS UN ACCÈS : une région ne ferme rien. Sans code
 *  postal, pas de région — le prospect reste à tous, comme avant.
 *  Pur : ni base, ni réseau.
 * =============================================================================
 */

import { sansAccents } from "@/lib/utils";

/** Les treize régions de France métropolitaine. Le code ne change jamais (règle 14). */
export const REGIONS = [
  { valeur: "ARA", libelle: "Auvergne-Rhône-Alpes" },
  { valeur: "BFC", libelle: "Bourgogne-Franche-Comté" },
  { valeur: "BRE", libelle: "Bretagne" },
  { valeur: "CVL", libelle: "Centre-Val de Loire" },
  { valeur: "COR", libelle: "Corse" },
  { valeur: "GES", libelle: "Grand Est" },
  { valeur: "HDF", libelle: "Hauts-de-France" },
  { valeur: "IDF", libelle: "Île-de-France" },
  { valeur: "NOR", libelle: "Normandie" },
  { valeur: "NAQ", libelle: "Nouvelle-Aquitaine" },
  { valeur: "OCC", libelle: "Occitanie" },
  { valeur: "PDL", libelle: "Pays de la Loire" },
  { valeur: "PAC", libelle: "Provence-Alpes-Côte d'Azur" },
] as const;

export type CodeRegion = (typeof REGIONS)[number]["valeur"];

/** Les départements de chaque région, par leurs deux premiers chiffres de code postal. */
export const DEPARTEMENTS_PAR_REGION: Record<CodeRegion, readonly string[]> = {
  ARA: ["01", "03", "07", "15", "26", "38", "42", "43", "63", "69", "73", "74"],
  BFC: ["21", "25", "39", "58", "70", "71", "89", "90"],
  BRE: ["22", "29", "35", "56"],
  CVL: ["18", "28", "36", "37", "41", "45"],
  COR: ["20"],
  GES: ["08", "10", "51", "52", "54", "55", "57", "67", "68", "88"],
  HDF: ["02", "59", "60", "62", "80"],
  IDF: ["75", "77", "78", "91", "92", "93", "94", "95"],
  NOR: ["14", "27", "50", "61", "76"],
  NAQ: ["16", "17", "19", "23", "24", "33", "40", "47", "64", "79", "86", "87"],
  OCC: ["09", "11", "12", "30", "31", "32", "34", "46", "48", "65", "66", "81", "82"],
  PDL: ["44", "49", "53", "72", "85"],
  PAC: ["04", "05", "06", "13", "83", "84"],
};

const REGION_DU_DEPARTEMENT = new Map<string, CodeRegion>(
  (Object.entries(DEPARTEMENTS_PAR_REGION) as [CodeRegion, readonly string[]][]).flatMap(([region, departements]) =>
    departements.map((departement) => [departement, region] as const),
  ),
);

/**
 * Les grandes villes, quand leur nom ne laisse aucun doute. Un nom porté par
 * plusieurs communes de régions différentes (Saint-Denis, Valence…) n'y est
 * PAS : mieux vaut pas de région qu'une région fausse.
 */
/**
 * Les grandes villes, quand leur nom ne laisse aucun doute, par leur nom
 * officiel. Un nom porté par plusieurs communes de régions différentes
 * (Saint-Denis, Valence…) n'y est PAS : mieux vaut pas de région qu'une
 * région fausse.
 */
const VILLES_SANS_DOUTE: Record<CodeRegion, readonly string[]> = {
  IDF: ["Paris", "Boulogne-Billancourt", "Nanterre", "La Défense", "Versailles", "Issy-les-Moulineaux", "Levallois-Perret", "Neuilly-sur-Seine", "Courbevoie", "Puteaux", "Rueil-Malmaison", "Massy", "Créteil"],
  ARA: ["Lyon", "Grenoble", "Saint-Étienne", "Clermont-Ferrand", "Annecy", "Villeurbanne", "Chambéry"],
  BFC: ["Dijon", "Besançon", "Belfort", "Auxerre", "Chalon-sur-Saône", "Mâcon", "Nevers", "Montbéliard"],
  BRE: ["Rennes", "Brest", "Quimper", "Lorient", "Vannes", "Saint-Brieuc"],
  CVL: ["Orléans", "Tours", "Bourges", "Chartres", "Blois"],
  COR: ["Ajaccio", "Bastia"],
  GES: ["Strasbourg", "Metz", "Nancy", "Reims", "Mulhouse", "Colmar", "Troyes"],
  HDF: ["Lille", "Amiens", "Roubaix", "Tourcoing", "Dunkerque", "Arras", "Villeneuve-d'Ascq"],
  NOR: ["Rouen", "Caen", "Le Havre", "Cherbourg", "Évreux"],
  NAQ: ["Bordeaux", "Limoges", "Poitiers", "La Rochelle", "Pau", "Bayonne", "Niort", "Angoulême"],
  OCC: ["Toulouse", "Montpellier", "Nîmes", "Perpignan", "Béziers", "Albi", "Carcassonne"],
  PDL: ["Nantes", "Angers", "Le Mans", "Saint-Nazaire", "Laval", "La Roche-sur-Yon"],
  PAC: ["Marseille", "Nice", "Toulon", "Aix-en-Provence", "Avignon", "Cannes", "Antibes", "Sophia Antipolis"],
};

const cleVille = (ville: string) => sansAccents(ville).toLowerCase().trim();

const REGION_DE_LA_VILLE = new Map<string, CodeRegion>(
  (Object.entries(VILLES_SANS_DOUTE) as [CodeRegion, readonly string[]][]).flatMap(([region, villes]) =>
    villes.map((ville) => [cleVille(ville), region] as const),
  ),
);

/** La région d'un code postal ; `null` s'il n'est pas lisible ou hors métropole (DOM, Monaco…). */
export function regionDuCodePostal(codePostal: string | null | undefined): CodeRegion | null {
  const chiffres = (codePostal ?? "").replace(/\s/g, "");
  if (!/^\d{5}$/.test(chiffres)) return null;
  return REGION_DU_DEPARTEMENT.get(chiffres.slice(0, 2)) ?? null;
}

/** La région d'une ville, seulement quand son nom ne laisse aucun doute (accents et casse ignorés). */
export function regionDeLaVille(ville: string | null | undefined): CodeRegion | null {
  return REGION_DE_LA_VILLE.get(cleVille(ville ?? "")) ?? null;
}

/**
 * La région d'un prospect : celle de son COMPTE — le code postal d'abord,
 * puis la ville quand le code manque. La localisation libre d'un contact
 * n'entre pas : le filtre (`clauseRegions`) et l'étiquette disent ainsi
 * toujours la même chose.
 */
export function regionDuCompte(compte: { codePostal?: string | null; ville?: string | null } | null | undefined): CodeRegion | null {
  if (!compte) return null;
  if (compte.codePostal?.trim()) return regionDuCodePostal(compte.codePostal);
  return regionDeLaVille(compte.ville);
}

export function libelleRegion(code: string): string {
  return REGIONS.find((region) => region.valeur === code)?.libelle ?? code;
}

/**
 * Les noms de ville d'une région pour une clause SQL insensible à la casse :
 * le nom officiel et sa forme sans accents (« Besançon », « Besancon »).
 */
export function villesDeLaRegion(region: CodeRegion): string[] {
  return [...new Set(VILLES_SANS_DOUTE[region].flatMap((ville) => [ville, sansAccents(ville)]))];
}

/**
 * LE FILTRE « RÉGION » EN SQL (Mode appel) : la même règle que
 * `regionDuCompte` — code postal du compte, sinon sa ville. Un test les
 * confronte. Rend une clause sur le COMPTE d'un contact.
 */
export function clauseRegions(regions: readonly CodeRegion[]) {
  return {
    OR: regions.flatMap((region) => [
      ...DEPARTEMENTS_PAR_REGION[region].map((departement) => ({ codePostal: { startsWith: departement } })),
      {
        OR: [{ codePostal: null }, { codePostal: "" }],
        ville: { in: villesDeLaRegion(region), mode: "insensitive" as const },
      },
    ]),
  };
}
