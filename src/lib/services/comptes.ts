/**
 * =============================================================================
 *  Service — Comptes (entreprises)
 * =============================================================================
 *  Un compte ne se supprime jamais : il s'archive (voir `archivage.ts`).
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaCompte } from "@/lib/validations";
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
  verifierReferencesActives,
} from "@/lib/services/archivage";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import type { Compte } from "@/generated/prisma/client";

export async function creerCompte(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaCompte.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "COMPTE");
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives({
    compteParentId: analyse.data.compteParentId,
  });
  if (refus) return refus;

  const compte = await db.$transaction(async (transaction) => {
    // Toute création a un propriétaire : à défaut de choix explicite, c'est la
    // personne qui saisit. Une fiche orpheline n'apparaît dans aucun portefeuille.
    const cree = await transaction.compte.create({
      data: {
        ...analyse.data,
        proprietaireId: analyse.data.proprietaireId ?? contexte.utilisateurId,
      },
    });
    await journaliserCreation(transaction, "COMPTE", cree.id, contexte);
    return cree;
  });
  return reussite(compte);
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierCompte(
  id: string,
  entree: unknown,
  contexte: Contexte,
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

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.compte.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce compte n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce compte est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", actuel);
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives(
    { compteParentId: analyse.data.compteParentId },
    { compteParentId: actuel.compteParentId },
  );
  if (refus) return refus;

  const compte = await db.$transaction(async (transaction) => {
    const modifie = await transaction.compte.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "COMPTE", id, actuel, modifie, contexte);
    return modifie;
  });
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
    "COMPTE",
    {
      lire: () => db.compte.findUnique({ where: { id } }),
      ecrire: (client, data) => client.compte.update({ where: { id }, data }),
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
    "COMPTE",
    {
      lire: () => db.compte.findUnique({ where: { id } }),
      ecrire: (client, data) => client.compte.update({ where: { id }, data }),
    },
    contexte,
    "Ce compte n'existe plus.",
  );
}
