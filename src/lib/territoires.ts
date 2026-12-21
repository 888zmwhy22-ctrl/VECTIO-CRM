/**
 * =============================================================================
 *  Les territoires réservés (21/12/2026, lot « Territoires », partie B)
 * =============================================================================
 *  Dans une société, un département se réserve à UN Business Manager. Ce
 *  fichier est pur (ni base, ni réseau) : il NOMME les zones à l'affichage et
 *  JUGE si une réservation écarte un contact pour un appelant donné. Le
 *  service (`services/reservations-territoire.ts`) lit, la porte unique
 *  (`blocagesDeDemarchage`, règle 54) applique.
 *
 *  STOCKAGE AU DÉPARTEMENT, AFFICHAGE EN ZONES : les départements d'un BM se
 *  regroupent sous le nom d'une région entière (« Occitanie »), sinon d'une
 *  ancienne région entière (« Franche-Comté »), sinon restent nommés un par
 *  un. Rien de ce regroupement n'est stocké (règle 21).
 * =============================================================================
 */

import { DEPARTEMENTS_PAR_REGION, REGIONS, libelleDepartement } from "@/lib/regions";

/**
 * Les anciennes régions (avant 2016) : des noms que les équipes emploient
 * encore pour parler d'un territoire. Un NOM D'AFFICHAGE seulement.
 */
const ANCIENNES_REGIONS: readonly { nom: string; departements: readonly string[] }[] = [
  { nom: "Alsace", departements: ["67", "68"] },
  { nom: "Aquitaine", departements: ["24", "33", "40", "47", "64"] },
  { nom: "Auvergne", departements: ["03", "15", "43", "63"] },
  { nom: "Basse-Normandie", departements: ["14", "50", "61"] },
  { nom: "Bourgogne", departements: ["21", "58", "71", "89"] },
  { nom: "Champagne-Ardenne", departements: ["08", "10", "51", "52"] },
  { nom: "Franche-Comté", departements: ["25", "39", "70", "90"] },
  { nom: "Haute-Normandie", departements: ["27", "76"] },
  { nom: "Languedoc-Roussillon", departements: ["11", "30", "34", "48", "66"] },
  { nom: "Limousin", departements: ["19", "23", "87"] },
  { nom: "Lorraine", departements: ["54", "55", "57", "88"] },
  { nom: "Midi-Pyrénées", departements: ["09", "12", "31", "32", "46", "65", "81", "82"] },
  { nom: "Nord-Pas-de-Calais", departements: ["59", "62"] },
  { nom: "Picardie", departements: ["02", "60", "80"] },
  { nom: "Poitou-Charentes", departements: ["16", "17", "79", "86"] },
  { nom: "Rhône-Alpes", departements: ["01", "07", "26", "38", "42", "69", "73", "74"] },
];

export type Zone = { nom: string; departements: string[] };

/**
 * Les ZONES d'un ensemble de départements : chaque région entière d'abord,
 * puis chaque ancienne région entière, puis les départements restants un par
 * un (« 31 — Haute-Garonne »). L'ordre de sortie est stable.
 */
export function zonesDe(departements: readonly string[]): Zone[] {
  const restants = new Set(departements);
  const zones: Zone[] = [];
  const prendre = (nom: string, membres: readonly string[]) => {
    if (membres.length === 0 || !membres.every((d) => restants.has(d))) return;
    for (const d of membres) restants.delete(d);
    zones.push({ nom, departements: [...membres].sort() });
  };
  for (const region of REGIONS) prendre(region.libelle, DEPARTEMENTS_PAR_REGION[region.valeur]);
  for (const ancienne of ANCIENNES_REGIONS) prendre(ancienne.nom, ancienne.departements);
  for (const d of [...restants].sort()) zones.push({ nom: libelleDepartement(d), departements: [d] });
  return zones;
}

/** Le nom de la zone qui contient ce département, parmi les départements d'un même BM. */
export function nomDeLaZone(departementsDuBm: readonly string[], departement: string): string {
  return zonesDe(departementsDuBm).find((zone) => zone.departements.includes(departement))?.nom ?? libelleDepartement(departement);
}

/** Le motif nommé, le même partout : « Réservé à Alexis Martin — Occitanie ». */
export function libelleTerritoire(parNom: string, zone: string): string {
  return `Réservé à ${parNom} — ${zone}`;
}

/** Ce qu'il faut savoir d'un contact pour juger sa réservation territoriale. */
export type FaitsTerritoire = {
  /** Les réservataires ACTIFS de son département, dans ses sociétés que l'appelant porte. */
  reservataires: readonly { id: string; nom: string; zone: string }[];
  /** Le porteur de la fiche et celui de son compte : une attribution l'emporte sur la zone (règle 29). */
  porteurContactId: string | null;
  porteurCompteId: string | null;
};

/**
 * LE JUGEMENT, pur : la réservation qui écarte ce contact pour `appelantId`,
 * ou `null`. Une PRIORITÉ, pas une prison :
 *   - aucun réservataire (département libre ou illisible) → rien ;
 *   - l'appelant est lui-même réservataire → rien (sa zone) ;
 *   - le contact ou son compte lui est ATTRIBUÉ → rien (règle 29) ;
 *   - sinon, le premier réservataire, qui donne son nom au motif.
 * Sans appelant identifié, rien n'est écarté : on ne juge pas pour personne.
 */
export function territoireReserveAUnAutre(
  faits: FaitsTerritoire | null | undefined,
  appelantId: string | null,
): { id: string; nom: string; zone: string } | null {
  if (!faits || faits.reservataires.length === 0 || !appelantId) return null;
  if (faits.reservataires.some((r) => r.id === appelantId)) return null;
  if (faits.porteurContactId === appelantId || faits.porteurCompteId === appelantId) return null;
  return faits.reservataires[0] ?? null;
}
