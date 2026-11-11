/**
 * =============================================================================
 *  Qui est rattaché au Groupe VECTIO (lot 10·0)
 * =============================================================================
 *  DEUX CHEMINS Y MÈNENT, et toute question « cette personne est-elle au
 *  Groupe ? » doit passer par ce fichier :
 *
 *    1. un rattachement ENREGISTRÉ à la société qui couvre le groupe ;
 *    2. l'habilitation VERROUILLÉE — COSMIC FOUNDER dans la grille livrée.
 *
 *  POURQUOI LE SECOND. Un fondateur qui n'est rattaché à rien ne voit aucune
 *  affaire, et surtout ne peut rattacher personne — pas même lui-même : on ne
 *  donne pas ce qu'on n'a pas (règle 15). C'est exactement ce qui est arrivé
 *  à la mise en service de la base réelle. L'habilitation verrouillée est
 *  celle qui ouvre tout, et qui ne se modifie pas : la rattacher d'office au
 *  Groupe ferme ce cul-de-sac sans dépendre d'une ligne de données qu'on
 *  pourrait oublier ou retirer par erreur.
 *
 *  On reconnaît l'habilitation à son VERROU, jamais à son nom (règle 15) —
 *  comme `refusDernierFondateur`.
 *
 *  Le calcul existe en DEUX FORMES, et il le faut : une fonction pour une
 *  fiche déjà lue, et une clause Prisma pour une liste de personnes. Écrites
 *  côte à côte ici, elles ne peuvent pas diverger sans que ça se voie.
 * =============================================================================
 */

/** Ce qu'il faut avoir lu d'une fiche pour trancher. */
export type FicheRattachement = {
  societes: { societe: { couvreLeGroupe: boolean } }[];
  habilitation: { verrouillee: boolean } | null;
};

/** La sélection Prisma qui fournit `FicheRattachement`. */
export const SELECTION_RATTACHEMENT = {
  societes: { select: { societe: { select: { couvreLeGroupe: true } } } },
  habilitation: { select: { verrouillee: true } },
} as const;

export function estRattacheAuGroupe(fiche: FicheRattachement): boolean {
  return (
    fiche.habilitation?.verrouillee === true ||
    fiche.societes.some((ligne) => ligne.societe.couvreLeGroupe)
  );
}

/**
 * Son contraire, en clause Prisma sur `Utilisateur` : ceux qui ne sont PAS au
 * Groupe. Écrite en positif, jamais comme un `NOT` : une négation sur une
 * habilitation vide vaudrait NULL en SQL, et la personne sans habilitation
 * disparaîtrait au lieu d'être retenue (voir « pièges connus »).
 */
export const CLAUSE_HORS_GROUPE = {
  AND: [
    { societes: { none: { societe: { couvreLeGroupe: true } } } },
    { OR: [{ habilitationId: null }, { habilitation: { is: { verrouillee: false } } }] },
  ],
};
