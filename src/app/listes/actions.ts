"use server";

/**
 * =============================================================================
 *  Actions serveur — Listes de prospection
 * =============================================================================
 *  Transport uniquement : les règles — dont le garde-fou RGPD qui interdit
 *  d'ajouter un contact opposé au démarchage — vivent dans
 *  `src/lib/services/listes.ts`.
 * =============================================================================
 */

import { AUCUN_FILTRE_COMPOSITION, type FiltresComposition } from "@/lib/filtres-composition";
import { revalidatePath } from "next/cache";
import * as serviceActivites from "@/lib/services/activites";
import * as serviceContacts from "@/lib/services/contacts";
import * as serviceListes from "@/lib/services/listes";
import * as serviceTaches from "@/lib/services/taches";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function creerListe(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceListes.creerListe(lireFormulaire(donnees), await contexteCourant()),
    "La liste n'a pas pu être créée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/listes");
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierListe(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceListes.modifierListe(id, lireFormulaire(donnees), await contexteCourant()),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  revalidatePath("/listes");
  revalidatePath(`/listes/${id}`);
  return { succes: true, id };
}

export async function supprimerListe(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceListes.supprimerListe(id, await contexteCourant()),
    "La liste n'a pas pu être supprimée.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/listes");
  revalidatePath("/comptes");
  return { succes: true };
}

/**
 * Case à cocher « membre de cette liste » de la fiche contact. `quandMeme`
 * (« Ajouter quand même », 18/12/2026) décoche toutes les cases de la porte :
 * seule l'opposition refuse encore. Un refus dit s'il est « inclusible ».
 */
export async function basculerContactDansListe(
  contactId: string,
  listeId: string,
  present: boolean,
  quandMeme = false,
): Promise<ResultatAction & { inclusible?: boolean }> {
  const resultat = await appelerService(
    async () =>
      serviceListes.basculerContactDansListe(
        { contactId, listeId, present, ...(quandMeme ? { filtres: AUCUN_FILTRE_COMPOSITION } : {}) },
        await contexteCourant(),
      ),
    "L'opération a échoué.",
  );
  if (!resultat.succes) {
    const filtre = "filtre" in resultat ? resultat.filtre : null;
    return { succes: false, message: resultat.message, inclusible: Boolean(filtre) };
  }

  revalidatePath("/listes");
  revalidatePath(`/listes/${listeId}`);
  revalidatePath(`/contacts/${contactId}`);
  return { succes: true };
}

// -----------------------------------------------------------------------------
//  La vue de travail (lot 9b) — agir depuis la ligne, sans ouvrir la fiche
// -----------------------------------------------------------------------------
//  QUATRE GESTES, QUATRE APPELS DE SERVICE. Rien de métier ici : le cold call
//  passe par `creerActivite`, qui décide seul de la marche de l'entonnoir
//  (COLD_CALL ou P+ selon que le compte est prospect ou client) et fait
//  avancer le statut du contact ; la relance passe par `creerTache`. L'écran
//  ne connaît aucune de ces règles, et c'est ce qui les rend vraies aussi pour
//  l'API et l'assistant IA.
//
//  CHAQUE ACTION EST LIÉE À SA LIGNE PAR `.bind(null, …)` : une fonction
//  fléchée fabriquée dans un composant serveur ne traverse pas la frontière
//  vers un composant client, et le typecheck ne l'attrape pas — seul l'écran
//  le dit (« pièges connus » d'AGENTS.md).

/** Rafraîchit les écrans qu'un geste de prospection change. */
function rafraichir(listeId: string, contactId: string): void {
  revalidatePath(`/listes/${listeId}`);
  revalidatePath(`/contacts/${contactId}`);
}

/**
 * L'instant présent, au format qu'attendent les schémas : « AAAA-MM-JJTHH:mm ».
 *
 * PAS UN `Date`, ET C'EST LE PIÈGE D'AGENTS.md : `schemaActivite` lit sa date
 * avec `z.string().transform(versDateLocale)`. Un objet `Date` passé tel quel
 * est REFUSÉ, et le refus arrive sous la forme « Certains champs sont
 * invalides » — un message qui n'envoie chercher nulle part. Le typecheck ne
 * l'attrape pas (l'entrée d'un service est `unknown`, par construction) : seul
 * l'écran le dit, et il l'a dit.
 *
 * EN HEURE LOCALE, comme le ferait un `<input type="datetime-local">` :
 * `toISOString()` renverrait l'heure de Greenwich, donc la VEILLE après 23 h
 * en France — un cold call passé le 4 au soir serait consigné le 3.
 */
