"use server";

/**
 * =============================================================================
 *  Actions serveur — le registre des réclamations (lot « Qualité ISO 9001 »)
 * =============================================================================
 *  Lire le formulaire, appeler le service, rafraîchir. Les droits, la
 *  visibilité et l'interrupteur sont vérifiés par le service (règle 15).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import {
  ajouterActionQualite,
  analyserReclamation,
  changerArchivageReclamation,
  cloreReclamation,
  cloreSansSuite,
  declarerReclamation,
  qualifierReclamation,
  realiserActionQualite,
  verifierEfficaciteAction,
} from "@/lib/services/reclamations";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";
import type { ResultatService } from "@/lib/services/contexte";

/** Le registre, la fiche, et les fiches qui affichent leurs réclamations. */
function rafraichir(id?: string) {
  revalidatePath("/qualite/reclamations");
  if (id) revalidatePath(`/qualite/reclamations/${id}`);
  revalidatePath("/missions/[id]", "page");
  revalidatePath("/comptes/[id]", "page");
  revalidatePath("/consultants/[id]", "page");
  revalidatePath("/tableau-de-bord");
}

export async function declarer(_precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => declarerReclamation(lireFormulaire(donnees), await contexteCourant()),
    "La réclamation n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(resultat.donnees.id);
  // Lot 15 : qui ne pilote pas la qualité n'ouvre pas la fiche — on lui dit
  // seulement que sa réclamation est partie.
  if (!resultat.donnees.suiviVisible) {
    return {
      succes: true,
      message: `Réclamation n° ${resultat.donnees.numero} transmise. Elle sera traitée par le responsable qualité.`,
    };
  }
  return { succes: true, id: resultat.donnees.id };
}

/** Les gestes sur une réclamation existante : un même gabarit pour tous. */
async function agir(
  id: string,
  appel: () => Promise<ResultatService<unknown>>,
  messagePanne: string,
  donnees?: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(appel, messagePanne);
  if (!resultat.succes) return donnees ? echecFormulaire(resultat, donnees) : resultat;
  rafraichir(id);
  return { succes: true, id };
}

export async function qualifier(id: string, donnees: FormData): Promise<ResultatAction> {
  return agir(id, async () => qualifierReclamation(id, lireFormulaire(donnees), await contexteCourant()), "La qualification n'a pas pu être enregistrée.", donnees);
}

export async function analyser(id: string, donnees: FormData): Promise<ResultatAction> {
  return agir(id, async () => analyserReclamation(id, lireFormulaire(donnees), await contexteCourant()), "L'analyse n'a pas pu être enregistrée.", donnees);
}

export async function ajouterAction(id: string, donnees: FormData): Promise<ResultatAction> {
  return agir(id, async () => ajouterActionQualite(id, lireFormulaire(donnees), await contexteCourant()), "L'action n'a pas pu être ajoutée.", donnees);
}

export async function realiserAction(id: string, actionId: string, donnees: FormData): Promise<ResultatAction> {
  return agir(id, async () => realiserActionQualite(actionId, lireFormulaire(donnees), await contexteCourant()), "L'action n'a pas pu être marquée faite.", donnees);
}

export async function verifierAction(id: string, actionId: string, donnees: FormData): Promise<ResultatAction> {
  return agir(id, async () => verifierEfficaciteAction(actionId, lireFormulaire(donnees), await contexteCourant()), "La vérification n'a pas pu être enregistrée.", donnees);
}

export async function clore(id: string): Promise<ResultatAction> {
  return agir(id, async () => cloreReclamation(id, await contexteCourant()), "La réclamation n'a pas pu être close.");
}

export async function cloreSansAction(id: string, donnees: FormData): Promise<ResultatAction> {
  return agir(id, async () => cloreSansSuite(id, lireFormulaire(donnees), await contexteCourant()), "La réclamation n'a pas pu être close.", donnees);
}

export async function archiver(id: string): Promise<ResultatAction> {
  return agir(id, async () => changerArchivageReclamation("archiver", id, await contexteCourant()), "La réclamation n'a pas pu être archivée.");
}

export async function restaurer(id: string): Promise<ResultatAction> {
  return agir(id, async () => changerArchivageReclamation("restaurer", id, await contexteCourant()), "La réclamation n'a pas pu être restaurée.");
}
