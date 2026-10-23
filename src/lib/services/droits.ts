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
 *  CE QUI A CHANGÉ AU LOT 5 : MANAGER n'écrit plus partout mais dans son
 *  périmètre, et le rôle DIRECTION apparaît pour la vue groupe. ADMIN reste
 *  sans limite — c'est un rôle technique, celui qui répare.
 *
 *  Ce fichier ne contient aucune requête : il décide à partir du contexte, de
 *  la fiche déjà lue et du périmètre déjà calculé. Il est donc testable sans
 *  base de données.
 * =============================================================================
 */

import { estDansPerimetre, PERIMETRE_VIDE, type Perimetre } from "@/lib/perimetre";
import { libelle, ROLES, type Role } from "@/lib/referentiels";
import { echecDroit, type Contexte, type EchecService } from "@/lib/services/contexte";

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
  | "MISSION"
  | "RENOUVELLEMENT"
  | "IMPORT_CONTACTS"
  | "IMPORT_CANDIDATS"
  | "UTILISATEUR"
  | "AGENCE"
  | "SYNCHRO_FINANCE";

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
};

/**
 * Jusqu'où va le rôle :
 *   - `TOTALE`    : tout le groupe, sans calcul de périmètre (DIRECTION, ADMIN) ;
 *   - `PERIMETRE` : ses fiches, et celles des personnes qu'il encadre ;
 *   - `SIENNES`   : ses fiches seulement.
 *
 * `PERIMETRE` et `SIENNES` se confondent pour qui n'encadre personne — c'est
 * le cas de la plupart des ingénieurs d'affaires. Les distinguer tout de même
 * a un intérêt : le jour où l'on glisse quelqu'un sous un ingénieur
 * d'affaires, il hérite de son portefeuille sans qu'on touche à ce fichier.
 */
type PorteeEcriture = "TOTALE" | "PERIMETRE" | "SIENNES";

type Pouvoirs = {
  /** Jusqu'où ce rôle écrit. */
  portee: PorteeEcriture;
  /**
   * Voit les objets cloisonnés de tout le groupe, sans calcul de périmètre.
   * Séparé de `portee` à dessein : SUPPORT (facturation, RH) lit largement
   * sans rien écrire, et l'inverse — écrire plus qu'on ne lit — n'a aucun sens.
   */
  lectureTotale: boolean;
  /** Objets sur lesquels ce rôle peut écrire. */
  objets: readonly ObjetProtege[];
  /** Fichiers que ce rôle peut importer. */
  importer: readonly ("IMPORT_CONTACTS" | "IMPORT_CANDIDATS")[];
  /**
   * Peut administrer les COMPTES : rôles, activation. Réservé à l'ADMIN, parce
   * que c'est le seul droit qui permet de s'octroyer tous les autres.
   */
  administrer: boolean;
  /**
   * Peut dessiner l'ORGANISATION : agences, et place de chacun dans la
   * pyramide. Séparé du précédent : la direction organise ses équipes sans
   * pour autant distribuer les rôles techniques.
   */
  organiser: boolean;
  /**
   * Peut transférer le portefeuille d'un collaborateur à un autre, au sein de
   * son périmètre. Un droit à part, parce qu'il ne se déduit d'aucun autre :
   * il ne modifie pas une fiche mais le PORTEFEUILLE de quelqu'un, et il
   * appartient à la hiérarchie — pas à qui écrit le plus.
   */
  reattribuer: boolean;
  /**
   * Voit la rémunération d'un consultant. Décision du propriétaire (lot 5) :
   * la direction, et la fonction support pour les besoins RH et la paie. Un
   * ingénieur d'affaires voit le TJM et la marge de ses missions, jamais le
   * salaire de la personne.
   */
  voirSalaire: boolean;
  /**
   * Peut déclencher une lecture des outils financiers (Payfit, Qonto).
   *
   * UN DROIT À PART, et pas une conséquence de `voirSalaire` : l'un dit ce
   * qu'on a le droit de VOIR, l'autre ce qu'on a le droit de DÉCLENCHER. Une
   * synchronisation appelle un service extérieur, consomme un quota et
   * réécrit des miroirs dont tous les tableaux de bord dépendent ; ce n'est
   * pas un geste à ouvrir à tout le monde sous prétexte qu'il ne fait que
   * lire. Mêmes rôles que `voirSalaire` aujourd'hui — direction,
   * administrateur, fonction support qui facture — mais les deux listes
   * pourront diverger sans qu'on touche à autre chose que cette matrice.
   */
  synchroniserFinance: boolean;
};

