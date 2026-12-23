/**
 * =============================================================================
 *  Droits — qui peut faire quoi
 * =============================================================================
 *  POURQUOI DANS LA COUCHE DE SERVICES ET NON DANS L'INTERFACE : cacher un
 *  bouton n'interdit rien. Les actions de formulaire sont de simples requêtes
 *  POST, et au lot 6 l'API et l'assistant IA appelleront ces mêmes services
 *  sans passer par un seul écran. Un droit vérifié ici vaut pour tous les
 *  canaux ; un droit vérifié dans une page ne protège que cette page.
 *
 *  LE MODÈLE RETENU, DEPUIS LE LOT 5 : la lecture dépend de l'OBJET, et
 *  l'écriture du PÉRIMÈTRE.
 *
 *    - OBJETS PARTAGÉS (comptes, contacts, candidats) : lisibles de tous, et
 *      c'est voulu. Le dédoublonnage et l'alerte « ce contact a déjà été
 *      appelé le 12/09 par Camille » (principe 6 de la vision) supposent de
 *      voir le portefeuille des autres. Un CRM qui cache les contacts des
 *      collègues fabrique des doublons et des appels en double chez le client.
 *      Chaque fiche affiche donc qui la suit.
 *    - OBJETS CLOISONNÉS (besoins, positionnements, missions, et les
 *      indicateurs qui en découlent — CA, marges, tableaux de bord) : lisibles
 *      dans le PÉRIMÈTRE seulement. Voir `src/lib/perimetre.ts` et la règle 17
 *      d'AGENTS.md.
 *    - L'ÉCRITURE suit le périmètre pour TOUS les objets : ses propres fiches,
 *      plus celles des personnes que l'on encadre. Le journal des
 *      modifications reste le garde-fou a posteriori.
 *
 *  CE QUI A CHANGÉ AU LOT 8 : LES RÔLES ONT DISPARU. Un rôle était un mot
 *  dont ce fichier seul connaissait le sens — changer ce que voyait un
 *  responsable d'agence demandait une livraison. Une HABILITATION est un jeu
 *  de permissions que le propriétaire du CRM compose depuis un écran, et une
 *  PORTÉE qui dit jusqu'où elles vont. Ce fichier ne connaît donc plus aucun
 *  nom d'habilitation : il ne lit que des permissions.
 *
 *  LE CATALOGUE DES PERMISSIONS, lui, reste dans le code
 *  (`src/lib/permissions.ts`) : chacune est un point de contrôle vérifié ici
 *  ou dans un service, et une permission que personne ne vérifie serait une
 *  case à cocher qui ne ferait rien.
 *
 *  Ce fichier ne contient aucune requête : il décide à partir du contexte, de
 *  la fiche déjà lue et du périmètre déjà calculé. Il est donc testable sans
 *  base de données.
 * =============================================================================
 */

import {
  comptesPartages,
  estDansPerimetre,
  PERIMETRE_VIDE,
  societeVisible,
  societesVisibles,
  type Perimetre,
} from "@/lib/perimetre";
import {
  ACCUEILS,
  libellePermission,
  TOUTES_LES_PERMISSIONS,
  VUES_PILOTAGE,
  type Permission,
} from "@/lib/permissions";
import { echecDroit, echecIntrouvable, type Contexte, type EchecService } from "@/lib/services/contexte";

/** Objets sur lesquels un droit se vérifie. */
export type ObjetProtege =
  | "COMPTE"
  | "CONTACT"
  | "BESOIN"
  | "ACTIVITE"
  | "TACHE"
  | "LISTE"
  | "CANDIDAT"
  | "POSITIONNEMENT"
  | "DOCUMENT"
  | "ENTRETIEN"
  /** Lot « Intelligence de compte » : une expérience suit son candidat. */
  | "EXPERIENCE"
  | "MISSION"
  | "RENOUVELLEMENT"
  | "IMPORT_CONTACTS"
  | "IMPORT_CANDIDATS"
  | "UTILISATEUR"
  | "AGENCE"
  | "SYNCHRO_FINANCE"
  /** Lot 10a : les objectifs en cascade. La règle fine (n-1 directs,
   *  soi-même au sommet) vit dans `objectifs.ts`. */
  | "OBJECTIF"
  /** 23/12/2026 : un recrutement chez un client (chasse de tête), jamais un besoin. */
  | "RECRUTEMENT_CLIENT";

