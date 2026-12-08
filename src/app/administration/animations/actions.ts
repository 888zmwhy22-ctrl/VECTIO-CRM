"use server";

/**
 * Actions serveur — Administration › Animations (lot G). Lire le formulaire,
 * appeler le service, rafraîchir : la permission et le contrôle du fichier
 * sont dans `deposerAnimation`.
 */

import { revalidatePath } from "next/cache";
import { deposerAnimation, deposerSon, retirerAnimation, retirerSon } from "@/lib/services/animations";
import { appelerService } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function deposer(_precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const evenement = donnees.get("evenement");
  const titre = donnees.get("titre");
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) {
    return { succes: false, message: "Aucun fichier sélectionné.", erreurs: { fichier: ["Choisissez une image, un GIF ou une vidéo MP4."] } };
  }
  const resultat = await appelerService(
    async () =>
      deposerAnimation({ evenement, titre }, { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() }, await contexteCourant()),
    "L'animation n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  // Le gabarit lit les animations actives : tous les écrans les reçoivent.
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.id, message: "Animation créée." };
}

export async function retirer(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(async () => retirerAnimation(id, await contexteCourant()), "L'animation n'a pas pu être supprimée.");
  if (!resultat.succes) return resultat;
  revalidatePath("/", "layout");
  return { succes: true, id, message: "Animation supprimée." };
}

/** Lot K : le son court (MP3, 5 secondes au plus) d'un événement. Le contrôle (durée lue dans le fichier) est dans `deposerSon`. */
export async function deposerSonAction(_precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const evenement = donnees.get("evenement");
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) {
    return { succes: false, message: "Aucun fichier sélectionné.", erreurs: { fichier: ["Choisissez un fichier MP3."] } };
  }
  const resultat = await appelerService(
    async () => deposerSon({ evenement }, { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() }, await contexteCourant()),
    "Le son n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.id, message: "Son enregistré." };
}

export async function retirerSonAction(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(async () => retirerSon(id, await contexteCourant()), "Le son n'a pas pu être supprimé.");
  if (!resultat.succes) return resultat;
  revalidatePath("/", "layout");
  return { succes: true, id, message: "Son supprimé." };
}
