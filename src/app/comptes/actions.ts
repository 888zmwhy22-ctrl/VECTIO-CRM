"use server";

/**
 * =============================================================================
 *  Actions serveur — Comptes
 * =============================================================================
 *  La directive `"use server"` en tête de fichier transforme chaque fonction
 *  exportée en point d'entrée appelable depuis le navigateur. Next.js s'occupe
 *  de la sérialisation et du transport : pas d'API REST à écrire, pas de route
 *  à déclarer, pas de `fetch` côté client.
 *
 *  Ces actions ne contiennent AUCUNE règle métier : elles transmettent la
 *  saisie au service (`src/lib/services/comptes.ts`), qui valide et écrit, puis
 *  rafraîchissent les écrans concernés. Une règle ajoutée ici échapperait à
 *  l'API et au serveur MCP — elle a sa place dans le service.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceComptes from "@/lib/services/comptes";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function creerCompte(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.creerCompte(lireFormulaire(donnees), await contexteCourant()),
    "Le compte n'a pas pu être enregistré. Réessayez.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  // Invalide le cache des écrans concernés pour qu'ils affichent la
  // nouveauté sans que l'utilisateur ait à rafraîchir la page.
  revalidatePath("/comptes");
  revalidatePath("/");
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierCompte(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceComptes.modifierCompte(id, lireFormulaire(donnees), await contexteCourant()),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/comptes");
  revalidatePath(`/comptes/${id}`);
  revalidatePath("/");
  return { succes: true, id };
}

export async function archiverCompte(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.archiverCompte(id, await contexteCourant()),
    "Le compte n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichirCompte(id);
  return { succes: true, id };
}

export async function restaurerCompte(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceComptes.restaurerCompte(id, await contexteCourant()),
    "Le compte n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichirCompte(id);
  return { succes: true, id };
}

/** Un compte archivé ou restauré change les listes ET les menus déroulants. */
function rafraichirCompte(id: string) {
  revalidatePath("/comptes");
  revalidatePath(`/comptes/${id}`);
  revalidatePath("/contacts");
  revalidatePath("/besoins");
  revalidatePath("/");
}
