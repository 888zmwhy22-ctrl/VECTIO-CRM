"use server";

/**
 * Actions serveur — Importer des CV en masse. Transport uniquement : lire le
 * lot, appeler le service, rafraîchir. Tout se décide dans
 * `src/lib/services/import-cv.ts`.
 */

import { revalidatePath } from "next/cache";
import { importerLotDeCv, type LigneImportCv } from "@/lib/services/import-cv";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatService } from "@/lib/services/contexte";

/** Un LOT de CV (quelques fichiers) : l'écran enchaîne les lots et cumule les bilans. */
export async function importerUnLotDeCv(donnees: FormData): Promise<ResultatService<LigneImportCv[]>> {
  let choix: unknown;
  try {
    choix = JSON.parse(String(donnees.get("choix") ?? "{}"));
  } catch {
    return { succes: false, message: "Choix illisibles : rechargez la page." };
  }
  const fichiers = await Promise.all(
    donnees
      .getAll("fichiers")
      .filter((valeur): valeur is File => valeur instanceof File && valeur.size > 0)
      .map(async (fichier) => ({ nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() })),
  );
  const resultat = await appelerService(
    async () => importerLotDeCv(choix, fichiers, await contexteCourant()),
    "Ce lot de CV n'a pas pu être importé. Réessayez : les fiches déjà créées seront reconnues.",
  );
  if (resultat.succes) {
    revalidatePath("/candidats");
    revalidatePath("/import/cv");
  }
  return resultat;
}
