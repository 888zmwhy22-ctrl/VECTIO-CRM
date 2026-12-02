/**
 * =============================================================================
 *  SIRET et SIREN — le contrôle à la saisie (corrections terrain V1, point 10)
 * =============================================================================
 *  Un SIRET est le numéro d'un ÉTABLISSEMENT : les 9 chiffres du SIREN (la
 *  société) puis 5 chiffres (le NIC). Le SIRET retenu sur un compte est celui
 *  de l'établissement FACTURÉ. Un compte = un SIREN (décision de Louis) : une
 *  filiale a son propre SIREN, c'est un autre compte, rattaché à sa maison-mère
 *  par le champ GROUPE.
 *
 *  LA CLÉ DE CONTRÔLE est celle de Luhn, sur les 14 chiffres comme sur les 9 du
 *  SIREN. UNE EXCEPTION, officielle : les établissements de La Poste (SIREN
 *  356 000 000) ont des SIRET hors Luhn, dont la somme des chiffres est un
 *  multiple de 5. On l'accepte, plutôt que de refuser un vrai client.
 *
 *  Fonctions pures, sans base : l'écran, le service et les tests les appellent.
 * =============================================================================
 */

/** Retire espaces et points, tolérés à la saisie (« 123 456 789 00012 »). */
export function normaliserNumero(valeur: string): string {
  return valeur.replace(/[\s.  ]/g, "");
}

/** La clé de Luhn : vrai si la somme pondérée est un multiple de 10. */
export function cleDeLuhnValide(chiffres: string): boolean {
  let somme = 0;
  for (let rang = 0; rang < chiffres.length; rang += 1) {
    let chiffre = Number(chiffres[chiffres.length - 1 - rang]);
    if (rang % 2 === 1) {
      chiffre *= 2;
      if (chiffre > 9) chiffre -= 9;
    }
    somme += chiffre;
  }
  return somme % 10 === 0;
}

const SIREN_LA_POSTE = "356000000";

export type ErreurSiret = "FORMAT" | "CLE";

/** `null` si le SIRET (déjà normalisé) est valide, sinon la raison. */
export function erreurSiret(siret: string): ErreurSiret | null {
  if (!/^\d{14}$/.test(siret)) return "FORMAT";
  if (siret.startsWith(SIREN_LA_POSTE)) {
    const somme = [...siret].reduce((total, chiffre) => total + Number(chiffre), 0);
    return somme % 5 === 0 ? null : "CLE";
  }
  return cleDeLuhnValide(siret) ? null : "CLE";
}

export const MESSAGES_SIRET: Record<ErreurSiret, string> = {
  FORMAT: "Le SIRET doit comporter exactement 14 chiffres (les espaces sont acceptés).",
  CLE: "Ce SIRET n'est pas valide : sa clé de contrôle ne correspond pas. Vérifiez une faute de frappe.",
};

/** Les 9 premiers chiffres : le SIREN de la société. */
export function sirenDuSiret(siret: string): string {
  return siret.slice(0, 9);
}
