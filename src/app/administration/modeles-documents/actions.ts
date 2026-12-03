"use server";

/**
 * Actions serveur — Administration › Modèles de documents. Lire le
 * formulaire, appeler le service, rafraîchir : la permission et le contrôle
 * du fichier sont dans `deposerVersionModele`.
 */

import { revalidatePath } from "next/cache";
import { deposerVersionModele } from "@/lib/services/documents-mission";
import { appelerService } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function deposerModele(
  type: string,
  entite: string,
  _precedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { succes: false, message: "Aucun fichier sélectionné." };
  const resultat = await appelerService(
    async () =>
      deposerVersionModele(
        { type, entite, commentaire: donnees.get("commentaire") ?? undefined, indiceIso: donnees.get("indiceIso") ?? undefined },
        { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
        await contexteCourant(),
      ),
    "Le modèle n'a pas pu être déposé.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/administration/modeles-documents");
  // Les points à relire sont des conseils de direction (lot 11c) : `null` pour qui ne les lit pas.
  const alertes = resultat.donnees.alertes?.length ?? 0;
  return {
    succes: true,
    id: resultat.donnees.id,
    message:
      alertes > 0
        ? `Version ${resultat.donnees.numero} déposée — ${alertes} formulation${alertes > 1 ? "s" : ""} signalée${alertes > 1 ? "s" : ""}, à faire relire.`
        : `Version ${resultat.donnees.numero} déposée.`,
  };
}
