/**
 * =============================================================================
 *  L'annonce d'un R+ (lot K, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Ce que l'écran reçoit quand un candidat obtient son R+ : montré à l'auteur
 *  ET diffusé à tous les écrans connectés de la société, comme l'ouverture de
 *  compte (règle 30). Le format est écrit ici une fois, pour le flux comme
 *  pour la réponse de l'action de l'auteur.
 *
 *  Pas de Next ici : le flux, l'action et les composants le relisent.
 * =============================================================================
 */

import type { AnnonceOuverture } from "@/lib/annonce-ouverture";

export type AnnonceRPlus = {
  /** `rplus:<positionnement>:<instant de l'étape>` — une annonce déjà montrée ne revient pas. */
  id: string;
  positionnementId: string;
  /** Qui a obtenu le R+ (nom complet), à défaut le porteur du besoin. */
  bm: string | null;
  /** Le candidat — SEULEMENT pour qui voit le besoin (règle 17) ; sinon « un candidat ». */
  candidat: string | null;
  /** Le client : un compte se lit dans toute sa société (règle 17). */
  client: string;
  /** Le TJM vendu — SEULEMENT pour qui voit les chiffres de la mission (règles 19 et 55). */
  tjm: number | null;
  /** Les R+ du mois de la société, celui-ci compris. */
  rPlusDuMois: number;
  /**
   * Décision de Louis du 08/12/2026 : le PREMIER R+ d'un client (aucune
   * mission avant la sienne, pas « déjà client avant le CRM ») se célèbre
   * comme une OUVERTURE DE COMPTE, à la place du R+ « salle de marché ».
   * `null` pour un R+ chez un client déjà ouvert.
   */
  ouverture: { compteId: string; demarreLe: string | null; comptesOuvertsAnnee: number } | null;
};

/** L'événement de fenêtre par lequel une annonce de R+ atteint son composant (flux ou auteur). */
export const EVENEMENT_ANNONCE_RPLUS = "vectio:annonce-rplus";

const texteOuVide = (valeur: unknown) => valeur === null || typeof valeur === "string";

/** Une annonce venue du flux se revérifie : une ligne illisible ne s'affiche pas. */
export function estUneAnnonceRPlus(valeur: unknown): valeur is AnnonceRPlus {
  if (typeof valeur !== "object" || valeur === null) return false;
  const candidate = valeur as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.positionnementId === "string" &&
    typeof candidate.client === "string" &&
    texteOuVide(candidate.bm) &&
    texteOuVide(candidate.candidat) &&
    (candidate.tjm === null || typeof candidate.tjm === "number") &&
    typeof candidate.rPlusDuMois === "number" &&
    estUneOuvertureAuRPlus(candidate.ouverture)
  );
}

function estUneOuvertureAuRPlus(valeur: unknown): boolean {
  if (valeur === null) return true;
  if (typeof valeur !== "object" || valeur === undefined) return false;
  const o = valeur as Record<string, unknown>;
  return typeof o.compteId === "string" && texteOuVide(o.demarreLe) && typeof o.comptesOuvertsAnnee === "number";
}

/**
 * Le R+ qui ouvre un compte, mis dans la forme de la carte « Nouveau client »
 * (`CarteOuverture`) : le compte, qui l'a obtenu, le candidat (s'il est
 * visible) et son démarrage prévu. `null` pour un R+ ordinaire.
 */
export function ouvertureDuRPlus(annonce: AnnonceRPlus): AnnonceOuverture | null {
  if (!annonce.ouverture) return null;
  return {
    id: annonce.id,
    compteId: annonce.ouverture.compteId,
    compteNom: annonce.client,
    parQui: annonce.bm,
    porteur: annonce.bm,
    consultant: annonce.candidat,
    demarreLe: annonce.ouverture.demarreLe,
    comptesOuvertsAnnee: annonce.ouverture.comptesOuvertsAnnee,
  };
}

/** Remet une annonce à l'écran de l'AUTEUR, sans attendre le flux. */
export function annoncerRPlusLocalement(annonce: AnnonceRPlus | null | undefined): void {
  if (!annonce) return;
  window.dispatchEvent(new CustomEvent(EVENEMENT_ANNONCE_RPLUS, { detail: annonce }));
}
