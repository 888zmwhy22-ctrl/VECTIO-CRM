"use server";

/**
 * =============================================================================
 *  Actions serveur — Contacts
 * =============================================================================
 *  Transport uniquement : les règles (unicité de l'email, date d'opposition
 *  RGPD, garde-fous d'organigramme) vivent dans `src/lib/services/contacts.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceContacts from "@/lib/services/contacts";
import * as servicePreRemplissage from "@/lib/services/pre-remplissage";
import * as serviceReservations from "@/lib/services/reservations";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

/**
 * Une case à cocher non cochée n'est tout simplement pas envoyée par le
 * navigateur. Sans cette conversion, décocher « opposition RGPD » n'aurait
 * jamais aucun effet : le champ serait absent, donc ignoré. C'est une
 * particularité du formulaire HTML, pas une règle métier : elle reste ici.
 */
function lireFormulaireContact(donnees: FormData): Record<string, unknown> {
  const objet = lireFormulaire(donnees);
  objet.optOut = donnees.get("optOut") === "on" ? "true" : "false";
  for (const cle of Object.keys(objet)) if (cle.startsWith("nouveauCompte_")) delete objet[cle];
  return objet;
}

/**
 * « Créer le compte prospect » (lot « Pré-remplissage ») : les champs du
 * compte à créer, préfixés pour ne pas se mêler à ceux du contact. `null`
 * quand la case n'est pas cochée.
 */
function lireNouveauCompte(donnees: FormData): Record<string, unknown> | null {
  if (donnees.get("nouveauCompte_creer") !== "on") return null;
  return {
    nom: donnees.get("nouveauCompte_nom"),
    typeCompte: donnees.get("nouveauCompte_typeCompte") || undefined,
    marchesPublics: donnees.get("nouveauCompte_marchesPublics") === "on" ? "true" : "false",
    decisionRessemblance: donnees.get("decisionRessemblance") || undefined,
  };
}

/** Lit un export LinkedIn ou un CV déposé, SANS RIEN ÉCRIRE ni garder le fichier. */
export async function lireFichierContact(donnees: FormData) {
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { succes: false as const, message: "Aucun fichier reçu." };
  try {
    return await servicePreRemplissage.lireFichierPourContact(
      { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
      await contexteCourant(),
    );
  } catch (erreur) {
    console.error("Lecture du fichier impossible", erreur);
    return { succes: false as const, message: "Le fichier n'a pas pu être lu : saisissez les champs à la main." };
  }
}

export async function creerContact(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      servicePreRemplissage.creerContactPrerempli(
        lireFormulaireContact(donnees),
        lireNouveauCompte(donnees),
        await contexteCourant(),
      ),
    "Le contact n'a pas pu être enregistré. Réessayez.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  const contact = resultat.donnees;
  revalidatePath("/comptes");
  revalidatePath("/");
  if (contact.compteId) revalidatePath(`/comptes/${contact.compteId}`);
  return { succes: true, id: contact.id };
}

/**
 * Lot « Flunter » : le même formulaire, parti d'un appel vers un inconnu. Le
 * service crée par la voie ordinaire, puis consigne l'appel sur la fiche.
 * Liée à sa ligne par `.bind(null, appelId)` (pièges connus d'AGENTS.md).
 */
export async function creerContactDepuisAppelFlunter(
  appelId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const { creerContactDepuisAppel } = await import("@/lib/services/flunter-inconnus");
  const resultat = await appelerService(
    async () => creerContactDepuisAppel(appelId, lireFormulaireContact(donnees), lireNouveauCompte(donnees), await contexteCourant()),
    "Le contact n'a pas pu être enregistré. Réessayez.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/comptes");
  revalidatePath("/utilisateur/connexions");
  if (resultat.donnees.compteId) revalidatePath(`/comptes/${resultat.donnees.compteId}`);
  return { succes: true, id: resultat.donnees.id };
}

/**
 * 18/12/2026 : le même formulaire, parti d'un invité inconnu d'un rendez-vous
 * Outlook. Le service relit l'agenda, crée par la voie ordinaire, puis
 * consigne le P+ sur la fiche. Liée par `.bind(null, sourceId, adresse)`.
 */
export async function creerContactDepuisRdvOutlook(
  sourceId: string,
  adresse: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const { creerContactDepuisRdvOutlook: creer } = await import("@/lib/services/rdv-outlook-inconnus");
  const resultat = await appelerService(
    async () => creer(sourceId, adresse, lireFormulaireContact(donnees), lireNouveauCompte(donnees), await contexteCourant()),
    "Le contact n'a pas pu être enregistré. Réessayez.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/");
  revalidatePath("/comptes");
  if (resultat.donnees.compteId) revalidatePath(`/comptes/${resultat.donnees.compteId}`);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierContact(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceContacts.modifierContact(
        id,
        lireFormulaireContact(donnees),
        await contexteCourant(),
      ),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  const { contact, compteIdPrecedent } = resultat.donnees;
  revalidatePath("/comptes");
  revalidatePath(`/contacts/${id}`);
  revalidatePath("/");
  if (compteIdPrecedent) revalidatePath(`/comptes/${compteIdPrecedent}`);
  if (contact.compteId) revalidatePath(`/comptes/${contact.compteId}`);
  return { succes: true, id };
}

/** Menu rapide de statut sur la fiche contact. */
export async function changerStatutContact(
  id: string,
  statut: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceContacts.changerStatutContact(id, { statut }, await contexteCourant()),
    "Le statut n'a pas pu être modifié.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/comptes");
  revalidatePath(`/contacts/${id}`);
  revalidatePath("/");
  return { succes: true, id };
}

export async function archiverContact(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceContacts.archiverContact(id, await contexteCourant()),
    "Le contact n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichirContact(id, resultat.donnees.compteId);
  return { succes: true, id };
}

export async function restaurerContact(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceContacts.restaurerContact(id, await contexteCourant()),
    "Le contact n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichirContact(id, resultat.donnees.compteId);
  return { succes: true, id };
}

/** Un contact archivé ou restauré apparaît ou disparaît aussi des listes. */
function rafraichirContact(id: string, compteId: string | null) {
  revalidatePath("/comptes");
  revalidatePath(`/contacts/${id}`);
  revalidatePath("/listes");
  revalidatePath("/");
  if (compteId) revalidatePath(`/comptes/${compteId}`);
}

/**
 * Lot 14 : lève la réservation d'un contact (« Suivi par X jusqu'au… »). Le
 * service décide qui en a le droit et journalise.
 */
export async function libererReservationContact(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceReservations.libererReservation(id, await contexteCourant()),
    "La réservation n'a pas pu être levée.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath(`/contacts/${id}`);
  revalidatePath("/prospection");
  return { succes: true, id, message: "Réservation levée : le contact revient dans le mode appel de chacun." };
}

/**
 * Édition sur place dans les listes (10/12/2026) : un champ courant, modifié
 * dans la case du tableau. La liste où l'on est (`/listes/<id>`, Comptes &
 * contacts) se rafraîchit, ainsi que la fiche.
 */
export async function modifierChampContactSurPlace(id: string, champ: string, valeur: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceContacts.modifierChampContact(id, { champ, valeur }, await contexteCourant()),
    "La modification n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/comptes");
  revalidatePath("/listes/[id]", "page");
  revalidatePath(`/contacts/${id}`);
  return { succes: true, id };
}

