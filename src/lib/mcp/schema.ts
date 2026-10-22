/**
 * =============================================================================
 *  Schéma d'entrée d'un outil MCP
 * =============================================================================
 *  Un outil MCP doit DÉCRIRE ce qu'il attend sans le TRANSFORMER, et c'est la
 *  difficulté de cette étape.
 *
 *  LE PIÈGE, en détail. Le SDK valide les arguments avec le schéma qu'on lui
 *  donne, puis remet au gestionnaire le RÉSULTAT de cette validation. Or les
 *  schémas du projet transforment : `dateActivite` convertit « 2026-10-20T10:00 »
 *  en objet `Date`, et `dateOptionnelle` ajoute « T00:00:00 » à une date du
 *  jour pour forcer minuit LOCAL. Passer ce résultat au service, qui revalide
 *  (règle 3), ferait échouer la seconde lecture — un `Date` n'est pas une
 *  chaîne — et repasser par du JSON ne sauverait rien, puisque « 2026-10-30 »
 *  en ressortirait au format complet, que `dateOptionnelle` refuse.
 *
 *  LA SORTIE. Chaque champ devient un `z.any()` porteur du schéma JSON du
 *  champ d'origine, calculé par `z.toJSONSchema(…, { io: "input" })`. Résultat :
 *
 *    - l'assistant voit un schéma PRÉCIS — types, énumérations, longueurs —,
 *      ce dont il a besoin pour composer un appel juste du premier coup ;
 *    - la validation ne touche à rien, et le service reçoit exactement ce que
 *      l'appelant a envoyé, comme par l'API ;
 *    - le service reste le SEUL juge de ce qui est valide. C'est déjà la règle
 *      (règle 3) ; ici elle est aussi une nécessité technique.
 *
 *  Les champs obligatoires sont déduits du schéma réel, et non recopiés :
 *  est obligatoire celui qui refuse d'être absent (voir `champsObligatoires`).
 * =============================================================================
 */

import { z } from "zod";
import type { Operation } from "@/lib/api/catalogue";
import { champsObligatoires } from "@/lib/api/openapi";

/**
 * `$schema` n'a de sens qu'en tête d'un document : laissé sur un champ, il
 * ferait de chaque propriété un document à part entière.
 */
function sansEnTete(json: Record<string, unknown>): Record<string, unknown> {
  const { $schema: _entete, ...reste } = json;
  return reste;
}

/** Description d'un champ, sans sa mécanique de conversion. */
function champDecrit(champ: z.ZodType) {
  const json = sansEnTete(
    z.toJSONSchema(champ, {
      io: "input",
      unrepresentable: "any",
      cycles: "ref",
      reused: "inline",
    }) as Record<string, unknown>,
  );

  return z.any().meta(json);
}

/**
 * Le schéma d'entrée de l'outil correspondant à une opération.
 *
 * `id` s'ajoute aux opérations dont le chemin en porte un : l'API le lit dans
 * l'adresse, un outil MCP n'a pas d'adresse — il doit donc le recevoir comme
 * un argument, à plat avec les autres. Un assistant compose bien mieux
 * `{ id, statut }` qu'un `{ id, donnees: { statut } }` à deux étages.
 */
export function schemaOutil(operation: Operation) {
  const forme = ("shape" in operation.entree
    ? (operation.entree as unknown as { shape: Record<string, z.ZodType> }).shape
    : {}) as Record<string, z.ZodType>;

  const obligatoires = new Set(champsObligatoires(operation.entree) ?? []);

  const champs: Record<string, z.ZodType> = {};
  if (operation.chemin.includes("{id}")) {
    champs.id = z
      .string()
      .min(1)
      .meta({ description: "Identifiant de la fiche concernée." });
  }

  for (const [nom, champ] of Object.entries(forme)) {
    const decrit = champDecrit(champ);
    champs[nom] = obligatoires.has(nom) ? decrit : decrit.optional();
  }

  return z.object(champs);
}
