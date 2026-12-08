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
  // Allumé en production le 25/11/2026, après le parcours « Envoyer le CV »
  // sans CV vu en recette par Louis. L'interrupteur reste : le chantier
  // continue (blocages de l'inventaire pas encore branchés, DECISIONS § 4).
  DEBLOQUER_EN_UN_CLIC: {
    libelle: "Débloquer en un clic : compléter un manque depuis la fenêtre du blocage",
    chantier: "Lot « Débloquer en un clic »",
    recette: true,
    production: true,
  },
  // Lot « Qualité ISO 9001 » : ALLUMÉ en production le 26/11/2026, sur
  // décision de Louis. La date « Suivi qualité à partir du » se pose dans
  // Administration › Qualité JUSTE APRÈS la mise en production — l'écran est
  // derrière cet interrupteur —, sans quoi chaque mission en cours paraît en
  // retard (EXPLOITATION § 4.3).
  QUALITE_ISO: {
    libelle: "Qualité ISO 9001 : registre des réclamations, suivi de mission, satisfaction, prestataires, dossier d'audit",
    chantier: "Lot « Qualité ISO 9001 »",
    recette: true,
    production: true,
  },
  // Q3b : ALLUMÉ en production le 26/11/2026, les règles R1 à R12 validées
  // par Louis ; délais et modèle de bilan gardés tels que livrés. Les dates
  // d'entrée se saisissent juste après l'allumage, et la note d'information
  // des salariés part avec l'invitation (docs/NOTE-INFORMATION-BILANS.md).
  BILANS_RH: {
    libelle: "Bilans annuels, entretiens de parcours professionnel et formations",
    chantier: "Lot « Qualité ISO 9001 », sous-lot Q3b",
    recette: true,
    production: true,
  },
  // Lot « Intelligence de compte » : ALLUMÉ en production le 26/11/2026,
  // sur décision de Louis, une fois la liste d'EXPLOITATION § 4.3 cochée —
  // conservation et effacement des contacts (I6), clé des empreintes au
  // coffre, poids du score, registre T7. Provisoire (règle 40) : l'entrée et
  // ses appels se retireront ensemble quand la fonction sera tenue pour
  // acquise.
  INTELLIGENCE_COMPTE: {
    libelle: "Intelligence de compte : parcours des candidats, cartographie, score et comptes à travailler",
    chantier: "Lot « Intelligence de compte »",
    recette: true,
    production: true,
  },
  // L'assistant de compte : interface prête, branchée sur RIEN. Éteint en
  // recette comme en production tant que Louis n'a pas choisi le service
  // d'IA (point I2) ; aucune donnée de candidat ni de consultant n'y part.
  ASSISTANT_COMPTE: {
    libelle: "Assistant de compte (IA) : résumé, questions sur la carte, suggestions",
    chantier: "Lot « Intelligence de compte », sous-lot IC5",
    recette: false,
    production: false,
  },
  // Corrections terrain V1, point 10 : compléter un compte depuis l'Annuaire
  // des entreprises (recherche-entreprises.api.gouv.fr). Validé par Louis le
  // 27/11/2026, ALLUMÉ en production dès la mise en production du lot
  // (décision du 02/12/2026). Seul le SIRET ou le SIREN part, jamais une
  // donnée personnelle. Provisoire (règle 40) : l'entrée et ses appels se
  // retireront ensemble une fois la fonction tenue pour acquise.
  ANNUAIRE_ENTREPRISES: {
    libelle: "Compléter un compte depuis l'Annuaire des entreprises",
    chantier: "Corrections terrain V1, point 10",
    recette: true,
    production: true,
  },
  // Lot « Pré-remplissage » (02/12/2026) : un CV ou un export PDF LinkedIn
  // déposé remplit la fiche d'un candidat ou d'un contact, lu sur place
  // (règle 23). Éteint en production jusqu'à la recette de Louis — l'objectif
  // à y vérifier : une fiche créée en moins de 30 secondes, fichier compris.
  PRE_REMPLISSAGE: {
    libelle: "Pré-remplir une fiche candidat ou contact depuis un CV ou un export LinkedIn",
    chantier: "Lot « Pré-remplissage »",
    recette: true,
    production: true,
  },
  // Lot « Export des données d'une personne » (audit I7, 03/12/2026) : le
  // droit d'accès RGPD, depuis la fiche d'un candidat, d'un consultant, d'un
  // contact ou d'un collaborateur. Éteint en production jusqu'à la recette.
  // Lot « Blocages d'administration » (03/12/2026, DECISIONS § 4) : neuf
  // refus d'administration nomment comment on les lève. Éteint, ils restent
  // nommés sans résolution — comme « Débloquer en un clic » éteint.
  BLOCAGES_ADMINISTRATION: {
    libelle: "Blocages d'administration : chaque refus mène à l'écran ou au geste qui le lève",
    chantier: "Lot « Blocages d'administration »",
    recette: true,
    production: true,
  },
  EXPORT_DONNEES_PERSONNE: {
    libelle: "Exporter les données d'une personne (droit d'accès RGPD)",
    chantier: "Lot « Export des données d'une personne » (audit I7)",
    recette: true,
    production: true,
  },
  // Lot « Contrôle du contenu des fichiers » (audit I4, 03/12/2026) : macros,
  // scripts PDF, programmes cachés refusés au dépôt et à l'import. Éteint en
  // production jusqu'à la recette : un refus à tort bloquerait un dépôt.
  CONTROLE_CONTENU_FICHIERS: {
    libelle: "Refuser au dépôt les fichiers à macros, à script PDF ou qui cachent un programme",
    chantier: "Lot « Contrôle du contenu des fichiers » (audit I4)",
    recette: true,
    production: true,
  },
  // Lot « Moulinette TJM » (03/12/2026) : coût, tarif de référence et marge
  // d'un consultant, dans la bulle d'actions et sur les fiches. Éteint en
  // production jusqu'à la recette des cinq cas de contrôle de Louis.
  // Lot 11a (03/12/2026) : le plan de classement paramétrable, la
  // bibliothèque de modèles et le rangement ISO des documents.
  BIBLIOTHEQUE_DOCUMENTAIRE: {
    libelle: "Bibliothèque documentaire : plan de classement, modèles et rangement ISO",
    chantier: "Lot 11a « Bibliothèque documentaire »",
    recette: true,
    production: true,
  },
  // Lot 11b (03/12/2026) : contrats générés au bon moment, vigilance des
  // sous-traitants, contrat client, documents de compte et de collaborateur.
  CONTRATS_VIGILANCE: {
    libelle: "Contrats, vigilance des sous-traitants et contrats clients",
    chantier: "Lot 11b « Contrats »",
    recette: true,
    production: true,
  },
  MOULINETTE_TJM: {
    libelle: "Moulinette TJM : coût journalier, tarif de référence et marge",
    chantier: "Lot « Moulinette TJM »",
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
  // bouton, sans doublon.
  CONNEXION_FLUNTER: {
    libelle: "Importer ses appels Flunter en cold calls",
    chantier: "Lot « Connexions API »",
    recette: true,
    production: false,
  },
  // Décisions de Louis du 08/12/2026 : les appels Flunter se relisent tout
  // seuls à l'ouverture de Ma journée et du Mode appel (cinq minutes au moins
  // entre deux lectures). Éteint tant que Louis n'a pas posé sa clé.
  FLUNTER_AUTO: {
    libelle: "Relire ses appels Flunter à l'ouverture de Ma journée et du Mode appel",
    chantier: "Lot « Flunter »",
    recette: false,
    production: false,
  },
  // Même décision : une liste de prospection devient une campagne d'appel
  // Flunter, et un contact opposé y reçoit « ne pas appeler ».
  ENVOI_FLUNTER: {
    libelle: "Envoyer une liste à Flunter et y poser « ne pas appeler »",
    chantier: "Lot « Flunter »",
    recette: false,
    production: false,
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
  // Décisions de Louis du 02/12/2026 : le panneau « Pour accrocher » du mode
  // appel, la case « référence citable » et le code NAF du compte.
  AIDE_APPEL: {
    libelle: "Aide à l'appel : panneau « Pour accrocher » du mode appel",
    chantier: "Lot « Aide à l'appel »",
    recette: true,
    production: true,
  },
  // Lot « Documents de mission » (02/12/2026) : PTC, ordre de mission et
  // suivi de mission générés depuis les modèles Word de chaque société.
  DOCUMENTS_MISSION: {
    libelle: "Documents de mission : PTF, ordre de mission et suivi générés",
    chantier: "Lot « Documents de mission »",
    recette: true,
    production: true,
  },
  // Lot « Dossier de compétences » (03/12/2026) : le CV mis en forme VECTIO,
  // anonymisé, depuis la fiche candidat — sans IA.
  // Éteint en recette le 04/12/2026 (point I2 non tranché, dossiers faits
  // hors du CRM).
  // Lot 20 (07/12/2026) : ÉTEINT PARTOUT DANS LE CODE, mais le dossier
  // s'ouvre aussi quand le COSMIC FOUNDER active Claude pour le dossier
  // (Administration › IA, `dossierCompetencesOuvert`) — sans livraison.
  DOSSIER_COMPETENCES: {
    libelle: "Dossier de compétences généré depuis le CV (s'ouvre aussi avec « Activer Claude »)",
    chantier: "Lot « Dossier de compétences », puis lot 20",
    recette: false,
    production: false,
  },
  // Lot 12 « Exports » (03/12/2026) : listes et analyses en Excel ou en page
  // imprimable, réservées à `EXPORTER_DONNEES`, chacune tracée au journal.
  EXPORTS: {
    libelle: "Exporter les listes et les analyses (Excel, PDF) — réservé aux Founders",
    chantier: "Lot 12 « Exports »",
    recette: true,
    production: true,
  },
  JOURNAL_RESERVE: {
    libelle: "Journal des modifications et traces d'accès réservés au COSMIC FOUNDER",
    chantier: "Lot 13 « Journal réservé »",
    recette: true,
    production: true,
  },
  // Lot 17 (07/12/2026) : l'espace Finance remplace l'onglet Finance du
  // tableau de bord. Éteint, l'onglet d'avant reste en place.
  ESPACE_FINANCE: {
    libelle: "Espace Finance : prévu et réel par société, CRA, factures, créances, EBITDA et EBIT",
    chantier: "Lot 17 « Espace Finance »",
    recette: true,
    production: true,
  },
  // Lot 18 (07/12/2026) : la base de prospection quitte le menu ; ses
  // critères, ses listes et son export passent dans le Mode appel. Éteint,
  // la base reste où elle était.
  MODE_APPEL_SEUL: {
    libelle: "Mode appel seul : la base de prospection quitte le menu, ses critères passent dans le Mode appel",
    chantier: "Lot 18 « Mode appel seul »",
    recette: true,
    production: true,
  },
  // Lot 19 (07/12/2026) : « X profils correspondent » sur un besoin,
  // consultants en intercontrat compris, et l'alerte de Ma journée. Éteint,
  // la carte « Candidats suggérés » d'avant reste en place.
  CORRESPONDANCE_BESOIN: {
    libelle: "Profils qui correspondent à un besoin, intercontrat en tête, et alerte dans Ma journée",
    chantier: "Lot 19 « Correspondance besoin »",
    recette: true,
    production: true,
  },
  // Chantier « Simplification », lot S2 (07/12/2026, docs/PLAN-SIMPLIFICATION.md) :
  // trois alertes visibles, rangées par `classerAlertes` (la loi, une décision
  // attendue, l'argent), les autres repliées ; charge, agenda et démarrages
  // masqués ; les objectifs du mois sur une ligne. Rien n'est retiré du code.
  // Chantier « Simplification », lot S6 (07/12/2026) : UN tableau de bord.
  // L'onglet « Tableau de bord » montre les sept chiffres d'activité du mois, même
  // sans objectif, la grille derrière « Détail par semaine », et pour qui a
  // une équipe ou suit le recrutement les chiffres des onglets Business et
  // Recrutement, qui se masquent. Rallumer l'ancien = éteindre ceci.
  TABLEAU_DE_BORD_UNIQUE: {
    libelle: "Tableau de bord unique : sept chiffres du mois, onglets Business et Recrutement fondus",
    chantier: "Simplification, lot S6",
    recette: true,
    production: true,
  },
  // Chantier « Simplification », lot S4 (07/12/2026) : « Passer en Propal »
  // ou « en RH+ » depuis toute étape. Un entretien qui n'a pas eu lieu ne
  // retient plus rien ; un « no go » saisi reste un refus. Les étapes sautées
  // se journalisent, et l'entonnoir les dit (« dont N sautés »).
  PARCOURS_EXPRESS: {
    libelle: "Parcours express : Propal ou RH+ depuis toute étape, étapes sautées enregistrées",
    chantier: "Simplification, lot S4",
    recette: true,
    production: true,
  },
  // Chantier « Simplification », lot S5 (07/12/2026) : le point hebdo part
  // sans texte, en un clic depuis Ma journée. Ses chiffres et ses faits sont
  // déjà calculés ; le n+1 valide comme avant. L'envoi AUTOMATIQUE n'est pas
  // fait : il déciderait seul quand les chiffres se figent (décision de Louis).
  POINT_HEBDO_AUTO: {
    libelle: "Point hebdo : envoi sans texte, en un clic, et automatique à l'échéance (« non relu » pour le n+1)",
    chantier: "Simplification, lot S5",
    recette: true,
    production: true,
  },
  JOURNEE_ESSENTIELLE: {
    libelle: "Ma journée essentielle : trois alertes, les files, le reste replié ou masqué",
    chantier: "Simplification, lot S2",
    recette: true,
    production: true,
  },
  // Chantier « Simplification », lot S1 (07/12/2026, docs/PLAN-SIMPLIFICATION.md) :
  // un menu de sept entrées pour un BM. Ce qui en sort garde sa page, son lien
  // et ⌘K ; Mes échanges et Réunions sont masqués (Graph ne les ouvre pas en
  // ligne). Éteint, le menu d'avant revient tel quel.
  MENU_COURT: {
    libelle: "Menu court : Ma journée, Appeler, Besoins, Comptes, Candidats, Missions, Tableau de bord",
    chantier: "Simplification, lot S1",
    recette: true,
    production: true,
  },
  // Chantier « Simplification », lot S3 (07/12/2026, docs/PLAN-SIMPLIFICATION.md) :
  // un manque qui n'est ni la loi ni une vraie sécurité ne bloque plus
  // l'action ; il devient une ligne de « À compléter » dans Ma journée.
  RAPPELS_PLUTOT_QUE_BLOCAGES: {
    libelle: "Business first : ce qui manque devient un rappel « À compléter » au lieu de bloquer l'action",
    chantier: "Simplification, lot S3",
    recette: true,
    production: true,
  },
  ANTI_DOUBLE_APPEL: {
    libelle: "Pas de double appel : un contact suivi par un collègue ou chez un client sort du mode appel",
    chantier: "Lot 14 « Pas de double appel »",
    recette: true,
    production: true,
  },
  COMPTES_A_PRENDRE: {
    libelle: "Comptes à prendre : un BM prend d'un clic un compte de sa société que personne ne suit",
    chantier: "Audit « Business first », décision 4 — mis de côté le 08/12/2026 (seuls les Founders attribuent)",
    recette: false,
    production: false,
    misDeCote: true,
  },
  FIN_DE_MOIS_RAPIDE: {
    libelle: "Fin de mois en cinq minutes : valider les CRA, facturer, régler et reprendre les charges en quelques gestes",
    chantier: "Audit « Business first », fin de mois — mis de côté le 08/12/2026 (Finance indicative)",
    recette: false,
    production: false,
    misDeCote: true,
  },
  /**
   * FINANCE INDICATIVE (décision de Louis du 08/12/2026) : la finance ne se
   * saisit plus dans le CRM. Mis de côté, cet interrupteur ferme la page
   * « Saisie » (CRA, factures, règlements), les créances et toute création de
   * facture, et l'espace Finance ne lit plus que le CRM — missions, TJM,
   * coûts, CRA théorique, astreintes planifiées, charges mensuelles. Le code
   * reste : le jour où Payfit et Qonto rempliront ces tables, on le rallume.
   */
  FINANCE_SAISIE: {
    libelle: "Saisie financière : CRA, factures, règlements et créances (Finance › Saisie)",
    chantier: "Lot 17 « Espace Finance » — mis de côté le 08/12/2026 (Finance indicative)",
    recette: false,
    production: false,
    misDeCote: true,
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