/**
 * - `creer`   : ajouter une fiche (aucune notion de propriétaire encore) ;
 * - `modifier`: changer une fiche existante, archivage et restauration compris ;
 * - `gerer`   : administrer (rôles des utilisateurs, annulation d'un import).
 */
export type ActionProtegee = "creer" | "modifier" | "gerer";

/**
 * Les champs par lesquels une fiche « appartient » à quelqu'un. Toutes nos
 * fiches en portent au moins un : propriétaire pour un compte, un contact ou
 * un besoin, auteur pour un échange, assigné pour une tâche, créateur pour une
 * liste.
 */
export type FicheProtegee = {
  proprietaireId?: string | null;
  auteurId?: string | null;
  assigneAId?: string | null;
  creeParId?: string | null;
  deposeParId?: string | null;
  /** Qui a mené un entretien : c'est son compte rendu, il peut le corriger. */
  intervieweurId?: string | null;
  /**
   * Responsable du besoin, pour un positionnement : le recruteur identifie un
   * candidat, mais c'est souvent le commercial du besoin qui le propose au
   * client. Les deux doivent pouvoir faire avancer le même positionnement.
   */
  responsableBesoinId?: string | null;
  /**
   * LOT 9d (règle 32). La SOCIÉTÉ de la fiche : besoin, mission, compte,
   * contact — n'importe quelle relecture complète la porte déjà. Absente pour
   * les objets qui n'en ont pas (candidat, document…), et alors seule la
   * pyramide compte.
   */
  entite?: string | null;
  /**
   * 11/12/2026 : les SOCIÉTÉS d'un CONTACT (`contacts_societes`). Pour un
   * contact, ce sont elles qui décident, et elles seules : `entite` n'est
   * jamais lue (`estDansSonPerimetre`). Un contact relu SANS ses sociétés est
   * refusé — jamais rouvert par sa colonne `entite`, toujours remplie.
   */
  societes?: readonly { societeCode: string }[];
  /**
   * Le COMPTE de la fiche, par lequel un accès partagé l'ouvre. Pour un
   * compte, c'est son propre identifiant (`id`).
   */
  compteId?: string | null;
  id?: string;
};

/**
 * CE QU'IL FAUT POUR AGIR SUR CHAQUE OBJET.
 *
 * Une seule table, et c'est tout le modèle : à gauche l'objet, à droite la
 * permission du catalogue qui l'ouvre. Les objets d'un même domaine partagent
 * la même permission — on ne confie pas « les comptes » sans « les contacts »,
 * puisqu'on ne prospecte pas l'un sans l'autre.
 *
 * TROIS ÉCARTS VOLONTAIRES à cette logique de domaine :
 *   · les ÉCHANGES et les TÂCHES relèvent de `SAISIR_SON_ACTIVITE` : consigner
 *     un appel n'est pas modifier un compte, et c'est le geste qu'on accorde
 *     en premier — y compris à qui ne doit toucher à rien d'autre ;
 *   · les IMPORTS ont leur permission à eux, par domaine : un import crée des
 *     centaines de fiches d'un coup ;
 *   · le RGPD et l'ORGANIGRAMME ne sont pas des objets métier mais des
 *     décisions sur les autres, d'où leur permission d'administration.
 */
const PERMISSION_REQUISE: Record<ObjetProtege, Permission> = {
  COMPTE: "PROSPECTION_MODIFIER",
  CONTACT: "PROSPECTION_MODIFIER",
  BESOIN: "PROSPECTION_MODIFIER",
  LISTE: "PROSPECTION_MODIFIER",
  // Le BM qui suit le client le porte, comme un besoin.
  RECRUTEMENT_CLIENT: "PROSPECTION_MODIFIER",

  CANDIDAT: "RECRUTEMENT_MODIFIER",
  ENTRETIEN: "RECRUTEMENT_MODIFIER",
  EXPERIENCE: "RECRUTEMENT_MODIFIER",

  POSITIONNEMENT: "PLACEMENT_MODIFIER",
  MISSION: "PLACEMENT_MODIFIER",
  RENOUVELLEMENT: "PLACEMENT_MODIFIER",
  DOCUMENT: "PLACEMENT_MODIFIER",

  ACTIVITE: "SAISIR_SON_ACTIVITE",
  TACHE: "SAISIR_SON_ACTIVITE",

  IMPORT_CONTACTS: "PROSPECTION_IMPORTER",
  IMPORT_CANDIDATS: "RECRUTEMENT_IMPORTER",

  UTILISATEUR: "GERER_UTILISATEURS",
  AGENCE: "GERER_ORGANIGRAMME",
  SYNCHRO_FINANCE: "FINANCE_SYNCHRONISER",
  OBJECTIF: "FIXER_OBJECTIFS",
};

