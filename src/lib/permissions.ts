/**
 * =============================================================================
 *  Le catalogue des permissions
 * =============================================================================
 *  CE FICHIER EST LA SEULE LISTE DE CE QU'ON PEUT AUTORISER. Les habilitations,
 *  elles, sont des DONNÉES : on en crée, on en modifie, on en archive depuis un
 *  écran, sans toucher au code. Une habilitation n'est rien d'autre qu'un nom,
 *  une portée et une poignée de permissions prises ici.
 *
 *  POURQUOI LE CATALOGUE RESTE DANS LE CODE : une permission n'est pas une
 *  étiquette, c'est un point de contrôle. Chacune est vérifiée quelque part
 *  dans `src/lib/services/`, et `tests/architecture.test.ts` le vérifie
 *  mécaniquement — une permission que personne ne vérifie serait une promesse
 *  vide sur l'écran des habilitations.
 *
 *  LE VOCABULAIRE EST CELUI DU MÉTIER (règle 14), parce que c'est le
 *  propriétaire du CRM qui compose les habilitations : « voir les salaires et
 *  les TJM d'achat », et non `READ_SALARY`. La `valeur` est stockée en base et
 *  recopiée au journal : on en change le `libelle`, jamais la `valeur`.
 *
 *  CE QUI N'EST PAS UNE PERMISSION, et c'est délibéré :
 *    · les tableaux de bord financiers, ouverts à tout le monde et bornés par
 *      le périmètre (règle 21) — en faire une permission reviendrait à pouvoir
 *      les fermer, ce que personne n'a demandé ;
 *    · la PORTÉE, qui n'est pas un pouvoir de plus mais l'étendue de tous les
 *      autres : elle se règle à part (`PORTEES`, plus bas).
 * =============================================================================
 */

import type { EntreeReferentiel } from "@/lib/referentiels";

/**
 * Les domaines, dans l'ordre où ils s'affichent sur l'écran des habilitations.
 * Ils suivent le parcours du métier — on prospecte, on recrute, on place, on
 * facture — et non l'ordre du modèle de données.
 */
export const DOMAINES_PERMISSION = [
  { valeur: "PROSPECTION", libelle: "Prospection" },
  { valeur: "RECRUTEMENT", libelle: "Recrutement" },
  { valeur: "PLACEMENT", libelle: "Placement" },
  { valeur: "FINANCE", libelle: "Finance" },
  { valeur: "TRANSVERSE", libelle: "Transverse" },
  // Lot « Qualité ISO 9001 » : le registre des réclamations et ce qui en découle.
  { valeur: "QUALITE", libelle: "Qualité" },
  { valeur: "ADMINISTRATION", libelle: "Administration" },
] as const;

export type DomainePermission = (typeof DOMAINES_PERMISSION)[number]["valeur"];

/**
 * Une permission n'a pas de `ton` : elle ne s'affiche jamais en badge, mais en
 * case à cocher sur l'écran des habilitations. D'où ce type à elle plutôt que
 * `EntreeReferentiel`, dont la couleur n'aurait rien à dire ici.
 */
type EntreePermission = {
  readonly valeur: string;
  readonly domaine: DomainePermission;
  readonly libelle: string;
  /** Obligatoire, à la différence des autres référentiels : c'est elle qui dit
   *  ce que la case ouvre vraiment, et personne ne coche à l'aveugle. */
  readonly aide: string;
};

/**
 * LE CATALOGUE. Lecture et écriture sont séparées dans chaque domaine : on
 * confie souvent la consultation sans la saisie — un alternant qui prépare un
 * rendez-vous, un recruteur qui vérifie un TJM —, l'inverse n'arrive jamais.
 */
