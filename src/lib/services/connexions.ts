/**
 * =============================================================================
 *  Service — Connexion d'un compte Microsoft
 * =============================================================================
 *  Chacun connecte SON compte, et le CRM n'accède qu'à ce que cette personne
 *  voit déjà : ses emails, ses rendez-vous, ses réunions. Une autorisation
 *  applicative aurait ouvert les boîtes de tout le monde d'un seul
 *  consentement d'administrateur ; c'est précisément ce qu'on ne veut pas.
 *
 *  AUCUN DROIT DE RÔLE À VÉRIFIER ICI, et c'est voulu : connecter son propre
 *  compte n'est pas une action sur une fiche du CRM. La seule règle est qu'on
 *  ne connecte, ne lit et ne révoque QUE SA PROPRE connexion — le contexte dit
 *  qui agit, et rien dans ce fichier ne permet d'en désigner une autre.
 *  `tests/architecture.test.ts` exempte donc ce service de la règle 15.
 *
 *  NON JOURNALISÉ, comme `ImportBatch` : se connecter et se déconnecter sont
 *  des gestes qu'on refait à volonté, et les dates portées par la ligne
 *  suffisent à dire où en est la connexion.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { graph } from "@/lib/graph/appel";
import { chiffrer, dechiffrer } from "@/lib/graph/chiffrement";
import {
  echangerLeCode,
  jetonEnCache,
  memoriserJeton,
  oublierJeton,
  porteesManquantes,
  PORTEES_DEMANDEES,
  reglagesGraph,
  renouveler,
  type JetonsObtenus,
} from "@/lib/graph/jeton-graph";
import {
  echec,
  echecDroit,
  echecIntrouvable,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerEcriture } from "@/lib/services/droits";

/** Ce que l'écran a besoin de savoir, sans jamais voir un jeton. */
export type EtatConnexion = {
  configure: boolean;
  connecte: boolean;
  compteMicrosoft: string | null;
  connecteLe: Date | null;
  /** Portées demandées mais non accordées : l'écran dit quoi faire. */
  porteesManquantes: string[];
  /** Jeton illisible (clé changée, ligne abîmée) : il faut se reconnecter. */
  aReconnecter: boolean;
  /** Ce que le CRM pourra lire, à afficher avant de connecter. */
  porteesDemandees: readonly string[];
};

function sansIdentite(): ResultatService<never> {
  return echecDroit("Connectez-vous au CRM avant de connecter un compte Microsoft.");
}

/** L'état de la connexion de la personne qui regarde. */
export async function lireConnexion(contexte: Contexte): Promise<ResultatService<EtatConnexion>> {
  const base: EtatConnexion = {
    configure: reglagesGraph() !== null,
    connecte: false,
    compteMicrosoft: null,
    connecteLe: null,
    porteesManquantes: [],
    aReconnecter: false,
    porteesDemandees: PORTEES_DEMANDEES,
  };

  if (!contexte.utilisateurId) return reussite(base);

  const connexion = await db.connexionMicrosoft.findUnique({
    where: { utilisateurId: contexte.utilisateurId },
  });
  if (!connexion || connexion.revoqueeLe) return reussite(base);

  return reussite({
    ...base,
    connecte: true,
    compteMicrosoft: connexion.compteMicrosoft,
    connecteLe: connexion.connecteLe,
    porteesManquantes: porteesManquantes(connexion.portees),
    aReconnecter: dechiffrer(connexion.jetonChiffre) === null,
  });
}

/**
 * Enregistre la connexion à partir du code rendu par Microsoft.
 *
 * L'ADRESSE DE RETOUR est reçue en paramètre, et non devinée : Microsoft exige
 * qu'elle soit identique à celle de la demande d'autorisation, au caractère
 * près, et seule la couche HTTP la connaît.
 */
export async function connecterCompte(
  entree: { code: string; verificateur: string; adresseDeRetour: string },
  contexte: Contexte,
  appeler: typeof fetch = fetch,
): Promise<ResultatService<EtatConnexion>> {
  if (!contexte.utilisateurId) return sansIdentite();
  const refusLectureSeule = exigerEcriture(contexte);
  if (refusLectureSeule) return refusLectureSeule;
  if (!reglagesGraph()) {
    return echec(
      "L'inscription d'application Microsoft n'est pas configurée. Voir docs/EXPLOITATION.md, section 2 bis.",
    );
  }

  const jetons = await echangerLeCode(
    entree.code,
    entree.verificateur,
    entree.adresseDeRetour,
    appeler,
  );
  if ("erreur" in jetons) return echec(jetons.erreur);

  const compte = await lireCompteMicrosoft(jetons, appeler);
  if (!compte.succes) return compte;

  await db.connexionMicrosoft.upsert({
    where: { utilisateurId: contexte.utilisateurId },
    create: {
      utilisateurId: contexte.utilisateurId,
      jetonChiffre: chiffrer(jetons.jetonDeRafraichissement),
      portees: jetons.portees,
      compteMicrosoft: compte.donnees,
    },
    update: {
      jetonChiffre: chiffrer(jetons.jetonDeRafraichissement),
      portees: jetons.portees,
      compteMicrosoft: compte.donnees,
      connecteLe: new Date(),
      // Reconnecter rouvre une connexion révoquée : la ligne est la même, son
      // historique de dates raconte l'aller-retour.
      revoqueeLe: null,
    },
  });

  memoriserJeton(contexte.utilisateurId, jetons);

  return lireConnexion(contexte);
}

