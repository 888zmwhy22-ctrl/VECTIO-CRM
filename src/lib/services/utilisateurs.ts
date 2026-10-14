/**
 * =============================================================================
 *  Service — Utilisateurs
 * =============================================================================
 *  Décide QUI agit, à partir de l'identité déclarée par le navigateur.
 *
 *  Jusqu'au lot 3, cette identité n'est qu'une déclaration (un cookie) : rien
 *  n'empêche un collaborateur de se faire passer pour un autre. Ce service
 *  garantit seulement qu'elle désigne un utilisateur ACTIF existant, et
 *  propose un repli raisonnable sinon. Au lot 3, la connexion Microsoft
 *  Entra ID fournira une identité prouvée ; ce service la recevra à la place
 *  du cookie, sans que rien d'autre ne change.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaChoixUtilisateur } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type ResultatService,
} from "@/lib/services/contexte";

export type UtilisateurCourant = {
  id: string;
  prenom: string;
  nom: string;
  role: string;
};

const CHAMPS_UTILISATEUR = { id: true, prenom: true, nom: true, role: true } as const;

/**
 * Utilisateur courant, à partir de l'identifiant déclaré :
 *   1. l'utilisateur déclaré, s'il existe et est actif ;
 *   2. sinon le premier administrateur actif — le profil le moins surprenant
 *      à voir apparaître comme auteur quand personne ne s'est déclaré ;
 *   3. sinon le premier utilisateur actif ;
 *   4. `null` sur une base sans aucun utilisateur actif.
 *
 * Un utilisateur désactivé ne peut plus agir, même si son identifiant traîne
 * encore dans un cookie : c'est le comportement attendu d'un départ.
 */
export async function resoudreUtilisateur(
  idDeclare: string | null | undefined,
): Promise<UtilisateurCourant | null> {
  if (idDeclare) {
    const declare = await db.utilisateur.findFirst({
      where: { id: idDeclare, actif: true },
      select: CHAMPS_UTILISATEUR,
    });
    if (declare) return declare;
  }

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

/**
 * Vérifie qu'un utilisateur peut être choisi comme utilisateur courant. Le
 * choix arrive du navigateur : on ne mémorise jamais un identifiant sans
 * avoir vérifié qu'il désigne un collaborateur actif.
 */
export async function verifierChoixUtilisateur(
  entree: unknown,
): Promise<ResultatService<UtilisateurCourant>> {
  const analyse = schemaChoixUtilisateur.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const utilisateur = await db.utilisateur.findFirst({
    where: { id: analyse.data.utilisateurId, actif: true },
    select: CHAMPS_UTILISATEUR,
  });
  if (!utilisateur) return echec("Cet utilisateur n'existe pas ou n'est plus actif.");

  return reussite(utilisateur);
}
