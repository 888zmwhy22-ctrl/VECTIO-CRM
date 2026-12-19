"use server";

/**
 * Actions serveur de Ma journée — un RDV pris via Flunter, confirmé en P+
 * (10/12/2026). L'action lit la saisie, appelle le service, rafraîchit ;
 * c'est le service qui décide (règle 7).
 */

import { revalidatePath } from "next/cache";
import { appelerService } from "@/lib/actions-serveur";
import { confirmerRdvFlunter as confirmer, marquerRdvFlunterDejaConsigne as marquerDejaConsigne } from "@/lib/services/rdv-flunter";
import { relireAppelsFlunterSiDu } from "@/lib/services/flunter-envoi";
import {
  confirmerRdvOutlook as confirmerOutlook,
  lireRdvOutlookAConfirmer as lireRdvOutlook,
  type LectureRdvOutlook,
} from "@/lib/services/rdv-outlook";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

/** La lecture telle qu'elle traverse vers l'écran : les dates en texte ISO. */
type AvecDateTexte<T> = T extends { date: Date } ? Omit<T, "date"> & { date: string } : T;
export type LectureRdvOutlookEcran =
  | Exclude<LectureRdvOutlook, { etat: "ok" }>
  | (Omit<Extract<LectureRdvOutlook, { etat: "ok" }>, "lignes" | "inconnus"> & {
      lignes: AvecDateTexte<Extract<LectureRdvOutlook, { etat: "ok" }>["lignes"][number]>[];
      inconnus: AvecDateTexte<Extract<LectureRdvOutlook, { etat: "ok" }>["inconnus"][number]>[];
    });

export async function confirmerRdvFlunter(entree: {
  contactId: string;
  dateRendezVous: string;
  compteRendu?: string;
  /** « Consigner quand même » après un rendez-vous proche signalé (19/12/2026). */
  confirmerDoublon?: boolean;
}): Promise<ResultatAction> {
  const resultat = await appelerService(async () => {
    const r = await confirmer(entree, await contexteCourant());
    return r.succes ? { succes: true as const, donnees: null } : r;
  }, "Le rendez-vous n'a pas pu être enregistré.");
  if (!resultat.succes) return resultat;
  revalidatePath("/");
  revalidatePath("/tableau-de-bord");
  revalidatePath(`/contacts/${entree.contactId}`);
  return { succes: true, message: "Rendez-vous consigné en P+." };
}

/** « C'est déjà fait » : écarte l'alerte sans créer de P+ (15/12/2026). */
export async function marquerRdvFlunterDejaConsigne(contactId: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => marquerDejaConsigne(contactId, await contexteCourant()),
    "Le rendez-vous n'a pas pu être marqué comme déjà consigné.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/");
  revalidatePath("/tableau-de-bord");
  revalidatePath(`/contacts/${contactId}`);
  return { succes: true, message: "Marqué comme déjà consigné." };
}

/**
 * La relecture automatique des appels Flunter (règle 25), APRÈS l'affichage
 * de Ma journée ou du Mode appel (11/12/2026). Une action serveur explicite,
 * attendue jusqu'au bout : l'import n'est pas un geste lancé puis abandonné à
 * la fin de la requête. Le service ne lève jamais, refuse en « voir comme » et
 * laisse la base refuser avant cinq minutes ; une panne se tait. Rend vrai
 * quand des appels ont été relus, pour que l'écran se rafraîchisse.
 */
export async function relireMesAppelsFlunter(): Promise<boolean> {
  try {
    return await relireAppelsFlunterSiDu(await contexteCourant(), { maintenant: new Date() });
  } catch {
    return false;
  }
}

/**
 * Les rendez-vous de l'agenda Outlook à confirmer (18/12/2026), lus APRÈS
 * l'affichage de Ma journée : la page ne les attend pas. Rend des dates en
 * texte ISO (elles traversent la frontière client). Ne lève jamais : une
 * panne devient un état affiché.
 */
