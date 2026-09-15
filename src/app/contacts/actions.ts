"use server";

/**
 * =============================================================================
 *  Actions serveur — Contacts
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  schemaContact,
  erreursParChamp,
  valeursSoumises,
  type ResultatAction,
} from "@/lib/validations";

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

function lireFormulaire(donnees: FormData): Record<string, unknown> {
  const objet = Object.fromEntries(donnees.entries());
  // Une case à cocher non cochée n'est tout simplement pas envoyée par le
  // navigateur. Sans cette ligne, décocher « opposition RGPD » n'aurait
  // jamais aucun effet : le champ serait absent, donc ignoré.
  objet.optOut = donnees.get("optOut") === "on" ? "true" : "false";
  return objet;
}

/**
 * Enregistre la date d'opposition quand la case vient d'être cochée, et
 * l'efface quand l'opposition est levée. Ce champ a une valeur probatoire :
 * il faut pouvoir prouver DEPUIS QUAND une personne s'est opposée.
 */
function calculerDateOptOut(
  optOutDemande: boolean,
  optOutActuel: boolean,
  dateActuelle: Date | null,
): Date | null {
  if (!optOutDemande) return null;
  if (optOutActuel && dateActuelle) return dateActuelle;
  return new Date();
}

export async function creerContact(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaContact.safeParse(lireFormulaire(donnees));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  const { optOut, ...reste } = analyse.data;

  // Contrôle d'unicité explicite AVANT l'insertion, pour rendre un message
  // compréhensible. Sans lui, l'utilisateur recevrait une erreur SQL brute.
  if (reste.email) {
    const existant = await db.contact.findUnique({
      where: { email: reste.email },
      select: { id: true, prenom: true, nom: true },
    });
    if (existant) {
      return echec(
        `Cet email est déjà utilisé par ${existant.prenom} ${existant.nom}.`,
        donnees,
        { email: ["Adresse déjà présente dans la base."] },
      );
    }
  }

  try {
    const contact = await db.contact.create({
      data: {
        ...reste,
        optOut,
        optOutLe: optOut ? new Date() : null,
      },
    });

    revalidatePath("/contacts");
    revalidatePath("/");
    if (contact.compteId) revalidatePath(`/comptes/${contact.compteId}`);

    return { succes: true, id: contact.id };
  } catch (erreur) {
    console.error("Échec de création du contact :", erreur);
    return echec("Le contact n'a pas pu être enregistré. Réessayez.", donnees);
  }
}

export async function modifierContact(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaContact.safeParse(lireFormulaire(donnees));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  if (analyse.data.managerId === id) {
    return echec("Un contact ne peut pas être son propre manager.", donnees, {
      managerId: ["Choisissez une autre personne."],
    });
  }

  const actuel = await db.contact.findUnique({
    where: { id },
    select: { optOut: true, optOutLe: true, compteId: true },
  });

  if (!actuel) {
    return echec("Ce contact n'existe plus.", donnees);
  }

  const { optOut, ...reste } = analyse.data;

  if (reste.email) {
    const existant = await db.contact.findUnique({
      where: { email: reste.email },
      select: { id: true, prenom: true, nom: true },
    });
    if (existant && existant.id !== id) {
      return echec(
        `Cet email est déjà utilisé par ${existant.prenom} ${existant.nom}.`,
        donnees,
        { email: ["Adresse déjà présente dans la base."] },
      );
    }
  }

  try {
    await db.contact.update({
      where: { id },
      data: {
        ...reste,
        optOut,
        optOutLe: calculerDateOptOut(optOut, actuel.optOut, actuel.optOutLe),
      },
    });

    revalidatePath("/contacts");
    revalidatePath(`/contacts/${id}`);
    revalidatePath("/");
    if (actuel.compteId) revalidatePath(`/comptes/${actuel.compteId}`);
    if (reste.compteId) revalidatePath(`/comptes/${reste.compteId}`);

    return { succes: true, id };
  } catch (erreur) {
    console.error("Échec de modification du contact :", erreur);
    return echec("Les modifications n'ont pas pu être enregistrées.", donnees);
  }
}

/**
 * Change uniquement le statut. Utilisé par le menu rapide de la fiche contact :
 * envoyer tout le formulaire pour un simple changement de statut serait inutile
 * et risquerait d'écraser des champs modifiés ailleurs entre-temps.
 */
export async function changerStatutContact(
  id: string,
  statut: string,
): Promise<ResultatAction> {
  try {
    await db.contact.update({ where: { id }, data: { statut } });
    revalidatePath("/contacts");
    revalidatePath(`/contacts/${id}`);
    revalidatePath("/");
    return { succes: true, id };
  } catch (erreur) {
    console.error("Échec du changement de statut :", erreur);
    return { succes: false, message: "Le statut n'a pas pu être modifié." };
  }
}

export async function supprimerContact(id: string): Promise<ResultatAction> {
  try {
    await db.contact.delete({ where: { id } });
    revalidatePath("/contacts");
    revalidatePath("/");
    return { succes: true };
  } catch (erreur) {
    console.error("Échec de suppression du contact :", erreur);
    return { succes: false, message: "Le contact n'a pas pu être supprimé." };
  }
}
