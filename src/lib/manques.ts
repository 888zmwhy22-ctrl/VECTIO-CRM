/**
 * =============================================================================
 *  Les manques : ce qui empêche une action, et comment le lever (lot
 *  « Débloquer en un clic »)
 * =============================================================================
 *  AVANT CE LOT, un refus disait « il manque : le CV en pièce jointe ; la
 *  date de disponibilité » — juste, mais l'utilisateur partait chercher où
 *  compléter, puis revenait. Une PHRASE ne dit pas quel champ manque, ni sur
 *  quelle fiche : l'écran ne pouvait rien proposer.
 *
 *  Désormais un service rend, pour chaque manque, un CODE (ce qui manque), un
 *  LIBELLÉ (la phrase d'avant, inchangée : l'API et les tests la lisent) et,
 *  au besoin, la FICHE où il se complète. Le CATALOGUE ci-dessous dit, pour
 *  chaque code, comment on le lève :
 *    - SUR PLACE : le champ, la zone de dépôt ou le bouton s'affichent dans la
 *      fenêtre même du blocage ;
 *    - ALLER À : un bouton ouvre l'écran exact, avec une adresse de retour ;
 *    - et, à l'exécution, DEMANDER quand la personne n'a pas le droit de le
 *      lever elle-même (`resoudreManques`, `services/manques.ts`).
 *
 *  UN REFUS N'EST PAS UN MANQUE. Opposition au démarchage, « no go », fiche
 *  anonymisée, besoin clos : aucune saisie ne les lève, et proposer un bouton
 *  serait offrir de contourner la règle. Ils sont déclarés ici avec la nature
 *  « REFUS » et s'affichent sans aucune action.
 *
 *  LE CATALOGUE EST UN `Record` SUR LES CODES : un code ajouté sans sa
 *  résolution ne compile pas. `tests/architecture.test.ts` vérifie le reste —
 *  chaque éditeur « sur place » existe à l'écran, chaque écran « aller à »
 *  est déclaré au plan du site et sait ramener l'utilisateur.
 *
 *  Les codes sont des VALEURS (règle 14) : l'API les rend, on ne les renomme
 *  pas. Fichier PUR : ni base, ni `next/*`, importé par le client.
 * =============================================================================
 */

import type { Permission } from "@/lib/permissions";

/** Ce qui manque, tel qu'un service le constate. */
export type Manque = {
  code: CodeManque;
  /** La phrase lue par l'utilisateur, l'API et le message de refus. */
  libelle: string;
  /** La fiche sur laquelle le manque se complète (candidat, mission…). */
  ficheId?: string;
  /** Précision propre au code : le niveau d'un entretien, par exemple. */
  niveau?: number;
};

/**
 * Les éditeurs « sur place ». Chacun appelle le SERVICE ORDINAIRE de ce
 * qu'il complète — mêmes validations, mêmes droits, même journal.
 */
export const EDITEURS_SUR_PLACE = [
  /** Un document joint à la fiche candidat, envoyé dès qu'il est choisi. */
  "DEPOT_DOCUMENT",
  /** Un champ de la fiche candidat (`completerCandidat`). */
  "CHAMP_CANDIDAT",
  /** Un entretien qui a eu lieu : qui l'a mené, quand, compte rendu, avis. */
  "ENTRETIEN",
  /** « Remettre en process », avec confirmation. */
  "REMETTRE_EN_PROCESS",
  /** Restaurer un positionnement archivé plutôt que d'en créer un second. */
  "RESTAURER_POSITIONNEMENT",
  /**
   * Un champ de l'action ELLE-MÊME (TJM du R+, montant de la Propal) : il se
   * saisit dans la fenêtre et part avec l'action, rien n'est écrit avant.
   */
  "CHAMP_ACTION",
] as const;
export type EditeurSurPlace = (typeof EDITEURS_SUR_PLACE)[number];

/** Ce sur quoi un manque se lève : c'est là que le droit se vérifie. */
export type ObjetDuManque = "CANDIDAT" | "POSITIONNEMENT" | "MISSION" | "COMPTE" | "CONTACT" | "ACTION";

