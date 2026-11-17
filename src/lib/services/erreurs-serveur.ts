/**
 * =============================================================================
 *  Service — Journal des erreurs serveur (audit du 16/11/2026, point I13)
 * =============================================================================
 *  Deux fonctions, et un seul écrivain :
 *
 *    - `consignerErreurServeur`, appelée par `onRequestError`
 *      (`src/instrumentation.ts`) et par personne d'autre. Elle ne reçoit PAS
 *      de contexte : c'est le serveur qui consigne sa propre panne, pas une
 *      personne qui écrit. Elle reste donc HORS du catalogue d'API (règle 22).
 *    - `listerErreursServeur`, pour Administration › Erreurs du serveur, avec
 *      la permission `CONSULTER_ERREURS`.
 *
 *  Une table TECHNIQUE (comme `appels_ia`) : ni archivée, ni journalisée, et
 *  rien ne la purge tout seul (règle 16).
 * =============================================================================
 */

import { db } from "@/lib/db";
import type { ErreurDecrite } from "@/lib/erreurs-serveur";
import { aLaPermission } from "@/lib/services/droits";
import { echecDroit, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { nomComplet } from "@/lib/utils";

/** Écrit la ligne. Ne lève jamais : une panne du journal ne doit pas masquer la panne d'origine. */
export async function consignerErreurServeur(
  erreur: ErreurDecrite,
  utilisateurId: string | null,
): Promise<boolean> {
  try {
    await db.erreurServeur.create({ data: { ...erreur, utilisateurId } });
    return true;
  } catch (panne) {
    console.error("Le journal des erreurs n'a pas pu être écrit.", panne);
    return false;
  }
}

export type ErreurListee = Awaited<ReturnType<typeof db.erreurServeur.findMany>>[number] & {
  personne: string | null;
};

/**
 * Les dernières erreurs, les plus récentes d'abord. `identifiant` retrouve
 * celle qu'un collaborateur a transmise depuis l'écran d'erreur.
 *
 * Une LECTURE : `aLaPermission`, et non `exigerPermission`, qui refuserait en
 * « voir comme » — regarder n'écrit rien.
 */
export async function listerErreursServeur(
  filtres: { identifiant?: string | null },
  contexte: Contexte,
  limite = 200,
): Promise<ResultatService<ErreurListee[]>> {
  if (!aLaPermission(contexte, "CONSULTER_ERREURS")) {
    return echecDroit("Votre habilitation ne permet pas de consulter le journal des erreurs.");
  }

  const identifiant = filtres.identifiant?.trim();
  const erreurs = await db.erreurServeur.findMany({
    where: identifiant ? { identifiant: { equals: identifiant, mode: "insensitive" } } : {},
    orderBy: { survenueLe: "desc" },
    take: limite,
  });

  // L'identifiant est nu (pas de relation, voir le schéma) : les noms se
  // relisent à part. Une fiche supprimée depuis donne « personne inconnue ».
  const ids = [...new Set(erreurs.map((erreur) => erreur.utilisateurId).filter((id): id is string => id !== null))];
  const personnes = await db.utilisateur.findMany({
    where: { id: { in: ids } },
    select: { id: true, prenom: true, nom: true },
  });
  const noms = new Map(personnes.map((personne) => [personne.id, nomComplet(personne.prenom, personne.nom)]));

  return reussite(
    erreurs.map((erreur) => ({
      ...erreur,
      personne: erreur.utilisateurId ? (noms.get(erreur.utilisateurId) ?? "Personne inconnue") : null,
    })),
  );
}
