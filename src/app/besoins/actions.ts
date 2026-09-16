"use server";

/**
 * =============================================================================
 *  Actions serveur — Besoins clients
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import {
  schemaBesoin,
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

/** Rafraîchit tous les écrans qu'un besoin alimente. */
function rafraichir(besoinId: string | null, compteId?: string | null) {
  revalidatePath("/besoins");
  revalidatePath("/");
  if (besoinId) revalidatePath(`/besoins/${besoinId}`);
  if (compteId) revalidatePath(`/comptes/${compteId}`);
}

export async function creerBesoin(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaBesoin.safeParse(Object.fromEntries(donnees.entries()));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  try {
    const besoin = await db.besoin.create({ data: analyse.data });
    rafraichir(besoin.id, besoin.compteId);
    return { succes: true, id: besoin.id };
  } catch (erreur) {
    console.error("Échec de création du besoin :", erreur);
    return echec("Le besoin n'a pas pu être enregistré.", donnees);
  }
}

export async function modifierBesoin(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const analyse = schemaBesoin.safeParse(Object.fromEntries(donnees.entries()));

  if (!analyse.success) {
    return echec(
      "Certains champs sont invalides.",
      donnees,
      erreursParChamp(analyse.error),
    );
  }

  try {
    const besoin = await db.besoin.update({ where: { id }, data: analyse.data });
    rafraichir(id, besoin.compteId);
    return { succes: true, id };
  } catch (erreur) {
    console.error("Échec de modification du besoin :", erreur);
    return echec("Les modifications n'ont pas pu être enregistrées.", donnees);
  }
}

/**
 * Change uniquement le statut, depuis la fiche ou le pipeline.
 * C'est l'action la plus fréquente sur un besoin : elle mérite un chemin court.
 */
export async function changerStatutBesoin(
  id: string,
  statut: string,
): Promise<ResultatAction> {
  try {
    const besoin = await db.besoin.update({ where: { id }, data: { statut } });
    rafraichir(id, besoin.compteId);
    return { succes: true, id };
  } catch (erreur) {
    console.error("Échec du changement de statut :", erreur);
    return { succes: false, message: "Le statut n'a pas pu être modifié." };
  }
}

export async function supprimerBesoin(id: string): Promise<ResultatAction> {
  try {
    const besoin = await db.besoin.findUnique({
      where: { id },
      select: { compteId: true },
    });

    // Les activités et tâches du besoin sont en `onDelete: Cascade` : elles
    // disparaissent avec lui, ce qui est le comportement voulu — un compte
    // rendu d'échange sur un besoin effacé n'aurait plus de contexte.
    await db.besoin.delete({ where: { id } });

    rafraichir(null, besoin?.compteId);
    revalidatePath("/taches");
    return { succes: true };
  } catch (erreur) {
    console.error("Échec de suppression du besoin :", erreur);
    return { succes: false, message: "Le besoin n'a pas pu être supprimé." };
  }
}
