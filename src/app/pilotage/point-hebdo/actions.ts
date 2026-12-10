"use server";

/**
 * =============================================================================
 *  Actions serveur — Point hebdo (lot 10f)
 * =============================================================================
 *  Transport uniquement : qui voit, qui valide, ce qui se fige et ce qui se
 *  verrouille vivent dans `src/lib/services/points-hebdo.ts`. Chaque geste
 *  rafraîchit l'écran du point, « Ma journée » (rappel, points à valider) et
 *  le tableau de bord (pastilles de la grille).
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as servicePoints from "@/lib/services/points-hebdo";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

function rafraichir() {
  revalidatePath("/pilotage/point-hebdo");
  revalidatePath("/tableau-de-bord");
}

type Textes = { semaine: string; reussites: string; blocages: string; priorites: string };
type PointDe = { personneId: string; semaine: string };

async function executer(
  appel: () => Promise<{ succes: true } | { succes: false; message: string; erreurs?: Record<string, string[]> }>,
  panne: string,
  message: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(async () => {
    const r = await appel();
    return r.succes ? { succes: true as const, donnees: null } : r;
  }, panne);
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, message };
}

export async function enregistrerMonPoint(entree: Textes): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.enregistrerMonPoint(entree, await contexteCourant()),
    "Le point n'a pas pu être enregistré.",
    "Brouillon enregistré.",
  );
}

export async function envoyerMonPoint(entree: Textes): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.envoyerMonPoint(entree, await contexteCourant()),
    "Le point n'a pas pu être envoyé.",
    "Point envoyé : vos chiffres sont arrêtés à cet instant.",
  );
}

/** Lot S5 : envoyer le point tel qu'il est, en un clic depuis Ma journée. */
export async function envoyerMonPointTelQuel(semaine: string): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.envoyerMonPointTelQuel({ semaine }, await contexteCourant()),
    "Le point n'a pas pu être envoyé.",
    "Point envoyé : vos chiffres sont arrêtés à cet instant.",
  );
}

export async function commenterPoint(entree: PointDe & { commentaire: string }): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.commenterPoint(entree, await contexteCourant()),
    "Le commentaire n'a pas pu être enregistré.",
    "Commentaire enregistré.",
  );
}

export async function validerPoint(entree: PointDe & { commentaire: string }): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.validerPoint(entree, await contexteCourant()),
    "Le point n'a pas pu être validé.",
    "Point validé.",
  );
}

/**
 * Valider d'un clic depuis Ma journée (refonte du 10/12/2026) : sans
 * commentaire, donc celui qui existe déjà est gardé tel quel. Le service
 * revérifie la ligne hiérarchique et le statut.
 */
export async function validerPointTelQuel(entree: PointDe): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.validerPoint({ personneId: entree.personneId, semaine: entree.semaine }, await contexteCourant()),
    "Le point n'a pas pu être validé.",
    "Point validé.",
  );
}

export async function rouvrirPoint(entree: PointDe & { motif: string }): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.rouvrirPoint(entree, await contexteCourant()),
    "Le point n'a pas pu être rouvert.",
    "Point rouvert : il attend une nouvelle validation.",
  );
}

export async function declarerNonConcerne(
  entree: PointDe & { motif: string; precision: string },
): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.declarerNonConcerne(entree, await contexteCourant()),
    "La semaine n'a pas pu être déclarée non concernée.",
    "Semaine déclarée non concernée.",
  );
}

export async function annulerNonConcerne(entree: PointDe): Promise<ResultatAction> {
  return executer(
    async () => servicePoints.annulerNonConcerne(entree, await contexteCourant()),
    "Le changement n'a pas pu être enregistré.",
    "Le point est de nouveau à remplir.",
  );
}
