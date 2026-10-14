"use server";

/**
 * =============================================================================
 *  Actions serveur — Contacts
 * =============================================================================
 *  Transport uniquement : les règles (unicité de l'email, date d'opposition
 *  RGPD, garde-fous d'organigramme) vivent dans `src/lib/services/contacts.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceContacts from "@/lib/services/contacts";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

/**
 * Une case à cocher non cochée n'est tout simplement pas envoyée par le
 * navigateur. Sans cette conversion, décocher « opposition RGPD » n'aurait
 * jamais aucun effet : le champ serait absent, donc ignoré. C'est une
 * particularité du formulaire HTML, pas une règle métier : elle reste ici.
 */
function lireFormulaireContact(donnees: FormData): Record<string, unknown> {
  const objet = lireFormulaire(donnees);
  objet.optOut = donnees.get("optOut") === "on" ? "true" : "false";
  return objet;
}

export async function creerContact(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceContacts.creerContact(lireFormulaireContact(donnees), await contexteCourant()),
    "Le contact n'a pas pu être enregistré. Réessayez.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  const contact = resultat.donnees;
  revalidatePath("/contacts");
  revalidatePath("/");
  if (contact.compteId) revalidatePath(`/comptes/${contact.compteId}`);
  return { succes: true, id: contact.id };
}

export async function modifierContact(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceContacts.modifierContact(
        id,
        lireFormulaireContact(donnees),
        await contexteCourant(),
      ),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  const { contact, compteIdPrecedent } = resultat.donnees;
  revalidatePath("/contacts");
  revalidatePath(`/contacts/${id}`);
  revalidatePath("/");
  if (compteIdPrecedent) revalidatePath(`/comptes/${compteIdPrecedent}`);
  if (contact.compteId) revalidatePath(`/comptes/${contact.compteId}`);
  return { succes: true, id };
}

/** Menu rapide de statut sur la fiche contact. */
export async function changerStatutContact(
  id: string,
  statut: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceContacts.changerStatutContact(id, { statut }, await contexteCourant()),
    "Le statut n'a pas pu être modifié.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/contacts");
  revalidatePath(`/contacts/${id}`);
  revalidatePath("/");
  return { succes: true, id };
}

export async function archiverContact(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceContacts.archiverContact(id, await contexteCourant()),
    "Le contact n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichirContact(id, resultat.donnees.compteId);
  return { succes: true, id };
}

export async function restaurerContact(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceContacts.restaurerContact(id, await contexteCourant()),
    "Le contact n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichirContact(id, resultat.donnees.compteId);
  return { succes: true, id };
}

/** Un contact archivé ou restauré apparaît ou disparaît aussi des listes. */
function rafraichirContact(id: string, compteId: string | null) {
  revalidatePath("/contacts");
  revalidatePath(`/contacts/${id}`);
  revalidatePath("/listes");
  revalidatePath("/");
  if (compteId) revalidatePath(`/comptes/${compteId}`);
}
