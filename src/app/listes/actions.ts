"use server";

/**
 * =============================================================================
 *  Actions serveur — Listes de prospection
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  schemaListe,
  erreursParChamp,
  valeursSoumises,
  type ResultatAction,
} from "@/lib/validations";

function echec(
  message: string,
  donnees: FormData,
  erreurs?: Record<string, string[]>,
): ResultatAction {
  return { succes: false, message, erreurs, valeurs: valeursSoumises(donnees) };
}

export async function creerListe(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaListe.safeParse(Object.fromEntries(donnees.entries()));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  try {
    const liste = await db.liste.create({ data: analyse.data });
    revalidatePath("/listes");
    return { succes: true, id: liste.id };
  } catch (erreur) {
    console.error("Échec de création de la liste :", erreur);
    return echec("La liste n'a pas pu être créée.", donnees);
  }
}

export async function modifierListe(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaListe.safeParse(Object.fromEntries(donnees.entries()));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  try {
    await db.liste.update({ where: { id }, data: analyse.data });
    revalidatePath("/listes");
    revalidatePath(`/listes/${id}`);
    return { succes: true, id };
  } catch (erreur) {
    console.error("Échec de modification de la liste :", erreur);
    return echec("Les modifications n'ont pas pu être enregistrées.", donnees);
  }
}

export async function supprimerListe(id: string): Promise<ResultatAction> {
  try {
    // La table de liaison est en `onDelete: Cascade` : seuls les rattachements
    // disparaissent. Les contacts eux-mêmes ne sont jamais touchés.
    await db.liste.delete({ where: { id } });
    revalidatePath("/listes");
    revalidatePath("/contacts");
    return { succes: true };
  } catch (erreur) {
    console.error("Échec de suppression de la liste :", erreur);
    return { succes: false, message: "La liste n'a pas pu être supprimée." };
  }
}

/**
 * Ajoute ou retire un contact d'une liste.
 *
 * Idempotent des deux côtés : réajouter un contact déjà présent ne crée pas de
 * doublon, et retirer un contact absent ne lève pas d'erreur. Cela permet de
 * brancher directement une case à cocher dessus sans se soucier de l'état réel.
 */
export async function basculerContactDansListe(
  contactId: string,
  listeId: string,
  present: boolean,
): Promise<ResultatAction> {
  try {
    if (present) {
      const contact = await db.contact.findUnique({
        where: { id: contactId },
        select: { optOut: true },
      });

      // Garde-fou RGPD : une personne opposée au démarchage ne doit jamais
      // pouvoir atterrir dans une liste de campagne, même manuellement.
      if (contact?.optOut) {
        return {
          succes: false,
          message:
            "Ce contact s'est opposé au démarchage : il ne peut pas être ajouté à une liste.",
        };
      }

      await db.contactDansListe.upsert({
        where: { contactId_listeId: { contactId, listeId } },
        create: { contactId, listeId },
        update: {},
      });
    } else {
      await db.contactDansListe.deleteMany({ where: { contactId, listeId } });
    }

    revalidatePath("/listes");
    revalidatePath(`/listes/${listeId}`);
    revalidatePath(`/contacts/${contactId}`);
    return { succes: true };
  } catch (erreur) {
    console.error("Échec du rattachement à la liste :", erreur);
    return { succes: false, message: "L'opération a échoué." };
  }
}
