/**
 * =============================================================================
 *  Démarrage d'un consultant — les règles pures (lot 11b)
 * =============================================================================
 *  Deux questions, tranchées ici sans base, donc testées sans base :
 *
 *    1. LE CANDIDAT EST-IL ENGAGÉ AILLEURS ? (`conflitsDeDemarrage`)
 *       Un RT actif sur un AUTRE besoin, ou une AUTRE mission à démarrer ou
 *       en cours. Un simple CV envoyé n'engage personne : ce n'est pas un
 *       conflit. Un ancien R+ non plus en lui-même — un R+ dont la mission a
 *       été annulée reste en R+ (règle 18) et bloquerait à tort ; un R+
 *       vivant se voit de toute façon par sa mission.
 *
 *    2. QUI PEUT ACCORDER, ET QUI EST PRÉVENU ? (`ligneDAccord`)
 *       Le BM qui suit le candidat, ou toute personne au-dessus de lui ; s'il
 *       est désactivé, le suivant actif. Sans porteur ni personne d'actif
 *       au-dessus : la direction (les actifs sans responsable). La demande
 *       s'affiche d'abord chez l'attendu seul, puis aussi chez SON n+1 actif
 *       après deux jours ouvrés sans décision — calculé à l'affichage
 *       (règle 20) : rien ne se réveille, rien n'est stocké.
 *
 *  La pyramide est celle du point hebdo (`ascendantsDe`, `point-hebdo.ts`) :
 *  qui voit et qui valide se lit dans la LIGNE HIÉRARCHIQUE, jamais dans la
 *  portée — une portée « groupe » ferait accorder par n'importe quel Founder.
 * =============================================================================
 */

import { addBusinessDays } from "date-fns";
import { ascendantsDe, type MaillonPyramide } from "@/lib/point-hebdo";

/** Sans décision au bout de ce délai, le n+1 de l'attendu voit aussi la demande. */
export const JOURS_OUVRES_AVANT_ESCALADE = 2;

/** Statuts d'un besoin sur lequel un RT n'engage plus personne. */
const BESOINS_CLOS = new Set(["PERDU", "ANNULE", "D_PLUS"]);

/** Statuts d'une mission qui occupe le consultant. */
const MISSIONS_QUI_ENGAGENT = new Set(["A_DEMARRER", "EN_COURS"]);

export type PositionnementAilleurs = {
  besoinId: string;
  etape: string;
  archive: boolean;
  besoinStatut: string;
  besoinArchive: boolean;
  /** « RT chez Acme · B-12, suivi par Julie Martin » : déjà rédigé par le service. */
  description: string;
};

export type MissionAilleurs = {
  id: string;
  statut: string;
  archive: boolean;
  description: string;
};

/**
 * Ce qui engage le candidat AILLEURS que sur la mission qui démarre, en
 * clair. Liste vide : aucun accord n'est demandé.
 */
export function conflitsDeDemarrage(
  mission: { id: string; besoinId: string },
  positionnements: readonly PositionnementAilleurs[],
  missions: readonly MissionAilleurs[],
): string[] {
  const rt = positionnements.filter(
    (p) =>
      p.etape === "RT" &&
      !p.archive &&
      p.besoinId !== mission.besoinId &&
      !p.besoinArchive &&
      !BESOINS_CLOS.has(p.besoinStatut),
  );
  const autres = missions.filter((m) => m.id !== mission.id && !m.archive && MISSIONS_QUI_ENGAGENT.has(m.statut));
  return [...rt.map((p) => p.description), ...autres.map((m) => m.description)];
}

export type LigneDAccord = {
  /** Qui doit décider : le porteur s'il est actif, sinon le suivant actif. `null` : la direction. */
  attendu: string | null;
  /** Toutes les personnes qui peuvent décider. */
  decideurs: string[];
};

/** Qui peut accorder un démarrage pour un candidat suivi par `porteurId`. */
export function ligneDAccord(
  porteurId: string | null,
  parId: ReadonlyMap<string, MaillonPyramide>,
): LigneDAccord {
  const ligne = porteurId && parId.has(porteurId) ? [porteurId, ...ascendantsDe(porteurId, parId)] : [];
  const actifs = ligne.filter((id) => parId.get(id)?.actif);
  if (actifs.length > 0) return { attendu: actifs[0], decideurs: actifs };

  // Personne d'actif dans la ligne : la direction, qui réattribue déjà les
  // fiches sans porteur (règle 17).
  const direction = [...parId.values()].filter((p) => p.actif && !p.responsableId).map((p) => p.id);
  return { attendu: null, decideurs: direction };
}

export function peutDeciderDeLAccord(acteurId: string | null, ligne: LigneDAccord): boolean {
  return acteurId !== null && ligne.decideurs.includes(acteurId);
}

/**
 * La demande s'affiche-t-elle dans « Ma journée » de `moi` ? D'abord chez
 * l'attendu seul ; au bout de deux jours ouvrés sans décision, aussi chez son
 * n+1 actif. Sans attendu (la direction), chez toute la direction d'emblée.
 * Les autres personnes de la ligne peuvent décider, mais depuis la fiche du
 * candidat : leur journée n'a pas à se remplir des affaires de tous.
 */
export function demandeVisibleDans(
  moi: string,
  ligne: LigneDAccord,
  parId: ReadonlyMap<string, MaillonPyramide>,
  demandeeLe: Date,
  maintenant: Date,
): boolean {
  if (ligne.attendu === null) return ligne.decideurs.includes(moi);
  if (moi === ligne.attendu) return true;
  if (maintenant < addBusinessDays(demandeeLe, JOURS_OUVRES_AVANT_ESCALADE)) return false;
  const n1 = ascendantsDe(ligne.attendu, parId).find((id) => parId.get(id)?.actif) ?? null;
  return n1 === moi;
}