/**
 * L'action « gérer » ne se confond pas avec « modifier » : elle décide SUR les
 * autres plutôt que sur une fiche. Anonymiser un candidat n'est pas corriger
 * son nom — l'un efface une identité pour de bon (règle 16), l'autre répare
 * une faute de frappe.
 */
const PERMISSION_POUR_GERER: Partial<Record<ObjetProtege, Permission>> = {
  CANDIDAT: "GERER_RGPD",
  // Lot I6 : la conservation et l'anonymisation des contacts.
  CONTACT: "GERER_RGPD",
  UTILISATEUR: "GERER_UTILISATEURS",
  AGENCE: "GERER_ORGANIGRAMME",
};

/** Vrai si l'habilitation de cette personne porte cette permission. */
export function aLaPermission(contexte: Contexte, permission: Permission): boolean {
  return contexte.habilitation.permissions.has(permission);
}

/**
 * Objets dont la LECTURE est cloisonnée par périmètre (règle 17) et, depuis
 * le lot 9d, par société (règle 32). Un COMPTE n'y figure pas : il se voit
 * dans toute sa société, et sa lecture se décide par `compteVisible`. Les
 * candidats restent au vivier commun (`filtreVivier`).
 *
 * Cette liste est la source unique : une lecture de service qui porte sur l'un
 * de ces objets applique `filtrePerimetre`, et `tests/architecture.test.ts`
 * vérifie qu'aucune page ne les lit directement en base.
 */
export const OBJETS_CLOISONNES: readonly ObjetProtege[] = [
  // Lot 9d : un contact suit son compte, donc sa société (règle 32).
  "CONTACT",
  "BESOIN",
  "POSITIONNEMENT",
  "MISSION",
  "RENOUVELLEMENT",
  "RECRUTEMENT_CLIENT",
];

export function estCloisonne(objet: ObjetProtege): boolean {
  return OBJETS_CLOISONNES.includes(objet);
}

/**
 * Vrai si cette personne voit et écrit sur tout le groupe, sans qu'un
 * périmètre soit calculé.
 *
 * UNE SEULE PORTÉE, LÀ OÙ IL Y EN AVAIT DEUX. Le lot 5 distinguait la lecture
 * de l'écriture, pour un seul rôle — SUPPORT, qui lisait tout sans rien
 * écrire. Ce rôle a disparu au lot 8, et la distinction avec lui : une
 * habilitation qui doit tout lire sans rien écrire se compose désormais en
 * retirant les permissions d'écriture, ce qui est plus clair et se règle sans
 * code.
 */
export function aPorteeGroupe(contexte: Contexte): boolean {
  return contexte.habilitation.portee === "GROUPE";
}

/**
 * Vrai si cette habilitation porte TOUT le catalogue, sans exception — ce
 * qu'est COSMIC FOUNDER dans la grille livrée.
 *
 * ON NE NOMME PAS L'HABILITATION, ET C'EST LA RÈGLE 15 : les droits sont une
 * donnée, et un service qui déciderait d'après le nom « COSMIC FOUNDER »
 * cesserait de fonctionner le jour où quelqu'un la renomme, ou en compose une
 * huitième aussi complète. On regarde ce qu'elle PORTE.
 *
 * Réservé à ce qui n'est pas une permission du métier : l'outil de
 * développement qui change d'identité (lot 9a). Tout le reste se vérifie avec
 * la permission qui le concerne — fabriquer un « super-utilisateur » implicite
 * serait exactement ce que le lot 8 a démonté.
 */
export function porteToutesLesPermissions(contexte: Contexte): boolean {
  return TOUTES_LES_PERMISSIONS.every((permission) =>
    contexte.habilitation.permissions.has(permission),
  );
}

/**
 * QUI SUIT UN COMPTE OU UN CONTACT NE SE CHANGE QUE PAR UN FOUNDER (décision
 * de Louis du 08/12/2026) : personne ne s'attribue une fiche, ni ne la libère,
 * ni ne la confie, depuis un formulaire. La permission est celle de la
 * répartition (`REPARTIR_SES_COMPTES`, les deux Founders), dont le bouton
 * « Attribuer » est la porte ordinaire. À la création, la fiche naît au nom de
 * qui la saisit : il l'a apportée.
 */
