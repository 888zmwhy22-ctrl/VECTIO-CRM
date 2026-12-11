/**
 * =============================================================================
 *  Ce que chacun a le droit de VOIR
 * =============================================================================
 *  DEUX QUESTIONS, DEUX FONCTIONS, ET PAS UNE DE PLUS. Le lot 8 répond ici, et
 *  seulement ici, à deux questions que cinq services se posaient chacun dans
 *  son coin :
 *
 *    1. « cette personne est-elle visible ? » — le vivier des disponibles est
 *       commun ; quelqu'un EN MISSION ne se voit que dans le périmètre de sa
 *       mission ;
 *    2. « cette donnée financière est-elle visible ? » — salaire, TJM d'achat,
 *       prétention : la permission ne suffit pas, il faut AUSSI que la fiche
 *       soit dans le périmètre de qui regarde.
 *
 *  POURQUOI UN SEUL ENDROIT. La règle recopiée dans `candidats.ts`,
 *  `consultants.ts`, `pilotage.ts`, `explorateur.ts` et `journal.ts` finirait
 *  par diverger, et un écart de visibilité ne se voit pas : personne ne
 *  s'étonne de ne PAS voir un montant. On ne découvrirait le trou qu'en
 *  découvrant que quelqu'un a vu ce qu'il ne devait pas.
 *
 *  LE JOURNAL EST LE PIÈGE LE PLUS DISCRET. Masquer un salaire sur la fiche ne
 *  sert à rien si l'historique affiche « Rémunération : 48 → 52 » : c'est la
 *  même donnée, racontée autrement. `lireJournal` passe donc par ces mêmes
 *  fonctions, et les exports comme l'API aussi — tout ce qui sort du CRM sort
 *  par un service, et aucun service ne décide seul.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { compteVisible, ficheDansSonPerimetrePropre, ficheVisible, type Perimetre } from "@/lib/perimetre";
import { echecDroit, type Contexte, type EchecService } from "@/lib/services/contexte";
import {
  aLaPermission,
  aPorteeGroupe,
  estDansSonPerimetre,
  estSienne,
  exigerLecture,
  peutVoirCouts,
  type FicheProtegee,
} from "@/lib/services/droits";
import type { Prisma } from "@/generated/prisma/client";
import { perimetreDe } from "@/lib/services/perimetre";

/**
 * Le verdict sur les données financières, préparé une fois pour une requête.
 *
 * ON LE FABRIQUE, PUIS ON L'INTERROGE : le périmètre coûte une requête, et une
 * liste de deux cents consultants ne doit pas en déclencher deux cents.
 */
/**
 * Une fiche dont on juge les montants. Pour une PERSONNE (son salaire), les
 * porteurs de ses missions en cours ou à démarrer comptent aussi
 * (corrections terrain V1, point 5) : celui qui porte sa mission, et toute sa
 * ligne, voient ce qu'elle coûte — en plus de qui la suit, et de sa ligne.
 */
export type FicheFinanciere = FicheProtegee & { porteursDeMissions?: readonly (string | null)[] };

export type VisibiliteFinanciere = {
  /** Vrai si la permission est accordée, périmètre non compris. */
  readonly permise: boolean;
  /** Vrai si CETTE fiche-ci montre ses montants à qui regarde. */
  pour(fiche: FicheFinanciere | undefined): boolean;
  /** La valeur, ou `null` si elle doit rester masquée. */
  masquer<T>(valeur: T, fiche?: FicheFinanciere): T | null;
};

export function visibiliteFinanciere(
  contexte: Contexte,
  perimetre: Perimetre,
): VisibiliteFinanciere {
  // LOT 15 : DEUX CASES OUVRENT UN SALAIRE. « Voir toutes les rémunérations »
  // (FINANCE_VOIR_COUTS) suit la fiche ET ses missions, dans le périmètre ;
  // « Voir les rémunérations de mes missions » ne suit QUE les missions en
  // cours ou à démarrer — un consultant en intercontrat ne montre rien.
  const tout = peutVoirCouts(contexte);
  const missions = aLaPermission(contexte, "VOIR_REMUNERATIONS_MISSIONS");
  const permise = tout || missions;

  function pour(fiche: FicheFinanciere | undefined): boolean {
    if (!permise) return false;
    const voitLePorteur = (porteur: FicheProtegee) => estSienne(contexte, porteur) || estDansSonPerimetre(perimetre, porteur, null);
    const parSesMissions = (fiche?.porteursDeMissions ?? []).some(
      (porteur) => porteur !== null && voitLePorteur({ proprietaireId: porteur }),
    );
    if (!tout) return parSesMissions;
    // Périmètre total — portée groupe ET rattachement au Groupe : aucun
    // périmètre à calculer. Depuis le lot 9d, la portée seule ne suffit plus :
    // un Directeur Mistral ne lit pas les coûts de Consulting (règle 32).
    if (perimetre.total) return true;
    if (aPorteeGroupe(contexte) && contexte.societes.toutLeGroupe) return true;
    // Une fiche SANS PORTEUR ne montre rien à personne hors du groupe. Le cas
    // existe — un consultant dont l'ingénieur d'affaires est parti — et
    // l'ouvrir à tous serait exactement l'inverse de ce qu'on cherche.
    if (!fiche) return false;
    return voitLePorteur(fiche) || parSesMissions;
  }

  return {
    permise,
    pour,
    masquer<T>(valeur: T, fiche?: FicheFinanciere): T | null {
      return pour(fiche) ? valeur : null;
    },
  };
}

