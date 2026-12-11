/**
 * =============================================================================
 *  Interface instantanée : ce qui se décide sans React (11/12/2026)
 * =============================================================================
 *  Fonctions PURES, testées sans navigateur (`tests/navigation-instantanee.test.ts`) :
 *    - un clic est-il une navigation INTERNE qui va changer de page ? (la
 *      barre de navigation ne doit s'allumer que dans ce cas, sinon elle
 *      resterait allumée sur un lien qui ouvre un nouvel onglet) ;
 *    - la garde d'envoi : un même contrôle n'envoie qu'une fois tant que sa
 *      réponse n'est pas revenue ;
 *    - la valeur anticipée d'un champ, exactement celle que le serveur rendra.
 *  Rien ici ne décide d'une règle métier : le serveur reste la vérité.
 * =============================================================================
 */

/** Ce qu'on lit d'un clic pour savoir s'il navigue. */
export type ClicSurLien = {
  /** `href` résolu du lien (absolu). */
  href: string | null;
  /** L'adresse de la page en cours (absolue). */
  adresseCourante: string;
  /** Bouton de la souris : 0 = principal. */
  bouton: number;
  /** Une touche qui ouvre ailleurs (⌘, Ctrl, Maj, Alt). */
  modificateur: boolean;
  /** `target` du lien (`_blank` ouvre ailleurs). */
  cible: string | null;
  /** Un lien de téléchargement ne change pas de page. */
  telechargement: boolean;
};

/** Sans le fragment : `#echanges` ne recharge pas la page. */
function sansFragment(adresse: URL): string {
  return `${adresse.origin}${adresse.pathname}${adresse.search}`;
}

/**
 * VRAI seulement pour un clic principal, sans touche, sur un lien du même
 * site qui mène à UNE AUTRE adresse (chemin ou paramètres). Un `tel:`, un
 * `mailto:`, un lien externe, un nouvel onglet, un téléchargement ou un
 * simple fragment ne naviguent pas dans l'application.
 */
export function estNavigationInterne(clic: ClicSurLien): boolean {
  if (!clic.href || clic.bouton !== 0 || clic.modificateur || clic.telechargement) return false;
  if (clic.cible && clic.cible !== "_self") return false;
  let destination: URL;
  let courante: URL;
  try {
    destination = new URL(clic.href);
    courante = new URL(clic.adresseCourante);
  } catch {
    return false;
  }
  if (destination.protocol !== "http:" && destination.protocol !== "https:") return false;
  if (destination.origin !== courante.origin) return false;
  return sansFragment(destination) !== sansFragment(courante);
}

/**
 * LA GARDE D'ENVOI. Un envoi porte la CLÉ de ce qu'il vise (la fiche) et un
 * NUMÉRO croissant. Tant qu'un envoi est en cours, un second est refusé — un
 * double clic, une touche répétée ne font qu'une écriture. Seule la réponse de
 * l'envoi en cours rouvre la garde (un numéro périmé ne ferme rien). Qu'une
 * réponse en retard ne touche pas la fiche suivante, c'est la clé de la carte
 * (`key` = le contact) qui le garantit : la carte suivante naît neuve.
 */
export type GardeEnvoi = { enCours: { cle: string; numero: number } | null; dernier: number };

export const GARDE_LIBRE: GardeEnvoi = { enCours: null, dernier: 0 };

/** Tente d'ouvrir un envoi : rend la nouvelle garde et le numéro, ou `null` si un envoi est déjà en cours. */
export function ouvrirEnvoi(garde: GardeEnvoi, cle: string): { garde: GardeEnvoi; numero: number } | null {
  if (garde.enCours) return null;
  const numero = garde.dernier + 1;
  return { garde: { enCours: { cle, numero }, dernier: numero }, numero };
}

/** Ferme l'envoi `numero` (réponse reçue) ; un numéro périmé ne ferme rien. */
export function fermerEnvoi(garde: GardeEnvoi, numero: number): GardeEnvoi {
  return garde.enCours?.numero === numero ? { ...garde, enCours: null } : garde;
}

/**
 * LA VALEUR AFFICHÉE D'UN CHAMP SUR PLACE PENDANT L'ENVOI : exactement ce que
 * le serveur rendra si tout va bien — la saisie sans ses blancs autour (les
 * schémas Zod du CRM font `.trim()`), et, pour une liste, le libellé de
 * l'option choisie. Une valeur qui ne correspondrait pas ferait clignoter
 * l'écran au retour du serveur.
 */
export function valeurOptimiste(
  saisie: string,
  options?: readonly { valeur: string; libelle: string }[],
): { brute: string; affichee: string } {
  const brute = saisie.trim();
  if (options) {
    const option = options.find((entree) => entree.valeur === brute);
    return { brute, affichee: option?.libelle ?? brute };
  }
  return { brute, affichee: brute };
}