export function refusChangementDePorteur(
  contexte: Contexte,
  avant: string | null,
  apres: string | null,
): EchecService | null {
  if (avant === apres || aLaPermission(contexte, "REPARTIR_SES_COMPTES")) return null;
  return echecDroit(
    "Seuls les Founders attribuent un compte ou un contact : demandez-leur de le faire (bouton « Attribuer » de la fiche).",
  );
}

/** Vrai si cette personne peut transférer un portefeuille dans son équipe. */
export function peutReattribuer(contexte: Contexte): boolean {
  return aLaPermission(contexte, "REPARTIR_SES_COMPTES");
}

/**
 * Vrai si cette personne voit les salaires et les TJM d'achat.
 *
 * ATTENTION : cette fonction ne dit QUE la permission. La question « cette
 * rémunération-ci est-elle visible ? » dépend aussi du périmètre, et se pose
 * à un seul endroit — `visibiliteFinanciere` dans
 * `src/lib/services/visibilite.ts`. Les services passent par là, jamais par
 * cette fonction seule.
 */
export function peutVoirCouts(contexte: Contexte): boolean {
  return aLaPermission(contexte, "FINANCE_VOIR_COUTS");
}

/**
 * LOT 15 — LA FINANCE EST RÉSERVÉE (`VOIR_FINANCE`, posée sur les deux
 * Founders) : onglet Finance, espace Finance, explorateur, rapprochement,
 * alertes et exports financiers. C'est une LECTURE : `aLaPermission`, donc
 * en « voir comme » on voit ce que voit la personne regardée.
 */
export function voitLaFinance(contexte: Contexte): boolean {
  return aLaPermission(contexte, "VOIR_FINANCE");
}

/**
 * LOT 15 — LA QUALITÉ EST AU COSMIC FOUNDER SEUL : registre, réclamations,
 * points de suivi, enquêtes, prestataires, indicateurs, dossier ISO et
 * relances. La case est `QUALITE_PILOTER`, que seule l'habilitation
 * verrouillée porte (règle 49). Une seule exception, et elle n'est pas ici :
 * DÉCLARER une réclamation (`QUALITE_DECLARER`) — on la signale, elle part
 * chez qui pilote, on n'en voit ni le registre ni la suite.
 */
export function refusQualite(contexte: Contexte): EchecService | null {
  return aLaPermission(contexte, "QUALITE_PILOTER") ? null : echecIntrouvable("Cette page n'existe pas.");
}

/**
 * LOT D — LES INDICATEURS QUALITÉ À LIRE : qui pilote la qualité, et les
 * Founders (`VOIR_INDICATEURS_QUALITE`, décision de Louis du 08/12/2026 :
 * « les Founders voient tout, plus les indicateurs qualité ISO 9001 »). Lire
 * seulement : le registre et les réglages restent fermés par `refusQualite`.
 */
export function voitLesIndicateursQualite(contexte: Contexte): boolean {
  return aLaPermission(contexte, "QUALITE_PILOTER") || aLaPermission(contexte, "VOIR_INDICATEURS_QUALITE");
}

/** Le refus d'une lecture financière : « introuvable », comme une adresse tapée (règle 10). */
export function refusSansFinance(contexte: Contexte): EchecService | null {
  return voitLaFinance(contexte) ? null : echecIntrouvable("Cette page n'existe pas.");
}

/**
 * LOT C — LA DIRECTION AUX FOUNDERS : marge, EBITDA, EBIT et charges ne se
 * lisent qu'avec `VOIR_DIRECTION`. « Introuvable » pour les autres (règle 10).
 * La Finance de chacun — le CA estimé de son périmètre — n'en dépend pas.
 */
export function voitLaDirection(contexte: Contexte): boolean {
  return aLaPermission(contexte, "VOIR_DIRECTION");
}

export function refusSansDirection(contexte: Contexte): EchecService | null {
  return voitLaDirection(contexte) ? null : echecIntrouvable("Cette page n'existe pas.");
}

/**
 * Vrai si cette personne peut déclencher une lecture des outils financiers.
 *
 * Sert à l'écran pour ne pas proposer un bouton qui refusera — le service, lui,
 * vérifie le droit de son côté (règle 15 : cacher un bouton ne protège rien).
 */
export function peutSynchroniserFinance(contexte: Contexte): boolean {
  return aLaPermission(contexte, "FINANCE_SYNCHRONISER");
}