// -----------------------------------------------------------------------------
//  Lot 15 — la rémunération d'un candidat EN RECRUTEMENT
// -----------------------------------------------------------------------------

/** Un candidat est « en recrutement » tant qu'il est en process ou en veille. */
export const STATUTS_EN_RECRUTEMENT: readonly string[] = ["EN_PROCESS", "EN_VEILLE"];

/** Les champs que masque `remunerationRecrutementVisible` : prétention et Propal. */
export const CHAMPS_REMUNERATION_RECRUTEMENT = [
  "pretentionSalaire",
  "pretentionSalaireCentimes",
  "pretentionTjm",
  "propositionMontant",
  "propositionSalaireCentimes",
  "propositionTjm",
] as const;

/**
 * Prétention, salaire proposé et TJM d'un candidat : visibles avec « Voir les
 * rémunérations en recrutement » tant qu'il est EN RECRUTEMENT, dans tout le
 * groupe (le vivier, lui, garde sa propre règle) ; et toujours pour qui voit
 * son salaire (`visibiliteFinanciere`) — les Founders voient tout.
 *
 * VOIR N'EST PAS SAISIR : sans cette case, on renseigne encore une prétention
 * vide (l'EC1 l'exige) ; on ne lit pas, et on n'efface pas, celle qui existe.
 */
export function remunerationRecrutementVisible(
  contexte: Contexte,
  visibilite: VisibiliteFinanciere,
  candidat: { statut: string },
  fiche: FicheFinanciere | undefined,
): boolean {
  if (aLaPermission(contexte, "VOIR_REMUNERATIONS_RECRUTEMENT") && STATUTS_EN_RECRUTEMENT.includes(candidat.statut)) {
    return true;
  }
  return peutVoirCouts(contexte) && visibilite.pour(fiche);
}

/** Le candidat, prétention et Propal remises à `null` si elles sont masquées. */
export function masquerRemunerationRecrutement<T extends Partial<Record<(typeof CHAMPS_REMUNERATION_RECRUTEMENT)[number], unknown>>>(
  candidat: T,
  visible: boolean,
): T & { remunerationRecrutementVisible: boolean } {
  if (visible) return { ...candidat, remunerationRecrutementVisible: true };
  const masque: Record<string, unknown> = { ...candidat, remunerationRecrutementVisible: false };
  for (const champ of CHAMPS_REMUNERATION_RECRUTEMENT) if (champ in masque) masque[champ] = null;
  return masque as T & { remunerationRecrutementVisible: boolean };
}

// -----------------------------------------------------------------------------
//  Lot 15 — les chiffres d'une mission (TJM vendu, coût, marge)
// -----------------------------------------------------------------------------

/**
 * Les chiffres d'une mission se lisent dans SON PÉRIMÈTRE PROPRE (un accès
 * partagé ne les ouvre jamais, règle 32), ET avec l'une des deux cases :
 * « Voir toutes les rémunérations » ou « Voir les rémunérations de mes
 * missions ». Sans elles, la mission s'ouvre — qui, chez qui, jusqu'à quand —
 * sans TJM vendu, coût ni marge.
 */
export function chiffresDeMissionVisibles(
  contexte: Contexte,
  perimetre: Perimetre,
  mission: { proprietaireId: string | null; entite: string; compteId?: string | null },
): boolean {
  if (!ficheDansSonPerimetrePropre(perimetre, mission)) return false;
  return peutVoirCouts(contexte) || aLaPermission(contexte, "VOIR_REMUNERATIONS_MISSIONS");
}

