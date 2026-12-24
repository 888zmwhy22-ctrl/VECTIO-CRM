/**
 * =============================================================================
 *  Créer un besoin : UN point d'entrée, un choix qu'on ne peut pas confondre
 *  (décision de Louis du 24/12/2026)
 * =============================================================================
 *  Une PRESTATION (mission chez le client, le consultant reste chez nous,
 *  comptée dans les stats commerciales) et un RECRUTEMENT chez un client
 *  (chasse de tête, hors stats, un fee à part — règle 99) sont deux objets
 *  qui ne se mélangent JAMAIS. Se tromper de formulaire ferait entrer une
 *  embauche dans l'entonnoir, ou sortir une mission des stats.
 *
 *  D'où une seule porte, `/besoins/creer` : tout lien de création y mène, et
 *  chaque formulaire RENVOIE au choix quand il est ouvert sans le type qu'il
 *  porte (`?type=…`, posé par la carte choisie). Un lien écrit demain à côté
 *  tombe donc sur le choix, jamais sur un formulaire « par défaut ». Aucune
 *  conversion d'un type vers l'autre n'existe : on archive et on recrée.
 *
 *  Fichier PUR : adresses et textes, sans base ni Next — l'écran, les pages et
 *  le test d'écran lisent les mêmes.
 */

export const TYPES_DE_BESOIN = ["prestation", "recrutement"] as const;
export type TypeDeBesoin = (typeof TYPES_DE_BESOIN)[number];

/** L'adresse UNIQUE du choix. */
export const ADRESSE_DU_CHOIX = "/besoins/creer";

/** Les formulaires, chacun pour son type. */
const FORMULAIRES: Record<TypeDeBesoin, string> = {
  prestation: "/besoins/nouveau",
  recrutement: "/besoins/recrutements/nouveau",
};

/**
 * Ce qu'un lien peut emporter jusqu'au formulaire. Le candidat ne sert qu'au
 * recrutement (le formulaire d'un besoin ne le connaît pas) : il ne part que
 * vers lui.
 */
export type ContexteDeCreation = { compte?: string; candidat?: string };

const PARAMETRES_DU_TYPE: Record<TypeDeBesoin, readonly (keyof ContexteDeCreation)[]> = {
  prestation: ["compte"],
  recrutement: ["compte", "candidat"],
};

function chaine(parametres: URLSearchParams): string {
  const texte = parametres.toString();
  return texte ? `?${texte}` : "";
}

/** `/besoins/creer`, avec le compte ou le candidat d'où l'on vient. */
export function adresseDuChoix(contexte: ContexteDeCreation = {}): string {
  const parametres = new URLSearchParams();
  if (contexte.compte) parametres.set("compte", contexte.compte);
  if (contexte.candidat) parametres.set("candidat", contexte.candidat);
  return `${ADRESSE_DU_CHOIX}${chaine(parametres)}`;
}

/** L'adresse d'un formulaire, AVEC son type : la seule qui l'ouvre. */
export function adresseDuFormulaire(type: TypeDeBesoin, contexte: ContexteDeCreation = {}): string {
  const parametres = new URLSearchParams({ type });
  for (const cle of PARAMETRES_DU_TYPE[type]) {
    const valeur = contexte[cle];
    if (valeur) parametres.set(cle, valeur);
  }
  return `${FORMULAIRES[type]}${chaine(parametres)}`;
}

/** Un formulaire ouvert sans son type renvoie au choix (`redirect`). */
export function formulaireOuvertParLeChoix(type: TypeDeBesoin, typeRecu: string | undefined): boolean {
  return typeRecu === type;
}

/**
 * Les deux cartes et les deux bandeaux. Le texte dit ce que c'est ET ce que
 * ça fait (les stats) : c'est la conséquence qu'on oublie quand on se trompe.
 */
export const DESCRIPTION_DES_TYPES: Record<
  TypeDeBesoin,
  { titre: string; cEstQuoi: string; ceQueCaFait: string; bandeau: string }
> = {
  prestation: {
    titre: "Prestation",
    cEstQuoi: "Une mission chez le client, le consultant reste chez Vectio.",
    ceQueCaFait: "Compte dans tes stats commerciales (R+, RT, D+…).",
    bandeau: "Besoin de prestation",
  },
  recrutement: {
    titre: "Recrutement",
    cEstQuoi: "Le client embauche directement le candidat (chasse de tête).",
    ceQueCaFait: "Hors stats commerciales — un fee one-shot pour le BM.",
    bandeau: "Recrutement — le client embauche le candidat",
  },
};