const TOUS_LES_OBJETS: readonly ObjetProtege[] = [
  "COMPTE",
  "CONTACT",
  "BESOIN",
  "ACTIVITE",
  "TACHE",
  "LISTE",
  "CANDIDAT",
  "POSITIONNEMENT",
  "DOCUMENT",
  "ENTRETIEN",
  "MISSION",
  "RENOUVELLEMENT",
];

/** Objets ouverts en écriture à un RECRUTEUR : tout sauf la prospection. */
const OBJETS_RECRUTEMENT: readonly ObjetProtege[] = [
  "BESOIN",
  "ACTIVITE",
  "TACHE",
  "LISTE",
  "CANDIDAT",
  "POSITIONNEMENT",
  "DOCUMENT",
  "ENTRETIEN",
  // Un recruteur suit le démarrage de ses candidats : il joint l'ordre de
  // mission et constate le D+. Il ne renégocie pas un tarif, mais la frontière
  // passe par les écrans, pas par l'objet.
  "MISSION",
];

const TOUS_LES_IMPORTS = ["IMPORT_CONTACTS", "IMPORT_CANDIDATS"] as const;

/**
 * La matrice des droits, en un seul endroit. L'ajouter ici est le seul moyen
 * d'ouvrir un droit : un service ne décide jamais par lui-même.
 */
const POUVOIRS: Record<Role, Pouvoirs> = {
  ADMIN: {
    portee: "TOTALE",
    lectureTotale: true,
    objets: TOUS_LES_OBJETS,
    importer: TOUS_LES_IMPORTS,
    administrer: true,
    organiser: true,
    reattribuer: true,
    voirSalaire: true,
    synchroniserFinance: true,
  },
  DIRECTION: {
    portee: "TOTALE",
    lectureTotale: true,
    objets: TOUS_LES_OBJETS,
    importer: TOUS_LES_IMPORTS,
    // La direction pilote ; elle ne distribue pas les rôles techniques.
    // Changer un rôle, c'est pouvoir s'octroyer tous les autres droits.
    administrer: false,
    organiser: true,
    reattribuer: true,
    voirSalaire: true,
    synchroniserFinance: true,
  },
  MANAGER: {
    // CHANGEMENT DU LOT 5 : le responsable d'agence écrivait partout, il
    // écrit désormais dans son périmètre. Son équipe, c'est la pyramide sous
    // lui — pas son agence : un remplacement temporaire se fait en changeant
    // un responsable, sans toucher aux rattachements.
    portee: "PERIMETRE",
    lectureTotale: false,
    objets: TOUS_LES_OBJETS,
    importer: TOUS_LES_IMPORTS,
    administrer: false,
    // Un responsable d'agence redistribue son équipe, mais ne redessine pas
    // l'organigramme du groupe.
    organiser: false,
    reattribuer: true,
    voirSalaire: false,
    synchroniserFinance: false,
  },
  COMMERCIAL: {
    portee: "PERIMETRE",
    lectureTotale: false,
    // Dans une ESN, le commercial staffe lui-même ses besoins : il crée des
    // candidats et les positionne, comme un recruteur.
    objets: TOUS_LES_OBJETS,
    importer: TOUS_LES_IMPORTS,
    administrer: false,
    organiser: false,
    // Un ingénieur d'affaires ne redistribue pas les portefeuilles : c'est
    // une décision de sa hiérarchie.
    reattribuer: false,
    voirSalaire: false,
    synchroniserFinance: false,
  },
  RECRUTEUR: {
    portee: "PERIMETRE",
    lectureTotale: false,
    objets: OBJETS_RECRUTEMENT,
    // Un recruteur reprend son vivier de candidats, pas des listes de
    // prospection.
    importer: ["IMPORT_CANDIDATS"],
    administrer: false,
    organiser: false,
    reattribuer: false,
    voirSalaire: false,
    synchroniserFinance: false,
  },
  SUPPORT: {
    // Lecture seule : la fonction support consulte, elle ne démarche pas.
    portee: "SIENNES",
    // Elle facture et tient la paie : lui cacher les missions d'une agence
    // l'empêcherait de faire son travail.
    lectureTotale: true,
    objets: [],
    importer: [],
    administrer: false,
    organiser: false,
    reattribuer: false,
    voirSalaire: true,
    synchroniserFinance: true,
  },
};

