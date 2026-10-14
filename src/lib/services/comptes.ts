/**
 * =============================================================================
 *  Service — Comptes (entreprises)
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaCompte } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import type { Compte } from "@/generated/prisma/client";

export async function creerCompte(
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaCompte.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const compte = await db.compte.create({ data: analyse.data });
  return reussite(compte);
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierCompte(
  id: string,
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaCompte.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // Garde-fou : un compte ne peut pas être sa propre maison-mère. Sans ce test,
  // on créerait un cycle qui ferait boucler l'affichage de l'organigramme.
  if (analyse.data.compteParentId === id) {
    return echec("Un compte ne peut pas être sa propre maison-mère.", {
      compteParentId: ["Choisissez une autre entreprise."],
    });
  }

  const actuel = await db.compte.findUnique({ where: { id }, select: { id: true } });
  if (!actuel) return echec("Ce compte n'existe plus.");

  const compte = await db.compte.update({ where: { id }, data: analyse.data });
  return reussite(compte);
}

export async function supprimerCompte(
  id: string,
  _contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const actuel = await db.compte.findUnique({ where: { id }, select: { id: true } });
  if (!actuel) return echec("Ce compte n'existe plus.");

  // Le schéma est configuré en `onDelete: SetNull` : les contacts rattachés
  // ne sont PAS supprimés, ils sont simplement détachés. C'est volontaire —
  // perdre des contacts en supprimant une entreprise serait brutal.
  await db.compte.delete({ where: { id } });
  return reussite({ id });
}
