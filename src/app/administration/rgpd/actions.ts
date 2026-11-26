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
import * as serviceRgpdContacts from "@/lib/services/rgpd-contacts";
import { echec } from "@/lib/services/contexte";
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

// -----------------------------------------------------------------------------
//  Lot I6 — Conservation des CONTACTS
// -----------------------------------------------------------------------------
//  Même principe : transport seulement. Qui décide (GERER_RGPD), ce qui est
//  effacé, ce qui reste et l'opposition qui survit vivent dans
//  `src/lib/services/rgpd-contacts.ts`.

function rafraichirContacts(ids: string[] = []) {
  revalidatePath("/administration/rgpd");
  revalidatePath("/contacts");
  revalidatePath("/prospection");
  for (const id of ids) revalidatePath(`/contacts/${id}`);
}

export type ResultatSelectionContacts =
  | ({ succes: true } & serviceRgpdContacts.BilanSelection)
  | { succes: false; message: string };

/** La durée de conservation des contacts, en mois. */
export async function modifierDureeConservationContacts(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceRgpdContacts.modifierDureeConservationContacts(lireFormulaire(donnees), await contexteCourant()),
    "La durée n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirContacts();
  return { succes: true, message: "Durée enregistrée : les échéances sont recalculées." };
}

/** Prolonge un contact, ou une sélection, avec un même motif. */
export async function prolongerContacts(
  ids: string[],
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceRgpdContacts.prolongerSelectionContacts(
        { ...lireFormulaire(donnees), ids },
        await contexteCourant(),
      ),
    "La prolongation n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  const { traites, refus } = resultat.donnees;
  // Un seul contact : son refus est celui du formulaire, champ compris.
  if (traites === 0 && refus.length === 1) {
    return echecFormulaire(echec(refus[0].motif), donnees);
  }
  rafraichirContacts(ids);
  return {
    succes: true,
    message:
      refus.length === 0
        ? `${traites} contact(s) prolongé(s).`
        : `${traites} contact(s) prolongé(s) ; ${refus.length} refus : ${refus.map((r) => r.motif).join(" ")}`,
  };
}

/** Anonymise une sélection — ou un seul contact, depuis sa fiche. */
export async function anonymiserContacts(
  ids: string[],
  opposition: boolean,
): Promise<ResultatSelectionContacts> {
  const resultat = await appelerService(
    async () => serviceRgpdContacts.anonymiserSelectionContacts({ ids, opposition }, await contexteCourant()),
    "L'anonymisation n'a pas pu être menée. Rien n'a été effacé pour les contacts non traités.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };

  rafraichirContacts(ids);
  return { succes: true, ...resultat.donnees };
}
