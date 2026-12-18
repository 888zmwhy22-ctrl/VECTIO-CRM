"use server";

/**
 * =============================================================================
 *  Actions serveur — Base de prospection et mode appel (lot 10c)
 * =============================================================================
 *  Transport uniquement : ce qu'un appel écrit, et pourquoi, vit dans
 *  `services/appels.ts` ; ce qu'un filtre enregistré garde, dans
 *  `services/filtres-prospection.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as serviceAppels from "@/lib/services/appels";
import * as serviceFiltres from "@/lib/services/filtres-prospection";
import * as serviceListesSelection from "@/lib/services/listes-selection";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";
import type { FiltresComposition } from "@/lib/filtres-composition";

/**
 * « Enregistrer et contact suivant ».
 *
 * `suite` est l'adresse de la session SANS le contact en cours : une fois
 * l'appel consigné, il n'est plus « restant », et la session ouvre d'elle-même
 * le suivant. L'adresse est construite par la page, jamais lue du formulaire —
 * un champ caché modifié n'enverrait personne ailleurs.
 */
export async function enregistrerAppel(
  suite: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceAppels.enregistrerResultatAppel(lireFormulaire(donnees), await contexteCourant()),
    "L'appel n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  const contactId = String(donnees.get("contactId") ?? "");
  revalidatePath(`/contacts/${contactId}`);
  revalidatePath("/tableau-de-bord");
  revalidatePath("/echanges");
  revalidatePath("/taches");
  // Une adresse interne seulement : la page la fabrique, mais une action
  // serveur est une requête POST qu'on peut forger.
  redirect(suite.startsWith("/prospection/appel") ? suite : "/prospection/appel");
}

export async function enregistrerFiltre(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceFiltres.enregistrerFiltreProspection(lireFormulaire(donnees), await contexteCourant()),
    "Le filtre n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/prospection");
  return { succes: true, id: resultat.donnees.id };
}

export async function supprimerFiltre(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceFiltres.supprimerFiltreProspection(id, await contexteCourant()),
    "Le filtre n'a pas pu être supprimé.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/prospection");
  return { succes: true };
}

/**
 * « Nouvelle liste depuis cette sélection » (11/12/2026) : les critères de
 * l'adresse — du Mode appel ou de l'onglet Contacts — deviennent une liste. Le bilan nomme chaque contact écarté.
 */
export async function creerListeDepuisSelection(
  nom: string,
  requete: string,
  depuis: "appel" | "contacts" = "appel",
  filtres?: FiltresComposition,
) {
  // Deux portes, un seul cœur : le Mode appel lit `selectionnerProspects`,
  // l'onglet Contacts de Comptes & contacts lit `listerContacts`.
  const creer =
    depuis === "contacts" ? serviceListesSelection.creerListeDepuisContacts : serviceListesSelection.creerListeDepuisSelection;
  const resultat = await appelerService(
    async () => creer({ nom, requete, filtres }, await contexteCourant()),
    "La liste n'a pas pu être créée.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/listes");
  revalidatePath(depuis === "contacts" ? "/comptes" : "/prospection/appel");
  return { succes: true as const, bilan: resultat.donnees };
}

/**
 * « Ajouter depuis la base » (11/12/2026) : les filtres de l'onglet Contacts
 * remplissent une liste EXISTANTE. Même cœur que la création ; le bilan dit
 * les ajoutés, les écartés nommés et les déjà présents.
 */
export async function ajouterALaListeDepuisContacts(listeId: string, requete: string, filtres?: FiltresComposition) {
  const resultat = await appelerService(
    async () => serviceListesSelection.ajouterALaListeDepuisContacts({ listeId, requete, filtres }, await contexteCourant()),
    "Les contacts n'ont pas pu être ajoutés.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/listes");
  revalidatePath(`/listes/${listeId}`);
  revalidatePath("/comptes");
  return { succes: true as const, bilan: resultat.donnees };
}

/**
 * « Ajouter quand même » (18/12/2026) : les contacts qu'une case a écartés
 * entrent d'un clic. Le service revérifie tout ; l'opposition reste exclue.
 */
export async function ajouterEcartesALaListe(listeId: string, contactIds: string[]) {
  const resultat = await appelerService(
    async () => serviceListesSelection.ajouterEcartesALaListe({ listeId, contactIds }, await contexteCourant()),
    "Les contacts n'ont pas pu être ajoutés.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath("/listes");
  revalidatePath(`/listes/${listeId}`);
  return { succes: true as const, bilan: resultat.donnees };
}