/**
 * LA FINANCE D'UNE MISSION — coût journalier, marge, HNO, totaux de CA et de
 * marge — EST AUX FOUNDERS (décision de Louis du 08/12/2026) : la même
 * permission que la page Direction (`VOIR_DIRECTION`), EN PLUS des chiffres
 * de la mission (`chiffresDeMissionVisibles`). Un Business Manager garde le
 * TJM vendu de ses missions, rien d'autre de financier. En « voir comme »,
 * le contexte est celui de la personne regardée : elle voit ce qu'elle
 * verrait.
 */
export function financeDeMissionVisible(
  contexte: Contexte,
  perimetre: Perimetre,
  mission: { proprietaireId: string | null; entite: string; compteId?: string | null },
): boolean {
  return voitLaFinanceDesMissions(contexte) && chiffresDeMissionVisibles(contexte, perimetre, mission);
}

/** La case seule, pour un total qui ne porte sur aucune mission en particulier. */
export function voitLaFinanceDesMissions(contexte: Contexte): boolean {
  return aLaPermission(contexte, "VOIR_DIRECTION");
}

/**
 * Les porteurs des missions EN COURS OU À DÉMARRER de chaque personne
 * (corrections terrain V1, point 5) : c'est la mission d'aujourd'hui qui
 * ouvre le salaire, pas une mission terminée chez un autre client.
 */
export async function porteursDesMissionsActives(candidatIds: readonly string[]): Promise<Map<string, string[]>> {
  const porteurs = new Map<string, string[]>();
  if (candidatIds.length === 0) return porteurs;
  const missions = await db.mission.findMany({
    where: { candidatId: { in: [...candidatIds] }, archiveLe: null, statut: { in: [...STATUTS_MISSION_ACTIFS] } },
    select: { candidatId: true, proprietaireId: true },
  });
  for (const mission of missions) {
    if (!mission.proprietaireId) continue;
    porteurs.set(mission.candidatId, [...(porteurs.get(mission.candidatId) ?? []), mission.proprietaireId]);
  }
  return porteurs;
}

/** Une personne, avec les porteurs de ses missions : la fiche que juge `pour`. */
export async function ficheFinanciereDe(personne: { id: string; proprietaireId: string | null }): Promise<FicheFinanciere> {
  return {
    proprietaireId: personne.proprietaireId,
    porteursDeMissions: (await porteursDesMissionsActives([personne.id])).get(personne.id) ?? [],
  };
}

/** Même chose, en calculant le périmètre : à appeler UNE fois par requête. */
export async function visibiliteFinanciereDe(
  contexte: Contexte,
): Promise<VisibiliteFinanciere> {
  return visibiliteFinanciere(contexte, await perimetreDe(contexte));
}

/**
 * Une personne du vivier est-elle visible ?
 *
 * LE VIVIER DES DISPONIBLES EST COMMUN, et c'est un choix de métier : savoir
 * qu'un développeur est libre n'est pas une information commerciale, c'est ce
 * qui évite de le proposer deux fois ou de le rater. Dès qu'il est EN MISSION,
 * en revanche, son dossier appartient à l'affaire — et l'affaire a un
 * périmètre.
 *
 * `missions` est la liste des porteurs de ses missions en cours, déjà lue par
 * l'appelant : cette fonction ne fait aucune requête, comme `droits.ts`.
 */
export function personneVisible(
  contexte: Contexte,
  perimetre: Perimetre,
  personne: { statut?: string | null; proprietaireId?: string | null },
  missionsEnCours: readonly MissionDuVivier[] = [],
): boolean {
  if (perimetre.total) return true;
  if (aPorteeGroupe(contexte) && contexte.societes.toutLeGroupe) return true;

  // Disponible : vivier commun. C'est le statut qui tranche, pas la présence
  // d'une mission passée — quelqu'un dont la mission s'est terminée est de
  // nouveau disponible, et doit redevenir visible de tous.
  if (missionsEnCours.length === 0) return true;

  // Son dossier est suivi par quelqu'un de la pyramide : il ne porte pas de
  // société, la pyramide seule compte (comme dans `filtreVivier`).
  const fiche: FicheProtegee = { proprietaireId: personne.proprietaireId ?? null };
  if (estSienne(contexte, fiche) || estDansSonPerimetre(perimetre, fiche, null)) return true;

  // En mission : visible de qui voit la MISSION — pyramide et société, ou un
  // accès partagé à son compte (règle 32).
  return missionsEnCours.some((mission) => ficheVisible(perimetre, mission));
}

/** Ce qu'il faut savoir d'une mission en cours pour situer un consultant. */
export type MissionDuVivier = { proprietaireId: string | null; entite: string; compteId: string };