/**
 * Champs dont la valeur ne s'affiche qu'avec le droit « voir le salaire ».
 *
 * LISTE UNIQUE, et c'est ce qui compte : elle sert à masquer la donnée sur la
 * fiche ET dans le journal des modifications. Sans le second, il suffirait
 * d'ouvrir l'historique d'un consultant pour lire « Salaire annuel :
 * 48 → 52 » — le masque de la fiche ne protégerait rien.
 *
 * Les prétentions et le montant proposé n'y sont PAS : le recrutement en a
 * besoin pour décider d'un passage en EC1 ou en Propal.
 */
// Lot « Variable » : le coût mensuel saisi à la main est la même donnée que
// le salaire, vue autrement — même masque.
export const CHAMPS_SENSIBLES: readonly string[] = ["salaireAnnuel", "salaireAnnuelCentimes", "coutCentimes"];

export function estChampSensible(champ: string | null | undefined): boolean {
  return champ !== null && champ !== undefined && CHAMPS_SENSIBLES.includes(champ);
}

/** Ce qui s'affiche à la place d'une valeur masquée. */
export const VALEUR_MASQUEE = "— réservé";

// -----------------------------------------------------------------------------
//  Où chacun arrive en ouvrant l'application
// -----------------------------------------------------------------------------

/**
 * Où chacun arrive en ouvrant l'application (principe 4 de la vision), et
 * quelle vue de pilotage lui est proposée.
 *
 * CE SONT DES RÉGLAGES DE L'HABILITATION, pas des droits — d'où leur place
 * parmi les données et non ici. Le lot 8 les a sortis du code pour une raison
 * simple : « le recruteur arrive sur le pipeline » était vrai jusqu'au jour où
 * quelqu'un a voulu un recruteur qui démarre sur ses tâches, et il fallait
 * alors livrer une version.
 *
 * Ce fichier n'en garde que les TYPES et la règle de sûreté ci-dessous. Les
 * libellés, eux, sont dans le catalogue : c'est le propriétaire du CRM qui les
 * lit en composant une habilitation (règle 14).
 */
export type AccueilDuRole = (typeof ACCUEILS)[number]["valeur"];

export type VuePilotage = (typeof VUES_PILOTAGE)[number]["valeur"];

/**
 * La vue « Direction » compare les AGENCES et les ENTITÉS : elle suppose donc
 * de les voir toutes, c'est-à-dire une portée « tout le groupe ».
 *
 * PLUS STRICTE QU'AU LOT 5, où un responsable d'agence y avait accès. La
 * raison est celle qui avait motivé ce garde-fou : les chiffres étaient
 * justes — le périmètre fait son travail — mais le titre « Direction »
 * au-dessus de son propre portefeuille promettait le groupe. Avec une portée
 * d'équipe, la vue « Mon équipe » dit la vérité ; la vue « Direction », non.
 */
export function peutVoirVueDirection(contexte: Contexte): boolean {
  return contexte.habilitation.portee === "GROUPE";
}

/**
 * La vue réellement affichée : celle qu'on demande, ramenée à ce que
 * l'habilitation permet.
 *
 * ICI ET PAS DANS LES ÉCRANS, parce que deux écrans l'appliquent — le pilotage
 * du lot 5 et le tableau de bord financier du lot 7 — et qu'une règle écrite
 * deux fois finit par diverger (règle 15 : la décision vit à un seul endroit).
 *
 * RETIRER L'OPTION DU SÉLECTEUR NE SUFFIT PAS : l'adresse se tape, et un lien
 * se partage. Les CHIFFRES restaient justes — le périmètre fait son travail
 * dans les services — mais l'écran affichait « Les deux entités » et « Les
 * agences » à quelqu'un qui ne voyait que son propre portefeuille. Un titre qui
 * promet le groupe au-dessus de ses propres chiffres est un mensonge, même
 * involontaire.
 */
export function vuePilotageAutorisee(
  vueDemandee: VuePilotage,
  contexte: Contexte,
  vueParDefaut: VuePilotage = "affaires",
): VuePilotage {
  if (vueDemandee === "direction" && !peutVoirVueDirection(contexte)) {
    return vueParDefaut;
  }
  return vueDemandee;
}

/**
 * Les personnes qui « portent » la fiche, quel que soit le champ qui le dit.
 * C'est par là qu'une fiche entre dans un portefeuille, et donc dans un
 * périmètre.
 */
