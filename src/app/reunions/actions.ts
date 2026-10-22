"use server";

/**
 * =============================================================================
 *  Actions serveur — Comptes-rendus de réunion
 * =============================================================================
 *  Transport pur : lire le formulaire, appeler le service, rafraîchir.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import {
  analyserReunion,
  deciderProposition,
  deciderSelection,
  type BilanDecisions,
} from "@/lib/services/reunions";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

function rafraichir(): void {
  revalidatePath("/reunions");
  revalidatePath("/contacts");
  revalidatePath("/comptes");
  revalidatePath("/besoins");
  revalidatePath("/taches");
  revalidatePath("/");
}

export async function lancerAnalyse(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => analyserReunion(lireFormulaire(donnees), await contexteCourant()),
    "L'analyse de cette réunion n'a pas abouti.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir();
  return { succes: true, id: resultat.donnees.reunionId };
}

/**
 * Accepte ou rejette une proposition.
 *
 * Tout ce qui n'est ni `decision`, ni `propositionId`, ni `motifRejet` est une
 * CORRECTION de l'écran : le service compare au proposé d'origine pour savoir
 * si la proposition a été acceptée telle quelle ou modifiée.
 */
export async function trancherProposition(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const { propositionId, decision, motifRejet, ...corrections } = lireFormulaire(donnees);

  const resultat = await appelerService(
    async () =>
      deciderProposition(
        String(propositionId ?? ""),
        { decision, motifRejet, donnees: corrections },
        await contexteCourant(),
      ),
    "Cette proposition n'a pas pu être tranchée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir();
  return { succes: true, id: resultat.donnees.objetCreeId ?? undefined };
}

export type ResultatSelection =
  | ({ succes: true } & BilanDecisions)
  | { succes: false; message: string };

export async function trancherSelection(
  ids: string[],
  decision: "ACCEPTER" | "REJETER",
): Promise<ResultatSelection> {
  const resultat = await appelerService(
    async () => deciderSelection({ ids, decision }, await contexteCourant()),
    "Les propositions n'ont pas pu être tranchées.",
  );

  if (!resultat.succes) return { succes: false, message: resultat.message };

  rafraichir();
  return { succes: true, ...resultat.donnees };
}
