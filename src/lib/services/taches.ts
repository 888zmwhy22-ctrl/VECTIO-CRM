/**
 * =============================================================================
 *  Service — Tâches (ce qui reste à faire)
 * =============================================================================
 *  Une tâche ne se supprime jamais : elle s'archive (voir `archivage.ts`).
 *  Une tâche sans objet a son propre statut, « Annulée » ; l'archivage sert à
 *  retirer des vues une tâche saisie par erreur.
 *
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaBasculeTache, schemaTache } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  echecFicheArchivee,
  referencesDUnSuivi,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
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
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  const analyse = schemaTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "TACHE");
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives(referencesDUnSuivi(analyse.data));
  if (refus) return refus;

  // Une relance programmée vers un candidat opposé au démarchage serait la
  // première chose qu'un contrôle CNIL relèverait : on la refuse ici, pour
  // que ni l'interface, ni l'API, ni l'assistant IA ne puissent la créer.
  if (analyse.data.candidatId) {
    const candidat = await db.candidat.findUnique({
      where: { id: analyse.data.candidatId },
      select: { optOut: true },
    });
    if (candidat?.optOut) {
      return echec("Ce candidat s'est opposé au démarchage : aucune relance ne peut être programmée.");
    }
  }

  const tache = await db.$transaction(async (transaction) => {
    const creee = await transaction.tache.create({
      data: {
        ...analyse.data,
        // Une relance programmée sans destinataire revient à celui qui la
        // programme : une tâche assignée à personne ne serait faite par personne.
        assigneAId: analyse.data.assigneAId ?? contexte.utilisateurId,
        termineeLe: calculerDateTerminee(analyse.data.statut, null, null),
      },
    });
    await journaliserCreation(transaction, "TACHE", creee.id, contexte);
    return creee;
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
  contexte: Contexte,
): Promise<ResultatService<{ tache: Tache; rattachementsPrecedents: Rattachements }>> {
  const analyse = schemaTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuelle = await db.tache.findUnique({ where: { id } });
  if (!actuelle) return echecIntrouvable("Cette tâche n'existe plus.");
  if (actuelle.archiveLe) return echecFicheArchivee("Cette tâche est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "TACHE", actuelle);
  if (refusDroit) return refusDroit;

  const { contactId, compteId, besoinId, candidatId } = actuelle;
  const refus = await verifierReferencesActives(referencesDUnSuivi(analyse.data), {
    contactId,
    compteId,
    besoinId,
    candidatId,
  });
  if (refus) return refus;

  const tache = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.tache.update({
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
    await journaliserModification(transaction, "TACHE", id, actuelle, modifiee, contexte);
    return modifiee;
  });

  return reussite({
    tache,
    rattachementsPrecedents: { contactId, compteId, besoinId, candidatId },
  });
}

/** Coche ou décoche une tâche depuis une liste, sans ouvrir de formulaire. */
export async function basculerTache(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  const analyse = schemaBasculeTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuelle = await db.tache.findUnique({ where: { id } });
  if (!actuelle) return echecIntrouvable("Cette tâche n'existe plus.");
  if (actuelle.archiveLe) return echecFicheArchivee("Cette tâche est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "TACHE", actuelle);
  if (refusDroit) return refusDroit;

  const statut = analyse.data.faite ? "FAITE" : "A_FAIRE";
  const tache = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.tache.update({
      where: { id },
      data: {
        statut,
        termineeLe: calculerDateTerminee(statut, actuelle.statut, actuelle.termineeLe),
      },
    });
    await journaliserModification(transaction, "TACHE", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(tache);
}

export async function archiverTache(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  return changerArchivage(
    "archiver",
    "TACHE",
    {
      lire: () => db.tache.findUnique({ where: { id } }),
      ecrire: (client, data) => client.tache.update({ where: { id }, data }),
    },
    contexte,
    "Cette tâche n'existe plus.",
  );
}

export async function restaurerTache(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  return changerArchivage(
    "restaurer",
    "TACHE",
    {
      lire: () => db.tache.findUnique({ where: { id } }),
      ecrire: (client, data) => client.tache.update({ where: { id }, data }),
    },
    contexte,
    "Cette tâche n'existe plus.",
  );
}