export function porteursDe(fiche: FicheProtegee | undefined): (string | null | undefined)[] {
  if (!fiche) return [];
  return [
    fiche.proprietaireId,
    fiche.auteurId,
    fiche.assigneAId,
    fiche.creeParId,
    fiche.deposeParId,
    fiche.intervieweurId,
    fiche.responsableBesoinId,
  ];
}

/** Vrai si la fiche appartient à la personne qui agit. */
export function estSienne(contexte: Contexte, fiche: FicheProtegee | undefined): boolean {
  if (!fiche || !contexte.utilisateurId) return false;
  return porteursDe(fiche).includes(contexte.utilisateurId);
}

/**
 * Vrai si la fiche est portée par quelqu'un du périmètre ET, quand elle a une
 * société, si cette société est l'une des siennes (règle 32). Une fiche sans
 * aucun porteur n'y entre que pour une portée groupe (`orphelins`).
 */
export function estDansSonPerimetre(
  perimetre: Perimetre,
  fiche: FicheProtegee | undefined,
  objet: ObjetProtege | null,
): boolean {
  if (perimetre.total) return true;
  // AIGUILLAGE PAR TYPE (11/12/2026) : un CONTACT se juge sur ses sociétés,
  // EXIGÉES — absentes, c'est un refus, jamais un repli sur `entite`. Les
  // autres objets (compte, besoin, mission…) gardent leur société unique.
  if (objet === "CONTACT") {
    if (!fiche?.societes || !societesVisibles(perimetre, fiche.societes)) return false;
  } else if (fiche?.entite !== undefined && !societeVisible(perimetre, fiche.entite)) return false;
  const porteurs = porteursDe(fiche).filter(Boolean);
  if (porteurs.length === 0) return perimetre.orphelins === true;
  return porteurs.some((porteurId) => estDansPerimetre(perimetre, porteurId));
}

/**
 * Les objets qu'un accès partagé en ÉCRITURE permet de modifier (règle 32) :
 * le compte et ce qui s'y travaille au quotidien. Pas les besoins ni les
 * missions de l'autre société — une mission porte ses chiffres, un besoin sa
 * négociation —, mais on y POSITIONNE ses candidats, et on y crée ses
 * propres besoins.
 */
const OBJETS_ECRITS_PAR_PARTAGE: readonly ObjetProtege[] = [
  "COMPTE",
  "CONTACT",
  "ACTIVITE",
  "TACHE",
  "POSITIONNEMENT",
];

/** Le compte par lequel un accès partagé atteint cette fiche. */
function compteDe(objet: ObjetProtege, fiche: FicheProtegee | undefined): string | null {
  if (!fiche) return null;
  if (objet === "COMPTE") return fiche.id ?? null;
  return fiche.compteId ?? null;
}

/** Vrai si un accès partagé ouvre cette fiche — en lecture, ou en écriture. */
export function ouvertParPartage(
  perimetre: Perimetre,
  objet: ObjetProtege,
  fiche: FicheProtegee | undefined,
  ecriture: boolean,
): boolean {
  if (ecriture && !OBJETS_ECRITS_PAR_PARTAGE.includes(objet)) return false;
  const compteId = compteDe(objet, fiche);
  return !!compteId && comptesPartages(perimetre, ecriture).includes(compteId);
}

/**
 * Décide si l'action est permise. `fiche` n'est utile que pour `modifier` :
 * c'est elle qui dit à qui la donnée appartient.
 *
 * `perimetre` est le périmètre de qui agit, déjà calculé par l'appelant (voir
 * `src/lib/services/perimetre.ts`) — ce fichier ne fait aucune requête. Sans
 * lui, on retombe sur « ses propres fiches », donc sur le droit le plus
 * restreint : un oubli d'appelant REFUSE au lieu d'ouvrir.
 */