/**
 * Les missions qui OCCUPENT une personne, réduites à ce que le verdict
 * ci-dessus lit. À inclure dans toute relecture d'une personne dont on doit
 * dire si elle est visible : la fiche, son formulaire, ses documents.
 */
export const MISSIONS_QUI_OCCUPENT = {
  where: { statut: { in: [...STATUTS_MISSION_ACTIFS] } },
  select: { proprietaireId: true, entite: true, compteId: true },
} satisfies Prisma.Candidat$missionsArgs;

/**
 * Le refus, écrit une fois : il dit que la personne existe et à qui
 * s'adresser, sans nommer le client ni l'affaire — ce serait déjà
 * l'information commerciale qu'on cloisonne.
 */
export function refusVivier(): EchecService {
  return echecDroit(
    "Cette personne est en mission hors de votre périmètre : seuls l'équipe qui la suit et sa hiérarchie ont accès à son dossier.",
    "PERIMETRE",
  );
}

/**
 * LE VERDICT D'UNE FICHE PERSONNE, sous forme de refus : la fiche candidat, la
 * fiche consultant, leur formulaire et leurs DOCUMENTS l'appellent. Écrit une
 * fois, il ne peut pas laisser passer par un fichier ce qu'il refuse à
 * l'écran — c'était le défaut B1 de l'audit du 16/11/2026.
 */
export function refusSurPersonne(
  contexte: Contexte,
  perimetre: Perimetre,
  personne: { statut?: string | null; proprietaireId?: string | null; missions: readonly MissionDuVivier[] },
): EchecService | null {
  return personneVisible(contexte, perimetre, personne, personne.missions) ? null : refusVivier();
}

/** Ce qu'il faut relire d'une mission pour décider si l'on voit ses pièces. */
export const MISSION_PARENTE = {
  select: { id: true, proprietaireId: true, entite: true, compteId: true },
} as const;

/**
 * LE VERDICT D'UN DOCUMENT : celui de sa fiche PARENTE, et d'elle seule.
 *
 *   - Une pièce de MISSION (ordre de mission, avenant, contrat déposé au D+)
 *     suit la mission : elle porte le client et souvent le prix, c'est-à-dire
 *     l'information commerciale cloisonnée. Voir la personne ne suffit pas —
 *     un consultant redevenu disponible est visible de tous, pas l'ordre de
 *     mission de son ancien client.
 *   - Une pièce de la PERSONNE (CV, titre de séjour…) suit la personne.
 *
 * Aucune requête ici : l'appelant a relu le document avec sa mission
 * (`MISSION_PARENTE`) et sa personne (`MISSIONS_QUI_OCCUPENT`).
 */
export function refusSurDocument(
  contexte: Contexte,
  perimetre: Perimetre,
  document: {
    missionId: string | null;
    mission: FicheProtegee | null;
    /** Lot 11b : le contrat client suit le COMPTE (lu dans toute sa société, règle 32). */
    compte?: { id: string; entite: string; proprietaireId: string | null } | null;
    candidat: { statut?: string | null; proprietaireId?: string | null; missions: readonly MissionDuVivier[] } | null;
  },
): EchecService | null {
  if (document.missionId) {
    return exigerLecture(contexte, "MISSION", document.mission ?? undefined, perimetre);
  }
  if (document.compte) {
    return compteVisible(perimetre, document.compte) ? null : echecDroit("Ce document est hors de votre périmètre.", "PERIMETRE");
  }
  if (document.candidat) return refusSurPersonne(contexte, perimetre, document.candidat);
  // Lot 11b : un document de COLLABORATEUR seul (annexe variable, matériel)
  // ne se juge pas ici — il se lit par la pyramide et les RH, ce qui demande
  // une lecture (`refusSurDocumentComplet`). Sans elle : refusé, jamais ouvert.
  return echecDroit("Ce document est hors de votre périmètre.", "PERIMETRE");
}

/** Ce qu'il faut relire d'un compte pour décider si l'on voit ses pièces (lot 11b). */
export const COMPTE_PARENT = { select: { id: true, entite: true, proprietaireId: true } } as const;

/**
 * LE VERDICT D'UNE RÉCLAMATION (lot « Qualité ISO 9001 ») : celui de la fiche
 * à laquelle elle est rattachée, comme un document. Une réclamation sur une
 * MISSION porte le client et ce qui s'y est passé : elle suit la mission. Sur
 * un COMPTE, elle suit le compte ; sur un CONSULTANT, la personne.
 *
 * SANS RATTACHEMENT (une non-conformité interne, un écart d'audit), elle n'a
 * pas de périmètre : la voient, en plus des personnes désignées, ceux qui
 * traitent les réclamations (`QUALITE_TRAITER`).
 *
 * Aucune requête ici : l'appelant a relu la réclamation avec `RELECTURE_RECLAMATION`.
 */