export const PERMISSIONS = [
  // ---------------------------------------------------------------------------
  //  Prospection
  // ---------------------------------------------------------------------------
  {
    valeur: "PROSPECTION_VOIR",
    domaine: "PROSPECTION",
    libelle: "Voir les comptes, contacts et besoins",
    aide: "Dans son périmètre. Le NOM d'un compte et la personne qui le suit restent visibles de tous, pour qu'on ne démarche pas deux fois le même client.",
  },
  {
    valeur: "PROSPECTION_MODIFIER",
    domaine: "PROSPECTION",
    libelle: "Créer et modifier des comptes, contacts et besoins",
    aide: "Y compris les archiver et les restaurer.",
  },

  // ---------------------------------------------------------------------------
  //  Recrutement
  // ---------------------------------------------------------------------------
  {
    valeur: "PROSPECTION_IMPORTER",
    domaine: "PROSPECTION",
    libelle: "Importer un fichier de contacts",
    aide: "Reprendre une liste de prospection depuis un fichier Excel ou CSV. Séparée de la saisie : un import crée des centaines de fiches d'un coup, et c'est un geste qu'on ne confie pas en même temps que le premier droit d'écriture.",
  },

  {
    valeur: "RECRUTEMENT_VOIR",
    domaine: "RECRUTEMENT",
    libelle: "Voir les candidats et les freelances",
    aide: "Le vivier des personnes disponibles est commun à tous ceux qui ont ce droit, prétentions comprises. Une personne EN MISSION ne se voit que dans le périmètre de sa mission.",
  },
  {
    valeur: "RECRUTEMENT_MODIFIER",
    domaine: "RECRUTEMENT",
    libelle: "Créer et modifier des candidats, des EC et des entretiens",
    aide: "La saisie du vivier et le suivi du processus de recrutement.",
  },
  {
    valeur: "RECRUTEMENT_IMPORTER",
    domaine: "RECRUTEMENT",
    libelle: "Importer un fichier de candidats",
    aide: "Reprendre un vivier existant depuis un fichier Excel ou CSV.",
  },

  // ---------------------------------------------------------------------------
  //  Placement
  // ---------------------------------------------------------------------------
  {
    valeur: "PLACEMENT_VOIR",
    domaine: "PLACEMENT",
    libelle: "Voir les positionnements, les missions et les consultants",
    aide: "Les RT, R+ et D+ de son périmètre, et les missions qui en naissent.",
  },
  {
    valeur: "PLACEMENT_MODIFIER",
    domaine: "PLACEMENT",
    libelle: "Positionner, faire avancer et clore une mission",
    aide: "Du RT au D+, les renouvellements et les pièces jointes.",
  },
  {
    valeur: "PLACEMENT_SAISIR_TJM_VENDU",
    domaine: "PLACEMENT",
    libelle: "Saisir le TJM vendu",
    aide: "Le prix facturé au client. Séparé du reste : c'est lui qui fait le chiffre d'affaires, et il se négocie à un certain niveau.",
  },

  // ---------------------------------------------------------------------------
  //  Finance
  // ---------------------------------------------------------------------------
  {
    valeur: "FINANCE_VOIR_COUTS",
    domaine: "FINANCE",
    libelle: "Voir toutes les rémunérations",
    aide: "Salaires, TJM d'achat, prétentions, montants proposés et TJM vendus de tout son périmètre — tout le groupe pour qui a la portée groupe. C'est la case des Founders ; pour un manager, préférer les deux cases ci-dessous.",
  },
  // Lot 15 (décision de Louis du 07/12/2026) : deux cases plus étroites que
  // la précédente, pour un Business Manager.
  {
    valeur: "VOIR_REMUNERATIONS_RECRUTEMENT",
    domaine: "FINANCE",
    libelle: "Voir les rémunérations en recrutement",
    aide: "Prétention, salaire proposé et TJM des candidats, freelances et portés EN COURS DE RECRUTEMENT (en process ou en veille), dans tout le groupe. Rien sur les consultants déjà recrutés.",
  },
  {
    valeur: "VOIR_REMUNERATIONS_MISSIONS",
    domaine: "FINANCE",
    libelle: "Voir les rémunérations de mes missions",
    aide: "Pour les consultants, freelances et portés EN MISSION dans son périmètre : salaire ou TJM d'achat, TJM vendu au client et marge de la mission. Rien sur les autres consultants.",
  },
  {
    valeur: "VOIR_FINANCE",
    domaine: "FINANCE",
    libelle: "Voir la finance",
    aide: "L'onglet Finance du tableau de bord, l'espace Finance, l'explorateur, le rapprochement, les alertes financières et les exports financiers. Sans cette case, rien de tout cela n'apparaît — ni onglet, ni bouton, ni adresse tapée à la main.",
  },
  {
    valeur: "VOIR_DIRECTION",
    domaine: "FINANCE",
    libelle: "Voir la Direction",
    aide: "L'écran Direction : CA, marge brute, occupation, EBITDA, EBIT estimés et charges détaillées, avec leurs courbes. Sans cette case, ni entrée de menu, ni adresse tapée à la main, ni API.",
  },
  {
    valeur: "SAISIR_FINANCE",
    domaine: "FINANCE",
    libelle: "Saisir CRA, factures et charges",
    aide: "Dans l'espace Finance : les CRA reçus et validés et les factures de chaque mission (montant, dates, envoyée, réglée), et en Administration les charges mensuelles qui font l'EBITDA et l'EBIT.",
  },
  {
    valeur: "FINANCE_MODIFIER_COUTS",
    domaine: "FINANCE",
    libelle: "Saisir les coûts et les TJM d'achat",
    aide: "Ce que coûte un consultant, donc ce qui fait la marge.",
  },
  {
    valeur: "FINANCE_EXPLORER",
    domaine: "FINANCE",
    libelle: "Ouvrir l'explorateur d'indicateurs",
    aide: "Croiser le chiffre d'affaires et la marge par client, agence, personne ou mois, et exporter le résultat.",
  },
  {
    valeur: "FINANCE_RAPPROCHER",
    domaine: "FINANCE",
    libelle: "Rapprocher les CRA et les factures",
    aide: "Confirmer à quel client et à quelle mission se rattache une ligne venue de Payfit ou de Qonto.",
  },
  {
    valeur: "FINANCE_SYNCHRONISER",
    domaine: "FINANCE",
    libelle: "Déclencher une synchronisation financière",
    aide: "Le bouton « Synchroniser maintenant ». Appelle un outil extérieur et réécrit les miroirs dont tous les tableaux de bord dépendent.",
  },

  // ---------------------------------------------------------------------------
  //  Transverse
  // ---------------------------------------------------------------------------
  {
    valeur: "SAISIR_SON_ACTIVITE",
    domaine: "TRANSVERSE",
    libelle: "Saisir son activité",
    aide: "Appels, comptes rendus, entretiens et tâches. Le minimum vital : sans cette permission, on consulte sans jamais rien consigner.",
  },
  {
    valeur: "REPARTIR_SES_COMPTES",
    domaine: "TRANSVERSE",
    libelle: "Répartir ses comptes dans son équipe",
    aide: "Transférer un portefeuille à quelqu'un qu'on encadre — départ, congé, rééquilibrage. Ne modifie pas une fiche mais son porteur.",
  },
  {
    valeur: "ACCORDER_ACCES_COMPTES",
    domaine: "TRANSVERSE",
    libelle: "Accorder l'accès à un compte d'une autre société",
    aide: "Ouvrir un compte à quelqu'un d'une autre société, en lecture ou en écriture, avec une date de fin si besoin ; répondre aux demandes ; révoquer. Les chiffres du compte restent toujours à sa société.",
  },
  {
    valeur: "FIXER_OBJECTIFS",
    domaine: "TRANSVERSE",
    libelle: "Fixer les objectifs de ses n-1",
    aide: "Objectifs personnels et d'équipe, par semaine ou par mois, de ses n-1 directs — et les siens si l'on n'a pas de responsable. Chacun fixe ensuite ceux de son équipe, en cascade.",
  },
  {
    valeur: "GERER_CHALLENGES",
    domaine: "TRANSVERSE",
    libelle: "Créer et gérer les challenges",
    aide: "Créer un challenge, choisir ses indicateurs et son barème, ses participants, sa visibilité (privée ou publique) et sa récompense ; le modifier ou l'archiver. Donnée au COSMIC FOUNDER, activable pour un FOUNDER.",
  },
  {
    valeur: "POINT_HEBDO_REMPLIR",
    domaine: "TRANSVERSE",
    libelle: "Remplir son point hebdo",
    aide: "Chaque semaine : réussites, blocages et priorités, face aux chiffres de la semaine. Ses chiffres sont figés à l'envoi.",
  },
  {
    valeur: "POINT_HEBDO_VALIDER",
    domaine: "TRANSVERSE",
    libelle: "Commenter et valider les points hebdo de sa ligne",
    aide: "Valider, rouvrir avec un motif ou déclarer « non concerné » le point de quelqu'un placé SOUS soi dans l'organigramme. Le n+1 valide d'abord ; plus haut dans la ligne, on valide à sa place. Jamais un pair ni une autre branche.",
  },
  {
    valeur: "DECLARER_CLIENT_HISTORIQUE",
    domaine: "TRANSVERSE",
    libelle: "Déclarer un client d'avant le CRM",
    aide: "La case « Déjà client avant le CRM » d'un compte, et sa colonne à l'import. Un compte coché compte comme client pour l'étiquette des rendez-vous, comme un compte qui a eu un D+.",
  },
  {
    valeur: "DECLARER_REFERENCE_CITABLE",
    domaine: "TRANSVERSE",
    libelle: "Déclarer un client « référence citable »",
    aide: "La case « Référence citable » d'un compte client : son nom peut alors être cité, au téléphone, à un prospect du même secteur. Le porteur du compte la coche sans cette permission.",
  },
  {
    valeur: "EXPORTER_DONNEES",
    domaine: "TRANSVERSE",
    libelle: "Exporter les listes et les analyses (Excel, PDF)",
    aide: "Liste de prospection, comptes, tableaux de bord, explorateur, variable et pilotage, en Excel ou en page imprimable. Un export emporte ce que la personne voit à l'écran, et rien de plus ; chacun laisse une ligne dans Traces d'accès. Le téléchargement d'un document d'une fiche (PTF, contrat…) n'en dépend pas.",
  },
  {
    valeur: "JOURNAL_COMPLET",
    domaine: "TRANSVERSE",
    libelle: "Voir le journal complet",
    aide: "L'historique de toutes les modifications, au-delà de son périmètre. Les valeurs financières y restent masquées sans la permission qui les ouvre.",
  },

  // ---------------------------------------------------------------------------
  //  Administration
  // ---------------------------------------------------------------------------
  {
    valeur: "GERER_UTILISATEURS",
    domaine: "ADMINISTRATION",
    libelle: "Inviter et gérer les utilisateurs",
    aide: "Inviter, modifier, désactiver, réactiver. C'est aussi ce qui attribue une habilitation — donc ce qui distribue les droits.",
  },
  {
    valeur: "GERER_HABILITATIONS",
    domaine: "ADMINISTRATION",
    libelle: "Gérer les habilitations",
    aide: "Créer, dupliquer, modifier, archiver. On ne peut jamais accorder une permission qu'on n'a pas soi-même.",
  },
  {
    valeur: "GERER_ORGANIGRAMME",
    domaine: "ADMINISTRATION",
    libelle: "Dessiner l'organigramme",
    aide: "Les agences, et qui dépend de qui. C'est l'organigramme qui définit les périmètres : le modifier déplace ce que chacun voit.",
  },
  {
    valeur: "GERER_REGLAGES",
    domaine: "ADMINISTRATION",
    libelle: "Régler les connecteurs",
    aide: "Clés, fréquences, activation des services extérieurs (Microsoft, IA, Payfit, Qonto).",
  },
  {
    valeur: "REGLER_PILOTAGE",
    domaine: "ADMINISTRATION",
    libelle: "Régler la charge et le point hebdo",
    aide: "Les seuils de la jauge de charge (besoins qui mettent la prospection en pause, RDV minimum sur trois semaines, appels par jour), pour tous ou personne par personne, et le jour du point hebdo.",
  },
  {
    valeur: "GERER_RGPD",
    domaine: "ADMINISTRATION",
    libelle: "Décider des anonymisations RGPD",
    aide: "Renouveler un consentement, prolonger une conservation, anonymiser. Rien ne se déclenche tout seul (règle 16) : c'est une décision, et elle a un responsable.",
  },
  {
    valeur: "SUPPRIMER_DEFINITIVEMENT",
    domaine: "ADMINISTRATION",
    libelle: "Supprimer définitivement",
    aide: "Sur une fiche ARCHIVÉE (compte, contact, candidat, consultant, besoin, mission) ou un élément retiré (modèle, animation, poste de charge) : la faire disparaître de tous les écrans. Refusé tant qu'un élément actif s'en sert. Les CV et dossiers sont effacés ; la ligne reste en base, cachée, pour que les chiffres passés ne changent pas.",
  },
  {
    valeur: "EXPORTER_DONNEES_PERSONNE",
    domaine: "ADMINISTRATION",
    libelle: "Exporter les données d'une personne (droit d'accès RGPD)",
    aide: "Produire, depuis la fiche d'un candidat, d'un consultant, d'un contact ou d'un collaborateur, l'archive de tout ce que le CRM détient sur lui. Chaque export laisse une trace (Traces d'accès). Le salaire n'y figure que si l'on peut le voir.",
  },
  {
    valeur: "GERER_VARIABLES",
    domaine: "ADMINISTRATION",
    libelle: "Gérer les postes et les barèmes du variable",
    aide: "Créer et renommer les postes, fixer le poste de chacun avec sa date, composer les barèmes (primes, paliers, pourcentages) et leurs dates d'effet. Un barème ne change jamais le passé. Personne ne fixe son propre poste.",
  },
  {
    valeur: "GERER_PARAMETRES_FINANCIERS",
    domaine: "ADMINISTRATION",
    libelle: "Régler les paramètres financiers",
    aide: "Charges patronales, frais de structure, jours ouvrés et de congés, frais par jour (tickets restaurant, transport, mutuelle), avec leur date d'effet. C'est d'eux que se calcule le coût journalier d'un consultant salarié. Une version ne change jamais le passé.",
  },
  {
    valeur: "GERER_ANIMATIONS",
    domaine: "ADMINISTRATION",
    libelle: "Gérer les animations",
    aide: "Déposer, prévisualiser et retirer l'image, le GIF ou la courte vidéo montrés à un R+, à un D+ et à l'ouverture d'un compte (Administration › Animations).",
  },
  {
    valeur: "GERER_SOURCING",
    domaine: "ADMINISTRATION",
    libelle: "Gérer les sources des candidats et « Sourcé par »",
    aide: "Ajouter, renommer et archiver les outils de sourcing (LinkedIn, Malt, Indeed…) dans Administration › Sources des candidats, et corriger qui a sourcé un candidat. Une source archivée reste sur les fiches qui la portent.",
  },
  {
    valeur: "GERER_ORIGINES_BESOIN",
    domaine: "ADMINISTRATION",
    libelle: "Gérer les origines et plateformes des besoins",
    aide: "Ajouter, renommer et archiver les origines d'un besoin (plateforme de référencement, appel d'offres public, réseau…) et les plateformes de référencement, dans Administration › Origines des besoins. Une valeur archivée reste sur les besoins qui la portent.",
  },
  {
    valeur: "GERER_MODELES_ACCROCHE",
    domaine: "ADMINISTRATION",
    libelle: "Régler les phrases d'accroche de l'aide à l'appel",
    aide: "Les phrases proposées dans le panneau « Pour accrocher » du mode appel, communes au groupe. Elles ne se remplissent que de faits du CRM, jamais d'une IA.",
  },
  {
    valeur: "GERER_MODELES_DOCUMENTS",
    domaine: "ADMINISTRATION",
    libelle: "Déposer les modèles de documents",
    aide: "Les modèles Word de la PTF, de l'ordre de mission et du suivi de mission, un par société. Chaque dépôt crée une version ; les formulations à risque sont signalées, jamais corrigées. Les modèles sont à faire valider par un avocat.",
  },
  {
    valeur: "VOIR_CONSEILS_DIRECTION",
    domaine: "ADMINISTRATION",
    libelle: "Lire les conseils de direction",
    aide: "Les messages qui s'adressent à la direction et non à qui agit : modèles à faire relire par un avocat, formulations à risque et rubriques absentes d'un modèle déposé, objectifs qualité tenus ou non. Sans cette case, ils ne s'affichent nulle part — les actions concrètes, elles, restent à qui doit agir.",
  },
  {
    valeur: "VOIR_JOURNAL",
    domaine: "ADMINISTRATION",
    libelle: "Lire le journal des modifications",
    aide: "L'historique des fiches (compte, contact, besoin, candidat, consultant, mission, réclamation) : qui a changé quoi, et quand. Ouvre aussi les traces d'accès, avec leur propre permission. Sans cette case, la carte « Journal des modifications » n'apparaît nulle part. Réservée au COSMIC FOUNDER (lot 13).",
  },
  {
    valeur: "VOIR_CONTACTS_RESERVES",
    domaine: "ADMINISTRATION",
    libelle: "Voir et appeler les contacts réservés aux autres",
    aide: "Dans le Mode appel, garder les contacts réservés à un collègue (un échange récent), avec son nom en badge. Sans cette case, ils sortent du Mode appel de chacun sauf de celui qui les suit. Les contacts des clients restent derrière le filtre « Comptes : clients seulement ». Posée sur COSMIC FOUNDER et Founder (09/12/2026).",
  },
  {
    valeur: "GERER_VUES_CONTACTS",
    domaine: "PROSPECTION",
    libelle: "Gérer les vues partagées des contacts",
    aide: "Créer, renommer et archiver les vues de l'onglet Contacts (un nom et des filtres) que tout le monde ouvre d'un clic. Une vue partage des critères, jamais des contacts : chacun la voit dans son propre périmètre et ses sociétés. Posée sur COSMIC FOUNDER et Founder (14/12/2026).",
  },
  {
    valeur: "LIBERER_RESERVATIONS",
    domaine: "ADMINISTRATION",
    libelle: "Libérer la réservation de n'importe quel contact",
    aide: "Un contact avec qui un collègue a eu un vrai échange lui est réservé : il sort du mode appel des autres. Celui qui le suit et sa ligne hiérarchique peuvent toujours lever cette réservation ; cette case le permet sur tous les contacts. Chaque libération est journalisée. Réservée au COSMIC FOUNDER (lot 14).",
  },
  {
    valeur: "GERER_MODELES_MAILS",
    domaine: "RECRUTEMENT",
    libelle: "Gérer les modèles de mail no go",
    aide: "Créer, corriger et archiver les modèles de réponse négative (objet et texte, avec {prénom}, {poste} et {entreprise}) que la fiche d'un candidat en no go ouvre dans la messagerie. Le CRM n'envoie rien. Posée sur les Founders et Admin CRM (23/12/2026).",
  },
  {
    valeur: "REATTRIBUER_ACTIVITES",
    domaine: "ADMINISTRATION",
    libelle: "Changer l'auteur d'un échange",
    aide: "Recréditer un rendez-vous ou un échange mal attribué (consigné par qui a importé un panel au lieu du vrai BM, par exemple) à la bonne personne, de son équipe. Le contact suit : il entre dans « Déjà rencontré » du nouvel auteur et, s'il n'a pas de porteur, lui est attribué. Chaque changement est journalisé. Réservée aux Founders (23/12/2026).",
  },
  {
    valeur: "ACTIVER_CLAUDE",
    domaine: "ADMINISTRATION",
    libelle: "Activer Claude",
    aide: "Allume ou éteint Claude, séparément pour le dossier de compétences et pour la détection des profils d'un besoin (Administration › IA). Chaque bascule est journalisée. Sans clé Anthropic posée au coffre, rien ne s'allume. Réservée au COSMIC FOUNDER (lot 20).",
  },
  {
    valeur: "VOIR_VARIABLES_DE_TOUS",
    domaine: "ADMINISTRATION",
    libelle: "Voir le variable de tout le monde",
    aide: "Chacun voit déjà le sien et celui de toute sa descendance. Cette case ouvre celui de tous les collaborateurs.",
  },
  {
    valeur: "VALIDER_VARIABLES",
    domaine: "ADMINISTRATION",
    libelle: "Valider le variable du mois pour la paie",
    aide: "Voir les montants dus de tout le monde, valider un mois — il est alors figé et ne se rouvre jamais, une erreur se corrige le mois suivant par une régularisation — et exporter le fichier pour la paie.",
  },
  {
    valeur: "VOIR_COMME",
    domaine: "ADMINISTRATION",
    libelle: "Voir l'application comme un autre utilisateur",
    aide: "En lecture seule, avec un bandeau permanent, et consigné : qui a consulté qui, quand, et combien de temps.",
  },
  {
    valeur: "CONSULTER_ERREURS",
    domaine: "ADMINISTRATION",
    libelle: "Consulter le journal des erreurs du serveur",
    aide: "Les pannes du CRM : quand, sur quelle page, pour qui, et le début du message technique. Sert à retrouver l'incident dont un collaborateur transmet l'identifiant. Aucune donnée de fiche n'y figure.",
  },
  {
    valeur: "CONSULTER_TRACES_ACCES",
    domaine: "ADMINISTRATION",
    libelle: "Consulter les traces d'accès",
    aide: "Qui a exporté, lu par l'API, téléchargé un document sensible, consulté un variable ou un salaire, ou regardé le CRM avec les yeux d'un autre — et quand. L'export de cette liste est lui-même tracé.",
  },
  {
    valeur: "CONSULTER_SIGNALEMENTS",
    domaine: "ADMINISTRATION",
    libelle: "Lire les problèmes signalés",
    aide: "Les messages envoyés par « Signaler un problème » : qui, sur quelle page, avec quelle version, et le texte écrit. Permet de les marquer traités.",
  },
  {
    valeur: "PUBLIER_NOUVEAUTES",
    domaine: "ADMINISTRATION",
    libelle: "Écrire les nouveautés d'une mise à jour",
    aide: "Les trois lignes que chacun lit dans la bannière « Nouveautés » après une mise à jour, une fois par version.",
  },
  {
    valeur: "ENVOYER_DOCUMENTS_SHAREPOINT",
    domaine: "ADMINISTRATION",
    libelle: "Envoyer les documents vers SharePoint",
    aide: "Le geste du jour J : déposer dans SharePoint les CV, contrats et titres de séjour de la base restaurée, puis contrôler que chacun est dans le dossier de son candidat. Il ne se refait pas : relancé, il n'envoie que ce qui manque.",
  },
  // ---------------------------------------------------------------------------
  //  Qualité (lot « Qualité ISO 9001 »)
  // ---------------------------------------------------------------------------
  {
    valeur: "QUALITE_DECLARER",
    domaine: "QUALITE",
    libelle: "Déclarer une réclamation ou une non-conformité",
    aide: "Inscrire au registre qualité la réclamation d'un client ou d'un consultant, un dysfonctionnement constaté ou une piste d'amélioration — sur une fiche que l'on voit. La norme attend que chacun puisse le faire.",
  },
  {
    valeur: "QUALITE_TRAITER",
    domaine: "QUALITE",
    libelle: "Traiter les réclamations",
    aide: "Analyser la cause, décider des actions, vérifier leur efficacité et clore — sur les réclamations que l'on voit. Le responsable d'une action peut toujours la dire faite, même sans cette case.",
  },
  {
    valeur: "QUALITE_PILOTER",
    domaine: "QUALITE",
    libelle: "Piloter la qualité",
    aide: "Régler les rythmes des points de suivi et des enquêtes de satisfaction, et les critères d'évaluation des prestataires ; ouvrir et exporter le dossier ISO 9001 et la revue de direction ; régler les cibles, fréquences et pilotes des indicateurs MGT-TAB-001, saisir leurs chiffres mensuels et tenir les registres (réunions, décisions, audits, risques, enquêtes internes).",
  },
  {
    valeur: "VOIR_INDICATEURS_QUALITE",
    domaine: "QUALITE",
    libelle: "Voir les indicateurs qualité",
    aide: "Lire, dans l'onglet Alertes du tableau de bord, les indicateurs ISO 9001 de son périmètre (satisfaction, renouvellement, délai jusqu'au premier CV, réclamations, actions en retard). Et la page « Indicateurs qualité » (MGT-TAB-001), avec son export Excel. Lire seulement : le registre, les réglages et le dossier ISO restent à qui pilote la qualité.",
  },
  {
    valeur: "RH_ENTRETIENS",
    domaine: "QUALITE",
    libelle: "Bilans, entretiens et formations de tous",
    aide: "Voir et tenir les bilans annuels, les entretiens de parcours professionnel et les formations de TOUT le monde — au-delà de sa ligne hiérarchique, qui y a déjà accès. Saisir les dates d'entrée, régler le modèle de bilan et les délais légaux. Chaque consultation d'un bilan est tracée.",
  },
] as const satisfies readonly EntreePermission[];