export function peut(
  contexte: Contexte,
  action: ActionProtegee,
  objet: ObjetProtege,
  fiche?: FicheProtegee,
  perimetre: Perimetre = PERIMETRE_VIDE,
): boolean {
  // « Gérer », c'est décider SUR les autres : les habilitations, l'organisation,
  // une anonymisation. Aucune de ces décisions ne porte sur une fiche dont on
  // serait le propriétaire — le périmètre n'a donc rien à y dire.
  if (action === "gerer") {
    const permission = PERMISSION_POUR_GERER[objet];
    return permission !== undefined && aLaPermission(contexte, permission);
  }

  if (!aLaPermission(contexte, PERMISSION_REQUISE[objet])) return false;

  // Trois objets ne portent personne, et n'ont donc pas de périmètre :
  // l'organigramme et les utilisateurs décident POUR les autres, et une
  // synchronisation rafraîchit un miroir que chacun relira ensuite à travers
  // SON périmètre.
  if (objet === "UTILISATEUR" || objet === "AGENCE" || objet === "SYNCHRO_FINANCE") {
    return true;
  }
  if (objet === "IMPORT_CONTACTS" || objet === "IMPORT_CANDIDATS") return true;

  // Créer : aucune fiche existante, donc aucun périmètre à vérifier. Le
  // propriétaire sera la personne qui saisit (voir chaque service).
  if (action === "creer") return true;

  if (estSienne(contexte, fiche)) return true;
  if (perimetre.total) return true;
  // Le périmètre TOTAL se reconnaît aussi sans avoir été calculé : portée
  // groupe ET rattachement au Groupe. Sans ce raccourci, un appelant qui
  // n'a pas passé de périmètre refuserait tout à un Founder.
  if (aPorteeGroupe(contexte) && contexte.societes.toutLeGroupe) return true;
  // LOT 9d : la portée « groupe » ne suffit plus — elle ouvre toute la
  // pyramide, et la société de la fiche doit encore être l'une des siennes
  // (règle 32). Le périmètre calculé dit les deux.
  if (contexte.habilitation.portee !== "SOI" && estDansSonPerimetre(perimetre, fiche, objet)) return true;
  return ouvertParPartage(perimetre, objet, fiche, true);
}

const NOMS_OBJETS: Record<ObjetProtege, string> = {
  COMPTE: "une entreprise",
  CONTACT: "un contact",
  BESOIN: "un besoin",
  ACTIVITE: "un échange",
  TACHE: "une tâche",
  LISTE: "une liste",
  CANDIDAT: "un candidat",
  POSITIONNEMENT: "un positionnement",
  DOCUMENT: "un document",
  ENTRETIEN: "un entretien",
  EXPERIENCE: "une expérience de candidat",
  MISSION: "une mission",
  RENOUVELLEMENT: "un renouvellement",
  IMPORT_CONTACTS: "un fichier de contacts",
  IMPORT_CANDIDATS: "un fichier de candidats",
  UTILISATEUR: "les utilisateurs",
  AGENCE: "l'organigramme",
  SYNCHRO_FINANCE: "une synchronisation financière",
  OBJECTIF: "un objectif",
  RECRUTEMENT_CLIENT: "un recrutement chez un client",
};

const VERBES: Record<ActionProtegee, string> = {
  creer: "créer",
  modifier: "modifier",
  gerer: "administrer",
};

/**
 * Refus qui ne se disent pas « créer … ».
 *
 * TROIS OBJETS NE SONT PAS DES FICHES qu'on crée : la liste des utilisateurs,
 * l'organigramme, et l'accès au pilotage financier. Les faire passer par le
 * gabarit général produisait des phrases comme « votre rôle ne permet pas de
 * créer une synchronisation financière » devant quelqu'un qui essayait
 * simplement d'OUVRIR un écran. Un message de refus doit dire ce qu'on a
 * voulu faire, sinon il envoie chercher au mauvais endroit.
 */
const REFUS_PARTICULIERS: Partial<Record<ObjetProtege, string>> = {
  UTILISATEUR: "d'administrer les utilisateurs",
  AGENCE: "de modifier l'organigramme",
  SYNCHRO_FINANCE: "d'accéder au pilotage financier",
};

/**
 * LE MODE « VOIR COMME » N'ÉCRIT RIEN, et cette fonction est l'endroit unique
 * qui le garantit.
 *
 * Elle est appelée par `exigerDroit` ET par `exigerPermission`, c'est-à-dire
 * par les deux seules portes que traverse une écriture de service (règle 15,
 * vérifiée mécaniquement par `tests/architecture.test.ts`). Un service qui
 * écrirait sans passer par l'une des deux échouerait déjà ce test ; le mode
 * lecture seule ne demande donc aucune vigilance de plus.
 *
 * ON NE SE CONTENTE PAS DE RETIRER LES PERMISSIONS de la personne regardée :
 * il faudrait savoir lesquelles sont « en écriture », cette liste vivrait à
 * part, et une permission d'écriture ajoutée un jour au catalogue sans être
 * ajoutée à la liste ouvrirait un chemin d'écriture silencieux. Refuser
 * d'après la PRÉSENCE de l'observateur ne demande, elle, aucune maintenance.
 *
 * L'EXCEPTION ASSUMÉE : quitter le mode (`terminerConsultation`, dans
 * `voir-comme.ts`) écrit forcément — c'est la seule écriture qui ait le droit
 * de ne pas passer par ici, et elle ne touche qu'à la trace de celui qui
 * regarde, jamais à une donnée métier.
 */