export function refusSurReclamation(
  contexte: Contexte,
  perimetre: Perimetre,
  reclamation: ReclamationAJuger,
): EchecService | null {
  // LES PERSONNES DÉSIGNÉES la voient toujours : qui l'a déclarée, qui la
  // pilote, qui porte une de ses actions. Confier une action à quelqu'un hors
  // du périmètre de la mission est une décision de qui traite ; la lui cacher
  // ensuite l'empêcherait seulement de dire qu'elle est faite.
  const moi = contexte.utilisateurId;
  if (moi && (reclamation.declareeParId === moi || reclamation.piloteId === moi)) return null;
  if (moi && reclamation.actions.some((action) => action.responsableId === moi)) return null;

  const ficheRattachee = voitLaFicheRattachee(contexte, perimetre, reclamation);
  if (ficheRattachee !== null) return ficheRattachee ? null : refusReclamation();
  if (contexte.habilitation.permissions.has("QUALITE_TRAITER")) return null;
  return refusReclamation();
}

/**
 * Voit-on la fiche à laquelle la réclamation est rattachée ? `null` s'il n'y
 * en a pas. UNE personne désignée (déclarant, pilote, responsable d'action)
 * voit la réclamation même hors périmètre, et agit dessus — mais PAS la fiche
 * liée : le registre et la fiche lui disent « hors de votre périmètre », sans
 * nom ni lien (décision de Louis du 19/11/2026).
 */
export function voitLaFicheRattachee(
  contexte: Contexte,
  perimetre: Perimetre,
  reclamation: Pick<ReclamationAJuger, "mission" | "compte" | "candidat">,
): boolean | null {
  if (reclamation.mission) return exigerLecture(contexte, "MISSION", reclamation.mission, perimetre) === null;
  if (reclamation.compte) return compteVisible(perimetre, reclamation.compte);
  if (reclamation.candidat) return refusSurPersonne(contexte, perimetre, reclamation.candidat) === null;
  return null;
}

function refusReclamation(): EchecService {
  return echecDroit("Cette réclamation porte sur une fiche hors de votre périmètre.", "PERIMETRE");
}

/** Ce qu'il faut relire d'une réclamation pour décider qui la voit. */
export const RELECTURE_RECLAMATION = {
  compte: { select: { id: true, entite: true, proprietaireId: true } },
  mission: { select: { id: true, proprietaireId: true, entite: true, compteId: true } },
  candidat: { select: { statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } },
  actions: { select: { responsableId: true } },
} as const;

export type ReclamationAJuger = {
  declareeParId: string | null;
  piloteId: string | null;
  compte: { id: string; entite: string; proprietaireId: string | null } | null;
  mission: { id: string; proprietaireId: string | null; entite: string; compteId: string } | null;
  candidat: { statut?: string | null; proprietaireId?: string | null; missions: readonly MissionDuVivier[] } | null;
  actions: readonly { responsableId: string | null }[];
};

/**
 * CE QU'ON VOIT D'UN POINT DE SUIVI (lot « Qualité ISO 9001 », Q2).
 *
 *   · « COMPLETE » : on voit la MISSION (ou le point est d'intercontrat et
 *     l'on voit la personne) — tout, client et compte rendu « mission » compris ;
 *   · « PERSONNE » : on voit le consultant mais pas la mission — la date, qui,
 *     le signal et le compte rendu « consultant », jamais le client ;
 *   · `null` : on ne voit pas le consultant.
 *
 * La fiche mission et l'historique « Suivi » du consultant passent par ici :
 * la règle « les informations client restent côté client » s'écrit une fois.
 */
export function vueDuPointDeSuivi(
  contexte: Contexte,
  perimetre: Perimetre,
  point: {
    mission: { proprietaireId: string | null; entite: string; compteId: string } | null;
    candidat: { statut?: string | null; proprietaireId?: string | null; missions: readonly MissionDuVivier[] };
  },
): "COMPLETE" | "PERSONNE" | null {
  if (point.mission && exigerLecture(contexte, "MISSION", point.mission, perimetre) === null) return "COMPLETE";
  if (refusSurPersonne(contexte, perimetre, point.candidat)) return null;
  return point.mission ? "PERSONNE" : "COMPLETE";
}
