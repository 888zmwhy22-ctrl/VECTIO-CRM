"use server";

/**
 * =============================================================================
 *  Actions serveur — Activités et tâches
 * =============================================================================
 *  Ces deux objets partagent un fichier d'actions parce qu'ils sont toujours
 *  manipulés ensemble à l'écran : on consigne un appel (activité) et, dans la
 *  foulée, on programme la relance (tâche). Leurs règles, elles, vivent dans
 *  deux services distincts : `activites.ts` et `taches.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceActivites from "@/lib/services/activites";
import * as serviceTaches from "@/lib/services/taches";
import type { Rattachements } from "@/lib/services/activites";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

/**
 * Rafraîchit toutes les fiches où l'élément apparaît. Une activité peut être
 * visible sur trois écrans à la fois (contact, entreprise, besoin) : les
 * oublier laisserait l'utilisateur devant une page qui ment.
 */
function rafraichirRattachements(...listes: Rattachements[]) {
  for (const liens of listes) {
    if (liens.contactId) revalidatePath(`/contacts/${liens.contactId}`);
    if (liens.compteId) revalidatePath(`/comptes/${liens.compteId}`);
    if (liens.besoinId) revalidatePath(`/besoins/${liens.besoinId}`);
    if (liens.candidatId) revalidatePath(`/candidats/${liens.candidatId}`);
  }
  revalidatePath("/taches");
  revalidatePath("/");
}

// -----------------------------------------------------------------------------
//  Activités
// -----------------------------------------------------------------------------

export async function creerActivite(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceActivites.creerActivite(lireFormulaire(donnees), await contexteCourant()),
    "L'activité n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirRattachements(resultat.donnees);
  // Le statut du contact a pu avancer automatiquement : la liste le montre.
  revalidatePath("/comptes");
  return { succes: true, id: resultat.donnees.id };
}

/**
 * Corriger un échange saisi à la main (14/12/2026) : le formulaire de la
 * ligne de l'historique. Le service décide de tout — échange remonté, autre
 * registre, « voir comme » —, l'action ne fait que lire et rafraîchir.
 */
export async function corrigerActivite(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceActivites.modifierActivite(id, lireFormulaire(donnees), await contexteCourant()),
    "L'échange n'a pas pu être corrigé.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirRattachements(resultat.donnees);
  revalidatePath("/tableau-de-bord");
  return { succes: true, id };
}

/**
 * L'issue d'un rendez-vous pris (lot 10a) : réalisé — avec compte rendu et
 * prochaine action —, annulé ou non honoré. Le geste de la relance.
 */
export async function conclureRendezVous(
  id: string,
  details: {
    issue: string;
    compteRendu?: string;
    prochaineActionTitre?: string;
    prochaineActionEcheanceLe?: string;
  },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceActivites.conclureRendezVous(id, details, await contexteCourant()),
    "L'issue du rendez-vous n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;

  rafraichirRattachements(resultat.donnees);
  revalidatePath("/tableau-de-bord");
  return { succes: true, id };
}

/**
 * Changer l'auteur d'un échange (23/12/2026) : le menu de la ligne de
 * l'historique, réservé aux Founders. Le service décide de tout — permission,
 * équipe, « voir comme », activité archivée.
 */
export async function changerAuteurActivite(id: string, auteurId: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceActivites.reassignerAuteurActivite(id, auteurId, await contexteCourant()),
    "L'auteur de l'échange n'a pas pu être changé.",
  );
  if (!resultat.succes) return resultat;

  rafraichirRattachements(resultat.donnees.activite);
  revalidatePath("/tableau-de-bord");
  revalidatePath("/listes");
  return { succes: true, id };
}

export async function archiverActivite(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceActivites.archiverActivite(id, await contexteCourant()),
    "L'activité n'a pas pu être archivée.",
  );
  if (!resultat.succes) return resultat;

  rafraichirRattachements(resultat.donnees);
  return { succes: true, id };
}

export async function restaurerActivite(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceActivites.restaurerActivite(id, await contexteCourant()),
    "L'activité n'a pas pu être restaurée.",
  );
  if (!resultat.succes) return resultat;

  rafraichirRattachements(resultat.donnees);
  return { succes: true, id };
}

// -----------------------------------------------------------------------------
//  Tâches
// -----------------------------------------------------------------------------

export async function creerTache(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceTaches.creerTache(lireFormulaire(donnees), await contexteCourant()),
    "La tâche n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirRattachements(resultat.donnees);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierTache(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceTaches.modifierTache(id, lireFormulaire(donnees), await contexteCourant()),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirRattachements(resultat.donnees.tache, resultat.donnees.rattachementsPrecedents);
  return { succes: true, id };
}

/**
 * Corrige une tâche depuis la liste où elle s'affiche.
 *
 * Quatre champs seulement, et c'est le SERVICE qui le décide : une tâche se
 * montre dans sept écrans dont aucun ne charge la personne assignée, si bien
 * qu'un remplacement complet depuis l'un d'eux la détacherait (voir
 * `corrigerTache`).
 */
export async function corrigerTache(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceTaches.corrigerTache(id, lireFormulaire(donnees), await contexteCourant()),
    "La correction n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirRattachements(resultat.donnees);
  return { succes: true, id };
}

/** Coche ou décoche une tâche depuis une liste, sans ouvrir de formulaire. */
export async function basculerTache(
  id: string,
  faite: boolean,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceTaches.basculerTache(id, { faite }, await contexteCourant()),
    "La tâche n'a pas pu être mise à jour.",
  );
  if (!resultat.succes) return resultat;

  rafraichirRattachements(resultat.donnees);
  return { succes: true, id };
}

export async function archiverTache(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceTaches.archiverTache(id, await contexteCourant()),
    "La tâche n'a pas pu être archivée.",
  );
  if (!resultat.succes) return resultat;

  rafraichirRattachements(resultat.donnees);
  return { succes: true, id };
}

export async function restaurerTache(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceTaches.restaurerTache(id, await contexteCourant()),
    "La tâche n'a pas pu être restaurée.",
  );
  if (!resultat.succes) return resultat;

  rafraichirRattachements(resultat.donnees);
  return { succes: true, id };
}
