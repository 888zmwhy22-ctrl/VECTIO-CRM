"use server";

/**
 * Les actions de la carte « Références » d'un candidat et de la séance
 * « Prendre les références » (21/12/2026). Chacune lit sa saisie, appelle le
 * service et rafraîchit — le service décide de tout (règle 7), et refuse en
 * « voir comme » (règle 15).
 */

import { revalidatePath } from "next/cache";
import * as service from "@/lib/services/references-candidat";
import { contexteCourant, contexteLecture } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

function rafraichir(candidatId: string) {
  revalidatePath(`/candidats/${candidatId}`);
  revalidatePath("/candidats/references");
  revalidatePath("/");
}

export async function ajouterReference(
  candidatId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.ajouterReference(candidatId, lireFormulaire(donnees), await contexteCourant()),
    "La référence n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(candidatId);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierReference(
  candidatId: string,
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.modifierReference(id, lireFormulaire(donnees), await contexteCourant()),
    "La référence n'a pas pu être modifiée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(candidatId);
  return { succes: true, id };
}

/** Changer l'accord du candidat pour cette référence. */
export async function changerAccordDeLaReference(candidatId: string, id: string, accordReference: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.modifierReference(id, { accordReference }, await contexteCourant()),
    "L'accord n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;
  rafraichir(candidatId);
  return { succes: true, id };
}

/** Consigner l'appel : le statut et une note facultative. Rend s'il faut proposer un contact. */
export async function consignerAppelDeReference(
  candidatId: string,
  id: string,
  statut: string,
  note: string,
): Promise<{ succes: true; suggererContact: boolean } | { succes: false; message: string }> {
  const resultat = await appelerService(
    async () => service.changerStatutReference(id, { statut, note }, await contexteCourant()),
    "L'appel n'a pas pu être consigné.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  rafraichir(candidatId);
  return { succes: true, suggererContact: resultat.donnees.suggererContact };
}

export async function archiverLaReference(candidatId: string, id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.archiverReference(id, await contexteCourant()),
    "La référence n'a pas pu être retirée.",
  );
  if (!resultat.succes) return resultat;
  rafraichir(candidatId);
  return { succes: true, id };
}

export async function creerContactDeLaReference(candidatId: string, id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.creerContactDepuisReference(id, await contexteCourant()),
    "Le contact n'a pas pu être créé.",
  );
  if (!resultat.succes) return resultat;
  rafraichir(candidatId);
  return { succes: true, id };
}

export async function lierLaReference(candidatId: string, id: string, contactId: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => service.lierReferenceAContact(id, contactId, await contexteCourant()),
    "La référence n'a pas pu être rattachée.",
  );
  if (!resultat.succes) return resultat;
  rafraichir(candidatId);
  return { succes: true, id };
}

/** Une LECTURE : les contacts que l'on voit, non opposés. */
export async function chercherContactsDeReference(recherche: string) {
  return service.chercherContactsPourReference(recherche, await contexteLecture());
}
