/**
 * =============================================================================
 *  Service — Besoins clients
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaBesoin, schemaStatutBesoin } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import type { Besoin } from "@/generated/prisma/client";

export async function creerBesoin(
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const besoin = await db.besoin.create({ data: analyse.data });
  return reussite(besoin);
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierBesoin(
  id: string,
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.besoin.findUnique({ where: { id }, select: { id: true } });
  if (!actuel) return echec("Ce besoin n'existe plus.");

  const besoin = await db.besoin.update({ where: { id }, data: analyse.data });
  return reussite(besoin);
}

/**
 * Change uniquement le statut, depuis la fiche ou le pipeline.
 * C'est l'action la plus fréquente sur un besoin : elle mérite un chemin court.
 */
export async function changerStatutBesoin(
  id: string,
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaStatutBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.besoin.findUnique({ where: { id }, select: { id: true } });
  if (!actuel) return echec("Ce besoin n'existe plus.");

  const besoin = await db.besoin.update({
    where: { id },
    data: { statut: analyse.data.statut },
  });
  return reussite(besoin);
}

export async function supprimerBesoin(
  id: string,
  _contexte: Contexte,
): Promise<ResultatService<{ id: string; compteId: string }>> {
  const actuel = await db.besoin.findUnique({
    where: { id },
    select: { compteId: true },
  });
  if (!actuel) return echec("Ce besoin n'existe plus.");

  // Les activités et tâches du besoin sont en `onDelete: Cascade` : elles
  // disparaissent avec lui.
  await db.besoin.delete({ where: { id } });
  return reussite({ id, compteId: actuel.compteId });
}
