/**
 * =============================================================================
 *  Service — Comptes (entreprises)
 * =============================================================================
 *  Un compte ne se supprime jamais : il s'archive (voir `archivage.ts`).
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
import {
  changerArchivage,
  echecFicheArchivee,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import type { Compte } from "@/generated/prisma/client";

export async function creerCompte(
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaCompte.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = await verifierReferencesActives({
    compteParentId: analyse.data.compteParentId,
  });
  if (refus) return refus;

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

  const actuel = await db.compte.findUnique({
    where: { id },
    select: { archiveLe: true, compteParentId: true },
  });
  if (!actuel) return echec("Ce compte n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce compte est archivé");

  const refus = await verifierReferencesActives(
    { compteParentId: analyse.data.compteParentId },
    { compteParentId: actuel.compteParentId },
  );
  if (refus) return refus;

  const compte = await db.compte.update({ where: { id }, data: analyse.data });
  return reussite(compte);
}

/**
 * Archive un compte. Ses contacts, besoins, échanges et tâches ne sont PAS
 * archivés avec lui : chacun garde sa vie propre (un contact peut changer
 * d'entreprise, un besoin perdu reste une donnée d'analyse).
 */
export async function archiverCompte(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  return changerArchivage(
    "archiver",
    {
      lire: () => db.compte.findUnique({ where: { id } }),
      ecrire: (data) => db.compte.update({ where: { id }, data }),
    },
    contexte,
    "Ce compte n'existe plus.",
  );
}

export async function restaurerCompte(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  return changerArchivage(
    "restaurer",
    {
      lire: () => db.compte.findUnique({ where: { id } }),
      ecrire: (data) => db.compte.update({ where: { id }, data }),
    },
    contexte,
    "Ce compte n'existe plus.",
  );
}