/**
 * Objets dont la LECTURE est cloisonnée par périmètre (règle 17). Les autres
 * — comptes, contacts, candidats — restent lisibles de tous.
 *
 * Cette liste est la source unique : une lecture de service qui porte sur l'un
 * de ces objets applique `filtrePerimetre`, et `tests/architecture.test.ts`
 * vérifie qu'aucune page ne les lit directement en base.
 */
export const OBJETS_CLOISONNES: readonly ObjetProtege[] = [
  "BESOIN",
  "POSITIONNEMENT",
  "MISSION",
  "RENOUVELLEMENT",
];

export function estCloisonne(objet: ObjetProtege): boolean {
  return OBJETS_CLOISONNES.includes(objet);
}

/** Vrai si le rôle lit tout le groupe sans qu'un périmètre soit calculé. */
export function aLectureTotale(role: Role): boolean {
  return POUVOIRS[role]?.lectureTotale ?? false;
}

/** Vrai si le rôle écrit sans limite de périmètre. */
export function aEcritureTotale(role: Role): boolean {
  return POUVOIRS[role]?.portee === "TOTALE";
}

/** Vrai si le rôle peut transférer un portefeuille au sein de son périmètre. */
export function peutReattribuer(role: Role): boolean {
  return POUVOIRS[role]?.reattribuer ?? false;
}

/** Vrai si le rôle voit la rémunération d'un consultant. */
export function peutVoirSalaire(role: Role): boolean {
  return POUVOIRS[role]?.voirSalaire ?? false;
}

/**
 * Vrai si le rôle peut déclencher une lecture des outils financiers.
 *
 * Sert à l'écran pour ne pas proposer un bouton qui refusera — le service, lui,
 * vérifie le droit de son côté (règle 15 : cacher un bouton ne protège rien).
 */
