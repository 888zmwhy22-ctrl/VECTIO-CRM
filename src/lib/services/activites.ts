/**
 * =============================================================================
 *  Service — Activités (ce qui a eu lieu)
 * =============================================================================
 *  Une activité ne se supprime jamais : elle s'archive (voir `archivage.ts`).
 *  Un compte rendu d'échange est une pièce d'historique ; le faire disparaître
 *  sans trace serait réécrire le passé.
 *
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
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
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroit } from "@/lib/services/droits";
import type { Activite } from "@/generated/prisma/client";

/** Fiches sur lesquelles un élément apparaît, à rafraîchir après écriture. */
export type Rattachements = {
  contactId: string | null;
  compteId: string | null;
  besoinId: string | null;
  candidatId: string | null;
};

export async function creerActivite(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Activite>> {
  const analyse = schemaActivite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refusDroit) return refusDroit;

  const donnees = analyse.data;

  const refus = await verifierReferencesActives(referencesDUnSuivi(donnees));
  if (refus) return refus;

  // Les écritures vont ensemble : un appel consigné sur un contact resté
  // « à contacter » laisserait une fiche qui se contredit.
  const activite = await db.$transaction(async (transaction) => {
    // L'auteur d'un échange est, à défaut de précision, celui qui le consigne.
    const creee = await transaction.activite.create({
      data: { ...donnees, auteurId: donnees.auteurId ?? contexte.utilisateurId },
    });
    await journaliserCreation(transaction, "ACTIVITE", creee.id, contexte);

    // Si l'activité concerne un contact encore « à contacter », son statut
    // n'est plus vrai : on le fait avancer automatiquement. Consigner un appel
    // et devoir ensuite changer le statut à la main serait une corvée inutile.
    // Une simple note, elle, n'est pas un échange avec la personne.
    if (donnees.contactId && donnees.type !== "NOTE") {
      const contact = await transaction.contact.findUnique({
        where: { id: donnees.contactId },
      });
      if (contact?.statut === "A_CONTACTER") {
        const avance = await transaction.contact.update({
          where: { id: contact.id },
          data: { statut: "CONTACTE" },
        });
        // Ce changement de statut n'a pas été saisi à la main : il doit
        // d'autant plus figurer au journal du contact, sinon personne ne
        // comprendrait d'où il vient.
        await journaliserModification(
          transaction,
          "CONTACT",
          contact.id,
          contact,
          avance,
          contexte,
        );
      }
    }

    // Un échange avec un candidat repousse son échéance de conservation RGPD :
    // c'est la date du DERNIER contact qui compte, et l'oublier ferait signaler
    // à tort un candidat que l'on suit activement. Une note n'est pas un
    // échange avec la personne, et une date antérieure (un appel de la semaine
    // dernière noté aujourd'hui) ne doit pas faire reculer une date plus récente.
    if (donnees.candidatId && donnees.type !== "NOTE") {
      const candidat = await transaction.candidat.findUnique({
        where: { id: donnees.candidatId },
        select: { dernierContactLe: true },
      });
      if (candidat && (!candidat.dernierContactLe || candidat.dernierContactLe < donnees.dateActivite)) {
        await transaction.candidat.update({
          where: { id: donnees.candidatId },
          data: { dernierContactLe: donnees.dateActivite },
        });
      }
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
    "ACTIVITE",
    {
      lire: () => db.activite.findUnique({ where: { id } }),
      ecrire: (client, data) => client.activite.update({ where: { id }, data }),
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
    "ACTIVITE",
    {
      lire: () => db.activite.findUnique({ where: { id } }),
      ecrire: (client, data) => client.activite.update({ where: { id }, data }),
    },
    contexte,
    "Cette activité n'existe plus.",
  );
}
