/**
 * =============================================================================
 *  L'accueil : là où l'on arrive en ouvrant le CRM
 * =============================================================================
 *  « Un écran d'accueil par rôle » (principe 4 de la vision). L'accueil se lit
 *  dans « Mon profil », sinon dans l'habilitation :
 *
 *    · « Ma journée » (par défaut) → l'onglet du même nom ;
 *    · « Tableau de bord » → l'onglet « Activité & objectifs » ;
 *    · « Pipeline recrutement » → la page Candidats, en colonnes.
 *
 *  CETTE ADRESSE EST L'ACCUEIL, PAS LE BOUTON DU MENU : « Tableau de bord »
 *  mène à `/tableau-de-bord`, qui rouvre le dernier onglet consulté.
 * =============================================================================
 */

import { redirect } from "next/navigation";
import { adresseOnglet, ongletDAccueil } from "@/lib/plan-du-site";
import { utilisateurCourant } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export default async function Accueil() {
  const moi = await utilisateurCourant();
  const accueil = moi ? (moi.preferences.accueil ?? moi.habilitation.accueil) : null;
  // Lot 10h : l'accueil est un onglet du tableau de bord, À SON ADRESSE —
  // jamais le dernier onglet ouvert, qui ne vaut que pour `/tableau-de-bord`
  // sans paramètre. Le pipeline, lui, est devenu l'affichage en colonnes de
  // la page Candidats.
  if (accueil === "pipeline") redirect("/candidats?affichage=colonnes");
  redirect(adresseOnglet(ongletDAccueil(accueil)));
}