/** L'adresse du compte connecté, pour l'afficher à l'écran. */
async function lireCompteMicrosoft(
  jetons: JetonsObtenus,
  appeler: typeof fetch,
): Promise<ResultatService<string>> {
  const moi = await graph<{ userPrincipalName?: string; mail?: string }>("/me", {
    jeton: jetons.jetonDAcces,
    appeler,
  });

  if (!moi.succes) {
    console.error("Graph — /me refusé", moi.echec);
    return echec(
      "Microsoft a accepté la connexion mais refuse de dire quel compte : vérifiez la permission User.Read.",
    );
  }

  const adresse = moi.donnees.userPrincipalName ?? moi.donnees.mail;
  return adresse ? reussite(adresse.toLowerCase()) : echec("Ce compte Microsoft n'a pas d'adresse.");
}

/**
 * Révoque la connexion : le jeton est EFFACÉ, la ligne reste.
 *
 * Garder la ligne n'est pas de la rétention inutile : elle dit qu'une
 * connexion a existé et jusqu'à quand, ce qu'on veut pouvoir répondre si l'on
 * demande un jour « depuis quand le CRM lisait-il cette boîte ? ».
 */
export async function revoquerConnexion(
  contexte: Contexte,
): Promise<ResultatService<EtatConnexion>> {
  if (!contexte.utilisateurId) return sansIdentite();
  const refusLectureSeule = exigerEcriture(contexte);
  if (refusLectureSeule) return refusLectureSeule;

  const connexion = await db.connexionMicrosoft.findUnique({
    where: { utilisateurId: contexte.utilisateurId },
  });
  if (!connexion) return echecIntrouvable("Aucun compte Microsoft n'est connecté.");

  await db.connexionMicrosoft.update({
    where: { utilisateurId: contexte.utilisateurId },
    data: { jetonChiffre: "", revoqueeLe: new Date() },
  });
  oublierJeton(contexte.utilisateurId);

  return lireConnexion(contexte);
}

/**
 * Un jeton d'accès valide pour la personne du contexte, ou un refus lisible.
 *
 * C'est la porte par laquelle les services Outlook et Teams passeront. Elle
 * renouvelle toute seule quand le jeton a expiré : l'appelant n'a jamais à
 * savoir qu'un jeton a une durée de vie.
 */
export async function jetonDAccesDe(
  contexte: Contexte,
  appeler: typeof fetch = fetch,
): Promise<ResultatService<string>> {
  if (!contexte.utilisateurId) return sansIdentite();

  // LE MODE « VOIR COMME » NE TOUCHE PAS À LA BOÎTE DE QUI QUE CE SOIT. Ce
  // n'est pas une écriture, et c'est pourtant le refus le plus important du
  // mode : avec le jeton de la personne regardée, on lirait ses emails et ses
  // réunions, là où le CRM ne doit voir que ce qu'elle a elle-même remonté
  // (règle 25). Tout accès à Microsoft Graph passe par ici — garder cette
  // porte suffit donc à garder les autres.
  if (contexte.observateur) {
    return echecDroit(
      "Mode « voir comme » : le CRM n'ouvre pas la messagerie de la personne que vous observez. Quittez le mode pour utiliser votre propre compte Microsoft.",
    );
  }

  const enCache = jetonEnCache(contexte.utilisateurId);
  if (enCache) return reussite(enCache);

  const connexion = await db.connexionMicrosoft.findUnique({
    where: { utilisateurId: contexte.utilisateurId },
  });
  if (!connexion || connexion.revoqueeLe || !connexion.jetonChiffre) {
    return echec("Connectez votre compte Microsoft pour utiliser cette fonction.");
  }

  const jetonDeRafraichissement = dechiffrer(connexion.jetonChiffre);
  if (!jetonDeRafraichissement) {
    return echec(
      "La connexion Microsoft n'est plus lisible : reconnectez votre compte depuis vos connexions.",
    );
  }

  const jetons = await renouveler(jetonDeRafraichissement, appeler);
  if ("erreur" in jetons) return echec(jetons.erreur);

  // Microsoft fait tourner le jeton de rafraîchissement : le nouveau remplace
  // l'ancien, sans quoi la connexion s'éteindrait à la première rotation.
  await db.connexionMicrosoft.update({
    where: { utilisateurId: contexte.utilisateurId },
    data: { jetonChiffre: chiffrer(jetons.jetonDeRafraichissement), portees: jetons.portees },
  });
  memoriserJeton(contexte.utilisateurId, jetons);

  return reussite(jetons.jetonDAcces);
}
