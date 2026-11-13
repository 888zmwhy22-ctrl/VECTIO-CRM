"use server";

/**
 * =============================================================================
 *  Actions serveur — Conservation des candidats (RGPD)
 * =============================================================================
 *  Transport uniquement : qui peut anonymiser, ce qui est effacé et ce qui
 *  reste vivent dans `src/lib/services/rgpd-candidats.ts`. Aucune de ces
 *  actions n'est appelée autrement que par un clic : il n'existe aucun
 *  déclenchement automatique, et il n'en faut pas (décision du propriétaire).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceRgpd from "@/lib/services/rgpd-candidats";
import * as serviceInformation from "@/lib/services/information-rgpd";
import type { BilanAnonymisation } from "@/lib/services/rgpd-candidats";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

function rafraichir(id?: string) {
  revalidatePath("/administration/rgpd");
  revalidatePath("/candidats");
  revalidatePath("/tableau-de-bord");
  if (id) revalidatePath(`/candidats/${id}`);
}

export async function renouvelerConsentement(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceRgpd.renouvelerConsentement(id, lireFormulaire(donnees), await contexteCourant()),
    "Le consentement n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(id);
  return { succes: true, id };
}

export async function prolongerConservation(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceRgpd.prolongerConservation(id, lireFormulaire(donnees), await contexteCourant()),
    "La prolongation n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(id);
  return { succes: true, id };
}

export type ResultatAnonymisation =
  | ({ succes: true } & BilanAnonymisation)
  | { succes: false; message: string };

export async function anonymiserCandidats(ids: string[]): Promise<ResultatAnonymisation> {
  const resultat = await appelerService(
    async () => serviceRgpd.anonymiserSelection({ ids }, await contexteCourant()),
    "L'anonymisation n'a pas pu être menée. Rien n'a été effacé pour les candidats non traités.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };

  rafraichir();
  for (const id of ids) revalidatePath(`/candidats/${id}`);
  return { succes: true, ...resultat.donnees };
}

/**
 * Lot 10e : le modèle de l'email d'information des candidats sourcés.
 * Réservé à `GERER_RGPD` — le service le vérifie.
 */
export async function modifierModeleInformation(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceInformation.modifierModeleInformation(lireFormulaire(donnees), await contexteCourant()),
    "Le modèle n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/administration/rgpd");
  return { succes: true, message: "Modèle enregistré : les prochains emails partiront avec ce texte." };
}
