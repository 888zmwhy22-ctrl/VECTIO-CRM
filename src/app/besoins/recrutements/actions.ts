"use server";

/**
 * Recrutement chez un client (23/12/2026). Transport seulement : les règles,
 * les droits et le journal vivent dans `services/recrutements-clients.ts`.
 */

import { revalidatePath } from "next/cache";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import * as service from "@/lib/services/recrutements-clients";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

type Retour = { succes: true } | { succes: false; message: string };

function rafraichir(id?: string) {
  revalidatePath("/besoins");
  if (id) revalidatePath(`/besoins/recrutements/${id}`);
  revalidatePath("/comptes/[id]", "page");
  revalidatePath("/candidats/[id]", "page");
  revalidatePath("/finance");
}

export async function creerRecrutement(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.creerRecrutementClient(lireFormulaire(donnees), await contexteCourant()),
    "Le recrutement n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(resultat.donnees.id);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierRecrutement(id: string, _etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.modifierRecrutementClient(id, lireFormulaire(donnees), await contexteCourant()),
    "Le recrutement n'a pas pu être corrigé.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(id);
  return { succes: true, id };
}

export async function conclureRecrutement(id: string, _etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.conclureRecrutementClient(id, lireFormulaire(donnees), await contexteCourant()),
    "Le recrutement n'a pas pu être conclu.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(id);
  return { succes: true, id };
}

export async function abandonnerRecrutement(id: string, motif: string): Promise<Retour> {
  const resultat = await appelerService(
    async () => service.abandonnerRecrutementClient(id, { motif }, await contexteCourant()),
    "Le recrutement n'a pas pu être abandonné.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir(id);
  return { succes: true };
}

/** Le sélecteur rapide de l'étape (présenté → en entretien). */
export async function changerEtapeRecrutement(id: string, etape: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.modifierRecrutementClient(id, { etape }, await contexteCourant()),
    "L'étape n'a pas pu être changée.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir(id);
  return { succes: true, id };
}

export async function archiverRecrutement(id: string, archiver: boolean): Promise<Retour> {
  const resultat = await appelerService(
    async () =>
      archiver
        ? service.archiverRecrutementClient(id, await contexteCourant())
        : service.restaurerRecrutementClient(id, await contexteCourant()),
    "Le recrutement n'a pas pu être archivé.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir(id);
  return { succes: true };
}
