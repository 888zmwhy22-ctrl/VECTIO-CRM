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
 *  périmètre — règles 17, 21 et 54) et ne fait que les décrire, en quelques
 *  requêtes quel que soit leur nombre. Une liste de deux cents contacts ne
 *  coûte pas deux cents allers-retours.
 *
 *  « DÉJÀ CONTACTÉ » (décision de Louis du 16/12/2026) : un prospect revenu au
 *  pool — réservé à personne — qui a déjà eu un VRAI échange porte, sur sa
 *  ligne, qui l'a eu et quand. « Vrai échange » est celui de la réservation
 *  (`natureDeLEchange`), et « réservé » sa lecture (`reservationsDesContacts`) :
 *  rien n'est jugé une seconde fois ici.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { nomComplet } from "@/lib/utils";
import { libelleResultatFlunter } from "@/lib/flunter/issues";
import { natureDeLEchange } from "@/lib/reservation-contact";
import { lireLibellesFlunter } from "@/lib/services/flunter-referentiels";
import { reservationsDesContacts } from "@/lib/services/reservations";
import { SOCIETES_DU_CONTACT, type Perimetre } from "@/lib/perimetre";
import { coordonneesVisiblesPour } from "@/lib/services/coordonnees-contacts";

/** La source d'un appel importé de Flunter (`SOURCE_FLUNTER`, `services/flunter.ts`). */
const SOURCE_APPEL_FLUNTER = "FLUNTER_APPEL";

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
  /**
   * Quand le dernier appel vient de Flunter : son résultat tel que Flunter le
   * nomme (« Pas de réponse », « Numéro invalide »), jamais un numéro.
   */
  dernierResultatFlunter: string | null;
  /** Les appels consignés sur la fiche, tous auteurs confondus. */
  tentatives: number;
  /** La prochaine relance ouverte, à n'importe quelle date. */
  relanceLe: Date | null;
  /** Appelé aujourd'hui par soi : le résultat de cet appel (la ligne est grisée). */
  appeleAujourdhui: string | null;
  /**
   * Revenu au pool mais déjà échangé : l'auteur et la date du DERNIER vrai
   * échange passé. Vide pour un jamais-contacté, et pour un contact encore
   * réservé (la réservation le dit elle-même).
   */
  dejaContacte: { par: string; le: Date } | null;
};

export async function decrireLignesAppel(
  restants: readonly string[],
  traites: ReadonlyMap<string, string>,
  maintenant = new Date(),
  // Règle 97 : le numéro d'une fiche dont le lecteur ne voit pas les
  // coordonnées ne part pas. Le Mode appel le passe toujours ; sans lui
  // (tests de la liste seule), rien n'est masqué.
  perimetre?: Perimetre,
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
        proprietaireId: true,
        compteId: true,
        ...SOCIETES_DU_CONTACT,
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
      select: { contactId: true, issueAppel: true, sourceExterne: true },
    }),
  ]);
  const dejaContacteDe = await derniersVraisEchanges(ids, maintenant);
  const miroirs = new Map(
    (await db.contactFlunter.findMany({ where: { contactId: { in: ids } }, select: { contactId: true, issueFlunter: true } })).map((m) => [
      m.contactId,
      m.issueFlunter,
    ]),
  );

  const relanceDe = new Map<string, Date>();
  for (const relance of relances) {
    if (relance.contactId && !relanceDe.has(relance.contactId)) {
      relanceDe.set(relance.contactId, relance.echeanceLe);
    }
  }
  const tentativesDe = new Map<string, number>();
  const dernierDe = new Map<string, string | null>();
  const dernierFlunterDe = new Map<string, number | null>();
  for (const appel of appels) {
    if (!appel.contactId) continue;
    tentativesDe.set(appel.contactId, (tentativesDe.get(appel.contactId) ?? 0) + 1);
    // Les appels arrivent du plus récent au plus ancien : le premier vu est le dernier passé.
    if (!dernierDe.has(appel.contactId)) {
      dernierDe.set(appel.contactId, appel.issueAppel);
      if (appel.sourceExterne === SOURCE_APPEL_FLUNTER) dernierFlunterDe.set(appel.contactId, miroirs.get(appel.contactId) ?? null);
    }
  }

  const libellesFlunter =
    dernierFlunterDe.size > 0 ? (await lireLibellesFlunter({ issues: [...dernierFlunterDe.values()] })).issues : new Map<number, string>();
  const parId = new Map(contacts.map((contact) => [contact.id, contact]));
  const voitLesNumeros = perimetre ? await coordonneesVisiblesPour(contacts, perimetre) : null;
  const lignes = ids.flatMap((id): LigneAppel[] => {
    const contact = parId.get(id);
    if (!contact) return [];
    return [
      {
        id,
        nom: nomComplet(contact.prenom, contact.nom),
        poste: contact.intitulePoste,
        entreprise: contact.compte?.nom ?? null,
        telephone: voitLesNumeros && !voitLesNumeros.has(id) ? null : contact.mobile || contact.telephone || null,
        dernierResultat: dernierDe.get(id) ?? null,
        dernierResultatFlunter: dernierFlunterDe.has(id) ? libelleResultatFlunter(dernierFlunterDe.get(id) ?? null, libellesFlunter) : null,
        tentatives: tentativesDe.get(id) ?? 0,
        relanceLe: relanceDe.get(id) ?? null,
        appeleAujourdhui: traites.get(id) ?? null,
        dejaContacte: dejaContacteDe.get(id) ?? null,
      },
    ];
  });
  return { lignes, tronquee: tous.length > ids.length };
}

/**
 * Pour chaque contact libre, le dernier VRAI échange passé : qui, et quand.
 * Deux requêtes pour toute la liste, plus la lecture des réservations des
 * seuls contacts déjà échangés.
 */
async function derniersVraisEchanges(ids: readonly string[], maintenant: Date): Promise<Map<string, { par: string; le: Date }>> {
  const activites = await db.activite.findMany({
    where: { ...ACTIF, contactId: { in: [...ids] }, auteurId: { not: null }, dateActivite: { lte: maintenant } },
    orderBy: [{ dateActivite: "desc" }, { creeLe: "desc" }],
    select: {
      contactId: true,
      dateActivite: true,
      type: true,
      sens: true,
      issueAppel: true,
      etapeBusiness: true,
      etatRendezVous: true,
      auteur: { select: { prenom: true, nom: true } },
    },
  });
  const derniers = new Map<string, { par: string; le: Date }>();
  for (const activite of activites) {
    if (!activite.contactId || derniers.has(activite.contactId) || !activite.auteur) continue;
    if (natureDeLEchange(activite) !== "VRAI") continue;
    derniers.set(activite.contactId, { par: nomComplet(activite.auteur.prenom, activite.auteur.nom), le: activite.dateActivite });
  }
  if (derniers.size === 0) return derniers;
  // Encore réservé (à soi ou à un autre) : pas « revenu au pool ».
  const reserves = await reservationsDesContacts([...derniers.keys()], maintenant);
  return new Map([...derniers].filter(([id]) => !reserves.has(id)));
}
