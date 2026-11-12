"use server";

/**
 * =============================================================================
 *  Actions serveur — Besoins clients
 * =============================================================================
 *  Transport uniquement : les règles vivent dans `src/lib/services/besoins.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceBesoins from "@/lib/services/besoins";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

/** Rafraîchit tous les écrans qu'un besoin alimente. */
function rafraichir(besoinId: string | null, compteId?: string | null) {
  revalidatePath("/besoins");
  revalidatePath("/");
  if (besoinId) revalidatePath(`/besoins/${besoinId}`);
  if (compteId) revalidatePath(`/comptes/${compteId}`);
}

export async function creerBesoin(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceBesoins.creerBesoin(lireFormulaire(donnees), await contexteCourant()),
    "Le besoin n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(resultat.donnees.id, resultat.donnees.compteId);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierBesoin(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceBesoins.modifierBesoin(id, lireFormulaire(donnees), await contexteCourant()),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(id, resultat.donnees.compteId);
  return { succes: true, id };
}

/**
 * Perdre, abandonner (avec un motif) ou rouvrir un besoin — les seuls
 * statuts qu'on décide depuis le lot 10a.
 */
export async function changerStatutBesoin(
  id: string,
  statut: string,
  motif?: { motifCloture?: string; commentaireCloture?: string },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceBesoins.changerStatutBesoin(id, { statut, ...motif }, await contexteCourant()),
    "Le statut n'a pas pu être modifié.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id, resultat.donnees.compteId);
  return { succes: true, id };
}

export async function archiverBesoin(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceBesoins.archiverBesoin(id, await contexteCourant()),
    "Le besoin n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id, resultat.donnees.compteId);
  return { succes: true, id };
}

export async function restaurerBesoin(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceBesoins.restaurerBesoin(id, await contexteCourant()),
    "Le besoin n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id, resultat.donnees.compteId);
  return { succes: true, id };
}
