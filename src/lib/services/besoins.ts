/**
 * =============================================================================
 *  Service — Besoins clients
 * =============================================================================
 *  Un besoin ne se supprime jamais : il s'archive (voir `archivage.ts`). Un
 *  besoin perdu, lui, n'a pas à être archivé : le statut « Perdu » le garde
 *  dans les analyses d'échec, ce qui est précisément son intérêt.
 *
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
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
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroit } from "@/lib/services/droits";
import type { Besoin } from "@/generated/prisma/client";

export async function creerBesoin(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "BESOIN");
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives({
    compteId: analyse.data.compteId,
    contactId: analyse.data.contactId,
  });
  if (refus) return refus;

  const besoin = await db.$transaction(async (transaction) => {
    // Toute création a un propriétaire : à défaut de choix explicite, c'est la
    // personne qui saisit. Une fiche orpheline n'apparaît dans aucun portefeuille.
    const cree = await transaction.besoin.create({
      data: {
        ...analyse.data,
        proprietaireId: analyse.data.proprietaireId ?? contexte.utilisateurId,
        // Un besoin saisi « depuis » VECTIO CONSULTING lui appartient, sauf
        // choix contraire explicite.
        entite: analyse.data.entite ?? contexte.entite,
      },
    });
    await journaliserCreation(transaction, "BESOIN", cree.id, contexte);
    return cree;
  });
  return reussite(besoin);
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierBesoin(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.besoin.findUnique({ where: { id } });
  if (!actuel) return echec("Ce besoin n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce besoin est archivé");

  const refusDroit = exigerDroit(contexte, "modifier", "BESOIN", actuel);
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives(
    { compteId: analyse.data.compteId, contactId: analyse.data.contactId },
    { compteId: actuel.compteId, contactId: actuel.contactId },
  );
  if (refus) return refus;

  const besoin = await db.$transaction(async (transaction) => {
    const modifie = await transaction.besoin.update({
      where: { id },
      // Sans entité précisée, le besoin garde la sienne : un changement
      // d'entité porteuse doit toujours être explicite.
      data: { ...analyse.data, entite: analyse.data.entite ?? actuel.entite },
    });
    await journaliserModification(transaction, "BESOIN", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(besoin);
}

/**
 * Change uniquement le statut, depuis la fiche ou le pipeline.
 * C'est l'action la plus fréquente sur un besoin : elle mérite un chemin court.
 */
export async function changerStatutBesoin(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaStatutBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.besoin.findUnique({ where: { id } });
  if (!actuel) return echec("Ce besoin n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce besoin est archivé");

  const refusDroit = exigerDroit(contexte, "modifier", "BESOIN", actuel);
  if (refusDroit) return refusDroit;

  const besoin = await db.$transaction(async (transaction) => {
    const modifie = await transaction.besoin.update({
      where: { id },
      data: { statut: analyse.data.statut },
    });
    await journaliserModification(transaction, "BESOIN", id, actuel, modifie, contexte);
    return modifie;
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
    "BESOIN",
    {
      lire: () => db.besoin.findUnique({ where: { id } }),
      ecrire: (client, data) => client.besoin.update({ where: { id }, data }),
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
    "BESOIN",
    {
      lire: () => db.besoin.findUnique({ where: { id } }),
      ecrire: (client, data) => client.besoin.update({ where: { id }, data }),
    },
    contexte,
    "Ce besoin n'existe plus.",
  );
}
