"use server";

/**
 * =============================================================================
 *  Actions serveur — Remontée Outlook
 * =============================================================================
 *  Transport pur : lire le formulaire, appeler le service, rafraîchir.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import {
  consignerRendezVous,
  remonterEchanges,
  type BilanRemontee,
} from "@/lib/services/outlook";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export type ResultatRemontee =
  | ({ succes: true } & BilanRemontee)
  | { succes: false; message: string };

export async function remonterMesEchanges(jours: number): Promise<ResultatRemontee> {
  const resultat = await appelerService(
    async () => remonterEchanges({ jours }, await contexteCourant("INTERFACE")),
    "La remontée de vos échanges n'a pas abouti.",
  );

  if (!resultat.succes) return { succes: false, message: resultat.message };

  // Les échanges consignés apparaissent sur les fiches concernées.
  revalidatePath("/contacts");
  revalidatePath("/comptes");
  revalidatePath("/taches");
  revalidatePath("/");

  return { succes: true, ...resultat.donnees };
}

export async function consignerUnRendezVous(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      consignerRendezVous(
        lireFormulaire(donnees) as Parameters<typeof consignerRendezVous>[0],
        await contexteCourant("INTERFACE"),
      ),
    "Ce rendez-vous n'a pas pu être consigné.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/contacts");
  revalidatePath("/taches");
  revalidatePath("/");

  return { succes: true, id: resultat.donnees.id };
}
