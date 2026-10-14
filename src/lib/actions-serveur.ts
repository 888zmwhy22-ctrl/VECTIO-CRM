/**
 * =============================================================================
 *  Passerelle entre les actions serveur et la couche de services
 * =============================================================================
 *  Les actions serveur ne contiennent plus de logique métier : elles lisent le
 *  formulaire, appellent un service, puis rafraîchissent les écrans. Ces
 *  outils factorisent la partie mécanique de ce travail.
 *
 *  Ils vivent hors des fichiers `actions.ts` parce qu'un fichier marqué
 *  `"use server"` ne peut exporter que des fonctions asynchrones appelables
 *  depuis le navigateur — un utilitaire exporté de là deviendrait, par
 *  accident, un point d'entrée public.
 * =============================================================================
 */

import type { EchecService, ResultatService } from "@/lib/services/contexte";
import { valeursSoumises, type ResultatAction } from "@/lib/validations";

/** Convertit un FormData en objet simple, que le service validera. */
export function lireFormulaire(donnees: FormData): Record<string, unknown> {
  return Object.fromEntries(donnees.entries());
}

/**
 * Exécute un appel de service en transformant une panne en message lisible.
 * Le détail technique part dans les journaux du serveur, jamais à l'écran.
 */
export async function appelerService<T>(
  appel: () => Promise<ResultatService<T>>,
  messagePanne: string,
): Promise<ResultatService<T>> {
  try {
    return await appel();
  } catch (erreur) {
    console.error(messagePanne, erreur);
    return { succes: false, message: messagePanne };
  }
}

/**
 * Échec renvoyé à un formulaire, avec la saisie d'origine pour qu'il puisse
 * la réafficher : React 19 vide un formulaire non contrôlé à la fin de chaque
 * action, y compris quand elle échoue.
 */
export function echecFormulaire(
  resultat: EchecService,
  donnees: FormData,
): ResultatAction {
  return { ...resultat, valeurs: valeursSoumises(donnees) };
}
