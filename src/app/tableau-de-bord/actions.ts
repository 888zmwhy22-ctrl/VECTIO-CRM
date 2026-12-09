"use server";

/**
 * =============================================================================
 *  Actions serveur — Tableau de bord (lot 10b)
 * =============================================================================
 *  Deux, et elles ne font que LIRE : le détail d'une case de la grille, et
 *  (09/12/2026) celui d'une carte ou d'une case de « Mon équipe »,
 *  demandé au clic. Le charger d'avance pour cent cases alourdirait la page
 *  pour des détails que personne n'ouvrira. Qui voit quoi est décidé par le
 *  service (`lireCaseTableauDeBord`) : une case d'une personne hors de son
 *  équipe est refusée, même demandée à la main.
 *
 *  `contexteLecture` et non `contexteCourant` : on ne fait que lire, et une
 *  lecture doit marcher aussi en « voir comme ».
 * =============================================================================
 */

import { lireCaseTableauDeBord, lireDetailTableau } from "@/lib/services/tableau-de-bord";
import { lireEtatsDesPoints } from "@/lib/services/points-hebdo";
import { contexteLecture } from "@/lib/utilisateur-courant";

export type DetailCase = Awaited<ReturnType<typeof lireCase>>;

export async function lireCase(entree: {
  personneId: string;
  indicateur: string;
  semaine: string;
  portee: string;
}) {
  const resultat = await lireCaseTableauDeBord(entree, await contexteLecture());
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  return {
    succes: true as const,
    personne: resultat.donnees.personne,
    aVenir: resultat.donnees.aVenir,
    lignes: resultat.donnees.lignes.map((ligne) => ({
      ...ligne,
      // Une date passe la frontière client en texte : on la fixe ici.
      date: ligne.date.toISOString(),
    })),
  };
}

/**
 * 09/12/2026 — Le détail d'une carte ou d'une case de « Mon équipe », dans le
 * tiroir. Le point hebdo n'est proposé que si la personne en a un que je
 * peux ouvrir (même lecture que la pastille de la grille).
 */
export type DetailTableau = Awaited<ReturnType<typeof lireDetail>>;

export async function lireDetail(entree: {
  bloc: "BUSINESS" | "RECRUTEMENT";
  indicateur: string;
  personneId?: string | null;
  prospectsSeulement?: boolean;
  periodicite?: string | null;
  debutPeriode?: string | null;
  equipe?: string | null;
  portee?: string | null;
}) {
  const contexte = await contexteLecture();
  const resultat = await lireDetailTableau(entree, contexte);
  if (!resultat.succes) return { succes: false as const, message: resultat.message };
  const { pointHebdo, lignes, ...reste } = resultat.donnees;
  const etats = pointHebdo ? await lireEtatsDesPoints(contexte, [pointHebdo.personneId], pointHebdo.semaine) : {};
  return {
    succes: true as const,
    ...reste,
    lignes: lignes.map((ligne) => ({ ...ligne, date: ligne.date.toISOString() })),
    pointHebdo: pointHebdo && etats[pointHebdo.personneId] ? pointHebdo : null,
  };
}
