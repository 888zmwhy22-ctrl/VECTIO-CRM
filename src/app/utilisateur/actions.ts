"use server";

/**
 * =============================================================================
 *  Actions serveur — Qui suis-je, en développement
 * =============================================================================
 *  L'écran `/connexion` — et, en cours de session, l'outil de développement
 *  rangé dans « Mon profil » — fabrique ici une identité au format EXACT
 *  d'Azure App Service, et la dépose dans un cookie que le middleware replace
 *  en en-tête à chaque requête (voir `src/middleware.ts`).
 *
 *  ⚠️ CE N'EST PAS UNE AUTHENTIFICATION : rien n'empêche de se déclarer comme
 *  un collègue. C'est un outil de développement, et il refuse de s'exécuter
 *  dès que l'application tourne derrière la vraie connexion Microsoft — où
 *  cette même identité vient d'Entra ID, après MFA.
 * =============================================================================
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { verifierChoixUtilisateur } from "@/lib/services/utilisateurs";
import {
  COOKIE_PRINCIPAL,
  DUREE_COOKIE_PRINCIPAL_SECONDES,
  encoderPrincipal,
  oidLocal,
} from "@/lib/principal-client";
import {
  authentificationLocale,
  contexteLecture,
  COOKIE_VOIR_COMME,
} from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

export async function choisirUtilisateur(utilisateurId: string): Promise<ResultatAction> {
  if (!authentificationLocale()) {
    return {
      succes: false,
      message: "La connexion est assurée par Microsoft : ce menu n'est pas utilisable ici.",
    };
  }

  // `contexteLecture` et non `contexteCourant` : sur l'écran de connexion,
  // personne n'est encore là, et `contexteCourant` lève. C'est le service qui
  // décide ce que l'absence d'identité autorise — entrer, justement.
  const resultat = await appelerService(
    async () => verifierChoixUtilisateur({ utilisateurId }, await contexteLecture()),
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

/**
 * Se déconnecter, en local.
 *
 * EN LIGNE, CETTE ACTION N'EXISTE PAS : la session est celle d'App Service, et
 * c'est `/.auth/logout` qui la ferme (voir `BoutonDeconnexion`). Effacer un
 * cookie de notre côté laisserait la session Microsoft ouverte — on croirait
 * être sorti, et le premier lien rouvrirait tout.
 *
 * Le cookie du mode « voir comme » part avec : rester connecté sous les yeux
 * de quelqu'un d'autre après une déconnexion serait la pire des surprises au
 * retour.
 */
export async function seDeconnecter(): Promise<ResultatAction> {
  if (!authentificationLocale()) {
    return {
      succes: false,
      message: "La connexion est assurée par Microsoft : utilisez le lien de déconnexion.",
    };
  }

  const boite = await cookies();
  boite.delete(COOKIE_PRINCIPAL);
  boite.delete(COOKIE_VOIR_COMME);

  revalidatePath("/", "layout");
  redirect("/connexion");
}
