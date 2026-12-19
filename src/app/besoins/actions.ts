"use server";

/**
 * =============================================================================
 *  Actions serveur — Besoins clients
 * =============================================================================
 *  Transport uniquement : les règles vivent dans `src/lib/services/besoins.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceBesoins from "@/lib/services/besoins";
import { creerCompteRapide } from "@/lib/services/comptes";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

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
  const resultat = await appelerService(
    // Créé À L'ÉCRAN : l'origine est exigée (décision de Louis du 09/12/2026).
    async () => serviceBesoins.creerBesoin(lireFormulaire(donnees), await contexteCourant(), { origineExigee: true }),
    "Le besoin n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(resultat.donnees.id, resultat.donnees.compteId);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierBesoin(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceBesoins.modifierBesoin(id, lireFormulaire(donnees), await contexteCourant()),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(id, resultat.donnees.compteId);
  return { succes: true, id };
}

/**
 * Perdre, abandonner (avec un motif) ou rouvrir un besoin — les seuls
 * statuts qu'on décide depuis le lot 10a.
 */
export async function changerStatutBesoin(
  id: string,
  statut: string,
  motif?: { motifCloture?: string; commentaireCloture?: string },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceBesoins.changerStatutBesoin(id, { statut, ...motif }, await contexteCourant()),
    "Le statut n'a pas pu être modifié.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id, resultat.donnees.compteId);
  return { succes: true, id };
}

export async function archiverBesoin(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceBesoins.archiverBesoin(id, await contexteCourant()),
    "Le besoin n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id, resultat.donnees.compteId);
  return { succes: true, id };
}

export async function restaurerBesoin(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceBesoins.restaurerBesoin(id, await contexteCourant()),
    "Le besoin n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id, resultat.donnees.compteId);
  return { succes: true, id };
}

// 09/12/2026 : les passages de la PTF et de l'ordre de mission (Claude, puis à la main).
export async function redigerDocumentsAvecClaude(besoinId: string) {
  const { redigerDocumentsParIa } = await import("@/lib/services/ia");
  const resultat = await appelerService(async () => redigerDocumentsParIa(besoinId, await contexteCourant()), "Claude n'a pas pu rédiger.");
  if (resultat.succes) revalidatePath(`/besoins/${besoinId}`);
  return resultat;
}

export async function enregistrerRedactionDocuments(besoinId: string, donnees: FormData): Promise<ResultatAction> {
  const { modifierRedaction } = await import("@/lib/services/redaction-documents");
  const resultat = await appelerService(
    async () => modifierRedaction(besoinId, lireFormulaire(donnees), await contexteCourant()),
    "Ces passages n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath(`/besoins/${besoinId}`);
  return { succes: true, id: besoinId };
}

/** 09/12/2026 : la suite d'un appel d'offres — répondu (et quand), gagné ou perdu. */
export async function enregistrerAppelOffresBesoin(
  besoinId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const { enregistrerAppelOffres } = await import("@/lib/services/origines-besoin");
  const resultat = await appelerService(
    async () => enregistrerAppelOffres(besoinId, lireFormulaire(donnees), await contexteCourant()),
    "La suite de l'appel d'offres n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(besoinId);
  return { succes: true, id: besoinId };
}

/** Édition sur place d'un besoin (10/12/2026) : un champ, par le service. */
export async function modifierChampBesoinSurPlace(id: string, champ: string, valeur: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceBesoins.modifierChampBesoin(id, { champ, valeur }, await contexteCourant()),
    "La modification n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/besoins");
  revalidatePath(`/besoins/${id}`);
  return { succes: true, id };
}

/**
 * « + Nouveau compte » depuis le formulaire d'un besoin (19/12/2026) : crée le
 * compte (ou propose celui de même clé) sans quitter la page.
 */
export async function creerCompteDepuisBesoin(entree: {
  nom: string;
  entite?: string;
  decisionRessemblance?: string;
}): Promise<
  | { succes: true; id: string; nom: string; existant: boolean }
  | { succes: false; message: string; ressemblances?: { id: string; nom: string }[] }
> {
  const resultat = await appelerService(
    async () => creerCompteRapide(entree, await contexteCourant()),
    "Le compte n'a pas pu être créé.",
  );
  if (!resultat.succes) {
    const ressemblances = (resultat as { ressemblances?: { id: string; nom: string }[] }).ressemblances;
    return { succes: false, message: resultat.message, ...(ressemblances ? { ressemblances: ressemblances.map((r) => ({ id: r.id, nom: r.nom })) } : {}) };
  }
  if (!resultat.donnees.existant) revalidatePath("/comptes");
  return { succes: true, ...resultat.donnees };
}