export type DefinitionManque =
  | {
      nature: "MANQUE";
      objet: ObjetDuManque;
      resolution: "SUR_PLACE";
      editeur: EditeurSurPlace;
      /** Le champ à afficher ou à mettre en évidence. */
      champ?: string;
      /** Pour un dépôt : le type de pièce. */
      typeDocument?: string;
    }
  | {
      nature: "MANQUE";
      objet: Exclude<ObjetDuManque, "ACTION">;
      resolution: "ALLER_A";
      /** La route, telle que `ROUTES` du plan du site la déclare. */
      route: string;
      /** L'ancre de la zone à ouvrir sur l'écran cible. */
      ancre: string;
      /** Le champ à mettre en évidence là-bas. */
      champ?: string;
      libelleBouton: string;
    }
  | {
      /**
       * OUVRIR : la réponse est AILLEURS et l'action d'origine n'a pas à
       * reprendre — une fiche qui existe déjà (doublon), un réglage
       * d'administration. Un simple lien, sans adresse de retour.
       */
      nature: "MANQUE";
      objet: Exclude<ObjetDuManque, "ACTION"> | "AUCUN";
      resolution: "OUVRIR";
      route: string;
      ancre?: string;
      libelleBouton: string;
      /** Pour un écran d'administration : la permission qui l'ouvre. */
      permission?: Permission;
      /** À qui s'adresser sans cette permission. */
      sinon?: string;
    }
  | {
      nature: "REFUS";
      /** Pourquoi aucune saisie ne le lève : la règle qui s'applique. */
      pourquoi: string;
    };

const champCandidat = (champ: string): DefinitionManque => ({
  nature: "MANQUE",
  objet: "CANDIDAT",
  resolution: "SUR_PLACE",
  editeur: "CHAMP_CANDIDAT",
  champ,
});

const depot = (typeDocument: string): DefinitionManque => ({
  nature: "MANQUE",
  objet: "CANDIDAT",
  resolution: "SUR_PLACE",
  editeur: "DEPOT_DOCUMENT",
  typeDocument,
});

const champAction = (champ: string): DefinitionManque => ({
  nature: "MANQUE",
  objet: "ACTION",
  resolution: "SUR_PLACE",
  editeur: "CHAMP_ACTION",
  champ,
});

const refus = (pourquoi: string): DefinitionManque => ({ nature: "REFUS", pourquoi });