export type Permission = (typeof PERMISSIONS)[number]["valeur"];

/** Toutes les permissions du catalogue — ce que porte COSMIC FOUNDER. */
export const TOUTES_LES_PERMISSIONS: readonly Permission[] = PERMISSIONS.map(
  (permission) => permission.valeur,
);

export function permissionsDuDomaine(domaine: DomainePermission): readonly EntreePermission[] {
  return PERMISSIONS.filter((permission) => permission.domaine === domaine);
}

/** Une valeur venue de la base n'est une permission que si le catalogue la connaît. */
export function estPermission(valeur: string): valeur is Permission {
  return (TOUTES_LES_PERMISSIONS as readonly string[]).includes(valeur);
}

export function libellePermission(valeur: string): string {
  return PERMISSIONS.find((permission) => permission.valeur === valeur)?.libelle ?? valeur;
}

/**
 * LES PERMISSIONS RÉSERVÉES (décision de Louis du 09/12/2026, règle 61) : celles
 * qui, réunies, font un super-administrateur — l'argent, les rémunérations et
 * le variable, le journal et les traces, l'effacement, l'export, Claude, les
 * réservations, les conseils de direction, et la main sur les droits eux-mêmes.
 *
 * POURQUOI UNE LISTE : Admin CRM porte tout le catalogue ; « on ne donne que ce
 * qu'on a » (règle 15) le laissait donc composer, sous un autre nom, une
 * habilitation aussi large que la sienne, et l'attribuer. Protéger le NOM
 * « Admin CRM » ne fermait rien. Seul le compte créateur compose, modifie,
 * duplique ou attribue une habilitation qui en porte une
 * (`refusPermissionsReservees`, `services/habilitations.ts`) — à une
 * exception près : Founder et Business Manager LIVRÉS, dans les limites de ce
 * qu'ils portent d'origine, pour qu'un Admin CRM les gère toujours.
 *
 * UNE NOUVELLE PERMISSION SENSIBLE S'AJOUTE ICI — celle du serveur MCP au
 * premier chef, le jour où elle existera.
 */
