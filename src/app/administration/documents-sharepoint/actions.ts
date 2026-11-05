"use server";

/**
 * =============================================================================
 *  Action serveur — Envoyer un lot de documents vers SharePoint (jour J)
 * =============================================================================
 *  Lire, appeler le service, rafraîchir (règle 7). Le service refuse qui n'a
 *  pas la permission, et dit lui-même quand SharePoint n'est pas branché.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { stockagesDuTransfert } from "@/lib/documents/stockage";
import { envoyerDocumentsVersSharePoint } from "@/lib/services/envoi-documents-sharepoint";
import { appelerService } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function envoyerUnLot(): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => envoyerDocumentsVersSharePoint(await contexteCourant(), stockagesDuTransfert()),
    "L'envoi des documents vers SharePoint s'est interrompu. Relancez : ce qui est parti ne repartira pas.",
  );

  revalidatePath("/administration/documents-sharepoint");
  if (!resultat.succes) return resultat;

  const { envoyes, restants, anomalies } = resultat.donnees;
  const morceaux = [`${envoyes} document(s) envoyé(s)`];
  morceaux.push(restants === 0 ? "plus rien à envoyer" : `${restants} encore sur le disque`);
  if (anomalies.length > 0) morceaux.push(`${anomalies.length} non envoyé(s), voir le contrôle avant`);
  return { succes: true, message: `${morceaux.join(", ")}.` };
}
