"use server";

/**
 * =============================================================================
 *  Actions serveur — Les accès partagés aux comptes (lot 9d, règle 32)
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir. Le
 *  droit d'accorder, la société du compte et le « on n'accorde pas plus qu'on
 *  n'a » sont dans le service : une action serveur est une simple requête
 *  POST, atteignable sans passer par l'écran (règle 15).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import {
  accorderAcces,
  demanderAcces,
  refuserDemandeAcces,
  revoquerAcces,
} from "@/lib/services/acces-comptes";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

/**
 * Un accès change ce qu'une personne voit partout — comptes, contacts,
 * besoins, missions, et le compteur de la navigation : on rafraîchit tout.
 */
function rafraichir() {
  revalidatePath("/", "layout");
}

export async function demander(donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => demanderAcces(lireFormulaire(donnees), await contexteCourant()),
    "La demande n'a pas pu être envoyée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id };
}

export async function accorder(donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => accorderAcces(lireFormulaire(donnees), await contexteCourant()),
    "L'accès n'a pas pu être accordé.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id };
}

export async function refuser(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => refuserDemandeAcces(id, lireFormulaire(donnees), await contexteCourant()),
    "La demande n'a pas pu être refusée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id };
}

export async function revoquer(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => revoquerAcces(id, await contexteCourant()),
    "L'accès n'a pas pu être révoqué.",
  );
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id };
}
