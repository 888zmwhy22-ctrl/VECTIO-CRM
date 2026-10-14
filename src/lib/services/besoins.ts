/**
 * =============================================================================
 *  Service — Besoins clients
 * =============================================================================
 *  Un besoin ne se supprime jamais : il s'archive (voir `archivage.ts`). Un
 *  besoin perdu, lui, n'a pas à être archivé : le statut « Perdu » le garde
 *  dans les analyses d'échec, ce qui est précisément son intérêt.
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
import {
  changerArchivage,
  echecFicheArchivee,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import type { Besoin } from "@/generated/prisma/client";

export async function creerBesoin(
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = await verifierReferencesActives({
    compteId: analyse.data.compteId,
    contactId: analyse.data.contactId,
  });
  if (refus) return refus;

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

  const actuel = await db.besoin.findUnique({
    where: { id },
    select: { archiveLe: true, compteId: true, contactId: true },
  });
  if (!actuel) return echec("Ce besoin n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce besoin est archivé");

  const refus = await verifierReferencesActives(
    { compteId: analyse.data.compteId, contactId: analyse.data.contactId },
    { compteId: actuel.compteId, contactId: actuel.contactId },
  );
  if (refus) return refus;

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

  const actuel = await db.besoin.findUnique({ where: { id }, select: { archiveLe: true } });
  if (!actuel) return echec("Ce besoin n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce besoin est archivé");

  const besoin = await db.besoin.update({
    where: { id },
    data: { statut: analyse.data.statut },
  });
  return reussite(besoin);
}

/** Archive un besoin. Ses échanges et ses tâches restent tels quels. */
export async function archiverBesoin(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  return changerArchivage(
    "archiver",
    {
      lire: () => db.besoin.findUnique({ where: { id } }),
      ecrire: (data) => db.besoin.update({ where: { id }, data }),
    },
    contexte,
    "Ce besoin n'existe plus.",
  );
}

export async function restaurerBesoin(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  return changerArchivage(
    "restaurer",
    {
      lire: () => db.besoin.findUnique({ where: { id } }),
      ecrire: (data) => db.besoin.update({ where: { id }, data }),
    },
    contexte,
    "Ce besoin n'existe plus.",
  );
}