export const PERMISSIONS_RESERVEES: readonly Permission[] = [
  // La finance : voir, saisir, régler.
  "VOIR_FINANCE",
  "VOIR_DIRECTION",
  "SAISIR_FINANCE",
  "FINANCE_MODIFIER_COUTS",
  "FINANCE_EXPLORER",
  "FINANCE_RAPPROCHER",
  "FINANCE_SYNCHRONISER",
  "GERER_PARAMETRES_FINANCIERS",
  // Les rémunérations, les salaires et le variable.
  "FINANCE_VOIR_COUTS",
  "VOIR_REMUNERATIONS_RECRUTEMENT",
  "VOIR_REMUNERATIONS_MISSIONS",
  "VOIR_VARIABLES_DE_TOUS",
  "GERER_VARIABLES",
  "VALIDER_VARIABLES",
  // Le journal et les traces d'accès.
  "VOIR_JOURNAL",
  "JOURNAL_COMPLET",
  "CONSULTER_TRACES_ACCES",
  // Effacer et emporter les données.
  "SUPPRIMER_DEFINITIVEMENT",
  "EXPORTER_DONNEES",
  "EXPORTER_DONNEES_PERSONNE",
  "GERER_RGPD",
  // Claude, les réservations, la direction.
  "ACTIVER_CLAUDE",
  "LIBERER_RESERVATIONS",
  "REATTRIBUER_ACTIVITES",
  "VOIR_CONSEILS_DIRECTION",
  // La main sur les droits et sur les personnes : sans elles, tout le reste se
  // reprendrait par un détour.
  "GERER_HABILITATIONS",
  "GERER_UTILISATEURS",
  "VOIR_COMME",
];

