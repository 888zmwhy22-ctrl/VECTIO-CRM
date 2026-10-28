/**
 * =============================================================================
 *  Réponses de l'API
 * =============================================================================
 *  La seule traduction entre le vocabulaire des services et celui d'HTTP.
 *
 *  Un service renvoie un refus avec sa NATURE (`code`, voir
 *  `services/contexte.ts`) ; HTTP veut un nombre. La correspondance est
 *  établie ici, une fois, et elle est volontairement ennuyeuse : si elle
 *  demandait de la réflexion à chaque route, chaque route répondrait
 *  différemment.
 *
 *  POURQUOI 422 PAR DÉFAUT, ET NON 400 : un refus sans code est une règle
 *  métier — « pas de D+ sans RH+ », « ce besoin n'a pas de TJM ». La requête
 *  était bien formée, le serveur l'a comprise, et il refuse quand même. C'est
 *  exactement ce que dit 422, là où 400 laisserait croire à une faute de
 *  syntaxe et enverrait l'appelant chercher au mauvais endroit.
 * =============================================================================
 */

import type { CodeEchec, EchecService, ResultatService } from "@/lib/services/contexte";

const STATUTS: Record<CodeEchec, number> = {
  VALIDATION: 400,
  DROIT: 403,
  PERIMETRE: 403,
  INTROUVABLE: 404,
  ETAT: 409,
  CADENCE: 429,
};

/** Corps d'erreur de l'API, identique pour tous les refus. */
export type CorpsErreur = {
  erreur: {
    /** Nature du refus. « REGLE_METIER » quand le service n'en précise pas. */
    code: CodeEchec | "REGLE_METIER" | "PANNE" | "CHEMIN_INCONNU" | "CORPS_ILLISIBLE";
    message: string;
    /** Messages par champ, quand le refus porte sur une saisie. */
    champs?: Record<string, string[]>;
  };
};

const ENTETES = { "content-type": "application/json; charset=utf-8" } as const;

function corps(valeur: unknown, statut: number): Response {
  return new Response(JSON.stringify(valeur), { status: statut, headers: ENTETES });
}

/** Réponse de succès : les données du service, sous la clé `donnees`. */
export function reponseDonnees(donnees: unknown): Response {
  return corps({ donnees }, 200);
}

/**
 * Le statut HTTP d'un refus de service.
 *
 * EXPOSÉ parce que l'API n'est pas la seule porte : l'export Excel de
 * l'explorateur refuse lui aussi, et il codait son propre statut — un 403 pour
 * TOUT refus, y compris une saisie invalide. Un lien mal formé annonçait donc
 * « vous n'avez pas le droit » à quelqu'un qui l'avait. Deux tables de
 * correspondance, c'est une de trop (règle 22).
 */
export function statutHttpDe(echec: EchecService): number {
  return echec.code ? STATUTS[echec.code] : 422;
}

/** Réponse de refus, à partir de l'échec rendu par un service. */
export function reponseEchec(echec: EchecService): Response {
  const code = echec.code ?? "REGLE_METIER";
  const statut = statutHttpDe(echec);

  return corps(
    { erreur: { code, message: echec.message, ...(echec.erreurs ? { champs: echec.erreurs } : {}) } },
    statut,
  );
}

/** Réponse d'erreur construite à la main, hors résultat de service. */
export function reponseErreur(
  code: CorpsErreur["erreur"]["code"],
  message: string,
  statut: number,
): Response {
  return corps({ erreur: { code, message } }, statut);
}

/** Traduit le résultat d'un service, quel qu'il soit. */
export function reponseResultat(resultat: ResultatService<unknown>): Response {
  return resultat.succes ? reponseDonnees(resultat.donnees) : reponseEchec(resultat);
}

/**
 * Réponse à une panne. Le détail part dans les journaux du serveur, JAMAIS
 * dans la réponse : un message d'erreur de base de données renseigne autant
 * sur la structure des données que sur la panne elle-même.
 */
export function reponsePanne(contexte: string, erreur: unknown): Response {
  console.error(`API — ${contexte}`, erreur);
  return reponseErreur(
    "PANNE",
    "Le serveur n'a pas pu traiter cette demande. L'incident est enregistré.",
    500,
  );
}
