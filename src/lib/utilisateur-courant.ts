/**
 * =============================================================================
 *  Utilisateur courant et contexte d'écriture
 * =============================================================================
 *  Point UNIQUE où l'application décide « qui est en train d'agir ». Toutes les
 *  actions serveur passent par `contexteCourant()` avant d'appeler un service,
 *  et la navigation affiche `utilisateurCourant()`.
 *
 *  ⚠️ CE N'EST PAS UNE AUTHENTIFICATION. En attendant la connexion Microsoft
 *  Entra ID (lot 3), chacun choisit qui il est dans un menu, et ce choix est
 *  mémorisé dans un cookie. Rien n'empêche de se déclarer comme un collègue :
 *  jusqu'au lot 3, le journal des modifications vaut ce que vaut l'honnêteté
 *  de l'équipe.
 *
 *  AU LOT 3, SEUL CE FICHIER CHANGERA : `utilisateurCourant()` lira l'identité
 *  prouvée par Entra ID au lieu du cookie. Le reste du code reçoit un
 *  `Contexte` et ignore d'où il vient.
 * =============================================================================
 */

import { cookies } from "next/headers";
import { COOKIE_ENTITE, lireEntite, type Entite } from "@/lib/entite";
import type { OrigineEcriture } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { resoudreUtilisateur, type UtilisateurCourant } from "@/lib/services/utilisateurs";

export type { UtilisateurCourant };

/** Cookie qui mémorise l'utilisateur choisi dans la navigation. */
export const COOKIE_UTILISATEUR = "vectio-utilisateur";

/** Durée de vie du cookie : un an, renouvelé à chaque changement. */
export const DUREE_COOKIE_UTILISATEUR_SECONDES = 60 * 60 * 24 * 365;

/**
 * Utilisateur courant. Le cookie est une donnée non fiable : son contenu est
 * revalidé à chaque lecture (voir `resoudreUtilisateur`).
 */
export async function utilisateurCourant(): Promise<UtilisateurCourant | null> {
  const magasinCookies = await cookies();
  return resoudreUtilisateur(magasinCookies.get(COOKIE_UTILISATEUR)?.value);
}

/**
 * Entité active (VECTIO MISTRAL ou CONSULTING), choisie en cliquant le logo.
 * Elle pré-remplit l'entité porteuse et fixe la portée par défaut des listes.
 */
export async function entiteActive(): Promise<Entite> {
  return lireEntite((await cookies()).get(COOKIE_ENTITE)?.value);
}

/** Contexte à transmettre aux services depuis une action de l'interface. */
export async function contexteCourant(
  origine: OrigineEcriture = "INTERFACE",
): Promise<Contexte> {
  const [utilisateur, entite] = await Promise.all([utilisateurCourant(), entiteActive()]);

  return { utilisateurId: utilisateur?.id ?? null, entite, origine };
}
