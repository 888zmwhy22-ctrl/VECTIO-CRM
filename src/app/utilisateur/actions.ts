"use server";

/**
 * =============================================================================
 *  Actions serveur — Choix de l'utilisateur courant
 * =============================================================================
 *  Mémorise dans un cookie l'utilisateur choisi dans la navigation. Provisoire
 *  jusqu'à la connexion Microsoft Entra ID (lot 3), qui rendra ce menu inutile.
 *
 *  Le cookie est écrit par le SERVEUR, et non par le navigateur comme celui de
 *  l'entité : on vérifie d'abord que l'utilisateur existe et est actif, et le
 *  cookie est marqué `httpOnly`, donc illisible par un script de la page.
 * =============================================================================
 */

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { verifierChoixUtilisateur } from "@/lib/services/utilisateurs";
import {
  COOKIE_UTILISATEUR,
  DUREE_COOKIE_UTILISATEUR_SECONDES,
} from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function choisirUtilisateur(utilisateurId: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    () => verifierChoixUtilisateur({ utilisateurId }),
    "L'utilisateur n'a pas pu être changé.",
  );
  if (!resultat.succes) return resultat;

  (await cookies()).set(COOKIE_UTILISATEUR, resultat.donnees.id, {
    path: "/",
    maxAge: DUREE_COOKIE_UTILISATEUR_SECONDES,
    httpOnly: true,
    sameSite: "lax",
    // En production (HTTPS), le cookie ne doit jamais circuler en clair.
    secure: process.env.NODE_ENV === "production",
  });

  // Tout l'écran dépend de l'utilisateur : la navigation, et demain les
  // tableaux de bord personnels.
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.id };
}
