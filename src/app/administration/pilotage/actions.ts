"use server";

/**
 * =============================================================================
 *  Actions serveur — Réglages du pilotage (lot 10a)
 * =============================================================================
 *  Transport uniquement : les règles vivent dans
 *  `src/lib/services/reglages-pilotage.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceReglages from "@/lib/services/reglages-pilotage";
import * as serviceCalendrier from "@/lib/services/calendrier";
import * as serviceConversion from "@/lib/services/conversion-objectifs";
import * as serviceArrondi from "@/lib/services/arrondi-objectifs";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

type Seuils = { seuilBesoinsPause: string; seuilRdvTroisSemaines: string; seuilAppelsParJour: string };

/** Lot 10d : les probabilités d'aboutir par étape, en pourcents. */
type Probabilites = {
  probabiliteOuvert: string;
  probabiliteShoote: string;
  probabiliteRt: string;
  probabiliteRPlus: string;
};

export async function modifierReglageGeneral(
  entree: Seuils &
    Probabilites & {
      jourPointHebdo: string;
      annoncerOuverturesAuGroupe: boolean;
      joursReservationEchange: string;
      joursReservationSansReponse: string;
      plafondIaDollarsMois: string;
      alerteIaDollarsMois: string;
    },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceReglages.modifierParametresPilotage(entree, await contexteCourant()),
    "Le réglage n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage");
  // Les probabilités changent les montants pondérés de ces écrans-là.
  revalidatePath("/besoins");
  revalidatePath("/tableau-de-bord");
  revalidatePath("/prospection");
  revalidatePath("/administration/ia");
  return { succes: true, message: "Réglage général enregistré." };
}

export async function modifierSeuilsPersonnels(utilisateurId: string, entree: Seuils): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceReglages.modifierSeuilsPersonnels(utilisateurId, entree, await contexteCourant()),
    "Les seuils n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage");
  return { succes: true, id: utilisateurId };
}

/** Le lundi de Pentecôte d'une année : férié ou travaillé (service : `calendrier.ts`). */
export async function reglerPentecote(annee: number, lundiPentecoteFerie: boolean): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCalendrier.reglerPentecote({ annee, lundiPentecoteFerie }, await contexteCourant()),
    "Le réglage n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage");
  revalidatePath("/pilotage/objectifs");
  revalidatePath("/tableau-de-bord");
  return {
    succes: true,
    message: `Lundi de Pentecôte ${annee} : ${lundiPentecoteFerie ? "férié" : "travaillé"}.`,
  };
}

/**
 * La conversion des objectifs du lot 10a (service : `conversion-objectifs.ts`).
 * Une fois, après l'aperçu : elle ne se défait pas.
 */
export async function convertirObjectifs(): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceConversion.convertirObjectifs(await contexteCourant()),
    "La conversion n'a pas pu se faire.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage/conversion-objectifs");
  revalidatePath("/pilotage/objectifs");
  revalidatePath("/tableau-de-bord");
  const { objectifs, versions, ecartes } = resultat.donnees;
  return {
    succes: true,
    message: `Conversion faite : ${objectifs} objectif${objectifs > 1 ? "s" : ""} annuel${objectifs > 1 ? "s" : ""}, ${versions} version${versions > 1 ? "s" : ""}${ecartes > 0 ? `, ${ecartes} valeur${ecartes > 1 ? "s" : ""} écartée${ecartes > 1 ? "s" : ""} (listées)` : ""}.`,
  };
}

/** Lot 16 : les objectifs existants deviennent des nombres entiers par mois. */
export async function arrondirObjectifs(): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceArrondi.arrondirObjectifs(await contexteCourant()),
    "Les objectifs n'ont pas pu être arrondis.",
  );
  if (!resultat.succes) return resultat;

  revalidatePath("/administration/pilotage/arrondi-objectifs");
  revalidatePath("/pilotage/objectifs");
  revalidatePath("/tableau-de-bord");
  const { objectifs, mois } = resultat.donnees;
  return {
    succes: true,
    message:
      mois === 0
        ? "Rien à arrondir : chaque mois a déjà son objectif entier."
        : `Fait : ${mois} mois arrondi${mois > 1 ? "s" : ""}, sur ${objectifs} objectif${objectifs > 1 ? "s" : ""} annuel${objectifs > 1 ? "s" : ""}. Chaque ligne est au journal.`,
  };
}