export const CATALOGUE_MANQUES = {
  // --- Recrutement : entrée en EC1 -------------------------------------------
  CANDIDAT_CV: depot("CV"),
  CANDIDAT_DISPONIBILITE: champCandidat("disponibleLe"),
  CANDIDAT_AUTORISATION_TRAVAIL: champCandidat("autorisationTravail"),
  CANDIDAT_TITRE_SEJOUR_FIN: champCandidat("titreSejourJusquau"),
  CANDIDAT_STATUT_RECHERCHE: champCandidat("typeContrat"),
  CANDIDAT_PRETENTION_SALAIRE: champCandidat("pretentionSalaire"),
  CANDIDAT_PRETENTION_TJM: champCandidat("pretentionTjm"),
  /** Contrat qui se paie de l'une ou l'autre façon : l'une des deux suffit. */
  CANDIDAT_PRETENTION: champCandidat("pretention"),
  CANDIDAT_LEVIERS: champCandidat("leviers"),
  CANDIDAT_LOCALISATION: champCandidat("localisation"),

  // --- Recrutement : entretiens, Propal, RH+ ---------------------------------
  CANDIDAT_ENTRETIEN: {
    nature: "MANQUE",
    objet: "CANDIDAT",
    resolution: "SUR_PLACE",
    editeur: "ENTRETIEN",
  },
  CANDIDAT_PROPOSITION_CONTRAT: champAction("propositionContrat"),
  CANDIDAT_PROPOSITION_MONTANT: champAction("propositionMontant"),
  CANDIDAT_CONTRAT_SIGNE: depot("CONTRAT"),
  CANDIDAT_COPIE_TITRE_SEJOUR: depot("TITRE_SEJOUR"),

  // --- Recrutement : l'état du candidat --------------------------------------
  CANDIDAT_PAS_EN_PROCESS: {
    nature: "MANQUE",
    objet: "CANDIDAT",
    resolution: "SUR_PLACE",
    editeur: "REMETTRE_EN_PROCESS",
  },
  CANDIDAT_AVIS_NO_GO: refus(
    "Un « no go » arrête le processus à l'étape où il a été rendu. On ne le lève pas : on refait l'entretien, ou on s'arrête là.",
  ),
  CANDIDAT_OPPOSE_DEMARCHAGE: refus(
    "Une opposition au démarchage ne se contourne pas (règle 4) : seul le candidat peut la retirer.",
  ),
  CANDIDAT_ANONYMISE: refus("Une fiche anonymisée est figée : pour suivre à nouveau la personne, on crée une nouvelle fiche."),
  CANDIDAT_ETAPE_INCONNUE: refus("Cette étape ne fait pas partie du processus en usage."),

  // --- Positionnements : Shooté, RT, R+ --------------------------------------
  POSITIONNEMENT_ARCHIVE: {
    nature: "MANQUE",
    objet: "POSITIONNEMENT",
    resolution: "SUR_PLACE",
    editeur: "RESTAURER_POSITIONNEMENT",
  },
  POSITIONNEMENT_TJM_VENDU: champAction("tjmVendu"),
  POSITIONNEMENT_DEMARRAGE_PREVU: champAction("demarragePrevuLe"),
  POSITIONNEMENT_MISSION_A_ANNULER: {
    nature: "MANQUE",
    objet: "MISSION",
    resolution: "ALLER_A",
    route: "/missions/[id]",
    ancre: "annuler-mission",
    champ: "motifAnnulation",
    libelleBouton: "Annuler la mission",
  },
  POSITIONNEMENT_MISSION_DEMARREE: refus(
    "Le consultant a démarré (D+) : la mission se termine, avec son motif — le R+ qui l'a fait naître reste vrai.",
  ),
  // --- Démarrage (D+) ---------------------------------------------------------
  // Les pièces, la Propal et l'accord se règlent DANS le panneau du D+, qui
  // les écrit en un geste avec le démarrage (règle 37, tout ou rien) : ce
  // sont des champs de l'action. Seuls les entretiens se mènent ailleurs.
  DEMARRAGE_ORDRE_DE_MISSION: champAction("ordreDeMission"),
  DEMARRAGE_CONTRAT: champAction("contrat"),
  // Corrections terrain V1, point 10 : le SIRET du client, au premier D+.
  DEMARRAGE_SIRET: champAction("siretCompte"),
  DEMARRAGE_TITRE_SEJOUR: champAction("titreSejour"),
  DEMARRAGE_CONFIRMATION: champAction("confirmerMalgreConflit"),
  DEMARRAGE_ACCORD: champAction("accord"),
  DEMARRAGE_ENTRETIENS: {
    nature: "MANQUE",
    objet: "CANDIDAT",
    resolution: "ALLER_A",
    route: "/candidats/[id]",
    ancre: "processus",
    champ: "processus",
    libelleBouton: "Mener ses entretiens sur sa fiche",
  },
  // --- Rendez-vous réalisé (RDV) ---------------------------------------------
  ACTIVITE_COMPTE_RENDU: champAction("compteRendu"),
  ACTIVITE_PROCHAINE_ACTION: champAction("prochaineActionTitre"),
  ACTIVITE_ECHEANCE_ACTION: champAction("prochaineActionEcheanceLe"),

  // --- Doublons : la fiche existe déjà, on l'ouvre ---------------------------
  COMPTE_EXISTANT: {
    nature: "MANQUE",
    objet: "COMPTE",
    resolution: "OUVRIR",
    route: "/comptes/[id]",
    libelleBouton: "Ouvrir la fiche existante",
  },
  CONTACT_EXISTANT: {
    nature: "MANQUE",
    objet: "CONTACT",
    resolution: "OUVRIR",
    route: "/contacts/[id]",
    libelleBouton: "Ouvrir la fiche existante",
  },

  // --- Information RGPD d'un candidat ----------------------------------------
  CANDIDAT_EMAIL: champCandidat("email"),
  RGPD_CONTACT_NON_RENSEIGNE: {
    nature: "MANQUE",
    objet: "AUCUN",
    resolution: "OUVRIR",
    route: "/administration/rgpd",
    ancre: "modele-information",
    libelleBouton: "Renseigner le contact RGPD",
    permission: "GERER_RGPD",
    sinon: "qui gère le RGPD (le COSMIC FOUNDER)",
  },
  CANDIDAT_ARCHIVE: refus("Une fiche archivée est en lecture seule : on la restaure d'abord, depuis la fiche (règle 8)."),

  BESOIN_INACTIF: refus("Un besoin pourvu, perdu ou abandonné ne reçoit plus de candidat."),
} as const satisfies Record<string, DefinitionManque>;

