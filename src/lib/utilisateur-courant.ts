/**
 * =============================================================================
 *  Utilisateur courant et contexte d'écriture
 * =============================================================================
 *  Point UNIQUE où l'application décide « qui est en train d'agir ». Toutes les
 *  actions serveur passent par `contexteCourant()` avant d'appeler un service,
 *  et la navigation affiche `utilisateurCourant()`.
 *
 *  L'identité est TOUJOURS lue dans l'en-tête `X-MS-CLIENT-PRINCIPAL`, celui
 *  d'Azure App Service :
 *
 *    - EN LIGNE, c'est la plate-forme qui le pose, après avoir authentifié la
 *      personne auprès de Microsoft Entra ID (avec MFA). Un appelant ne peut
 *      pas le falsifier : App Service remplace celui qu'on lui enverrait.
 *    - EN LOCAL, le menu « Vous êtes » fabrique le même en-tête, à partir de la
 *      fiche choisie, et le middleware le replace dans la requête.
 *
 *  POURQUOI CE DÉTOUR EN LOCAL plutôt qu'un cookie lu directement : le code de
 *  connexion est alors IDENTIQUE dans les deux cas, et c'est celui qui tournera
 *  en production qui est exercé tous les jours en développement. Le jour de la
 *  mise en ligne, il n'y a pas de chemin inédit à découvrir : seule la source
 *  de l'en-tête change.
 * =============================================================================
 */

import { cache } from "react";
import { cookies, headers } from "next/headers";
import { COOKIE_ENTITE, lireEntite, type Entite } from "@/lib/entite";
import type { OrigineEcriture } from "@/lib/referentiels";
import { decoderPrincipal, EN_TETE_PRINCIPAL } from "@/lib/principal-client";
import { EN_TETE_AUTORISATION, principalDuJeton } from "@/lib/api/jeton";
import {
  echecDroit,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  resoudreUtilisateurConnecte,
  type UtilisateurCourant,
} from "@/lib/services/utilisateurs";

export type { UtilisateurCourant };

/**
 * Vrai quand l'identité est fabriquée en local. La variable est posée à
 * `azure` par l'infrastructure (voir `infra/main.bicep`) : en ligne, le menu
 * « Vous êtes » disparaît et l'action qui l'alimente refuse de s'exécuter.
 */
export function authentificationLocale(): boolean {
  return process.env.AUTHENTIFICATION !== "azure";
}

/**
 * Adresses qui reçoivent le rôle ADMIN à leur première connexion. Sans elles,
 * sur une base neuve, personne ne pourrait ouvrir l'écran d'administration.
 */
