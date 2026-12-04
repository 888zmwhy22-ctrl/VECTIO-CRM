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
 *    - EN LOCAL, l'écran `/connexion` fabrique le même en-tête, à partir de la
 *      fiche choisie, et le middleware le replace dans la requête. Changer
 *      d'identité en cours de session est un outil de développement, rangé
 *      dans « Mon profil » et réservé à qui porte toutes les permissions.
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
import { AUTHENTIFICATION_LOCALE, modeAuthentification } from "@/lib/authentification";
import { COOKIE_ENTITE, entiteDAccent, lireEntite, lireEntiteChoisie, type Entite } from "@/lib/entite";
import type { OrigineEcriture } from "@/lib/referentiels";
import { decoderPrincipal, EN_TETE_PRINCIPAL, mfaALaConnexion } from "@/lib/principal-client";
import { EN_TETE_AUTORISATION, principalDuJeton } from "@/lib/api/jeton";
import {
  AUCUNE_HABILITATION,
  AUCUNE_SOCIETE,
  echecDroit,
  reussite,
  type Contexte,
  type Observateur,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  identiteAdmise,
  resoudreUtilisateurConnecte,
  type UtilisateurCourant,
} from "@/lib/services/utilisateurs";
import { lireConsultationEnCours } from "@/lib/services/voir-comme";

export type { UtilisateurCourant };

/**
 * Cookie du mode « voir comme » (lot 8). Il ne porte que l'identifiant de la
 * LIGNE DE JOURNAL qui a ouvert le mode (lot 10·0), jamais celui de la
 * personne regardée : tout est revérifié en base à chaque requête
 * (`lireConsultationEnCours`) — la ligne doit avoir été écrite par qui
 * présente le cookie —, de sorte qu'un cookie fabriqué à la main ne donne rien.
 *
 * Il vit ICI parce que c'est ce fichier qui décide « qui agit » (règle 10) :
 * le mécanisme par lequel une identité s'établit n'a pas à être connu
 * ailleurs. L'action qui le pose l'importe d'ici.
 *
 * SANS DATE D'EXPIRATION, donc effacé à la fermeture du navigateur : pas un
 * minuteur (règle 20), mais le comportement naturel d'un cookie de session —
 * et une garantie de plus que le mode ne traîne pas d'un jour sur l'autre.
 */
export const COOKIE_VOIR_COMME = "vectio-voir-comme";

/**
 * Vrai quand l'identité est fabriquée en local — et SEULEMENT si
 * `AUTHENTIFICATION` vaut exactement « locale » : une variable absente ou mal
 * écrite n'ouvre plus rien (audit du 16/11/2026, B3 ;
 * `src/lib/authentification.ts`). La variable est posée à `azure` par
 * l'infrastructure (voir `infra/main.bicep`) : en ligne, l'écran
 * `/connexion` renvoie sur l'accueil, l'outil de développement n'est pas même
 * rendu, et les deux actions qui fabriquent ou effacent une identité locale
 * refusent de s'exécuter.
 */
