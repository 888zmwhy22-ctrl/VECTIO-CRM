"use server";

/**
 * =============================================================================
 *  Actions serveur — Challenge (lot 10g)
 * =============================================================================
 *  Transport uniquement : les règles vivent dans `src/lib/services/challenges.ts`.
 *
 *  Le barème et les équipes n'arrivent PAS par `lireFormulaire` : un tableau
 *  d'objets ne se représente pas dans un `FormData` à plat. Ils sont donc
 *  reconstruits ici, à partir de champs nommés par indicateur
 *  (`ind_P_PLUS`, `pts_P_PLUS`…) et par équipe (`equipeNom_0`,
 *  `equipeMembres_0`…) — même principe que `compteIds` ailleurs dans le
 *  projet : `getAll` pour ce que `lireFormulaire` aplatirait.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { EQUIPES_MAX } from "@/lib/challenges";
import { INDICATEURS_CHALLENGE } from "@/lib/referentiels";
import * as serviceChallenges from "@/lib/services/challenges";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

function rafraichir(id?: string) {
  revalidatePath("/challenges");
  revalidatePath("/tableau-de-bord");
  revalidatePath("/");
  if (id) revalidatePath(`/challenges/${id}`);
}

/** Reconstruit `bareme` et `equipes` à partir des champs nommés du formulaire. */
function lireChallengeDuFormulaire(donnees: FormData): Record<string, unknown> {
  const base = lireFormulaire(donnees);

  const bareme = INDICATEURS_CHALLENGE.filter((i) => donnees.get(`ind_${i.valeur}`) === "on").map((i) => ({
    indicateur: i.valeur,
    points: donnees.get(`pts_${i.valeur}`) || "1",
    prospectsSeulement: donnees.get(`pros_${i.valeur}`) === "on",
  }));

  const equipes = Array.from({ length: EQUIPES_MAX }, (_, index) => index)
    .map((index) => ({
      nom: String(donnees.get(`equipeNom_${index}`) ?? "").trim(),
      utilisateurIds: donnees.getAll(`equipeMembres_${index}`),
    }))
    .filter((equipe) => equipe.nom !== "");

  return {
    ...base,
    bareme,
    equipes,
    utilisateurIds: donnees.getAll("utilisateurIds"),
  };
}

export async function creerChallengeAction(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceChallenges.creerChallenge(lireChallengeDuFormulaire(donnees), await contexteCourant()),
    "Le challenge n'a pas pu être créé.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(resultat.donnees.id);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierChallengeAction(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceChallenges.modifierChallenge(id, lireChallengeDuFormulaire(donnees), await contexteCourant()),
    "Le challenge n'a pas pu être modifié.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(id);
  return { succes: true, id };
}

export async function changerVisibiliteChallengeAction(id: string, visibilite: string): Promise<void> {
  await serviceChallenges.changerVisibiliteChallenge(id, { visibilite }, await contexteCourant());
  rafraichir(id);
}

export async function archiverChallengeAction(id: string): Promise<void> {
  await serviceChallenges.archiverChallenge(id, await contexteCourant());
  rafraichir(id);
}

/* Bonus / malus manuel (18/12/2026) : transport seulement — le service décide. */
export async function ajouterAjustementChallengeAction(
  challengeId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceChallenges.ajouterAjustementChallenge(
        challengeId,
        String(donnees.get("utilisateurId") ?? ""),
        donnees.get("points"),
        donnees.get("motif"),
        await contexteCourant(),
      ),
    "Le bonus ou le malus n'a pas pu être ajouté.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(challengeId);
  return { succes: true, id: resultat.donnees.id };
}

export async function retirerAjustementChallengeAction(challengeId: string, ajustementId: string): Promise<void> {
  await appelerService(
    async () => serviceChallenges.retirerAjustementChallenge(ajustementId, await contexteCourant()),
    "Le bonus ou le malus n'a pas pu être retiré.",
  );
  rafraichir(challengeId);
}
