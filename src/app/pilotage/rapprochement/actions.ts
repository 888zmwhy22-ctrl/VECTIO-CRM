"use server";

/**
 * =============================================================================
 *  Actions serveur — À rapprocher
 * =============================================================================
 *  Comme partout : appeler le service, rafraîchir l'écran. Aucun contrôle de
 *  droit ici — il est dans les services (règle 15), parce qu'une action serveur
 *  est une simple requête POST, atteignable sans passer par l'écran.
 *
 *  POURQUOI QUATRE ACTIONS ET NON UNE SEULE GÉNÉRIQUE. Chacune est LIÉE à sa
 *  ligne par `.bind(null, …)` avant d'être remise au composant client, comme
 *  le fait déjà `SelecteurRapide`. Une fonction fléchée fabriquée dans la page
 *  ne traverse PAS la frontière serveur/client : React la refuse, et c'est
 *  heureux — elle deviendrait sinon un point d'entrée public non déclaré. Les
 *  arguments liés sont donc des chaînes, et c'est le service qui les valide.
 *
 *  POURQUOI ON RAFRAÎCHIT AUSSI `/pilotage` : rapprocher une facture la fait
 *  entrer dans le chiffre d'affaires d'un compte et d'une mission. Ne
 *  rafraîchir que cette page laisserait les tableaux de bord afficher un
 *  « Non affecté » qui vient d'être affecté.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import {
  affecterMissionAFacture,
  confirmerRapprochement,
} from "@/lib/services/rapprochements";
import { appelerService } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

function rafraichir(): void {
  revalidatePath("/pilotage/rapprochement");
  revalidatePath("/tableau-de-bord");
}

/** Le chemin commun : confirmer une règle, puis rafraîchir. */
async function confirmer(entree: Record<string, unknown>): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => confirmerRapprochement(entree, await contexteCourant()),
    "Ce rapprochement n'a pas pu être enregistré.",
  );

  if (!resultat.succes) return { succes: false, message: resultat.message, erreurs: resultat.erreurs };

  rafraichir();
  return { succes: true, id: resultat.donnees.regleId };
}

/**
 * Un contrat de l'outil de paie, rattaché à un consultant. MÉMORISÉ : les
 * CRA des mois suivants se rattacheront d'eux-mêmes.
 */
export async function rapprocherConsultant(
  sourceExterne: string,
  cleExterne: string,
  libelleExterne: string,
  cibleId: string,
): Promise<ResultatAction> {
  return confirmer({
    typeRapprochement: "CONSULTANT",
    sourceExterne,
    cleExterne,
    libelleExterne,
    cibleId,
  });
}

/** Un client de l'outil de facturation, rattaché à une entreprise. Mémorisé. */
export async function rapprocherClient(
  sourceExterne: string,
  cleExterne: string,
  libelleExterne: string,
  cibleId: string,
): Promise<ResultatAction> {
  return confirmer({
    typeRapprochement: "CLIENT",
    sourceExterne,
    cleExterne,
    libelleExterne,
    cibleId,
  });
}

/**
 * Une référence de commande, rattachée à une mission. Mémorisée : toutes les
 * factures qui la portent, y compris celles des mois suivants, suivront.
 */
export async function rapprocherMission(
  sourceExterne: string,
  reference: string,
  cibleId: string,
): Promise<ResultatAction> {
  return confirmer({
    typeRapprochement: "MISSION",
    sourceExterne,
    cleExterne: reference,
    libelleExterne: reference,
    cibleId,
  });
}

/**
 * Désigne la mission d'une facture SANS référence : rien à mémoriser, donc
 * rien de plus qu'un rattachement sur cette facture (voir le service).
 */
export async function rattacherMissionAFacture(
  factureId: string,
  cibleId: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => affecterMissionAFacture(factureId, cibleId, await contexteCourant()),
    "Cette mission n'a pas pu être rattachée.",
  );

  // Les manques passent : une facture à référence mène à son rapprochement.
  if (!resultat.succes) return { succes: false, message: resultat.message, ...(resultat.manques ? { manques: resultat.manques } : {}) };

  rafraichir();
  return { succes: true, id: resultat.donnees.factureId };
}