/**
 * Les SOCIÉTÉS d'un contact, changées d'un geste (11/12/2026) : sur la fiche,
 * dans Comptes & contacts, une liste ou le Mode appel. Le service décide
 * (sociétés que l'on porte, une au moins, rien en « voir comme »).
 */
export async function modifierSocietesContactSurPlace(id: string, societes: string[]): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceContacts.modifierSocietesContact(id, { societes }, await contexteCourant()),
    "Les sociétés n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/comptes");
  revalidatePath("/listes/[id]", "page");
  revalidatePath("/prospection/appel");
  revalidatePath(`/contacts/${id}`);
  return { succes: true, id };
}

/**
 * « Relancer » en un clic (10/12/2026) : J+7 ouvrés à 9 h, sans formulaire.
 * Rend la date pour que le bouton la dise ; une relance déjà ouverte n'est
 * pas doublée (le service le décide).
 */
export async function relancerContactEnUnClic(
  id: string,
): Promise<{ succes: true; echeanceLe: string; dejaPrevue: boolean } | { succes: false; message: string }> {
  const { relancerContact } = await import("@/lib/services/taches");
  const resultat = await appelerService(
    async () => relancerContact(id, await contexteCourant()),
    "La relance n'a pas pu être posée.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };

  revalidatePath("/comptes");
  revalidatePath("/listes/[id]", "page");
  revalidatePath(`/contacts/${id}`);
  revalidatePath("/taches");
  return {
    succes: true,
    echeanceLe: resultat.donnees.tache.echeanceLe.toISOString(),
    dejaPrevue: resultat.donnees.dejaPrevue,
  };
}

/** « + Interlocuteur » du mode appel : un contact créé sur le compte appelé. */
export async function ajouterInterlocuteur(
  compteId: string,
  champs: { prenom: string; nom: string; intitulePoste: string; telephone: string; email: string },
): Promise<{ succes: true; id: string } | { succes: false; message: string }> {
  const resultat = await appelerService(
    async () => serviceContacts.creerInterlocuteur(compteId, champs, await contexteCourant()),
    "L'interlocuteur n'a pas pu être créé.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/prospection/appel");
  revalidatePath(`/comptes/${compteId}`);
  revalidatePath("/comptes");
  return { succes: true, id: resultat.donnees.id };
}
