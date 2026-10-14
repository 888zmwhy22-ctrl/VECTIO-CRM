"use server";

/**
 * =============================================================================
 *  Actions serveur — Listes de prospection
 * =============================================================================
 *  Transport uniquement : les règles — dont le garde-fou RGPD qui interdit
 *  d'ajouter un contact opposé au démarchage — vivent dans
 *  `src/lib/services/listes.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceListes from "@/lib/services/listes";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function creerListe(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceListes.creerListe(lireFormulaire(donnees), await contexteCourant()),
    "La liste n'a pas pu être créée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/listes");
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierListe(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceListes.modifierListe(id, lireFormulaire(donnees), await contexteCourant()),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/listes");
  revalidatePath(`/listes/${id}`);
  return { succes: true, id };
}

export async function supprimerListe(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceListes.supprimerListe(id, await contexteCourant()),
    "La liste n'a pas pu être supprimée.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/listes");
  revalidatePath("/contacts");
  return { succes: true };
}

/** Case à cocher « membre de cette liste » de la fiche contact. */
export async function basculerContactDansListe(
  contactId: string,
  listeId: string,
  present: boolean,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceListes.basculerContactDansListe(
        { contactId, listeId, present },
        await contexteCourant(),
      ),
    "L'opération a échoué.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/listes");
  revalidatePath(`/listes/${listeId}`);
  revalidatePath(`/contacts/${contactId}`);
  return { succes: true };
}
