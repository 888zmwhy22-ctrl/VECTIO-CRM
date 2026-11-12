/**
 * =============================================================================
 *  L'accueil : là où l'on arrive en ouvrant le CRM
 * =============================================================================
 *  « Un écran d'accueil par rôle » (principe 4 de la vision). L'accueil se lit
 *  dans « Mon profil », sinon dans l'habilitation :
 *
 *    · « Ma journée » (par défaut) → l'écran du même nom, monté ici ;
 *    · « Tableau de bord » → le tableau de bord d'équipe (lot 10b) ;
 *    · « Pipeline recrutement » → le pipeline.
 *
 *  CETTE ADRESSE EST L'ACCUEIL, PAS « MA JOURNÉE » : le bouton du menu mène à
 *  `/ma-journee`, qui ne redirige jamais. Le confondre faisait qu'un COSMIC
 *  FOUNDER, dont l'accueil est le tableau de bord, ne pouvait plus ouvrir sa
 *  journée (corrigé le 12/11/2026).
 * =============================================================================
 */

import { redirect } from "next/navigation";
import { MaJournee } from "@/components/journee/ma-journee";
import { utilisateurCourant } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export default async function Accueil() {
  const moi = await utilisateurCourant();
  const accueil = moi ? (moi.preferences.accueil ?? moi.habilitation.accueil) : null;
  if (accueil === "pilotage") redirect("/pilotage/tableau-de-bord");
  if (accueil === "pipeline") redirect("/candidats/pipeline");
  return <MaJournee />;
}