export function estPermissionReservee(permission: Permission): boolean {
  return PERMISSIONS_RESERVEES.includes(permission);
}

// -----------------------------------------------------------------------------
//  La portée
// -----------------------------------------------------------------------------

/**
 * Jusqu'où vont les permissions de quelqu'un.
 *
 * PAS DE PORTÉE « ENTITÉ », et c'est une décision : l'entité est un filtre
 * d'affichage, pas une frontière de sécurité. La pyramide suffit — une agence
 * appartient à une entité, et qui encadre cette agence en voit les affaires.
 * Ajouter l'entité ici fabriquerait une seconde hiérarchie, qui finirait par
 * contredire la première.
 */
export const PORTEES = [
  {
    valeur: "SOI",
    libelle: "Ses propres fiches",
    ton: "neutre",
    aide: "Ce que la personne porte elle-même.",
  },
  {
    valeur: "EQUIPE",
    libelle: "Son équipe",
    ton: "info",
    aide: "Elle, et toutes les personnes placées sous elle dans l'organigramme, à n'importe quelle profondeur.",
  },
  {
    valeur: "GROUPE",
    libelle: "Tout le groupe",
    ton: "premium",
    aide: "Les deux entités, sans calcul de périmètre.",
  },
] as const satisfies readonly EntreeReferentiel<string>[];

