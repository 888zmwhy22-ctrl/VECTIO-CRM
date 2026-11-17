/**
 * =============================================================================
 *  Les erreurs nées dans le navigateur (audit I13, 17/11/2026)
 * =============================================================================
 *  L'écran d'erreur (`src/app/error.tsx`) appelle cette route quand l'erreur
 *  ne vient pas du serveur — elle n'a donc pas de `digest`. La route
 *  l'enregistre dans le même journal que les erreurs serveur et rend
 *  l'identifiant que l'écran affiche.
 *
 *  UN TRANSPORT, pas une opération du catalogue (règle 22) : la validation,
 *  la limite de fréquence et l'écriture sont dans
 *  `consignerErreurNavigateur`. Ce qui arrive est BORNÉ ici avant d'être lu :
 *  au-delà de 8 Ko, le corps est refusé sans être analysé.
 * =============================================================================
 */

import { reponseDonnees, reponseEchec } from "@/lib/api/reponses";
import { consignerErreurNavigateur } from "@/lib/services/erreurs-serveur";
import { utilisateurCourant } from "@/lib/utilisateur-courant";

const TAILLE_MAX_OCTETS = 8 * 1024;

export const dynamic = "force-dynamic";

export async function POST(requete: Request): Promise<Response> {
  const texte = await requete.text();
  if (texte.length > TAILLE_MAX_OCTETS) {
    return new Response("Signalement trop volumineux.", { status: 413 });
  }

  let entree: unknown;
  try {
    entree = JSON.parse(texte);
  } catch {
    return new Response("Signalement illisible.", { status: 400 });
  }

  // Une erreur peut survenir sans personne connectée (l'écran de connexion) :
  // elle s'enregistre quand même, sans auteur.
  const utilisateur = await utilisateurCourant();
  const resultat = await consignerErreurNavigateur(entree, utilisateur?.id ?? null);
  return resultat.succes ? reponseDonnees(resultat.donnees) : reponseEchec(resultat);
}