export async function lireMesRdvOutlook(): Promise<LectureRdvOutlookEcran> {
  try {
    const lecture = await lireRdvOutlook(await contexteCourant());
    if (lecture.etat !== "ok") return lecture;
    return {
      ...lecture,
      lignes: lecture.lignes.map((ligne) => ({ ...ligne, date: ligne.date.toISOString() })),
      inconnus: lecture.inconnus.map((ligne) => ({ ...ligne, date: ligne.date.toISOString() })),
    };
  } catch {
    return { etat: "erreur", message: "La lecture de votre agenda Outlook n'a pas abouti." };
  }
}

/** « Consigner le P+ » d'un rendez-vous Outlook : sa date (pré-remplie depuis l'agenda) et une note. */
export async function confirmerRdvOutlook(entree: {
  sourceId: string;
  dateRendezVous?: string;
  compteRendu?: string;
  prochaineActionTitre?: string;
  prochaineActionEcheanceLe?: string;
  confirmerDoublon?: boolean;
}): Promise<ResultatAction> {
  const resultat = await appelerService(async () => {
    const r = await confirmerOutlook(entree, await contexteCourant());
    return r.succes ? { succes: true as const, donnees: r.donnees.contactId } : r;
  }, "Le rendez-vous n'a pas pu être enregistré.");
  if (!resultat.succes) return resultat;
  revalidatePath("/");
  revalidatePath("/tableau-de-bord");
  if (resultat.donnees) revalidatePath(`/contacts/${resultat.donnees}`);
  return { succes: true, message: "Rendez-vous consigné en P+." };
}

/**
 * « Ignorer » ou « Déjà consigné » (18/12/2026) : le rendez-vous quitte la
 * liste et n'y revient plus. Aucun échange n'est créé.
 */
export async function ecarterRdvOutlook(entree: { sourceId: string; issue: "IGNORE" | "DEJA_CONSIGNE" }): Promise<ResultatAction> {
  const { ecarterRdvOutlook: ecarter } = await import("@/lib/services/rdv-outlook-inconnus");
  const resultat = await appelerService(
    async () => ecarter(entree, await contexteCourant()),
    "Le rendez-vous n'a pas pu être écarté.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/");
  return { succes: true, message: entree.issue === "IGNORE" ? "Rendez-vous ignoré." : "Marqué comme déjà consigné." };
}

/** Les fiches à proposer pour « Lier à une fiche » : une lecture, jamais levée. */
export async function chercherContactsALier(saisie: string) {
  const { chercherContactsALier: chercher } = await import("@/lib/services/rdv-outlook-inconnus");
  try {
    return await chercher(saisie, await contexteCourant());
  } catch {
    return [];
  }
}

/** « Lier à une fiche » : le P+ sur la fiche choisie, et l'adresse si elle manque. */
export async function lierRdvOutlook(entree: {
  sourceId: string;
  adresse: string;
  contactId: string;
  confirmerDoublon?: boolean;
}): Promise<ResultatAction> {
  const { lierRdvOutlook: lier } = await import("@/lib/services/rdv-outlook-inconnus");
  const resultat = await appelerService(async () => {
    const r = await lier(entree, await contexteCourant());
    return r.succes ? { succes: true as const, donnees: r.donnees.email } : r;
  }, "Le rendez-vous n'a pas pu être lié à cette fiche.");
  if (!resultat.succes) return resultat;
  revalidatePath("/");
  revalidatePath("/tableau-de-bord");
  revalidatePath(`/contacts/${entree.contactId}`);
  return {
    succes: true,
    message:
      resultat.donnees === "ECRIT"
        ? "Rendez-vous consigné en P+, et l'adresse ajoutée à la fiche : le prochain sera reconnu tout seul."
        : "Rendez-vous consigné en P+. La fiche avait déjà un email : il est conservé.",
  };
}
