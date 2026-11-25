"use server";

/**
 * Les actions de la carte « Expériences » d'un candidat (lot « Intelligence
 * de compte »). Chacune lit sa saisie, appelle le service et rafraîchit les
 * écrans — le service décide de tout (règle 7).
 */

import { revalidatePath } from "next/cache";
import * as serviceExperiences from "@/lib/services/experiences";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

/** La fiche du candidat, et la carte du compte que l'expérience a pu toucher. */
function rafraichir(candidatId: string) {
  revalidatePath(`/candidats/${candidatId}`);
  revalidatePath("/comptes/[id]", "page");
}

export async function ajouterExperience(
  candidatId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceExperiences.creerExperience(candidatId, lireFormulaire(donnees), await contexteCourant()),
    "L'expérience n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir(candidatId);
  return { succes: true, id: resultat.donnees.id };
}

/** Le point commun des gestes de ligne : appeler, rafraîchir, rendre le résultat. */
async function geste(
  candidatId: string,
  appel: () => Promise<Awaited<ReturnType<typeof serviceExperiences.changerAccordReference>>>,
  messageEchec: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(appel, messageEchec);
  if (!resultat.succes) return resultat;
  rafraichir(candidatId);
  return { succes: true, id: resultat.donnees.id };
}

export async function changerAccordReference(candidatId: string, id: string, accordReference: string) {
  return geste(
    candidatId,
    async () => serviceExperiences.changerAccordReference(id, { accordReference }, await contexteCourant()),
    "L'accord n'a pas pu être enregistré.",
  );
}

export async function rattacherExperience(candidatId: string, id: string, compteId: string | null) {
  return geste(
    candidatId,
    async () => serviceExperiences.rattacherExperienceAuCompte(id, { compteId: compteId ?? "" }, await contexteCourant()),
    "Le rattachement n'a pas pu être enregistré.",
  );
}

export async function creerCompteDepuisExperience(candidatId: string, id: string, decisionRessemblance: string | null) {
  return geste(
    candidatId,
    async () =>
      serviceExperiences.creerCompteDepuisExperience(id, { decisionRessemblance: decisionRessemblance ?? "" }, await contexteCourant()),
    "Le compte n'a pas pu être créé.",
  );
}

export async function rattacherInterlocuteur(candidatId: string, id: string, contactId: string) {
  return geste(
    candidatId,
    async () => serviceExperiences.rattacherInterlocuteur(id, { contactId }, await contexteCourant()),
    "L'interlocuteur n'a pas pu être rattaché.",
  );
}

export async function creerContactCite(candidatId: string, id: string, prenom: string, nom: string) {
  return geste(
    candidatId,
    async () => serviceExperiences.creerContactDepuisInterlocuteur(id, { prenom, nom }, await contexteCourant()),
    "Le contact n'a pas pu être créé.",
  );
}

export async function consignerPriseDeReference(candidatId: string, id: string) {
  return geste(
    candidatId,
    async () => serviceExperiences.consignerPriseDeReference(id, {}, await contexteCourant()),
    "La prise de référence n'a pas pu être consignée.",
  );
}

export async function archiverExperience(candidatId: string, id: string) {
  return geste(
    candidatId,
    async () => serviceExperiences.archiverExperience(id, await contexteCourant()),
    "L'expérience n'a pas pu être archivée.",
  );
}
