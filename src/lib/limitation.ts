/**
 * =============================================================================
 *  Limitation de cadence
 * =============================================================================
 *  Les tentatives de CONNEXION ne sont pas notre affaire : Microsoft Entra ID
 *  s'en charge, avec son verrouillage intelligent — personne n'atteint
 *  l'application sans être authentifié. Reste le reste : un compte légitime
 *  (ou un script lancé par mégarde avec les droits de quelqu'un) qui enverrait
 *  des milliers d'écritures d'affilée, et saturerait la petite base B1ms.
 *
 *  Le compteur est EN MÉMOIRE, et c'est un choix assumé, pas un oubli :
 *    - l'application tourne sur une seule instance (plan Basic B1), donc un
 *      compteur partagé n'apporterait rien ;
 *    - un redémarrage remet les compteurs à zéro, ce qui est sans conséquence
 *      pour un abus involontaire, le seul que l'on cherche à arrêter ;
 *    - aucune dépendance de plus (ni Redis, ni table) pour un outil interne
 *      à dix personnes.
 *
 *  Le jour où le CRM passe à plusieurs instances, ce fichier est le seul à
 *  changer — ou l'on branche un pare-feu applicatif devant.
 * =============================================================================
 */

/** Écritures autorisées par personne et par minute. */
export const PLAFOND_ECRITURES_PAR_MINUTE = 120;

/** Imports de fichiers autorisés par personne et par heure. */
export const PLAFOND_IMPORTS_PAR_HEURE = 20;

const UNE_MINUTE_MS = 60 * 1000;

type Fenetre = { ouverteLe: number; nombre: number };

const fenetres = new Map<string, Fenetre>();

/**
 * Au-delà, on purge les clés expirées. Sans cette borne, une application qui
 * tourne des mois garderait une entrée par personne et par type d'action —
 * minuscule, mais sans raison.
 */
const TAILLE_AVANT_PURGE = 1000;

function purger(maintenant: number, fenetreMs: number): void {
  for (const [cle, fenetre] of fenetres) {
    if (maintenant - fenetre.ouverteLe > fenetreMs) fenetres.delete(cle);
  }
}

/**
 * Enregistre une tentative et dit si elle est dans les limites.
 *
 * `cle` identifie la personne ET le type d'action : « écriture de
 * camille@vectio.fr » et « import de camille@vectio.fr » se comptent à part.
 */
export function cadenceAcceptable(
  cle: string,
  plafond = PLAFOND_ECRITURES_PAR_MINUTE,
  fenetreMs = UNE_MINUTE_MS,
): boolean {
  const maintenant = Date.now();

  if (fenetres.size > TAILLE_AVANT_PURGE) purger(maintenant, fenetreMs);

  const fenetre = fenetres.get(cle);

  if (!fenetre || maintenant - fenetre.ouverteLe > fenetreMs) {
    fenetres.set(cle, { ouverteLe: maintenant, nombre: 1 });
    return true;
  }

  fenetre.nombre += 1;
  return fenetre.nombre <= plafond;
}

/** Remise à zéro, pour les tests. */
export function reinitialiserCadences(): void {
  fenetres.clear();
}
