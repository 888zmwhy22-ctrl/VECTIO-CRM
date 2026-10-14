/**
 * =============================================================================
 *  Utilisateur courant et contexte d'écriture
 * =============================================================================
 *  Point UNIQUE où l'application décide « qui est en train d'agir ». Toutes les
 *  actions serveur passent par `contexteCourant()` avant d'appeler un service.
 *
 *  ⚠️ CE N'EST PAS UNE AUTHENTIFICATION. Tant que la connexion Microsoft
 *  Entra ID n'est pas branchée (lot 3), l'identité est une simple déclaration.
 *  Au lot 3, SEUL CE FICHIER changera : le reste du code reçoit un `Contexte`
 *  et ignore d'où il vient.
 *
 *  ÉTAT PROVISOIRE : le premier administrateur actif est retenu d'office. Le
 *  choix d'un utilisateur par cookie arrive à l'étape suivante du lot 2.
 * =============================================================================
 */

import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { COOKIE_ENTITE, lireEntite } from "@/lib/entite";
import type { OrigineEcriture } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";

export type UtilisateurCourant = {
  id: string;
  prenom: string;
  nom: string;
  role: string;
};

const CHAMPS_UTILISATEUR = { id: true, prenom: true, nom: true, role: true } as const;

export async function utilisateurCourant(): Promise<UtilisateurCourant | null> {
  // Un administrateur d'abord : c'est le profil le moins surprenant à voir
  // apparaître comme auteur tant que personne ne peut encore se déclarer.
  const administrateur = await db.utilisateur.findFirst({
    where: { actif: true, role: "ADMIN" },
    orderBy: { creeLe: "asc" },
    select: CHAMPS_UTILISATEUR,
  });
  if (administrateur) return administrateur;

  return db.utilisateur.findFirst({
    where: { actif: true },
    orderBy: { creeLe: "asc" },
    select: CHAMPS_UTILISATEUR,
  });
}

/** Contexte à transmettre aux services depuis une action de l'interface. */
export async function contexteCourant(
  origine: OrigineEcriture = "INTERFACE",
): Promise<Contexte> {
  const [utilisateur, magasinCookies] = await Promise.all([
    utilisateurCourant(),
    cookies(),
  ]);

  return {
    utilisateurId: utilisateur?.id ?? null,
    entite: lireEntite(magasinCookies.get(COOKIE_ENTITE)?.value),
    origine,
  };
}
