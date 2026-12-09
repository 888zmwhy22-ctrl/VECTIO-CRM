"use server";

/**
 * =============================================================================
 *  Actions serveur — Mon profil
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir.
 *
 *  AUCUN IDENTIFIANT N'EST LU DU FORMULAIRE, et c'est le point important : la
 *  fiche réglée est celle du contexte, toujours. Une action serveur est une
 *  simple requête POST — un `utilisateurId` dans ce formulaire serait un
 *  moyen de régler l'écran de quelqu'un d'autre.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import {
  enregistrerMesPreferences,
  enregistrerMonTelephone,
  leverProtectionCreateur,
  remettreProtectionCreateur,
} from "@/lib/services/utilisateurs";
import { fermerNouveautes } from "@/lib/services/nouveautes";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function enregistrerPreferences(
  _precedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerMesPreferences(lireFormulaire(donnees), await contexteCourant()),
    "Vos préférences n'ont pas pu être enregistrées.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  // `"layout"` et non cette seule page : les animations se coupent dans le
  // gabarit racine, et la page d'accueil préférée change là où « / » renvoie.
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.id };
}

/**
 * Ferme la bannière « Nouveautés » de cette version, pour soi (lot 3b). Aucun
 * `revalidatePath` : la bannière se retire d'elle-même à l'écran, et
 * rafraîchir ferait perdre une saisie en cours sur la page au-dessous.
 */
export async function fermerMesNouveautes(version: string): Promise<void> {
  await appelerService(
    async () => fermerNouveautes(version, await contexteCourant()),
    "La bannière n'a pas pu être fermée.",
  );
}

/** Son téléphone professionnel (lot « Documents de mission »). Journalisé. */
export async function enregistrerTelephone(
  _precedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerMonTelephone(lireFormulaire(donnees), await contexteCourant()),
    "Votre téléphone n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/mon-profil");
  return { succes: true };
}

/** Le créateur lève sa propre protection (09/12/2026). Journalisé. */
export async function leverMaProtection(
  _precedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => leverProtectionCreateur(lireFormulaire(donnees), await contexteCourant()),
    "La protection n'a pas pu être levée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/", "layout");
  return { succes: true };
}

/** Il la remet (09/12/2026). Journalisé. */
export async function remettreMaProtection(
  _precedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => remettreProtectionCreateur(lireFormulaire(donnees), await contexteCourant()),
    "La protection n'a pas pu être remise.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/", "layout");
  return { succes: true };
}
