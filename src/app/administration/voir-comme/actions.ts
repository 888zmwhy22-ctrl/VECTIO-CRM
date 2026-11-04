"use server";

/**
 * =============================================================================
 *  Actions serveur — Entrer et sortir du mode « voir comme »
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir les
 *  écrans (règle 7). La seule particularité est le cookie : il porte
 *  l'identifiant de la consultation que le service vient d'ouvrir, et c'est
 *  `src/lib/utilisateur-courant.ts` qui le relit à chaque requête — lui seul
 *  décide « qui agit » (règle 10).
 *
 *  AUCUN CONTRÔLE DE DROIT ICI. Le service refuse qui n'a pas la permission, et
 *  refuse d'emprunter des yeux qui voient plus loin que les siens : une action
 *  serveur est une simple requête POST, atteignable sans passer par l'écran.
 * =============================================================================
 */

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  commencerConsultation,
  terminerConsultation,
} from "@/lib/services/voir-comme";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { COOKIE_VOIR_COMME, contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function commencer(donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => commencerConsultation(lireFormulaire(donnees), await contexteCourant()),
    "Le mode « voir comme » n'a pas pu être activé.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  // SANS DATE D'EXPIRATION : le cookie meurt avec la fenêtre du navigateur.
  // Ce n'est pas un minuteur (règle 20), c'est le comportement par défaut d'un
  // cookie de session — et une garantie de plus que le mode ne traîne pas d'un
  // jour sur l'autre. Illisible par un script de la page, comme la session.
  (await cookies()).set(COOKIE_VOIR_COMME, resultat.donnees.consultationId, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  // Toute l'application change d'yeux : la navigation, les écrans, le
  // périmètre. Rafraîchir cette seule page laisserait le reste du CRM sur
  // l'identité précédente.
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.vu.id };
}

/**
 * Quitter le mode. Appelée depuis le bandeau, donc depuis N'IMPORTE QUEL
 * écran : c'est pourquoi elle ne redirige pas — la page courante se recharge
 * avec les bons yeux, ce qui est exactement ce qu'on attend en cliquant
 * « Quitter ».
 */
export async function quitter(): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => terminerConsultation(await contexteCourant()),
    "Le mode « voir comme » n'a pas pu être quitté.",
  );

  // LE COOKIE PART DANS TOUS LES CAS, même si la trace n'a pas pu être close :
  // rester enfermé dans les yeux de quelqu'un d'autre parce qu'une écriture a
  // échoué serait le pire des deux maux. Une consultation sans date de fin se
  // lit « jamais close » à l'écran, ce qui est la vérité.
  (await cookies()).delete(COOKIE_VOIR_COMME);
  revalidatePath("/", "layout");

  if (!resultat.succes) return resultat;
  return { succes: true, id: "" };
}