export function authentificationLocale(): boolean {
  return modeAuthentification() === AUTHENTIFICATION_LOCALE;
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
const identiteCourante = cache(
  async (): Promise<{
    utilisateur: UtilisateurCourant | null;
    observateur: Observateur | null;
  }> => {
    const principal = decoderPrincipal((await headers()).get(EN_TETE_PRINCIPAL));
    if (!principal) return { utilisateur: null, observateur: null };

    const resultat = await resoudreUtilisateurConnecte(principal);

    // Un compte désactivé ou une identité inexploitable ne donne pas d'erreur
    // ici : l'écran affiche « non connecté », ce qui est exactement l'état des
    // droits de la personne.
    if (!resultat.succes) return { utilisateur: null, observateur: null };

    const reel = resultat.donnees;

    // MODE « VOIR COMME ». La permission est vérifiée AVANT même de regarder le
    // cookie : qui ne l'a pas (ou ne l'a plus) retrouve ses propres yeux à sa
    // requête suivante, sans qu'il faille penser à nettoyer quoi que ce soit.
    if (!reel.habilitation.permissions.has("VOIR_COMME")) {
      return { utilisateur: reel, observateur: null };
    }

    const traceId = (await cookies()).get(COOKIE_VOIR_COMME)?.value;
    if (!traceId) return { utilisateur: reel, observateur: null };

    const consultation = await lireConsultationEnCours(traceId, reel);
    if (!consultation) return { utilisateur: reel, observateur: null };

    // L'identité de toute la requête devient CELLE DE LA PERSONNE REGARDÉE :
    // son habilitation, donc son périmètre, donc ses écrans. C'est tout
    // l'intérêt du mode — voir ce qu'elle voit, et non une approximation.
    return { utilisateur: consultation.vu, observateur: consultation.observateur };
  },
);

/**
 * Utilisateur connecté, ou `null` si la requête ne porte aucune identité
 * exploitable (en local : personne ne s'est encore déclaré ; en ligne : cas
 * impossible, App Service aurait renvoyé vers Microsoft).
 *
 * EN MODE « VOIR COMME », C'EST LA PERSONNE REGARDÉE qui est renvoyée ici, et
 * `observateurCourant()` dit qui regarde. La navigation, les écrans et les
 * services voient donc tous la même identité, sans avoir à connaître le mode.
 */
export async function utilisateurCourant(): Promise<UtilisateurCourant | null> {
  return (await identiteCourante()).utilisateur;
}

/**
 * Qui regarde réellement, en mode « voir comme », et depuis quand. `null` dans
 * tous les autres cas — c'est-à-dire presque toujours.
 *
 * Sert au bandeau permanent, qui est la contrepartie visible du mode.
 */
export async function observateurCourant(): Promise<Observateur | null> {
  return (await identiteCourante()).observateur;
}

/**
 * Entité active (VECTIO MISTRAL ou CONSULTING) — ET société qui donne ses
 * couleurs à l'écran (lot 11a) : les deux ne font qu'un, une couleur Consulting
 * au-dessus de listes Mistral serait un mensonge. Elle pré-remplit l'entité
 * porteuse et fixe la portée par défaut des listes.
 *
 * Elle suit la société de RATTACHEMENT de la personne ; le choix fait en
 * cliquant le logo (le cookie) ne compte que pour qui peut choisir — le
 * Groupe, ou plusieurs sociétés. La règle est `entiteDAccent`, écrite une fois.
 * Ce n'est pas une notion de sécurité : le périmètre borne ce qu'on voit.
 */
export async function entiteActive(): Promise<Entite> {
  const [identite, jar] = await Promise.all([identiteCourante(), cookies()]);
  return entiteDAccent(identite.utilisateur?.societes ?? null, lireEntiteChoisie(jar.get(COOKIE_ENTITE)?.value));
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
  const [identite, entite] = await Promise.all([identiteCourante(), entiteActive()]);
  const utilisateur = identite.utilisateur;

  if (!utilisateur) {
    throw new Error(
      "Aucune identité : la requête n'est pas authentifiée (en local, choisissez qui vous êtes dans la navigation).",
    );
  }

  return {
    utilisateurId: utilisateur.id,
    habilitation: utilisateur.habilitation,
    societes: utilisateur.societes,
    entite,
    origine,
    observateur: identite.observateur,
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
 * Le rôle retenu est celui d'un ingénieur d'affaires, et non une portée
 * « groupe » : celle-ci lit tout, ce qui ouvrirait à un visiteur anonyme
 * exactement ce que le lot 5 vient de cloisonner.
 */
export async function contexteLecture(): Promise<Contexte> {
  const [identite, entite] = await Promise.all([identiteCourante(), entiteActive()]);
  const utilisateur = identite.utilisateur;

  return {
    utilisateurId: utilisateur?.id ?? null,
    // SANS IDENTITÉ, AUCUNE PERMISSION. Le lot 5 retombait sur le rôle
    // d'ingénieur d'affaires ; depuis le lot 8 l'absence d'habilitation est un
    // état à part entière — celui d'une personne non invitée —, et c'est la
    // réponse juste : un visiteur anonyme ne voit rien.
    habilitation: utilisateur?.habilitation ?? AUCUNE_HABILITATION,
    // Sans identité, aucune société : rien de cloisonné n'est visible.
    societes: utilisateur?.societes ?? AUCUNE_SOCIETE,
    entite,
    origine: "INTERFACE",
    observateur: identite.observateur,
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

  const resultat = await resoudreUtilisateurConnecte(principal);
  if (!resultat.succes) return resultat;

  return reussite({
    email: principal.email,
    contexte: {
      utilisateurId: resultat.donnees.id,
      habilitation: resultat.donnees.habilitation,
      // Les mêmes sociétés qu'à l'écran : l'API et le serveur MCP ne voient
      // ni plus ni moins (règle 32).
      societes: resultat.donnees.societes,
      entite: lireEntite(requete.headers.get(EN_TETE_ENTITE)),
      origine,
    },
  });
}

/**
 * LA PORTE D'ENTRÉE, à chaque requête (sécurité du 04/12/2026). L'application
 * Entra du CRM n'exige pas d'attribution : TOUT compte du Microsoft 365 du
 * groupe passe Easy Auth et arrive ici avec un en-tête d'identité valide.
 * Vrai quand cet en-tête désigne une personne que le CRM n'a pas invitée —
 * aucune fiche, fiche désactivée, ou sans habilitation —, et le proxy répond
 * alors « Accès non autorisé » avant toute page, action, route d'API,
 * document ou flux. Sans cette porte, un tel compte ouvrait les pages en
 * « non connecté », et celles qui lisent le vivier partagé montraient des
 * noms de candidats.
 *
 * Faux quand il n'y a pas d'en-tête du tout : ce cas-là est déjà tranché par
 * `refusDeRequete` (en ligne, 401 ; en local, l'écran de connexion). Ne
 * décide qu'avec `identiteAdmise`, la même règle que `resoudreUtilisateurConnecte`,
 * et n'écrit rien.
 */
export async function identiteNonAdmise(enTeteIdentite: string | null): Promise<boolean> {
  const principal = decoderPrincipal(enTeteIdentite);
  if (!principal) return false;
  return !(await identiteAdmise(principal));
}

/**
 * Qui était là quand une requête a échoué (audit I13) : l'identifiant de la
 * personne, ou `null`. Lu par `onRequestError`, qui n'a ni `headers()` ni
 * cookies — seulement les en-têtes que Next lui transmet.
 *
 * Écrit ICI parce que « qui agit » ne se décide qu'à un endroit (règle 10) :
 * le même en-tête, le même résolveur que pour une requête ordinaire. Ne lève
 * jamais : une erreur qu'on n'arrive pas à attribuer s'enregistre quand même.
 */
export async function identifiantDesEnTetes(
  enTetes: Record<string, string | string[] | undefined>,
): Promise<string | null> {
  try {
    const valeur = enTetes[EN_TETE_PRINCIPAL];
    const principal = decoderPrincipal(Array.isArray(valeur) ? valeur[0] : valeur);
    if (!principal) return null;
    const resultat = await resoudreUtilisateurConnecte(principal);
    return resultat.succes ? resultat.donnees.id : null;
  } catch {
    return null;
  }
}

/**
 * Le second facteur a-t-il servi à la connexion de cette requête ? (lot 3b)
 * `null` quand l'en-tête ne le dit pas — en local, ou quand Entra n'émet pas
 * la revendication `amr`. Lu ici parce que c'est ici, et nulle part ailleurs,
 * qu'on lit l'en-tête d'identité (règle 10). Ne décide de rien : l'écran des
 * contrôles de mise en ligne l'affiche, c'est tout.
 */
export async function mfaDeLaConnexion(): Promise<boolean | null> {
  if (authentificationLocale()) return null;
  return mfaALaConnexion((await headers()).get(EN_TETE_PRINCIPAL));
}