export function peutSynchroniserFinance(role: Role): boolean {
  return POUVOIRS[role]?.synchroniserFinance ?? false;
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
export const CHAMPS_SENSIBLES: readonly string[] = ["salaireAnnuel"];

export function estChampSensible(champ: string | null | undefined): boolean {
  return champ !== null && champ !== undefined && CHAMPS_SENSIBLES.includes(champ);
}

/** Ce qui s'affiche à la place d'une valeur masquée. */
export const VALEUR_MASQUEE = "— réservé";

// -----------------------------------------------------------------------------
//  Où chacun arrive en ouvrant l'application
// -----------------------------------------------------------------------------

/**
 * L'écran d'accueil d'un rôle (principe 4 de la vision) :
 *
 *   · `pilotage` pour qui commence sa journée en regardant l'activité —
 *     responsable d'agence, direction, administrateur, et la fonction support
 *     qui facture et tient la paie ;
 *   · `jour` pour qui ouvre le CRM pour FAIRE quelque chose : l'ingénieur
 *     d'affaires et le recruteur arrivent sur leurs tâches et leurs RT.
 *
 * ICI ET NULLE PART AILLEURS : l'accueil s'en sert pour orienter, le pilotage
 * pour choisir sa vue par défaut. Deux listes de rôles finiraient par
 * diverger, et quelqu'un arriverait sur un écran vide.
 */
export type AccueilDuRole = "pilotage" | "jour";

export function accueilDuRole(role: Role | string | undefined): AccueilDuRole {
  return role === "MANAGER" || role === "DIRECTION" || role === "ADMIN" || role === "SUPPORT"
    ? "pilotage"
    : "jour";
}

export type VuePilotage = "affaires" | "equipe" | "direction";

/** Vue de pilotage proposée par défaut, selon le rôle. */
export function vuePilotageParDefaut(role: Role | string | undefined): VuePilotage {
  if (role === "DIRECTION" || role === "ADMIN" || role === "SUPPORT") return "direction";
  if (role === "MANAGER") return "equipe";
  return "affaires";
}

/**
 * La vue « Direction » suppose de voir au-delà de son équipe : la comparaison
 * des agences et des entités.
 */
export function peutVoirVueDirection(role: Role | string | undefined): boolean {
  return role === "MANAGER" || aLectureTotale(role as Role);
}

/**
 * La vue réellement affichée : celle qu'on demande, ramenée à ce que le rôle
 * permet.
 *
 * ICI ET PAS DANS LES ÉCRANS, parce que deux écrans l'appliquent — le pilotage
 * du lot 5 et le tableau de bord financier du lot 7 — et qu'une règle de rôle
 * écrite deux fois finit par diverger (règle 15 : la matrice vit à un seul
 * endroit).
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
  role: Role | string | undefined,
): VuePilotage {
  if (vueDemandee === "direction" && !peutVoirVueDirection(role)) {
    return vuePilotageParDefaut(role);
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

/** Vrai si la fiche est portée par quelqu'un du périmètre. */
export function estDansSonPerimetre(perimetre: Perimetre, fiche: FicheProtegee | undefined): boolean {
  if (perimetre.total) return true;
  return porteursDe(fiche).some((porteurId) => estDansPerimetre(perimetre, porteurId));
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
  const pouvoirs = POUVOIRS[contexte.role];
  if (!pouvoirs) return false;

  if (objet === "UTILISATEUR") return pouvoirs.administrer;
  // L'organigramme : agences et rattachements. Un objet protégé à part, parce
  // qu'il décide de QUI VOIT QUOI sans être une fiche métier.
  if (objet === "AGENCE") return pouvoirs.organiser;
  // Déclencher une lecture de Payfit ou de Qonto. Aucun périmètre à vérifier :
  // une synchronisation ne porte sur personne en particulier, elle rafraîchit
  // un miroir que tout le monde lira ensuite à travers SON périmètre.
  if (objet === "SYNCHRO_FINANCE") return pouvoirs.synchroniserFinance;
  if (objet === "IMPORT_CONTACTS" || objet === "IMPORT_CANDIDATS") {
    return pouvoirs.importer.includes(objet);
  }
  if (action === "gerer") return pouvoirs.administrer;

  if (!pouvoirs.objets.includes(objet)) return false;
  // Créer : aucune fiche existante, donc aucun périmètre à vérifier. Le
  // propriétaire sera la personne qui saisit (voir chaque service).
  if (action === "creer") return true;

  if (pouvoirs.portee === "TOTALE") return true;
  if (estSienne(contexte, fiche)) return true;
  return pouvoirs.portee === "PERIMETRE" && estDansSonPerimetre(perimetre, fiche);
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
  MISSION: "une mission",
  RENOUVELLEMENT: "un renouvellement",
  IMPORT_CONTACTS: "un fichier de contacts",
  IMPORT_CANDIDATS: "un fichier de candidats",
  UTILISATEUR: "les utilisateurs",
  AGENCE: "l'organigramme",
  SYNCHRO_FINANCE: "une synchronisation financière",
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
  if (peut(contexte, action, objet, fiche, perimetre)) return null;

  const nomDuRole = libelle(ROLES, contexte.role);

  // Le rôle autorise l'objet, mais la fiche est hors du périmètre.
  if (action === "modifier" && peut(contexte, "creer", objet)) {
    return echecDroit(
      "Cette fiche est suivie par un collaborateur qui n'est pas dans votre périmètre. Son responsable ou la direction peut la modifier.",
      "PERIMETRE",
    );
  }

  const cequonVoulait =
    REFUS_PARTICULIERS[objet] ?? `de ${VERBES[action]} ${NOMS_OBJETS[objet]}`;

  return echecDroit(`Votre rôle (${nomDuRole}) ne permet pas ${cequonVoulait}.`);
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
export function exigerLecture(
  contexte: Contexte,
  objet: ObjetProtege,
  fiche: FicheProtegee | undefined,
  perimetre: Perimetre,
): EchecService | null {
  if (!estCloisonne(objet)) return null;
  if (aLectureTotale(contexte.role)) return null;
  if (estDansSonPerimetre(perimetre, fiche)) return null;

  return echecDroit(
    `Cette fiche ne fait pas partie de votre périmètre : seuls son responsable, sa hiérarchie et la direction y ont accès.`,
    "PERIMETRE",
  );
}
