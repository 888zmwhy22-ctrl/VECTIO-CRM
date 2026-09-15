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
 *  ⚠️ Ces fonctions s'exécutent avec les droits du serveur. Quand
 *  l'authentification sera branchée, c'est ICI que se fera le contrôle
 *  « cet utilisateur a-t-il le droit de modifier ce compte ? » — jamais dans
 *  le composant, qui peut être contourné.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  schemaCompte,
  erreursParChamp,
  valeursSoumises,
  type ResultatAction,
} from "@/lib/validations";

/** Convertit un FormData en objet simple exploitable par Zod. */
function lireFormulaire(donnees: FormData): Record<string, unknown> {
  return Object.fromEntries(donnees.entries());
}

/**
 * Fabrique une réponse d'échec en y joignant systématiquement la saisie, pour
 * que le formulaire puisse la réafficher au lieu de se vider.
 */
function echec(
  message: string,
  donnees: FormData,
  erreurs?: Record<string, string[]>,
): ResultatAction {
  return { succes: false, message, erreurs, valeurs: valeursSoumises(donnees) };
}

export async function creerCompte(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaCompte.safeParse(lireFormulaire(donnees));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  try {
    const compte = await db.compte.create({ data: analyse.data });

    // Invalide le cache des écrans concernés pour qu'ils affichent la
    // nouveauté sans que l'utilisateur ait à rafraîchir la page.
    revalidatePath("/comptes");
    revalidatePath("/");

    return { succes: true, id: compte.id };
  } catch (erreur) {
    console.error("Échec de création du compte :", erreur);
    return echec("Le compte n'a pas pu être enregistré. Réessayez.", donnees);
  }
}

export async function modifierCompte(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaCompte.safeParse(lireFormulaire(donnees));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  // Garde-fou : un compte ne peut pas être sa propre maison-mère. Sans ce test,
  // on créerait un cycle qui ferait boucler l'affichage de l'organigramme.
  if (analyse.data.compteParentId === id) {
    return echec("Un compte ne peut pas être sa propre maison-mère.", donnees, {
      compteParentId: ["Choisissez une autre entreprise."],
    });
  }

  try {
    await db.compte.update({ where: { id }, data: analyse.data });

    revalidatePath("/comptes");
    revalidatePath(`/comptes/${id}`);
    revalidatePath("/");

    return { succes: true, id };
  } catch (erreur) {
    console.error("Échec de modification du compte :", erreur);
    return echec("Les modifications n'ont pas pu être enregistrées.", donnees);
  }
}

export async function supprimerCompte(id: string): Promise<ResultatAction> {
  try {
    // Le schéma est configuré en `onDelete: SetNull` : les contacts rattachés
    // ne sont PAS supprimés, ils sont simplement détachés. C'est volontaire —
    // perdre des contacts en supprimant une entreprise serait brutal.
    await db.compte.delete({ where: { id } });

    revalidatePath("/comptes");
    revalidatePath("/contacts");
    revalidatePath("/");

    return { succes: true };
  } catch (erreur) {
    console.error("Échec de suppression du compte :", erreur);
    return {
      succes: false,
      message: "Le compte n'a pas pu être supprimé.",
    };
  }
}
