/**
 * =============================================================================
 *  Service — Contrôles de mise en ligne (lot 3b)
 * =============================================================================
 *  Ce que l'écran Administration › Contrôles de mise en ligne affiche : la
 *  connexion Microsoft, la double authentification, la base, les documents,
 *  la supervision. Il CONSTATE (la base répond-elle ?), puis laisse juger la
 *  fonction pure `evaluerControles`.
 *
 *  Lecture seule. Réservé à `CONSULTER_ERREURS` : l'écran dit comment
 *  l'installation est faite, ce qui n'a pas à être lu par tous.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { evaluerControles, type Controle } from "@/lib/controles-mise-en-ligne";
import { fuseauEffectif } from "@/lib/fuseau";
import { aLaPermission } from "@/lib/services/droits";
import { echecDroit, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";

export async function lireControlesMiseEnLigne(
  contexte: Contexte,
  /** Le MFA de la connexion, lu par `mfaDeLaConnexion()` : le service n'importe pas `next/*`. */
  mfa: boolean | null,
  env: Partial<Record<string, string | undefined>> = process.env,
): Promise<ResultatService<Controle[]>> {
  if (!aLaPermission(contexte, "CONSULTER_ERREURS")) {
    return echecDroit("Votre habilitation ne permet pas de lire les contrôles de mise en ligne.");
  }

  let baseJoignable = true;
  try {
    await db.utilisateur.count();
  } catch {
    baseJoignable = false;
  }

  return reussite(
    evaluerControles(env, {
      baseJoignable,
      mfa,
      fuseau: fuseauEffectif(),
    }),
  );
}
