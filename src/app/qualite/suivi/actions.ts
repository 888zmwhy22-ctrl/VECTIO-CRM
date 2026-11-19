"use server";

/**
 * =============================================================================
 *  Actions serveur — suivi de mission et satisfaction (lot « Qualité ISO 9001 », Q2)
 * =============================================================================
 *  Lire le formulaire, appeler le service, rafraîchir. Droits, visibilité et
 *  interrupteur sont vérifiés par le service (règle 15).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import {
  changerArchivageSuivi,
  enregistrerEnquete,
  enregistrerPointSuivi,
  modifierParametresQualite,
} from "@/lib/services/suivi-mission";
import { evaluerPrestataire, publierGrilleEvaluation } from "@/lib/services/evaluations-prestataires";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

function rafraichir() {
  revalidatePath("/missions/[id]", "page");
  revalidatePath("/consultants/[id]", "page");
  revalidatePath("/comptes/[id]", "page");
  revalidatePath("/tableau-de-bord");
}

/** `proposer` : le service suggère d'ouvrir une réclamation (note basse, point « problème »). */
export type ResultatSuivi = ResultatAction & { proposerReclamation?: boolean };

export async function enregistrerPoint(_precedent: ResultatSuivi | null, donnees: FormData): Promise<ResultatSuivi> {
  const resultat = await appelerService(
    async () => enregistrerPointSuivi(lireFormulaire(donnees), await contexteCourant()),
    "Le point de suivi n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id, proposerReclamation: resultat.donnees.proposerReclamation };
}

export async function enregistrerReponse(_precedent: ResultatSuivi | null, donnees: FormData): Promise<ResultatSuivi> {
  const resultat = await appelerService(
    async () => enregistrerEnquete(lireFormulaire(donnees), await contexteCourant()),
    "La réponse n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id, proposerReclamation: resultat.donnees.proposerReclamation };
}

export async function archiverSuivi(objet: "POINT_SUIVI" | "ENQUETE_SATISFACTION", id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => changerArchivageSuivi(objet, "archiver", id, await contexteCourant()),
    "La saisie n'a pas pu être archivée.",
  );
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id };
}

export async function modifierReglagesQualite(_precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => modifierParametresQualite(lireFormulaire(donnees), await contexteCourant()),
    "Les réglages n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/qualite");
  rafraichir();
  return { succes: true };
}

// -----------------------------------------------------------------------------
//  Q3a — évaluation des prestataires
// -----------------------------------------------------------------------------

export async function evaluer(_precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => evaluerPrestataire(lireFormulaire(donnees), await contexteCourant()),
    "L'évaluation n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id };
}

export async function publierGrille(_precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => publierGrilleEvaluation(lireFormulaire(donnees), await contexteCourant()),
    "La grille n'a pas pu être publiée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/qualite");
  rafraichir();
  return { succes: true, id: resultat.donnees.id };
}