export function exigerEcriture(contexte: Contexte): EchecService | null {
  if (!contexte.observateur) return null;

  return echecDroit(
    "Mode « voir comme » : vous regardez le CRM avec les yeux d'une autre personne, en lecture seule. Quittez le mode pour écrire sous votre nom.",
  );
}

/**
 * Renvoie un refus lisible, ou `null` si l'action est permise. À appeler dans
 * chaque service APRÈS la relecture de la fiche (le journal l'exige de toute
 * façon) et AVANT l'écriture.
 *
 * Le message distingue les deux refus possibles, parce qu'ils n'appellent pas
 * la même réaction : « votre rôle ne le permet pas » se règle avec un
 * administrateur, « cette fiche est à quelqu'un d'autre » se règle entre
 * collègues.
 */
export function exigerDroit(
  contexte: Contexte,
  action: ActionProtegee,
  objet: ObjetProtege,
  fiche?: FicheProtegee,
  perimetre: Perimetre = PERIMETRE_VIDE,
): EchecService | null {
  const refusLectureSeule = exigerEcriture(contexte);
  if (refusLectureSeule) return refusLectureSeule;

  if (peut(contexte, action, objet, fiche, perimetre)) return null;

  const nomHabilitation = contexte.habilitation.nom;

  // Le rôle autorise l'objet, mais la fiche est hors du périmètre.
  if (action === "modifier" && peut(contexte, "creer", objet)) {
    return echecDroit(
      "Cette fiche est suivie par un collaborateur qui n'est pas dans votre périmètre. Son responsable ou la direction peut la modifier.",
      "PERIMETRE",
    );
  }

  const cequonVoulait =
    REFUS_PARTICULIERS[objet] ?? `de ${VERBES[action]} ${NOMS_OBJETS[objet]}`;

  return echecDroit(`Votre habilitation (${nomHabilitation}) ne permet pas ${cequonVoulait}.`);
}

/**
 * Refus de LIRE une fiche cloisonnée hors du périmètre, ou `null` si la
 * lecture est permise.
 *
 * Pourquoi un refus et non une liste filtrée : sur une fiche désignée par son
 * identifiant (l'URL d'un besoin, un appel de l'API), il n'y a rien à filtrer.
 * Le message ne dit PAS qui suit la fiche — ce serait déjà une information sur
 * l'affaire d'un collègue — mais il dit à qui s'adresser.
 */
/**
 * Refuse si l'habilitation ne porte pas cette permission.
 *
 * POUR LES PERMISSIONS QUI NE PORTENT SUR AUCUNE FICHE : explorer les
 * indicateurs, rapprocher, synchroniser, exporter. `exigerDroit` répond pour
 * les objets métier, où le périmètre a son mot à dire ; ici il n'y a rien à
 * situer, seulement un droit à avoir.
 */
export function exigerPermission(
  contexte: Contexte,
  permission: Permission,
): EchecService | null {
  const refusLectureSeule = exigerEcriture(contexte);
  if (refusLectureSeule) return refusLectureSeule;

  if (aLaPermission(contexte, permission)) return null;

  return echecDroit(
    `Votre habilitation (${contexte.habilitation.nom}) ne porte pas « ${libellePermission(permission)} ».`,
  );
}

export function exigerLecture(
  contexte: Contexte,
  objet: ObjetProtege,
  fiche: FicheProtegee | undefined,
  perimetre: Perimetre,
): EchecService | null {
  if (!estCloisonne(objet)) return null;
  if (perimetre.total) return null;
  if (aPorteeGroupe(contexte) && contexte.societes.toutLeGroupe) return null;
  if (estSienne(contexte, fiche)) return null;
  if (estDansSonPerimetre(perimetre, fiche, objet)) return null;
  if (ouvertParPartage(perimetre, objet, fiche, false)) return null;

  return echecDroit(
    `Cette fiche ne fait pas partie de votre périmètre : seuls son responsable, sa hiérarchie et la direction de sa société y ont accès — ou qui a reçu l'accès à son compte.`,
    "PERIMETRE",
  );
}
