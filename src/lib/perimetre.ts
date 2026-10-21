/**
 * =============================================================================
 *  Périmètre — qui voit quoi (primitives)
 * =============================================================================
 *  LA RÈGLE DU LOT 5 (règle 17 d'AGENTS.md). Jusqu'au lot 4, tout le monde
 *  lisait tout. Ce n'est plus vrai :
 *
 *    · CLOISONNÉS par périmètre — besoins, positionnements, missions, CA,
 *      marges et tableaux de bord. Un ingénieur d'affaires ne voit pas les
 *      affaires d'un collègue, même de sa propre agence.
 *    · PARTAGÉS en lecture par tout le monde — comptes, contacts, candidats.
 *      Les cloisonner fabriquerait des doublons et des appels en double chez
 *      le client (principe 6 de la vision). Chaque fiche affiche qui la suit.
 *
 *  Le PÉRIMÈTRE d'une personne, c'est elle plus toutes celles qui sont sous
 *  elle dans la pyramide, à n'importe quelle profondeur. Il ne se stocke pas :
 *  il se calcule en descendant `responsableId` (voir
 *  `src/lib/services/perimetre.ts`). Ajouter un niveau ne demande donc aucun
 *  code.
 *
 *  CE FICHIER NE CONTIENT AUCUNE REQUÊTE, comme `archivage.ts` et `entite.ts` :
 *  rien que le type et les filtres, utilisables par les services comme par les
 *  pages, et testables sans base de données. Le calcul, lui, est dans le
 *  service du même nom.
 * =============================================================================
 */

/**
 * Périmètre de lecture et d'écriture, sous une forme explicite plutôt qu'un
 * `string[] | null` : « total » et « vide » sont deux situations opposées, et
 * les confondre ouvrirait tout à quelqu'un qui ne doit rien voir.
 */
export type Perimetre =
  | { total: true }
  /** Identifiants des porteurs visibles : soi, plus toute son équipe. */
  | { total: false; utilisateurIds: readonly string[] };

/** Périmètre sans limite : la direction, et le rôle technique ADMIN. */
export const PERIMETRE_TOTAL: Perimetre = { total: true };

/** Périmètre de personne : utilisé quand aucune identité n'est établie. */
export const PERIMETRE_VIDE: Perimetre = { total: false, utilisateurIds: [] };

export function perimetreDesUtilisateurs(utilisateurIds: readonly string[]): Perimetre {
  return { total: false, utilisateurIds };
}

/**
 * Profondeur maximale explorée en descendant la pyramide.
 *
 * Ce n'est pas une limite fonctionnelle — trois niveaux suffisent au groupe,
 * dix laissent une marge confortable — mais un garde-fou : si un cycle était
 * introduit directement en base, en contournant le service, le calcul
 * s'arrêterait au lieu de tourner sans fin. L'ensemble des personnes déjà
 * vues joue le même rôle ; les deux ensemble rendent la boucle impossible.
 */
export const PROFONDEUR_MAX_PYRAMIDE = 10;

/**
 * Vrai si la fiche portée par `porteurId` entre dans le périmètre.
 *
 * UNE FICHE SANS PORTEUR N'ENTRE DANS AUCUN PÉRIMÈTRE RESTREINT, et c'est une
 * décision : elle n'arrive que quand un compte a été désactivé après un
 * départ. La laisser visible de tous serait une fuite ; la direction, elle, la
 * voit et peut la réattribuer (écran d'organigramme).
 */
export function estDansPerimetre(
  perimetre: Perimetre,
  porteurId: string | null | undefined,
): boolean {
  if (perimetre.total) return true;
  if (!porteurId) return false;
  return perimetre.utilisateurIds.includes(porteurId);
}

/**
 * Clause Prisma : les fiches du périmètre, par leur propriétaire.
 *
 * ⚠️ PIÈGE SQL, celui qu'AGENTS.md signale : `proprietaireId` est facultatif,
 * et `NOT (proprietaireId IN …)` vaudrait NULL — donc faux — sur les fiches
 * sans propriétaire. On construit donc TOUJOURS l'ensemble à INCLURE, jamais
 * celui à exclure. `in: []` ne renvoie aucune ligne, ce qui est exactement ce
 * qu'il faut pour un périmètre vide.
 */
export function filtrePerimetre(
  perimetre: Perimetre,
): { proprietaireId?: { in: string[] } } {
  if (perimetre.total) return {};
  // Copie mutable : Prisma refuse un `readonly string[]` dans un `in`.
  return { proprietaireId: { in: [...perimetre.utilisateurIds] } };
}

/**
 * L'étiquette du besoin rattaché à un échange ou à une tâche — ou `null` si ce
 * besoin n'est pas dans le périmètre de qui regarde.
 *
 * POURQUOI CE DÉTOUR : les échanges et les tâches sont PARTAGÉS, les besoins
 * sont CLOISONNÉS. Rattacher les uns aux autres fait voyager le titre d'un
 * besoin hors de son périmètre : la fiche d'un compte annonçait « ces besoins
 * sont suivis par une autre équipe » trois lignes au-dessus d'un échange
 * étiqueté « 2 Data Engineers senior ». Que le compte ait des affaires
 * ailleurs est une information qu'on donne ; lesquelles, non.
 */
export function etiquetteBesoin(
  perimetre: Perimetre,
  besoin: { id: string; titre: string; proprietaireId: string | null } | null,
): { id: string; titre: string } | null {
  if (!besoin || !estDansPerimetre(perimetre, besoin.proprietaireId)) return null;
  return { id: besoin.id, titre: besoin.titre };
}

/**
 * Clause Prisma pour un objet dont le porteur est son AUTEUR : un échange
 * consigné appartient à qui l'a mené, et c'est par là qu'il entre dans un
 * périmètre et dans un entonnoir.
 */
export function filtrePerimetreAuteur(perimetre: Perimetre): { auteurId?: { in: string[] } } {
  if (perimetre.total) return {};
  return { auteurId: { in: [...perimetre.utilisateurIds] } };
}

/**
 * Clause Prisma pour un positionnement, qui a DEUX porteurs possibles : celui
 * qui le suit, et le responsable du besoin. Le recruteur présente le candidat,
 * le commercial du besoin obtient la réponse du client : les deux doivent le
 * voir (c'est déjà la règle de `droits.ts` pour l'écriture).
 */
export function filtrePerimetrePositionnement(perimetre: Perimetre): {
  OR?: [
    { proprietaireId: { in: string[] } },
    { besoin: { is: { proprietaireId: { in: string[] } } } },
  ];
} {
  if (perimetre.total) return {};
  const dans = { in: [...perimetre.utilisateurIds] };
  return { OR: [{ proprietaireId: dans }, { besoin: { is: { proprietaireId: dans } } }] };
}
