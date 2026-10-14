/**
 * =============================================================================
 *  Service — Activités (ce qui a eu lieu)
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaActivite } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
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

export async function supprimerActivite(
  id: string,
  _contexte: Contexte,
): Promise<ResultatService<Rattachements>> {
  const actuelle = await db.activite.findUnique({
    where: { id },
    select: { contactId: true, compteId: true, besoinId: true },
  });
  if (!actuelle) return echec("Cette activité n'existe plus.");

  await db.activite.delete({ where: { id } });
  return reussite(actuelle);
}
