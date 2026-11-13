"use server";

/**
 * =============================================================================
 *  Actions serveur — Tableau de bord (lot 10b)
 * =============================================================================
 *  Une seule, et elle ne fait que LIRE : le détail d'une case de la grille,
 *  demandé au clic. Le charger d'avance pour cent cases alourdirait la page
 *  pour des détails que personne n'ouvrira. Qui voit quoi est décidé par le
 *  service (`lireCaseTableauDeBord`) : une case d'une personne hors de son
 *  équipe est refusée, même demandée à la main.
 *
 *  `contexteLecture` et non `contexteCourant` : on ne fait que lire, et une
 *  lecture doit marcher aussi en « voir comme ».
 * =============================================================================
 */

import { lireCaseTableauDeBord } from "@/lib/services/tableau-de-bord";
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
