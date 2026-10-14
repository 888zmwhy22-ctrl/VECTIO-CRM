/**
 * =============================================================================
 *  Service — Activités (ce qui a eu lieu)
 * =============================================================================
 *  Une activité ne se supprime jamais : elle s'archive (voir `archivage.ts`).
 *  Un compte rendu d'échange est une pièce d'historique ; le faire disparaître
 *  sans trace serait réécrire le passé.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaActivite } from "@/lib/validations";
import {
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  referencesDUnSuivi,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import type { Activite } from "@/generated/prisma/client";

/** Fiches sur lesquelles un élément apparaît, à rafraîchir après écriture. */
export type Rattachements = {
  contactId: string | null;
  compteId: string | null;
  besoinId: string | null;
};

export async function creerActivite(
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Activite>> {
  const analyse = schemaActivite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const donnees = analyse.data;

  const refus = await verifierReferencesActives(referencesDUnSuivi(donnees));
  if (refus) return refus;

  // Les deux écritures vont ensemble : un appel consigné sur un contact resté
  // « à contacter » laisserait une fiche qui se contredit.
  const activite = await db.$transaction(async (transaction) => {
    const creee = await transaction.activite.create({ data: donnees });

    // Si l'activité concerne un contact encore « à contacter », son statut
    // n'est plus vrai : on le fait avancer automatiquement. Consigner un appel
    // et devoir ensuite changer le statut à la main serait une corvée inutile.
    // Une simple note, elle, n'est pas un échange avec la personne.
    if (donnees.contactId && donnees.type !== "NOTE") {
      await transaction.contact.updateMany({
        where: { id: donnees.contactId, statut: "A_CONTACTER" },
        data: { statut: "CONTACTE" },
      });
    }

    return creee;
  });

  return reussite(activite);
}

export async function archiverActivite(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Activite>> {
  return changerArchivage(
    "archiver",
    {
      lire: () => db.activite.findUnique({ where: { id } }),
      ecrire: (data) => db.activite.update({ where: { id }, data }),
    },
    contexte,
    "Cette activité n'existe plus.",
  );
}

export async function restaurerActivite(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Activite>> {
  return changerArchivage(
    "restaurer",
    {
      lire: () => db.activite.findUnique({ where: { id } }),
      ecrire: (data) => db.activite.update({ where: { id }, data }),
    },
    contexte,
    "Cette activité n'existe plus.",
  );
}
