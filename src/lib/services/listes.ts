/**
 * =============================================================================
 *  Service — Listes de prospection
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaAppartenanceListe, schemaListe } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import type { Liste } from "@/generated/prisma/client";

export async function creerListe(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Liste>> {
  const analyse = schemaListe.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const liste = await db.liste.create({
    data: { ...analyse.data, creeParId: contexte.utilisateurId },
  });
  return reussite(liste);
}

export async function modifierListe(
  id: string,
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Liste>> {
  const analyse = schemaListe.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuelle = await db.liste.findUnique({ where: { id }, select: { id: true } });
  if (!actuelle) return echec("Cette liste n'existe plus.");

  const liste = await db.liste.update({ where: { id }, data: analyse.data });
  return reussite(liste);
}

export async function supprimerListe(
  id: string,
  _contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const actuelle = await db.liste.findUnique({ where: { id }, select: { id: true } });
  if (!actuelle) return echec("Cette liste n'existe plus.");

  // La table de liaison est en `onDelete: Cascade` : seuls les rattachements
  // disparaissent. Les contacts eux-mêmes ne sont jamais touchés.
  await db.liste.delete({ where: { id } });
  return reussite({ id });
}

/**
 * Ajoute ou retire un contact d'une liste.
 *
 * Idempotent des deux côtés : réajouter un contact déjà présent ne crée pas de
 * doublon, et retirer un contact absent ne lève pas d'erreur. Cela permet de
 * brancher directement une case à cocher dessus sans se soucier de l'état réel.
 */
export async function basculerContactDansListe(
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<{ contactId: string; listeId: string }>> {
  const analyse = schemaAppartenanceListe.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { contactId, listeId, present } = analyse.data;

  if (!present) {
    await db.contactDansListe.deleteMany({ where: { contactId, listeId } });
    return reussite({ contactId, listeId });
  }

  const [contact, liste] = await Promise.all([
    db.contact.findUnique({
      where: { id: contactId },
      select: { optOut: true, archiveLe: true },
    }),
    db.liste.findUnique({ where: { id: listeId }, select: { id: true } }),
  ]);
  if (!contact) return echec("Ce contact n'existe plus.");
  if (!liste) return echec("Cette liste n'existe plus.");

  // Garde-fou RGPD : une personne opposée au démarchage ne doit jamais
  // pouvoir atterrir dans une liste de campagne, même manuellement.
  if (contact.optOut) {
    return echec(
      "Ce contact s'est opposé au démarchage : il ne peut pas être ajouté à une liste.",
    );
  }

  // Un contact archivé est hors du démarchage au même titre : on ne prospecte
  // pas une fiche que plus personne ne suit.
  if (contact.archiveLe) {
    return echec("Ce contact est archivé : il ne peut pas être ajouté à une liste.");
  }

  await db.contactDansListe.upsert({
    where: { contactId_listeId: { contactId, listeId } },
    create: { contactId, listeId },
    update: {},
  });
  return reussite({ contactId, listeId });
}
