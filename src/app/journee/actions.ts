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

/** « Consigner le P+ » d'un rendez-vous Outlook : compte rendu et prochaine action. */
export async function confirmerRdvOutlook(entree: {
  sourceId: string;
  compteRendu?: string;
  prochaineActionTitre?: string;
  prochaineActionEcheanceLe?: string;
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
