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

// =============================================================================
//  LE DÉPARTEMENT D'UN CONTACT (21/12/2026, lot « Territoires », partie A)
// =============================================================================
//  UNE SEULE NOTION GÉOGRAPHIQUE DU CONTACT : son code postal PROPRE s'il en a
//  un, sinon celui du siège de son compte. Le filtre département, le filtre
//  région (même repli), l'étiquette, l'export et la réservation territoriale
//  (partie B) la lisent. Elle s'écrit deux fois — en mémoire et en SQL — et un
//  test les confronte (`tests/services/departement-contact.test.ts`).
//  Rien n'est stocké : ni département, ni région (règle 21).
// =============================================================================

/** Les noms des départements de métropole, par leurs deux premiers chiffres. Corse : « 20 ». */
const NOMS_DEPARTEMENTS: Record<string, string> = {
  "01": "Ain", "02": "Aisne", "03": "Allier", "04": "Alpes-de-Haute-Provence", "05": "Hautes-Alpes",
  "06": "Alpes-Maritimes", "07": "Ardèche", "08": "Ardennes", "09": "Ariège", "10": "Aube",
  "11": "Aude", "12": "Aveyron", "13": "Bouches-du-Rhône", "14": "Calvados", "15": "Cantal",
  "16": "Charente", "17": "Charente-Maritime", "18": "Cher", "19": "Corrèze", "20": "Corse",
  "21": "Côte-d'Or", "22": "Côtes-d'Armor", "23": "Creuse", "24": "Dordogne", "25": "Doubs",
  "26": "Drôme", "27": "Eure", "28": "Eure-et-Loir", "29": "Finistère", "30": "Gard",
  "31": "Haute-Garonne", "32": "Gers", "33": "Gironde", "34": "Hérault", "35": "Ille-et-Vilaine",
  "36": "Indre", "37": "Indre-et-Loire", "38": "Isère", "39": "Jura", "40": "Landes",
  "41": "Loir-et-Cher", "42": "Loire", "43": "Haute-Loire", "44": "Loire-Atlantique", "45": "Loiret",
  "46": "Lot", "47": "Lot-et-Garonne", "48": "Lozère", "49": "Maine-et-Loire", "50": "Manche",
  "51": "Marne", "52": "Haute-Marne", "53": "Mayenne", "54": "Meurthe-et-Moselle", "55": "Meuse",
  "56": "Morbihan", "57": "Moselle", "58": "Nièvre", "59": "Nord", "60": "Oise",
  "61": "Orne", "62": "Pas-de-Calais", "63": "Puy-de-Dôme", "64": "Pyrénées-Atlantiques", "65": "Hautes-Pyrénées",
  "66": "Pyrénées-Orientales", "67": "Bas-Rhin", "68": "Haut-Rhin", "69": "Rhône", "70": "Haute-Saône",
  "71": "Saône-et-Loire", "72": "Sarthe", "73": "Savoie", "74": "Haute-Savoie", "75": "Paris",
  "76": "Seine-Maritime", "77": "Seine-et-Marne", "78": "Yvelines", "79": "Deux-Sèvres", "80": "Somme",
  "81": "Tarn", "82": "Tarn-et-Garonne", "83": "Var", "84": "Vaucluse", "85": "Vendée",
  "86": "Vienne", "87": "Haute-Vienne", "88": "Vosges", "89": "Yonne", "90": "Territoire de Belfort",
  "91": "Essonne", "92": "Hauts-de-Seine", "93": "Seine-Saint-Denis", "94": "Val-de-Marne", "95": "Val-d'Oise",
};

/** Les départements, dans l'ordre de leur numéro — les choix du filtre. Le code ne change jamais (règle 14). */
export const DEPARTEMENTS = Object.keys(NOMS_DEPARTEMENTS)
  .sort()
  .map((code) => ({ valeur: code, libelle: `${code} — ${NOMS_DEPARTEMENTS[code]}` }));

export function estUnDepartement(code: string | null | undefined): code is string {
  return !!code && code in NOMS_DEPARTEMENTS;
}

export function libelleDepartement(code: string): string {
  return DEPARTEMENTS.find((departement) => departement.valeur === code)?.libelle ?? code;
}

/** La région d'un département ; `null` hors métropole. */
export function regionDuDepartement(departement: string | null | undefined): CodeRegion | null {
  return REGION_DU_DEPARTEMENT.get(departement ?? "") ?? null;
}

