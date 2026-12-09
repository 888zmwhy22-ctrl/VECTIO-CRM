"use server";

/**
 * =============================================================================
 *  Actions serveur — bilans, entretiens de parcours, formations (Q3b)
 * =============================================================================
 *  Lire le formulaire, appeler le service, rafraîchir. Droits, visibilité et
 *  interrupteur (`BILANS_RH`) sont vérifiés par le service (règle 15).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as rh from "@/lib/services/competences";
import type { PersonneRh } from "@/lib/services/competences";
import type { ResultatService } from "@/lib/services/contexte";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

function rafraichir() {
  revalidatePath("/rh", "layout");
  revalidatePath("/consultants/[id]", "page");
  revalidatePath("/tableau-de-bord");
}

async function lireFichier(donnees: FormData) {
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return null;
  return { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() };
}

async function agir(appel: () => Promise<ResultatService<unknown>>, panne: string, donnees?: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(appel, panne);
  if (!resultat.succes) return donnees ? echecFormulaire(resultat, donnees) : resultat;
  rafraichir();
  return { succes: true };
}

export async function definirDateEntree(personne: PersonneRh, donnees: FormData) {
  return agir(async () => rh.definirDateEntree(personne, lireFormulaire(donnees), await contexteCourant()), "La date d'entrée n'a pas pu être enregistrée.", donnees);
}

export async function definirManager(candidatId: string, donnees: FormData) {
  return agir(async () => rh.definirManager(candidatId, lireFormulaire(donnees), await contexteCourant()), "Le manager n'a pas pu être enregistré.", donnees);
}

export async function declarerNonConcerne(utilisateurId: string, donnees: FormData) {
  return agir(async () => rh.declarerNonConcerne(utilisateurId, lireFormulaire(donnees), await contexteCourant()), "Le réglage n'a pas pu être enregistré.", donnees);
}

export async function ouvrirBilan(personne: PersonneRh, annee: number) {
  return agir(async () => rh.ouvrirBilan(personne, { annee }, await contexteCourant()), "Le bilan n'a pas pu être ouvert.");
}

export async function ecrireRubrique(bilanId: string, donnees: FormData) {
  return agir(async () => rh.ecrireRubrique(bilanId, lireFormulaire(donnees), await contexteCourant()), "La rubrique n'a pas pu être enregistrée.", donnees);
}

export async function soumettreBilan(bilanId: string) {
  return agir(async () => rh.soumettreBilan(bilanId, await contexteCourant()), "Le bilan n'a pas pu être soumis.");
}

export async function validerMonBilan(bilanId: string) {
  return agir(async () => rh.validerParLeCollaborateur(bilanId, await contexteCourant()), "Le bilan n'a pas pu être validé.");
}

export async function validerPourLeConsultant(bilanId: string, donnees: FormData) {
  const fichier = await lireFichier(donnees);
  if (!fichier) return { succes: false, message: "Déposez le bilan signé par le consultant." } satisfies ResultatAction;
  return agir(async () => rh.validerPourLeConsultant(bilanId, fichier, await contexteCourant()), "La validation n'a pas pu être enregistrée.", donnees);
}

export async function validerCommeResponsable(bilanId: string) {
  return agir(async () => rh.validerParLeResponsable(bilanId, await contexteCourant()), "Le bilan n'a pas pu être validé.");
}

export async function rouvrirBilan(bilanId: string, donnees: FormData) {
  return agir(async () => rh.rouvrirBilan(bilanId, lireFormulaire(donnees), await contexteCourant()), "Le bilan n'a pas pu être rouvert.", donnees);
}

export async function enregistrerEntretien(personne: PersonneRh, donnees: FormData) {
  const fichier = await lireFichier(donnees);
  return agir(
    async () => rh.enregistrerEntretienParcours(personne, lireFormulaire(donnees), fichier, await contexteCourant()),
    "L'entretien n'a pas pu être enregistré.",
    donnees,
  );
}

export async function ajouterFormation(personne: PersonneRh, donnees: FormData) {
  return agir(async () => rh.ajouterFormation(personne, lireFormulaire(donnees), await contexteCourant()), "La formation n'a pas pu être enregistrée.", donnees);
}

/** 09/12/2026 : une visite médicale et la date de la suivante. */
export async function enregistrerVisite(personne: PersonneRh, donnees: FormData) {
  return agir(async () => rh.enregistrerVisiteMedicale(personne, lireFormulaire(donnees), await contexteCourant()), "La visite n'a pas pu être enregistrée.", donnees);
}

export async function archiverElement(objet: "ENTRETIEN_PARCOURS" | "FORMATION", id: string) {
  return agir(async () => rh.archiverElementRh(objet, id, await contexteCourant()), "L'archivage n'a pas abouti.");
}

export async function modifierDelais(_precedent: ResultatAction | null, donnees: FormData) {
  const resultat = await appelerService(async () => rh.modifierDelaisEntretien(lireFormulaire(donnees), await contexteCourant()), "Les délais n'ont pas pu être enregistrés.");
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/rh");
  rafraichir();
  return { succes: true } satisfies ResultatAction;
}

export async function publierModele(_precedent: ResultatAction | null, donnees: FormData) {
  const resultat = await appelerService(async () => rh.publierModeleBilan(lireFormulaire(donnees), await contexteCourant()), "Le modèle n'a pas pu être publié.");
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/rh");
  return { succes: true } satisfies ResultatAction;
}
