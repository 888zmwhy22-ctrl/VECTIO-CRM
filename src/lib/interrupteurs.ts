/**
 * =============================================================================
 *  Les interrupteurs de fonction (règle 40, décision du 18/11/2026)
 * =============================================================================
 *  Une fonction livrée mais pas terminée peut être fusionnée dans `main`
 *  ÉTEINTE en production. C'est ce qui permet de ne jamais bloquer une
 *  correction urgente derrière un chantier : `main` reste livrable à tout
 *  moment, même au milieu d'un lot.
 *
 *  POURQUOI DANS LE CODE, et pas dans un réglage d'App Service (choix A de
 *  Louis) : allumer une fonction en production devient un commit, qui passe
 *  par la recette avant d'arriver en production, exactement comme le reste.
 *  Un réglage Azure se basculerait sans livraison, sans recette et sans trace
 *  dans l'historique — c'est-à-dire par la porte que la règle 40 ferme.
 *
 *  TROIS RÈGLES, vérifiées par `tests/interrupteurs.test.ts` :
 *    - sur le POSTE, tout est allumé, toujours : la suite de tests exerce donc
 *      chaque fonction, éteinte en production ou non. Il n'y a pas de colonne
 *      « poste » à régler, donc pas d'oubli possible ;
 *    - une fonction allumée en PRODUCTION l'est aussi en RECETTE : on ne met
 *      pas en production ce que la recette n'a pas montré ;
 *    - un interrupteur que AUCUN SERVICE ne vérifie fait échouer la suite,
 *      comme une permission que personne ne contrôle (règle 15) : ce serait
 *      une case qui ne fait rien. Cacher un bouton ne suffit pas — une action
 *      serveur est une requête POST, et l'API appelle les mêmes services.
 *
 *  UN INTERRUPTEUR EST PROVISOIRE : quand la fonction est terminée et allumée
 *  partout, on retire l'entrée ET ses appels dans le même commit.
 * =============================================================================
 */

import { echecIntrouvable, type EchecService } from "@/lib/services/contexte";

export type EnvironnementLivraison = "poste" | "recette" | "production";

export type Interrupteur = {
  /** Ce que fait la fonction, lu par Louis dans « Contrôles de mise en ligne ». */
  libelle: string;
  /** Le lot ou le chantier qui l'a posé, pour savoir quand le retirer. */
  chantier: string;
  recette: boolean;
  production: boolean;
  /**
   * MIS DE CÔTÉ PAR LOUIS (08/12/2026) : éteint PARTOUT, poste compris — la
   * fonction n'existe plus pour personne, mais son code est gardé (on masque,
   * on ne supprime pas). Le jour où elle revient, on retire ce drapeau.
   */
  misDeCote?: true;
};

export type Environnement = Partial<Record<string, string | undefined>>;

/**
 * LE CATALOGUE. Vide tant qu'aucun chantier n'est fusionné éteint.
 *
 * Exemple d'entrée :
 *   SOURCING_LINKEDIN: {
 *     libelle: "Sourcing depuis LinkedIn",
 *     chantier: "Lot 12",
 *     recette: true,
 *     production: false,
 *   },
 * puis, dans le service qui porte la fonction, AVANT toute écriture :
 *   const eteinte = refusFonctionEteinte("SOURCING_LINKEDIN");
 *   if (eteinte) return eteinte;
 */
