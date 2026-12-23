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
import * as serviceCascade from "@/lib/services/objectifs-cascade";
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

/** « Reconduire le mois précédent » (audit « moins de clics », ligne 11). */
export async function reconduireMoisPrecedent(debutPeriode: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceObjectifs.reconduireObjectifsMoisPrecedent({ debutPeriode }, await contexteCourant()),
    "Les objectifs n'ont pas pu être reconduits.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/pilotage/objectifs");
  const { reconduits, dejaFixes } = resultat.donnees;
  const s = (n: number) => (n > 1 ? "s" : "");
  return {
    succes: true,
    id: "",
    message:
      reconduits === 0 && dejaFixes === 0
        ? "Rien à reconduire : le mois précédent n'a aucun objectif que vous puissiez fixer."
        : [
            `${reconduits} objectif${s(reconduits)} reconduit${s(reconduits)}`,
            dejaFixes > 0 ? `${dejaFixes} déjà fixé${s(dejaFixes)}, laissé${s(dejaFixes)} tel${s(dejaFixes)} quel${s(dejaFixes)}` : null,
          ]
            .filter(Boolean)
            .join(", ") + ".",
  };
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

// -----------------------------------------------------------------------------
//  Objectifs en cascade (09/12/2026)
// -----------------------------------------------------------------------------

/** La part perso que l'on garde pour soi, sur une colonne de l'entonnoir. */
export async function fixerPartPerso(entree: {
  periodicite: string;
  debutPeriode: string;
  indicateur: string;
  cible: string;
  jusquALaFinDeLAnnee?: boolean;
  utilisateurId?: string;
}): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceObjectifs.fixerPartPerso(entree, await contexteCourant()),
    "La part perso n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/pilotage/objectifs");
  return { succes: true, id: resultat.donnees?.id ?? "" };
}

/** L'objectif d'une société (Founders). */
export async function fixerObjectifSociete(entree: {
  societe: string;
  debutPeriode: string;
  indicateur: string;
  cible: string;
  periodicite?: string;
  jusquALaFinDeLAnnee?: boolean;
}): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCascade.fixerObjectifSociete(entree, await contexteCourant()),
    "L'objectif de la société n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/pilotage/objectifs");
  return { succes: true, id: "" };
}

/**
 * Un taux de l'entonnoir d'une société (Founders), en pourcentage, avec la
 * période affichée : la valeur aval tapée de cette période se re-déduit.
 */
export async function fixerTauxEntonnoir(entree: {
  societe: string;
  transition: string;
  pourcentage: string;
  periodicite?: string;
  debutPeriode?: string;
}): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCascade.fixerTauxEntonnoir(entree, await contexteCourant()),
    "Le taux n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/pilotage/objectifs");
  return { succes: true, id: "" };
}
