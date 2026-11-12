"use server";

/**
 * =============================================================================
 *  Actions serveur — Objectifs (lot 10a)
 * =============================================================================
 *  Transport uniquement : qui fixe quoi, la forme d'un objectif et
 *  l'historique vivent dans `src/lib/services/objectifs.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceObjectifs from "@/lib/services/objectifs";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function fixerObjectif(entree: {
  utilisateurId: string;
  niveau: string;
  periodicite: string;
  debutPeriode: string;
  indicateur: string;
  prospectsSeulement: boolean;
  cible: string;
}): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceObjectifs.fixerObjectif(entree, await contexteCourant()),
    "L'objectif n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/pilotage/objectifs");
  return { succes: true, id: resultat.donnees?.id ?? "" };
}

export async function copierPeriodePrecedente(
  periodicite: string,
  debutPeriode: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceObjectifs.copierObjectifsPeriodePrecedente({ periodicite, debutPeriode }, await contexteCourant()),
    "Les objectifs n'ont pas pu être copiés.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/pilotage/objectifs");
  const { copies, dejaFixes } = resultat.donnees;
  return {
    succes: true,
    id: "",
    message:
      copies === 0 && dejaFixes === 0
        ? "Rien à copier : la période précédente n'a aucun objectif que vous puissiez fixer."
        : `${copies} objectif${copies > 1 ? "s" : ""} copié${copies > 1 ? "s" : ""}${dejaFixes > 0 ? `, ${dejaFixes} déjà fixé${dejaFixes > 1 ? "s" : ""} laissé${dejaFixes > 1 ? "s" : ""} tel${dejaFixes > 1 ? "s" : ""} quel${dejaFixes > 1 ? "s" : ""}` : ""}.`,
  };
}
