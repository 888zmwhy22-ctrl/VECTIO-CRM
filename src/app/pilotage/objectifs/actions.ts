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
  periodicite: string;
  debutPeriode: string;
  indicateur: string;
  prospectsSeulement: boolean;
  cible: string;
  jusquALaFinDeLAnnee?: boolean;
}): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceObjectifs.fixerObjectif(entree, await contexteCourant()),
    "L'objectif n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/pilotage/objectifs");
  return { succes: true, id: resultat.donnees?.id ?? "", message: resultat.donnees?.avertissement ?? undefined };
}

export async function reconduireAnneePrecedente(annee: number): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceObjectifs.reconduireObjectifsAnneePrecedente({ annee }, await contexteCourant()),
    "Les objectifs n'ont pas pu être reconduits.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/pilotage/objectifs");
  const { reconduits, dejaFixes, sansEchelle } = resultat.donnees;
  const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  return {
    succes: true,
    id: "",
    message:
      reconduits === 0 && dejaFixes === 0 && sansEchelle === 0
        ? `Rien à reconduire : ${annee - 1} n'a aucun objectif que vous puissiez fixer.`
        : [
            `${pluriel(reconduits, "objectif")} reconduit${reconduits > 1 ? "s" : ""}`,
            dejaFixes > 0 ? `${pluriel(dejaFixes, "objectif")} déjà fixé${dejaFixes > 1 ? "s" : ""} laissé${dejaFixes > 1 ? "s" : ""} tel${dejaFixes > 1 ? "s" : ""} quel${dejaFixes > 1 ? "s" : ""}` : null,
            sansEchelle > 0 ? `${pluriel(sansEchelle, "objectif")} repris du lot 10a pour une seule période, à fixer à la main` : null,
          ]
            .filter(Boolean)
            .join(", ") + ".",
  };
}