function administrateursInitiaux(): string[] {
  return (process.env.ADMINISTRATEURS_INITIAUX ?? "")
    .split(",")
    .map((adresse) => adresse.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Utilisateur connecté, ou `null` si la requête ne porte aucune identité
 * exploitable (en local : personne ne s'est encore déclaré ; en ligne : cas
 * impossible, App Service aurait renvoyé vers Microsoft).
 *
 * `cache` de React mémorise le résultat POUR LA DURÉE D'UNE REQUÊTE : la
 * navigation, la page et chaque action l'appellent, sans pour autant relire la
 * base plusieurs fois.
 */
export const utilisateurCourant = cache(async (): Promise<UtilisateurCourant | null> => {
  const principal = decoderPrincipal((await headers()).get(EN_TETE_PRINCIPAL));
  if (!principal) return null;

  const resultat = await resoudreUtilisateurConnecte(principal, administrateursInitiaux());

  // Un compte désactivé ou une identité inexploitable ne donne pas d'erreur
  // ici : l'écran affiche « non connecté », ce qui est exactement l'état des
  // droits de la personne.
  return resultat.succes ? resultat.donnees : null;
});

/**
 * Entité active (VECTIO MISTRAL ou CONSULTING), choisie en cliquant le logo.
 * Elle pré-remplit l'entité porteuse et fixe la portée par défaut des listes.
 * Ce n'est pas une notion de sécurité : les deux entités sont visibles de tous.
 */
export async function entiteActive(): Promise<Entite> {
  return lireEntite((await cookies()).get(COOKIE_ENTITE)?.value);
}

/**
 * Contexte à transmettre aux services depuis une action de l'interface.
 *
 * Lève une exception si personne n'est connecté : une écriture sans auteur
 * identifié n'a pas à aboutir, et les actions serveur transforment déjà une
 * exception en message lisible (voir `appelerService`).
 */
export async function contexteCourant(
  origine: OrigineEcriture = "INTERFACE",
): Promise<Contexte> {
  const [utilisateur, entite] = await Promise.all([utilisateurCourant(), entiteActive()]);

  if (!utilisateur) {
    throw new Error(
      "Aucune identité : la requête n'est pas authentifiée (en local, choisissez qui vous êtes dans la navigation).",
    );
  }

  return {
    utilisateurId: utilisateur.id,
    role: utilisateur.role,
    entite,
    origine,
  };
}

/**
 * Contexte pour une LECTURE d'écran. Même chose que `contexteCourant()`, à une
 * différence près : il ne lève jamais.
 *
 * POURQUOI LES DEUX. Une ÉCRITURE sans auteur identifié n'a pas à aboutir, et
 * l'exception est la bonne réponse : les actions serveur la transforment en
 * message lisible (`appelerService`). Une PAGE, elle, doit pouvoir s'afficher
 * — l'écran « non connecté » de la navigation est précisément ce qu'il faut
 * montrer à quelqu'un qui ne s'est pas déclaré. Une exception y produirait une
 * erreur 500 à la place.
 *
 * SANS IDENTITÉ, LE PROFIL EST LE MOINS DOTÉ QUI SOIT : aucun identifiant,
 * donc un périmètre VIDE (voir `perimetreDe`), donc aucune affaire visible.
 * Le rôle retenu est celui d'un ingénieur d'affaires, et non la fonction
 * support : cette dernière lit tout le groupe, ce qui ouvrirait à un visiteur
 * anonyme exactement ce que le lot 5 vient de cloisonner.
 */
export async function contexteLecture(): Promise<Contexte> {
  const [utilisateur, entite] = await Promise.all([utilisateurCourant(), entiteActive()]);

  return {
    utilisateurId: utilisateur?.id ?? null,
    role: utilisateur?.role ?? "COMMERCIAL",
    entite,
    origine: "INTERFACE",
  };
}

// -----------------------------------------------------------------------------
//  Appels sans navigateur : l'API et le serveur MCP
// -----------------------------------------------------------------------------

/**
 * En-tête par lequel un appelant choisit son entité de travail. Sans lui, il
 * agit pour l'entité par défaut — comme un écran dont personne n'a cliqué le
 * logo. Ce n'est pas une notion de sécurité : les deux entités sont visibles
 * de tous (règle 11).
 */
export const EN_TETE_ENTITE = "x-vectio-entite";

/**
 * Contexte à transmettre aux services depuis l'API ou le serveur MCP.
 *
 * POURQUOI ICI, dans le fichier des pages et des actions, plutôt que dans
 * `src/lib/api/` : parce que « qui agit » ne se décide qu'à un endroit
 * (règle 10). Trois portes d'entrée, trois fabriques de contexte — une par
 * forme de requête — mais une seule et même résolution de l'identité en
 * fiche, et un seul endroit à relire le jour où elle change.
 *
 * Deux identifications possibles, dans cet ordre :
 *   1. un jeton porteur (`Authorization: Bearer …`), le cas d'un script ou
 *      d'un assistant IA, lu par `src/lib/api/jeton.ts` ;
 *   2. l'en-tête d'Easy Auth, le cas d'un appel fait depuis le navigateur
 *      d'une personne déjà connectée.
 *
 * Contrairement à `contexteCourant()`, cette fonction NE LÈVE PAS : une
 * requête HTTP sans identité mérite un 401 propre, pas une trace de pile.
 */
export async function contexteDeRequete(
  requete: Request,
  origine: OrigineEcriture,
): Promise<ResultatService<{ contexte: Contexte; email: string }>> {
  const principal =
    (await principalDuJeton(requete.headers.get(EN_TETE_AUTORISATION))) ??
    decoderPrincipal(requete.headers.get(EN_TETE_PRINCIPAL));

  if (!principal) {
    return echecDroit(
      "Authentification requise : présentez un jeton dans l'en-tête Authorization.",
    );
  }

  const resultat = await resoudreUtilisateurConnecte(principal, administrateursInitiaux());
  if (!resultat.succes) return resultat;

  return reussite({
    email: principal.email,
    contexte: {
      utilisateurId: resultat.donnees.id,
      role: resultat.donnees.role,
      entite: lireEntite(requete.headers.get(EN_TETE_ENTITE)),
      origine,
    },
  });
}
