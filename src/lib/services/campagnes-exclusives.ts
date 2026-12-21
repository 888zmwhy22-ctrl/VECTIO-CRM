/**
 * =============================================================================
 *  Service — Un contact n'est JAMAIS dans deux campagnes Flunter à la fois
 * =============================================================================
 *  Condition absolue de Louis (21/12/2026). Deux BM qui envoient chacun leur
 *  liste à Flunter ne doivent pas se retrouver à composer le même numéro : le
 *  PREMIER ARRIVÉ GARDE le contact, les envois suivants l'écartent et le
 *  NOMMENT (« déjà dans la campagne de X (liste « Y ») »).
 *
 *  UNE FONCTION, RELUE PARTOUT (règle 21) : `campagnesFlunterAilleurs` dit,
 *  pour des contacts, la campagne ACTIVE qui les porte déjà. L'envoi la relit
 *  au moment de réserver chaque contact (`reserverPlaceDansLaCampagne`), la
 *  composition d'une liste aussi (case « Exclure ceux déjà dans une autre
 *  campagne Flunter »).
 *
 *  ON LIT L'ÉTAT, PAS UN DRAPEAU (règle 20) : « dans une campagne » = une ligne
 *  `membres_campagnes_flunter` dont `retireLe` est vide — l'état même que
 *  tiennent l'envoi, les retraits et les sorties. Rien de stocké à part, rien
 *  qui se périme : un contact retiré de la liste A sort de sa campagne
 *  (`flunter-sorties.ts`) et redevient libre pour B.
 *
 *  DEUX ENVOIS QUASI SIMULTANÉS : la vérification et la réservation se font
 *  dans UNE transaction, sous un verrou PostgreSQL propre au contact
 *  (`pg_advisory_xact_lock`) — le second envoi attend le premier, puis voit
 *  sa ligne. La place est réservée AVANT l'appel à Flunter, et rendue si
 *  Flunter refuse.
 *
 *  L'exclusivité ne touche PAS au changement de BM d'une liste : la campagne
 *  de la liste change de mains, ses contacts restent les siens.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { nomComplet } from "@/lib/utils";

/** La campagne qui porte déjà un contact : à qui elle est, et de quelle liste. */
export type CampagneOccupee = { campagneId: string; listeId: string; listeNom: string; bm: string };

type ClientLecture = Pick<typeof db, "membreCampagneFlunter">;

/**
 * Pour chaque contact demandé, la campagne Flunter ACTIVE qui le porte déjà —
 * hors de la campagne `saufCampagneId` et des campagnes des listes
 * `saufListeIds` (la destination, et celle qu'on quitte). Un contact libre est absent de la réponse.
 * La plus ANCIENNE place l'emporte (premier arrivé).
 */
export async function campagnesFlunterAilleurs(
  contactIds: readonly string[],
  {
    saufCampagneId = null,
    saufListeIds = [],
    vivantesSeulement = false,
  }: {
    saufCampagneId?: string | null;
    /** La liste visée, et celle que l'on quitte dans un déplacement. */
    saufListeIds?: readonly (string | null)[];
    /**
     * La COMPOSITION d'une liste ne compte que les campagnes vivantes : liste
     * non terminée, campagne non remplacée — leurs membres en attente de
     * retrait sortent au prochain passage. L'ENVOI, lui, lit l'état PHYSIQUE
     * (tout membre non retiré) : c'est lui qui fait composer Flunter.
     */
    vivantesSeulement?: boolean;
  } = {},
  client: ClientLecture = db,
): Promise<Map<string, CampagneOccupee>> {
  const resultat = new Map<string, CampagneOccupee>();
  const ids = [...new Set(contactIds)];
  const sauf = saufListeIds.filter((id): id is string => !!id);
  for (let debut = 0; debut < ids.length; debut += 2_000) {
    const membres = await client.membreCampagneFlunter.findMany({
      where: {
        contactId: { in: ids.slice(debut, debut + 2_000) },
        retireLe: null,
        ...(saufCampagneId ? { campagneId: { not: saufCampagneId } } : {}),
        ...(sauf.length > 0 || vivantesSeulement
          ? {
              campagne: {
                is: {
                  ...(sauf.length > 0 ? { listeId: { notIn: sauf } } : {}),
                  ...(vivantesSeulement ? { remplaceeLe: null, liste: { is: { termineeLe: null } } } : {}),
                },
              },
            }
          : {}),
      },
      orderBy: [{ ajouteLe: "asc" }, { campagneId: "asc" }],
      select: {
        contactId: true,
        campagne: {
          select: {
            id: true,
            listeId: true,
            liste: { select: { nom: true } },
            utilisateur: { select: { prenom: true, nom: true } },
          },
        },
      },
    });
    for (const membre of membres) {
      if (resultat.has(membre.contactId)) continue;
      const { campagne } = membre;
      resultat.set(membre.contactId, {
        campagneId: campagne.id,
        listeId: campagne.listeId,
        listeNom: campagne.liste.nom,
        bm: nomComplet(campagne.utilisateur.prenom, campagne.utilisateur.nom),
      });
    }
  }
  return resultat;
}

/** Le motif nommé, le même dans le bilan d'envoi et dans la composition d'une liste. */
export function motifCampagneAilleurs(occupee: Pick<CampagneOccupee, "bm" | "listeNom">): string {
  return `Déjà dans la campagne de ${occupee.bm} (liste « ${occupee.listeNom} ») : un contact n'est jamais dans deux campagnes Flunter.`;
}

export type PlaceReservee =
  | { reservee: false; ailleurs: CampagneOccupee }
  | {
      reservee: true;
      /** Rend la place si Flunter a refusé l'ajout : l'état d'avant revient. */
      rendre: () => Promise<void>;
    };

/**
 * Réserve la place d'un contact dans une campagne, ou dit quelle autre
 * campagne le porte déjà. Atomique : verrou par contact, vérification, puis
 * la ligne de membre (`retireLe` vide) — dans la même transaction.
 */
export async function reserverPlaceDansLaCampagne(
  contactId: string,
  campagneId: string,
  maintenant: Date,
): Promise<PlaceReservee> {
  return db.$transaction(async (transaction) => {
    // Le verrou se libère seul à la fin de la transaction.
    await transaction.$queryRaw`SELECT 1 AS verrou FROM (SELECT pg_advisory_xact_lock(hashtext(${`flunter-contact:${contactId}`}))) AS v`;
    const ailleurs = (await campagnesFlunterAilleurs([contactId], { saufCampagneId: campagneId }, transaction)).get(contactId);
    if (ailleurs) return { reservee: false as const, ailleurs };

    const avant = await transaction.membreCampagneFlunter.findUnique({
      where: { campagneId_contactId: { campagneId, contactId } },
      select: { ajouteLe: true, retireLe: true },
    });
    await transaction.membreCampagneFlunter.upsert({
      where: { campagneId_contactId: { campagneId, contactId } },
      create: { campagneId, contactId, ajouteLe: maintenant },
      update: { ajouteLe: maintenant, retireLe: null },
    });
    const rendre = async () => {
      // Une ligne technique (ni archivée ni journalisée) : sans état d'avant,
      // elle disparaît ; sinon elle reprend sa date de retrait.
      if (!avant) await db.membreCampagneFlunter.deleteMany({ where: { campagneId, contactId, retireLe: null } });
      else {
        await db.membreCampagneFlunter.update({
          where: { campagneId_contactId: { campagneId, contactId } },
          data: { ajouteLe: avant.ajouteLe, retireLe: avant.retireLe ?? maintenant },
        });
      }
    };
    return { reservee: true as const, rendre };
  });
}
