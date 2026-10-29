"use server";

/**
 * =============================================================================
 *  Actions serveur — Qui suis-je, en développement
 * =============================================================================
 *  Le menu « Vous êtes » de la navigation fabrique ici une identité au format
 *  EXACT d'Azure App Service, et la dépose dans un cookie que le middleware
 *  replace en en-tête à chaque requête (voir `src/middleware.ts`).
 *
 *  ⚠️ CE N'EST PAS UNE AUTHENTIFICATION : rien n'empêche de se déclarer comme
 *  un collègue. C'est un outil de développement, et il refuse de s'exécuter
 *  dès que l'application tourne derrière la vraie connexion Microsoft — où
 *  cette même identité vient d'Entra ID, après MFA.
 * =============================================================================
 */

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { verifierChoixUtilisateur } from "@/lib/services/utilisateurs";
import {
  COOKIE_PRINCIPAL,
  DUREE_COOKIE_PRINCIPAL_SECONDES,
  encoderPrincipal,
  oidLocal,
} from "@/lib/principal-client";
import { authentificationLocale } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function choisirUtilisateur(utilisateurId: string): Promise<ResultatAction> {
  if (!authentificationLocale()) {
    return {
      succes: false,
      message: "La connexion est assurée par Microsoft : ce menu n'est pas utilisable ici.",
    };
  }

  const resultat = await appelerService(
    () => verifierChoixUtilisateur({ utilisateurId }),
    "L'utilisateur n'a pas pu être changé.",
  );
  if (!resultat.succes) return resultat;

  const { id, email, prenom, nom } = resultat.donnees;

  const principal = encoderPrincipal({
    // Identifiant « Microsoft » stable et reconnaissable : en développement,
    // il permet au rattachement par `entraOid` d'être exercé comme en ligne.
    // Fabriqué par `oidLocal` et nulle part ailleurs — le jeton d'API en
    // fabriquait un autre, et les deux se réécrivaient l'un l'autre.
    oid: oidLocal(email),
    email,
    prenom,
    nom,
  });

  (await cookies()).set(COOKIE_PRINCIPAL, principal, {
    path: "/",
    maxAge: DUREE_COOKIE_PRINCIPAL_SECONDES,
    // Illisible par un script de la page, comme la session d'App Service.
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  // Tout l'écran dépend de l'utilisateur : la navigation, les droits affichés,
  // et demain les tableaux de bord personnels.
  revalidatePath("/", "layout");
  return { succes: true, id };
}