/** Le département d'un code postal ; `null` s'il n'est pas lisible ou hors métropole. */
export function departementDuCodePostal(codePostal: string | null | undefined): string | null {
  const chiffres = (codePostal ?? "").replace(/\s/g, "");
  if (!/^\d{5}$/.test(chiffres)) return null;
  const departement = chiffres.slice(0, 2);
  return estUnDepartement(departement) ? departement : null;
}

/**
 * Un code postal lisible dans un texte libre (« 31000 Toulouse », « Toulouse
 * (31000) ») : UN seul nombre de cinq chiffres d'un département de métropole,
 * sinon `null` — vide plutôt qu'inventé (règle 3). Sert à l'import.
 */
export function codePostalDansUnTexte(texte: string | null | undefined): string | null {
  const trouves = [...new Set((texte ?? "").match(/(?<!\d)\d{2}\s?\d{3}(?!\d)/g) ?? [])].map((cp) => cp.replace(/\s/g, ""));
  if (trouves.length !== 1) return null;
  return departementDuCodePostal(trouves[0]) ? trouves[0] : null;
}

/**
 * Le code postal d'une colonne DÉDIÉE d'un fichier : cinq chiffres (espaces
 * retirés), ou quatre quand Excel a lu la cellule comme un nombre et perdu le
 * zéro de tête (« 1000 » pour 01000, Ain). Rien d'autre : vide plutôt
 * qu'inventé (règle 3).
 */
export function codePostalImporte(valeur: string | null | undefined): string | null {
  const chiffres = (valeur ?? "").replace(/\s/g, "").replace(/\.0+$/, "");
  if (/^\d{5}$/.test(chiffres)) return chiffres;
  if (/^\d{4}$/.test(chiffres)) return `0${chiffres}`;
  return null;
}

type ContactGeo = { codePostal?: string | null } | null | undefined;
type CompteGeo = { codePostal?: string | null; ville?: string | null } | null | undefined;

/** Le contact a-t-il un code postal à lui ? Vide ou blanc = non (le repli s'applique). */
function aSonCodePostal(contact: ContactGeo): boolean {
  return !!contact?.codePostal?.trim();
}

/**
 * LE DÉPARTEMENT DU CONTACT : son code postal propre s'il en a un, sinon celui
 * du siège de son compte. Un code postal propre illisible ou hors métropole
 * donne `null` — il ne retombe PAS sur le compte : la personne a dit où elle
 * est. Le jumeau SQL est `clauseDepartementsContact`.
 */
export function departementDuContact(contact: ContactGeo, compte: CompteGeo): string | null {
  if (aSonCodePostal(contact)) return departementDuCodePostal(contact?.codePostal);
  return departementDuCodePostal(compte?.codePostal);
}

/**
 * LA RÉGION DU CONTACT, même repli : la région de son code postal propre s'il
 * en a un, sinon celle de son compte (`regionDuCompte` : code postal, puis
 * ville sans doute). Le jumeau SQL est `clauseRegionsContact`.
 */
export function regionDuContact(contact: ContactGeo, compte: CompteGeo): CodeRegion | null {
  if (aSonCodePostal(contact)) return regionDuCodePostal(contact?.codePostal);
  return regionDuCompte(compte);
}

/** « Sans code postal à lui » en SQL : vide ou absent. */
const SANS_CODE_POSTAL_PROPRE = { OR: [{ codePostal: null }, { codePostal: "" }] };

/**
 * LE FILTRE « DÉPARTEMENT » EN SQL, sur le CONTACT : la même règle que
 * `departementDuContact`. Un ensemble à INCLURE (règle 17), jamais une négation.
 */
export function clauseDepartementsContact(departements: readonly string[]) {
  const connus = departements.filter(estUnDepartement);
  return {
    OR: [
      ...connus.map((departement) => ({ codePostal: { startsWith: departement } })),
      {
        AND: [
          SANS_CODE_POSTAL_PROPRE,
          { compte: { is: { OR: connus.map((departement) => ({ codePostal: { startsWith: departement } })) } } },
        ],
      },
    ],
  };
}

/** LE FILTRE « RÉGION » EN SQL, sur le CONTACT : la même règle que `regionDuContact`. */
export function clauseRegionsContact(regions: readonly CodeRegion[]) {
  return {
    OR: [
      ...regions.flatMap((region) =>
        DEPARTEMENTS_PAR_REGION[region].map((departement) => ({ codePostal: { startsWith: departement } })),
      ),
      { AND: [SANS_CODE_POSTAL_PROPRE, { compte: { is: clauseRegions(regions) } }] },
    ],
  };
}