export const INTERRUPTEURS = {
  // Lot « RDV Outlook à confirmer » (18/12/2026) : COUPE-CIRCUIT de la
  // lecture de l'agenda par Microsoft Graph — les rendez-vous Outlook à
  // confirmer en P+ dans Ma journée, et Mes échanges. ÉTEINT partout tant
  // que Louis n'a pas fait la manip Entra (EXPLOITATION § 2 quater) et
  // vérifié la recette ; il l'allume par environnement, recette d'abord.
  AGENDA_OUTLOOK: {
    libelle: "Agenda Outlook : rendez-vous à confirmer dans Ma journée, et Mes échanges",
    chantier: "Lot « RDV Outlook à confirmer »",
    recette: false,
    production: false,
  },
  // Lot « Listes par BM » (16/12/2026, décisions de Louis) : un BM par liste,
  // une seule liste ACTIVE par contact (et un compte chez un seul BM), le
  // bouton « Répartir » des Founders. Éteint en production jusqu'à sa
  // validation en recette.
  LISTES_PAR_BM: {
    libelle: "Listes par BM : une seule liste active par contact, répartition entre BM",
    chantier: "Lot « Listes par BM »",
    recette: true,
    production: false,
  },
  // NETTOYAGE DU 10/12/2026 (décision de Louis) : les fonctions terminées et
  // allumées partout ont perdu leur interrupteur (règle 40). Restent les
  // COUPE-CIRCUITS d'un appel externe ou payant — Annuaire, Qonto, Payfit,
  // Flunter, la correspondance besoin — et le dossier de compétences, éteint,
  // qui s'ouvre par Administration › IA (règle 48).
  // Corrections terrain V1, point 10 : compléter un compte depuis l'Annuaire
  // des entreprises (recherche-entreprises.api.gouv.fr). Validé par Louis le
  // 27/11/2026, ALLUMÉ en production dès la mise en production du lot
  // (décision du 02/12/2026). Seul le SIRET ou le SIREN part, jamais une
  // donnée personnelle. Gardé comme coupe-circuit d'un appel externe.
  ANNUAIRE_ENTREPRISES: {
    libelle: "Compléter un compte depuis l'Annuaire des entreprises",
    chantier: "Corrections terrain V1, point 10",
    recette: true,
    production: true,
  },
  // Lot « Connexions API » (03/12/2026) : les factures et clients de Qonto lus
  // par son API, en lecture seule. Allumé, il ne fait rien tant que les clés
  // ne sont pas au coffre (« non configuré »).
  CONNEXION_QONTO: {
    libelle: "Lire les factures et les clients de Qonto par son API",
    chantier: "Lot « Connexions API »",
    recette: true,
    production: false,
  },
  // Même lot : les appels passés dans Flunter importés en cold calls, d'un
  // bouton, sans doublon. Allumé en PRODUCTION le 11/12/2026 (demande de
  // Louis, clé `FLUNTER_CLE_API` posée au coffre de production), avec les
  // trois interrupteurs Flunter qui suivent.
  CONNEXION_FLUNTER: {
    libelle: "Importer ses appels Flunter en cold calls",
    chantier: "Lot « Connexions API »",
    recette: true,
    production: true,
  },
  // Décisions de Louis du 08/12/2026 : les appels Flunter se relisent tout
  // seuls à l'ouverture de Ma journée et du Mode appel (cinq minutes au moins
  // entre deux lectures). Allumé en RECETTE le 10/12/2026 (demande de Louis),
  // en production le 11/12/2026.
  FLUNTER_AUTO: {
    libelle: "Relire ses appels Flunter à l'ouverture de Ma journée et du Mode appel",
    chantier: "Lot « Flunter »",
    recette: true,
    production: true,
  },
  // Même décision : une liste de prospection devient une campagne d'appel
  // Flunter, et un contact opposé y reçoit « ne pas appeler ». Allumé en
  // RECETTE le 10/12/2026 (demande de Louis), en production le 11/12/2026.
  ENVOI_FLUNTER: {
    libelle: "Envoyer une liste à Flunter et y poser « ne pas appeler »",
    chantier: "Lot « Flunter »",
    recette: true,
    production: true,
  },
  // 10/12/2026 : un RDV pris dans Flunter (dernier résultat « Rendez-vous
  // pris ») attend sa confirmation dans Ma journée — un clic ouvre le P+
  // prérempli. Calculé à l'affichage (règle 20). Allumé en RECETTE, comme le
  // reste de Flunter ; en production le 11/12/2026.
  RDV_FLUNTER_A_CONFIRMER: {
    libelle: "Confirmer en P+ les rendez-vous pris via Flunter",
    chantier: "Lot « Flunter »",
    recette: true,
    production: true,
  },
  // Décision du 02/12/2026 : le coût employeur par le journal comptable de
  // Payfit (`accounting-v2`), en lecture seule. Éteint tant que Louis n'a pas
  // vérifié, avec une vraie clé, que le journal est détaillé par salarié.
  CONNEXION_PAYFIT: {
    libelle: "Lire le coût employeur dans le journal comptable de Payfit",
    chantier: "Lot « Payfit — journal comptable »",
    recette: true,
    production: false,
  },
  // Lot « Dossier de compétences » (03/12/2026) : le CV mis en forme VECTIO,
  // anonymisé, depuis la fiche candidat — sans IA.
  // Éteint en recette le 04/12/2026 (point I2 non tranché, dossiers faits
  // hors du CRM).
  // Lot 20 (07/12/2026) : ÉTEINT PARTOUT DANS LE CODE, mais le dossier
  // s'ouvre aussi quand le COSMIC FOUNDER active Claude pour le dossier
  // (Administration › IA, `dossierCompetencesOuvert`) — sans livraison.
  // DÉCISION DE LOUIS DU 08/12/2026 : c'est la case qui décide, en recette
  // comme en production — bouton, page, préparation, génération ET dépôt du
  // modèle (`typesOuverts`, `documents-mission.ts`). L'interrupteur reste donc
  // éteint : allumé, il ouvrirait le dossier même case décochée. En
  // production, les FICHIERS (modèle, Word) attendent en plus SharePoint
  // (règle 13).
  DOSSIER_COMPETENCES: {
    libelle: "Dossier de compétences sans Claude — avec Claude, c'est la case d'Administration › IA qui l'ouvre",
    chantier: "Lot « Dossier de compétences », puis lot 20",
    recette: false,
    production: false,
  },
  // Lot 19 (07/12/2026) : « X profils correspondent » sur un besoin,
  // consultants en intercontrat compris, et l'alerte de Ma journée. Gardé
  // comme coupe-circuit (décision de Louis du 10/12/2026). Éteint, la carte
  // « Candidats suggérés » d'avant reste en place.
  CORRESPONDANCE_BESOIN: {
    libelle: "Profils qui correspondent à un besoin, intercontrat en tête, et alerte dans Ma journée",
    chantier: "Lot 19 « Correspondance besoin »",
    recette: true,
    production: true,
  },
} satisfies Record<string, Interrupteur>;

