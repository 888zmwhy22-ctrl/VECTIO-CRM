/**
 * =============================================================================
 *  Service — Tâches (ce qui reste à faire)
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaBasculeTache, schemaTache } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import type { Rattachements } from "@/lib/services/activites";
import type { Tache } from "@/generated/prisma/client";

/**
 * La date de réalisation suit le statut : elle se pose quand la tâche passe à
 * « faite » et s'efface si on la rouvre. Une tâche DÉJÀ faite garde sa date
 * d'origine quand on la réenregistre : corriger une faute dans son titre ne
 * doit pas faire croire qu'elle a été terminée aujourd'hui.
 */
export function calculerDateTerminee(
  statutDemande: string,
  statutActuel: string | null,
  dateActuelle: Date | null,
): Date | null {
  if (statutDemande !== "FAITE") return null;
  if (statutActuel === "FAITE" && dateActuelle) return dateActuelle;
  return new Date();
}

export async function creerTache(
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Tache>> {
  const analyse = schemaTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const tache = await db.tache.create({
    data: {
      ...analyse.data,
      termineeLe: calculerDateTerminee(analyse.data.statut, null, null),
    },
  });
  return reussite(tache);
}

/**
 * Remplace la fiche complète. Renvoie aussi les rattachements AVANT
 * modification : une tâche déplacée d'un contact à un autre doit disparaître
 * de l'ancienne fiche autant qu'apparaître sur la nouvelle.
 */
export async function modifierTache(
  id: string,
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<{ tache: Tache; rattachementsPrecedents: Rattachements }>> {
  const analyse = schemaTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuelle = await db.tache.findUnique({
    where: { id },
    select: {
      statut: true,
      termineeLe: true,
      contactId: true,
      compteId: true,
      besoinId: true,
    },
  });
  if (!actuelle) return echec("Cette tâche n'existe plus.");

  const tache = await db.tache.update({
    where: { id },
    data: {
      ...analyse.data,
      termineeLe: calculerDateTerminee(
        analyse.data.statut,
        actuelle.statut,
        actuelle.termineeLe,
      ),
    },
  });

  const { contactId, compteId, besoinId } = actuelle;
  return reussite({ tache, rattachementsPrecedents: { contactId, compteId, besoinId } });
}

/** Coche ou décoche une tâche depuis une liste, sans ouvrir de formulaire. */
export async function basculerTache(
  id: string,
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Tache>> {
  const analyse = schemaBasculeTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuelle = await db.tache.findUnique({
    where: { id },
    select: { statut: true, termineeLe: true },
  });
  if (!actuelle) return echec("Cette tâche n'existe plus.");

  const statut = analyse.data.faite ? "FAITE" : "A_FAIRE";
  const tache = await db.tache.update({
    where: { id },
    data: {
      statut,
      termineeLe: calculerDateTerminee(statut, actuelle.statut, actuelle.termineeLe),
    },
  });
  return reussite(tache);
}

export async function supprimerTache(
  id: string,
  _contexte: Contexte,
): Promise<ResultatService<Rattachements>> {
  const actuelle = await db.tache.findUnique({
    where: { id },
    select: { contactId: true, compteId: true, besoinId: true },
  });
  if (!actuelle) return echec("Cette tâche n'existe plus.");

  await db.tache.delete({ where: { id } });
  return reussite(actuelle);
}