function maintenantLocal(): string {
  const maintenant = new Date();
  const local = new Date(maintenant.getTime() - maintenant.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

/**
 * Le cold call en un clic.
 *
 * LE SUJET EST ÉCRIT ICI parce que le service l'exige et qu'il n'y a personne
 * pour le saisir : c'est tout l'intérêt du geste. Il reste modifiable depuis
 * la fiche, et le compte rendu se remplit plus tard (principe 1 : une saisie
 * doit rapporter plus qu'elle ne coûte).
 */
export async function noterColdCall(
  listeId: string,
  contactId: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceActivites.creerActivite(
        {
          type: "APPEL",
          sens: "SORTANT",
          sujet: "Appel de prospection",
          // L'instant présent, et non une date saisie : on consigne l'appel
          // qu'on vient de passer.
          dateActivite: maintenantLocal(),
          contactId,
        },
        await contexteCourant(),
      ),
    "L'appel n'a pas pu être consigné.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(listeId, contactId);
  revalidatePath("/echanges");
  return { succes: true, id: resultat.donnees.id };
}

/** Le menu de statut de la ligne. */
export async function changerStatutDepuisListe(
  listeId: string,
  contactId: string,
  statut: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceContacts.changerStatutContact(contactId, { statut }, await contexteCourant()),
    "Le statut n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(listeId, contactId);
  return { succes: true, id: contactId };
}

/** La colonne « Information » : le commentaire du contact, modifié en ligne. */
export async function changerInformation(
  listeId: string,
  contactId: string,
  notes: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceContacts.changerNotesContact(contactId, { notes }, await contexteCourant()),
    "L'information n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(listeId, contactId);
  return { succes: true, id: contactId };
}

/**
 * La relance datée (principe 3 : une prochaine action datée sur tout compte
 * actif — c'est elle qui rend le pilotage possible).
 */
export async function poserRelance(
  listeId: string,
  contactId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceTaches.creerTache(
        { ...lireFormulaire(donnees), contactId },
        await contexteCourant(),
      ),
    "La relance n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(listeId, contactId);
  revalidatePath("/taches");
  return { succes: true, id: resultat.donnees.id };
}

/**
 * Lot « Flunter » : envoyer la liste en campagne d'appel. Le service décide
 * de tout (interrupteur, clé, qui part et qui ne part pas). Depuis le
 * 14/12/2026, UN APPEL = UN LOT (`depuis` : le rang où reprendre) : l'écran
 * enchaîne les lots, chacun bien sous la coupure d'Azure.
 */
export async function envoyerListeVersFlunter(listeId: string, depuis: number = 0) {
  const { envoyerListeAFlunter } = await import("@/lib/services/flunter-envoi");
  const rang = Number.isInteger(depuis) && depuis >= 0 ? depuis : 0;
  const resultat = await appelerService(
    async () => envoyerListeAFlunter(listeId, await contexteCourant(), { depuis: rang }),
    "L'envoi à Flunter n'a pas abouti.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  // Rafraîchir la page à chaque lot la ferait relire pendant l'envoi : une
  // seule fois, à la fin.
  if (resultat.donnees.suivant === null) revalidatePath(`/listes/${listeId}`);
  return { succes: true as const, bilan: resultat.donnees };
}

/**
 * Comptes & contacts : les contacts cochés entrent dans une liste d'un geste.
 * Le bilan nomme chaque contact écarté et pourquoi.
 */
export async function ajouterContactsAListeEnMasse(listeId: string, contactIds: string[], filtres?: FiltresComposition) {
  const resultat = await appelerService(
    async () => serviceListes.ajouterContactsAListe(listeId, contactIds, await contexteCourant(), new Date(), filtres),
    "L'ajout à la liste n'a pas abouti.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath(`/listes/${listeId}`);
  revalidatePath("/listes");
  revalidatePath("/comptes");
  return { succes: true as const, bilan: resultat.donnees };
}

/**
 * Retirer ou déplacer plusieurs contacts d'une liste (audit « moins de
 * clics », ligne 13) : `versListeId` vide retire, sinon déplace.
 */
export async function sortirContactsDeListeEnMasse(depuisListeId: string, versListeId: string | null, contactIds: string[]) {
  const resultat = await appelerService(
    async () => serviceListes.sortirContactsDeListe({ depuisListeId, versListeId, contactIds }, await contexteCourant()),
    "La liste n'a pas pu être modifiée.",
  );
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  revalidatePath(`/listes/${depuisListeId}`);
  if (versListeId) revalidatePath(`/listes/${versListeId}`);
  revalidatePath("/listes");
  return { succes: true as const, bilan: resultat.donnees };
}

/* -----------------------------------------------------------------------------
 * Lot « Listes par BM » (16/12/2026) : le BM d'une liste, sa fin, la
 * répartition. Transport seulement : les droits, la règle « une seule liste
 * active » et l'interrupteur vivent dans `services/listes-par-bm.ts` et
 * `services/repartition.ts`.
 * -------------------------------------------------------------------------- */

export async function apercuChangementBm(listeId: string, bmId: string) {
  const { apercuChangementDeBm } = await import("@/lib/services/listes-par-bm");
  return appelerService(async () => apercuChangementDeBm(listeId, bmId, await contexteCourant()), "L'aperçu n'a pas abouti.");
}

export async function changerBmDeLaListe(listeId: string, bmId: string) {
  const service = await import("@/lib/services/listes-par-bm");
  const resultat = await appelerService(
    async () => service.changerBmDeLaListe(listeId, bmId, await contexteCourant()),
    "Le BM de la liste n'a pas pu être changé.",
  );
  if (resultat.succes) {
    revalidatePath("/listes");
    revalidatePath(`/listes/${listeId}`);
  }
  return resultat;
}

/** Lot « Listes par BM » 2 : retirer de Flunter, tout de suite, les contacts sortis de la liste. */
export async function retirerSortisDeFlunter(listeId: string) {
  const service = await import("@/lib/services/listes-par-bm");
  const resultat = await appelerService(
    async () => service.retirerLesSortisDeFlunter(listeId, await contexteCourant()),
    "Le retrait des contacts de la campagne Flunter n'a pas abouti.",
  );
  if (resultat.succes) revalidatePath(`/listes/${listeId}`);
  return resultat;
}

export async function terminerOuRouvrirListe(listeId: string, terminer: boolean) {
  const service = await import("@/lib/services/listes-par-bm");
  const resultat = await appelerService(
    async () =>
      terminer
        ? service.terminerListe(listeId, await contexteCourant()).then((r) => (r.succes ? { ...r, donnees: { id: r.donnees.id, ecartes: [] } } : r))
        : service.rouvrirListe(listeId, await contexteCourant()),
    terminer ? "La liste n'a pas pu être terminée." : "La liste n'a pas pu être rouverte.",
  );
  if (resultat.succes) {
    revalidatePath("/listes");
    revalidatePath(`/listes/${listeId}`);
  }
  return resultat;
}

/** « Terminer plusieurs listes » : l'aperçu (`ecrire: false`), puis le geste. */
export async function terminerListesEnMasse(listeIds: string[], ecrire: boolean) {
  const service = await import("@/lib/services/listes-par-bm");
  const resultat = await appelerService(
    async () => service.terminerListesEnMasse(listeIds, await contexteCourant(), { ecrire }),
    "Les listes n'ont pas pu être terminées.",
  );
  if (resultat.succes && ecrire) revalidatePath("/listes");
  return resultat;
}

export async function apercuRepartition(entree: unknown) {
  const service = await import("@/lib/services/repartition");
  return appelerService(async () => service.apercuRepartition(entree, await contexteCourant()), "L'aperçu n'a pas abouti.");
}

export async function executerRepartition(entree: unknown) {
  const service = await import("@/lib/services/repartition");
  const resultat = await appelerService(
    async () => service.executerRepartition(entree, await contexteCourant()),
    "La répartition n'a pas abouti.",
  );
  if (resultat.succes) {
    revalidatePath("/listes");
    revalidatePath("/comptes");
    revalidatePath("/prospection/appel");
  }
  return resultat;
}