export type CleInterrupteur = keyof typeof INTERRUPTEURS;

/**
 * L'environnement qui répond, lu sur `ENVIRONNEMENT` — posé par App Service
 * (`infra/modules/site.bicep`) à « recette » ou « prod ». Absent : le poste.
 * Une valeur inconnue est traitée comme la PRODUCTION : dans le doute, on
 * éteint plutôt que d'allumer une fonction inachevée chez les utilisateurs.
 */
export function environnementDeLivraison(env: Environnement = process.env): EnvironnementLivraison {
  const valeur = env.ENVIRONNEMENT ?? "";
  if (valeur === "") return "poste";
  if (valeur === "recette") return "recette";
  return "production";
}

/** Le jugement, sur un catalogue quelconque : c'est lui que les tests éprouvent. */
export function interrupteurAllume(interrupteur: Interrupteur, environnement: EnvironnementLivraison): boolean {
  if (interrupteur.misDeCote) return false;
  if (environnement === "poste") return true;
  return interrupteur[environnement];
}

/** La fonction est-elle allumée dans l'environnement qui répond ? */
export function fonctionActive(cle: CleInterrupteur, env: Environnement = process.env): boolean {
  const catalogue: Record<string, Interrupteur> = INTERRUPTEURS;
  return interrupteurAllume(catalogue[cle], environnementDeLivraison(env));
}

/**
 * Le refus, pour un service. Une fonction éteinte se présente comme une
 * fonction qui N'EXISTE PAS ICI (« introuvable », 404 par l'API) : ce n'est ni
 * un droit qui manque, ni un état de fiche.
 */
export function refusFonctionEteinte(cle: CleInterrupteur, env: Environnement = process.env): EchecService | null {
  if (fonctionActive(cle, env)) return null;
  const catalogue: Record<string, Interrupteur> = INTERRUPTEURS;
  return echecIntrouvable(`« ${catalogue[cle].libelle} » n'est pas encore ouverte ici.`);
}

/** Les interrupteurs tels que l'écran les montre : un par ligne. */
export function etatDesInterrupteurs(
  env: Environnement = process.env,
  catalogue: Record<string, Interrupteur> = INTERRUPTEURS,
): { cle: string; interrupteur: Interrupteur; allume: boolean }[] {
  const environnement = environnementDeLivraison(env);
  return Object.entries(catalogue).map(([cle, interrupteur]) => ({
    cle,
    interrupteur,
    allume: interrupteurAllume(interrupteur, environnement),
  }));
}

/** Les fonctions allumées ici, pour décider des pages à proposer (plan du site). */
export function fonctionsActives(env: Environnement = process.env): ReadonlySet<CleInterrupteur> {
  return new Set((Object.keys(INTERRUPTEURS) as CleInterrupteur[]).filter((cle) => fonctionActive(cle, env)));
}
