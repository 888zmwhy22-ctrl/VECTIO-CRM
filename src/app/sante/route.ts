/**
 * =============================================================================
 *  Sonde de santé
 * =============================================================================
 *  Répond « ok » si l'application tourne ET si la base répond. C'est la seule
 *  adresse publique du CRM : Azure l'interroge toutes les minutes et redémarre
 *  le site s'il cesse de répondre, et le déploiement la vérifie avant de se
 *  déclarer réussi.
 *
 *  Elle est donc EXCLUE de l'authentification (voir `excludedPaths` dans
 *  `infra/main.bicep`) — sans quoi Azure recevrait une redirection vers la
 *  page de connexion de Microsoft et conclurait à une panne. Elle ne révèle
 *  rien : ni version, ni nom de serveur, ni compte.
 *
 *  L'EMPREINTE DE LA VERSION (lot 3b). Le déploiement doit vérifier que c'est
 *  bien le commit livré qui répond, et non l'ancienne version encore en
 *  place. On donne l'empreinte SHA-256 de la version plutôt que la version :
 *  le workflow, qui connaît le commit, recalcule la même ; un passant
 *  n'apprend rien (`empreinteVersion`, `src/lib/version-serveur.ts`).
 * =============================================================================
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { empreinteVersion } from "@/lib/version-serveur";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // Une vraie requête, pas un simple « le processus est vivant » : une
    // application qui tourne sans sa base ne sert à rien. `count` passe par
    // l'API typée de Prisma, le projet n'écrit aucun SQL à la main.
    await db.utilisateur.count();
    return NextResponse.json({ etat: "ok", version: empreinteVersion() });
  } catch {
    // 503 : Azure comprend « indisponible » et redémarre. Le détail de
    // l'erreur part dans les journaux du serveur, jamais dans la réponse.
    return NextResponse.json({ etat: "base injoignable" }, { status: 503 });
  }
}
