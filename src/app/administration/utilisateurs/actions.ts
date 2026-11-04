"use server";

/**
 * =============================================================================
 *  Actions serveur — Administration des utilisateurs
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir l'écran.
 *  Le contrôle du droit (ADMIN seulement) est dans le service, pas ici — une
 *  action serveur est une simple requête POST, atteignable sans passer par
 *  l'écran (règle 15).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { inviterUtilisateur, modifierUtilisateur } from "@/lib/services/utilisateurs";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

/**
 * Invite une personne : c'est le seul chemin d'entrée dans le CRM (lot 8).
 *
 * Pas de `revalidatePath("/", "layout")` ici : une invitation ne change les
 * droits de personne d'autre, et surtout pas ceux de qui l'envoie.
 */
export async function inviter(donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => inviterUtilisateur(lireFormulaire(donnees), await contexteCourant()),
    "Cette invitation n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/administration/utilisateurs");
  return { succes: true, id: resultat.donnees.id };
}

export async function enregistrerUtilisateur(
  id: string,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      modifierUtilisateur(
        id,
        {
          ...lireFormulaire(donnees),
          // Une case à cocher absente du FormData signifie « décochée » :
          // sans cette traduction, désactiver quelqu'un serait impossible.
          actif: donnees.get("actif") === "on",
        },
        await contexteCourant(),
      ),
    "Cet utilisateur n'a pas pu être modifié.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/administration/utilisateurs");
  // La navigation affiche le rôle de la personne connectée : si elle vient de
  // changer le sien, tout l'écran doit suivre.
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.id };
}
