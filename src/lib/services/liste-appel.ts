/**
 * =============================================================================
 *  La liste du mode appel, « comme un tableau Excel » (décision de Louis du
 *  09/12/2026)
 * =============================================================================
 *  À gauche du mode appel, une ligne par personne à appeler : nom, poste,
 *  entreprise, téléphone, dernier résultat, tentatives, date de relance. Les
 *  appelés du jour restent dans la liste, grisés, avec leur résultat.
 *
 *  CE SERVICE NE CHOISIT PERSONNE : il reçoit les identifiants que la session
 *  a retenus (`lireSessionAppel`, donc `selectionnerProspects` et son
 *  périmètre — règles 17, 21 et 54) et ne fait que les décrire, en trois
 *  requêtes quel que soit leur nombre. Une liste de deux cents contacts ne
 *  coûte pas deux cents allers-retours.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { nomComplet } from "@/lib/utils";

/** Au-delà, la liste le dit : on n'affiche pas mille lignes d'un coup. */
export const LIGNES_APPEL_MAX = 500;

export type LigneAppel = {
  id: string;
  nom: string;
  poste: string | null;
  entreprise: string | null;
  telephone: string | null;
  /** La valeur d'`ISSUES_APPEL` du dernier appel consigné, s'il y en a un. */
  dernierResultat: string | null;
  /** Les appels consignés sur la fiche, tous auteurs confondus. */
  tentatives: number;
  /** La prochaine relance ouverte, à n'importe quelle date. */
  relanceLe: Date | null;
  /** Appelé aujourd'hui par soi : le résultat de cet appel (la ligne est grisée). */
  appeleAujourdhui: string | null;
};

export async function decrireLignesAppel(
  restants: readonly string[],
  traites: ReadonlyMap<string, string>,
): Promise<{ lignes: LigneAppel[]; tronquee: boolean }> {
  // Les restants d'abord (le contact en cours est en tête), puis les appelés
  // du jour, grisés : ce qu'on a fait reste sous les yeux sans gêner.
  const tous = [...restants, ...[...traites.keys()].filter((id) => !restants.includes(id))];
  const ids = tous.slice(0, LIGNES_APPEL_MAX);
  if (ids.length === 0) return { lignes: [], tronquee: false };

  const [contacts, relances, appels] = await Promise.all([
    db.contact.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        prenom: true,
        nom: true,
        intitulePoste: true,
        mobile: true,
        telephone: true,
        compte: { select: { nom: true } },
      },
    }),
    db.tache.findMany({
      where: { ...ACTIF, statut: "A_FAIRE", contactId: { in: ids } },
      orderBy: { echeanceLe: "asc" },
      select: { contactId: true, echeanceLe: true },
    }),
    db.activite.findMany({
      where: { ...ACTIF, type: "APPEL", contactId: { in: ids } },
      orderBy: [{ dateActivite: "desc" }, { creeLe: "desc" }],
      select: { contactId: true, issueAppel: true },
    }),
  ]);

  const relanceDe = new Map<string, Date>();
  for (const relance of relances) {
    if (relance.contactId && !relanceDe.has(relance.contactId)) {
      relanceDe.set(relance.contactId, relance.echeanceLe);
    }
  }
  const tentativesDe = new Map<string, number>();
  const dernierDe = new Map<string, string | null>();
  for (const appel of appels) {
    if (!appel.contactId) continue;
    tentativesDe.set(appel.contactId, (tentativesDe.get(appel.contactId) ?? 0) + 1);
    // Les appels arrivent du plus récent au plus ancien : le premier vu est le dernier passé.
    if (!dernierDe.has(appel.contactId)) dernierDe.set(appel.contactId, appel.issueAppel);
  }

  const parId = new Map(contacts.map((contact) => [contact.id, contact]));
  const lignes = ids.flatMap((id): LigneAppel[] => {
    const contact = parId.get(id);
    if (!contact) return [];
    return [
      {
        id,
        nom: nomComplet(contact.prenom, contact.nom),
        poste: contact.intitulePoste,
        entreprise: contact.compte?.nom ?? null,
        telephone: contact.mobile || contact.telephone || null,
        dernierResultat: dernierDe.get(id) ?? null,
        tentatives: tentativesDe.get(id) ?? 0,
        relanceLe: relanceDe.get(id) ?? null,
        appeleAujourdhui: traites.get(id) ?? null,
      },
    ];
  });
  return { lignes, tronquee: tous.length > ids.length };
}
