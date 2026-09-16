"use server";

/**
 * =============================================================================
 *  Actions serveur — Activités et tâches
 * =============================================================================
 *  Ces deux objets partagent un fichier parce qu'ils sont toujours manipulés
 *  ensemble : on consigne un appel (activité) et, dans la foulée, on programme
 *  la relance (tâche).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  schemaActivite,
  schemaTache,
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

/**
 * Rafraîchit toutes les fiches où l'élément apparaît. Une activité peut être
 * visible sur trois écrans à la fois (contact, entreprise, besoin) : les
 * oublier laisserait l'utilisateur devant une page qui ment.
 */
function rafraichirRattachements(liens: {
  contactId?: string | null;
  compteId?: string | null;
  besoinId?: string | null;
}) {
  if (liens.contactId) revalidatePath(`/contacts/${liens.contactId}`);
  if (liens.compteId) revalidatePath(`/comptes/${liens.compteId}`);
  if (liens.besoinId) revalidatePath(`/besoins/${liens.besoinId}`);
  revalidatePath("/taches");
  revalidatePath("/");
}

// -----------------------------------------------------------------------------
//  Activités
// -----------------------------------------------------------------------------

export async function creerActivite(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaActivite.safeParse(Object.fromEntries(donnees.entries()));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  try {
    const activite = await db.activite.create({ data: analyse.data });

    // Si l'activité concerne un contact encore « à contacter », son statut
    // n'est plus vrai : on le fait avancer automatiquement. Consigner un appel
    // et devoir ensuite changer le statut à la main serait une corvée inutile.
    if (analyse.data.contactId && analyse.data.type !== "NOTE") {
      await db.contact.updateMany({
        where: { id: analyse.data.contactId, statut: "A_CONTACTER" },
        data: { statut: "CONTACTE" },
      });
    }

    rafraichirRattachements(analyse.data);
    revalidatePath("/contacts");

    return { succes: true, id: activite.id };
  } catch (erreur) {
    console.error("Échec de création de l'activité :", erreur);
    return echec("L'activité n'a pas pu être enregistrée.", donnees);
  }
}

export async function supprimerActivite(id: string): Promise<ResultatAction> {
  try {
    const activite = await db.activite.findUnique({
      where: { id },
      select: { contactId: true, compteId: true, besoinId: true },
    });

    await db.activite.delete({ where: { id } });
    if (activite) rafraichirRattachements(activite);

    return { succes: true };
  } catch (erreur) {
    console.error("Échec de suppression de l'activité :", erreur);
    return { succes: false, message: "L'activité n'a pas pu être supprimée." };
  }
}

// -----------------------------------------------------------------------------
//  Tâches
// -----------------------------------------------------------------------------

export async function creerTache(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaTache.safeParse(Object.fromEntries(donnees.entries()));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  try {
    const tache = await db.tache.create({ data: analyse.data });
    rafraichirRattachements(analyse.data);
    return { succes: true, id: tache.id };
  } catch (erreur) {
    console.error("Échec de création de la tâche :", erreur);
    return echec("La tâche n'a pas pu être enregistrée.", donnees);
  }
}

export async function modifierTache(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaTache.safeParse(Object.fromEntries(donnees.entries()));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  try {
    await db.tache.update({
      where: { id },
      data: {
        ...analyse.data,
        // La date de réalisation suit le statut : elle se pose quand la tâche
        // passe à « faite », et s'efface si on la rouvre.
        termineeLe: analyse.data.statut === "FAITE" ? new Date() : null,
      },
    });
    rafraichirRattachements(analyse.data);
    return { succes: true, id };
  } catch (erreur) {
    console.error("Échec de modification de la tâche :", erreur);
    return echec("Les modifications n'ont pas pu être enregistrées.", donnees);
  }
}

/** Coche ou décoche une tâche depuis une liste, sans ouvrir de formulaire. */
export async function basculerTache(
  id: string,
  faite: boolean,
): Promise<ResultatAction> {
  try {
    const tache = await db.tache.update({
      where: { id },
      data: {
        statut: faite ? "FAITE" : "A_FAIRE",
        termineeLe: faite ? new Date() : null,
      },
      select: { contactId: true, compteId: true, besoinId: true },
    });
    rafraichirRattachements(tache);
    return { succes: true, id };
  } catch (erreur) {
    console.error("Échec du changement d'état de la tâche :", erreur);
    return { succes: false, message: "La tâche n'a pas pu être mise à jour." };
  }
}

export async function supprimerTache(id: string): Promise<ResultatAction> {
  try {
    const tache = await db.tache.findUnique({
      where: { id },
      select: { contactId: true, compteId: true, besoinId: true },
    });

    await db.tache.delete({ where: { id } });
    if (tache) rafraichirRattachements(tache);

    return { succes: true };
  } catch (erreur) {
    console.error("Échec de suppression de la tâche :", erreur);
    return { succes: false, message: "La tâche n'a pas pu être supprimée." };
  }
}
