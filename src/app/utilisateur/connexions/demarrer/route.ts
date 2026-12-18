/**
 * =============================================================================
 *  Départ vers Microsoft
 * =============================================================================
 *  Une route plutôt qu'une action serveur, parce qu'il s'agit d'une
 *  REDIRECTION vers un autre site, et parce qu'il faut poser un cookie avant
 *  de partir.
 *
 *  CE COOKIE PORTE DEUX CHOSES, et chacune ferme une attaque :
 *
 *    - le `state`, comparé au retour. Sans lui, un tiers pourrait faire
 *      aboutir SON code d'autorisation dans la session de quelqu'un d'autre,
 *      et le CRM lirait la boîte de l'attaquant en croyant lire la vôtre.
 *    - le vérificateur PKCE. Sans lui, un code d'autorisation intercepté —
 *      dans un journal de serveur mandataire, dans un historique — suffirait
 *      à obtenir les jetons.
 *
 *  `httpOnly` : aucun script de page n'y accède. Dix minutes de validité : le
 *  temps d'une authentification Microsoft, pas davantage.
 * =============================================================================
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { adresseDeRetourMicrosoft } from "@/lib/graph/adresse-retour";
import { urlAutorisation } from "@/lib/graph/jeton-graph";
import { utilisateurCourant } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

export const COOKIE_DEPART = "vectio-depart-microsoft";
const DUREE_SECONDES = 10 * 60;

/**
 * L'adresse de retour, telle que Microsoft l'exige : identique au caractère
 * près à celle de l'inscription — donc celle que le NAVIGATEUR voit, jamais
 * l'adresse interne du conteneur (`src/lib/graph/adresse-retour.ts`).
 */
export function adresseDeRetour(requete: NextRequest): string {
  return adresseDeRetourMicrosoft(requete.headers, requete.nextUrl.origin);
}

export async function GET(requete: NextRequest) {
  // Connecter un compte Microsoft suppose de savoir à QUI le rattacher.
  const utilisateur = await utilisateurCourant();
  if (!utilisateur) redirect("/utilisateur/connexions?echec=non-connecte");

  const depart = urlAutorisation(adresseDeRetour(requete));
  if (!depart) redirect("/utilisateur/connexions?echec=non-configure");

  (await cookies()).set(COOKIE_DEPART, `${depart.etat}.${depart.verificateur}`, {
    path: "/utilisateur/connexions",
    maxAge: DUREE_SECONDES,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  redirect(depart.url);
}