export type Portee = (typeof PORTEES)[number]["valeur"];

export const PORTEE_PAR_DEFAUT = "SOI" satisfies Portee;

/**
 * Une portée inconnue — base modifiée à la main, valeur retirée du catalogue —
 * vaut la PLUS RESTREINTE. En cas de doute, on n'accorde rien.
 */
export function lirePortee(valeur: string | null | undefined): Portee {
  const connue = PORTEES.some((portee) => portee.valeur === valeur);
  return connue ? (valeur as Portee) : PORTEE_PAR_DEFAUT;
}

// -----------------------------------------------------------------------------
//  Les deux réglages d'affichage
// -----------------------------------------------------------------------------

/**
 * CE NE SONT PAS DES DROITS, et c'est pour cela qu'ils vivent à côté d'eux
 * plutôt que dedans : où l'on arrive en ouvrant le CRM, et quelle vue de
 * pilotage on voit en premier. Ils ne donnent accès à rien — une vue de
 * pilotage demandée reste ramenée à ce que la portée permet
 * (`vuePilotageAutorisee`).
 *
 * Ils sont dans l'habilitation parce que c'est là qu'on les règle sans
 * livraison : « le recruteur arrive sur le pipeline » était vrai jusqu'au jour
 * où quelqu'un a voulu un recruteur qui démarre sur ses tâches.
 */
export const ACCUEILS = [
  { valeur: "pilotage", libelle: "Tableau de bord", ton: "neutre" },
  { valeur: "jour", libelle: "Ma journée", ton: "neutre" },
  { valeur: "pipeline", libelle: "Pipeline recrutement", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export const VUES_PILOTAGE = [
  { valeur: "affaires", libelle: "Mes affaires", ton: "neutre" },
  { valeur: "equipe", libelle: "Mon équipe", ton: "neutre" },
  { valeur: "direction", libelle: "Direction", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];