export type CodeManque = keyof typeof CATALOGUE_MANQUES;

export function definitionDuManque(code: CodeManque): DefinitionManque {
  return CATALOGUE_MANQUES[code];
}

export function estUnRefus(code: CodeManque): boolean {
  return definitionDuManque(code).nature === "REFUS";
}

/** Un champ qui part avec l'action elle-même, et se saisit dans sa fenêtre. */
export function estUnChampDeLAction(code: CodeManque): boolean {
  const definition = definitionDuManque(code);
  return definition.nature === "MANQUE" && definition.resolution === "SUR_PLACE" && definition.editeur === "CHAMP_ACTION";
}

/** Un manque tel que le service le constate : code, phrase, fiche. */
export function manque(code: CodeManque, libelle: string, precision: Omit<Manque, "code" | "libelle"> = {}): Manque {
  return { code, libelle, ...precision };
}

// -----------------------------------------------------------------------------
//  Le manque tel que l'écran le reçoit, résolu pour qui regarde
// -----------------------------------------------------------------------------

export type ResolutionManque =
  | {
      mode: "SUR_PLACE";
      editeur: EditeurSurPlace;
      champ?: string;
      typeDocument?: string;
    }
  | {
      mode: "ALLER_A";
      /** L'adresse de l'écran cible, SANS l'adresse de retour (posée par l'écran). */
      adresse: string;
      libelleBouton: string;
    }
  | {
      mode: "OUVRIR";
      adresse: string;
      libelleBouton: string;
    }
  | {
      mode: "DEMANDER";
      /** Qui peut le lever, en clair. */
      aQui: string;
    };

export type ManqueAffiche = Manque & {
  nature: "MANQUE" | "REFUS";
  /**
   * `null` pour un refus — et pour tout manque tant que la fonction est
   * éteinte (interrupteur `DEBLOQUER_EN_UN_CLIC`) : l'écran montre alors la
   * simple liste, comme avant.
   */
  resolution: ResolutionManque | null;
};

/** Le message de refus, écrit UNE fois : « Pour X, il manque : a ; b. » */
export function messageManques(prefixe: string, manques: readonly Pick<Manque, "libelle">[]): string {
  return `${prefixe}, il manque : ${manques.map((entree) => entree.libelle).join(" ; ")}.`;
}

/** Les manques qui restent à lever : tout sauf les refus. */
export function manquesALever<T extends { code: CodeManque }>(manques: readonly T[]): T[] {
  return manques.filter((entree) => !estUnRefus(entree.code));
}

/**
 * Des champs de l'action ELLE-MÊME, résolus sans base ni droit : ils se
 * saisissent dans la fenêtre de l'action, qui vérifie tout en repartant.
 * Écrit pour les services dont le refus est synchrone (rendez-vous réalisé).
 */
export function manquesDeLAction(manques: readonly Manque[]): ManqueAffiche[] {
  return manques.map((entree) => {
    const definition = definitionDuManque(entree.code);
    if (definition.nature !== "MANQUE" || definition.resolution !== "SUR_PLACE" || definition.editeur !== "CHAMP_ACTION") {
      throw new Error(`${entree.code} n'est pas un champ de l'action : il se résout par resoudreManques.`);
    }
    return {
      ...entree,
      nature: "MANQUE",
      resolution: { mode: "SUR_PLACE", editeur: "CHAMP_ACTION", ...(definition.champ ? { champ: definition.champ } : {}) },
    };
  });
}
