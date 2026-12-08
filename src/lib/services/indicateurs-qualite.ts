/**
 * =============================================================================
 *  Service — les indicateurs qualité (lot « Qualité ISO 9001 », Q4)
 * =============================================================================
 *  Exigences 6.2 (objectifs qualité) et 9.1.3 (analyse). UN CHIFFRE, UN
 *  ENDROIT (règle 21) : l'onglet « Qualité », les objectifs (`lireRealise`) et
 *  le dossier ISO 9001 lisent tous `mesurerQualite`. Les définitions sont
 *  écrites dans `docs/VISION.md`, § 4 bis — c'est elle qui tranche.
 *
 *  À QUI SE RATTACHE UN CHIFFRE : au porteur de la mission (satisfaction,
 *  renouvellement), du besoin (délai jusqu'au premier CV), au PILOTE d'une
 *  réclamation et au RESPONSABLE d'une action. Le périmètre de qui regarde
 *  borne la liste des personnes (`partages: false` — un accès partagé ouvre
 *  les fiches, jamais les chiffres, règle 32).
 * =============================================================================
 */

import { voitLesIndicateursQualite } from "@/lib/services/droits";
import { voitLesConseils } from "@/lib/conseils-direction";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { joursEntre } from "@/lib/missions";
import { bornesPeriode, cleJour, clePeriode } from "@/lib/periodes";
import { INDICATEURS_OBJECTIF, estIndicateurQualite } from "@/lib/referentiels";
import { lireObjectifsSurPeriode } from "@/lib/services/objectifs";
import { enNombre } from "@/lib/rythmes-objectifs";
import { FINS_HORS_RENOUVELLEMENT, mediane, tauxCentiemes } from "@/lib/qualite";
import { prochainPoint } from "@/lib/suivi";
import { echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireParametresQualite } from "@/lib/services/suivi-mission";
import { z } from "zod";

export type MesuresQualite = {
  /** Moyenne des notes en centièmes (4,25 → 425), ou `null` sans réponse. */
  satisfactionCentiemes: number | null;
  reponses: number;
  /** En centièmes de pour cent (85 % → 8 500), ou `null` sans mission arrivée à échéance. */
  renouvellementCentiemes: number | null;
  missionsAEcheance: number;
  /** Médiane en jours, ou `null` sans besoin servi. */
  delaiPremierCvJours: number | null;
  besoinsServis: number;
  besoinsEnAttente: number;
  /**
   * Besoins SAISIS APRÈS leur premier CV (reprise d'historique, saisie
   * tardive) : leur délai serait négatif et ne mesure rien. Ils sont écartés
   * et NOMMÉS, jamais ramenés à zéro — ce serait inventer un délai parfait.
   */
  besoinsNonMesurables: number;
  reclamationsOuvertes: number;
  actionsEnRetard: number;
  /** À la date du jour, pas de la période : un retard se constate maintenant. */
  pointsSuiviEnRetard: number;
};

/**
 * LA mesure. `porteurs` : les personnes dont on compte les chiffres ; `null`
 * pour tout le groupe (périmètre total). Fonction SANS contexte : elle ne
 * vérifie aucun droit — ses appelants (`lireTableauQualite`, `lireRealise`,
 * le dossier ISO) ont déjà borné `porteurs` par le périmètre. Elle reste donc
 * HORS du catalogue d'API.
 */
export async function mesurerQualite(p: {
  porteurs: readonly string[] | null;
  debut: Date;
  fin: Date;
  maintenant?: Date;
}): Promise<MesuresQualite> {
  const maintenant = p.maintenant ?? new Date();
  const dans = (champ: string) => (p.porteurs === null ? {} : { [champ]: { in: [...p.porteurs] } });
  const reference = p.fin < maintenant ? p.fin : maintenant;

  const [enquetes, missions, besoins, reclamations, actions, enCours, reglages] = await Promise.all([
    db.enqueteSatisfaction.findMany({
      where: { ...ACTIF, reponduLe: { gte: p.debut, lte: p.fin }, mission: { is: { ...ACTIF, ...dans("proprietaireId") } } },
      select: { note: true },
    }),
    db.mission.findMany({
      where: { ...ACTIF, statut: { in: ["EN_COURS", "TERMINEE"] }, finPrevueLe: { gte: p.debut, lte: p.fin }, ...dans("proprietaireId") },
      select: { motifFin: true, renouvellements: { where: { ...ACTIF, signeLe: { not: null } }, select: { id: true } } },
    }),
    db.besoin.findMany({
      where: { ...ACTIF, creeLe: { gte: p.debut, lte: p.fin }, ...dans("proprietaireId") },
      select: { creeLe: true, positionnements: { where: ACTIF, orderBy: { creeLe: "asc" }, take: 1, select: { creeLe: true } } },
    }),
    db.reclamation.count({
      where: {
        ...ACTIF,
        constateeLe: { lte: p.fin },
        ...dans("piloteId"),
        // Ouverte à la fin de la période : pas encore close, ou close APRÈS.
        OR: [{ statut: { in: ["OUVERTE", "ANALYSEE"] } }, { clotureLe: { gt: p.fin } }],
      },
    }),
    db.actionQualite.count({
      where: {
        ...ACTIF,
        echeanceLe: { lt: reference },
        ...dans("responsableId"),
        reclamation: { is: ACTIF },
        OR: [{ realiseeLe: null }, { realiseeLe: { gt: reference } }],
      },
    }),
    db.mission.findMany({
      where: { ...ACTIF, statut: "EN_COURS", ...dans("proprietaireId") },
      select: { statut: true, demarrageReelLe: true, finReelleLe: true, pointsSuivi: { where: ACTIF, select: { avecQui: true, faitLe: true } } },
    }),
    lireParametresQualite(),
  ]);

  // Le renouvellement : le motif de fin se filtre EN MÉMOIRE — un `NOT` SQL sur
  // une colonne vide ferait disparaître les missions sans motif (piège connu).
  const comptees = missions.filter((mission) => !FINS_HORS_RENOUVELLEMENT.includes(mission.motifFin ?? ""));
  const renouvelees = comptees.filter((mission) => mission.renouvellements.length > 0).length;

  const servis = besoins.filter((besoin) => besoin.positionnements.length > 0);
  const ecarts = servis.map((besoin) => joursEntre(besoin.creeLe, besoin.positionnements[0].creeLe));
  const delais = ecarts.filter((jours) => jours >= 0);

  const dernier = (points: { avecQui: string; faitLe: Date }[], avecQui: string) =>
    points.filter((point) => point.avecQui === avecQui).reduce<Date | null>((a, point) => (!a || point.faitLe > a ? point.faitLe : a), null);
  const pointsEnRetard = enCours.reduce(
    (total, mission) =>
      total +
      (["CONSULTANT", "CLIENT"] as const).filter(
        (avecQui) => prochainPoint(mission, dernier(mission.pointsSuivi, avecQui), avecQui, reglages, maintenant)?.enRetard,
      ).length,
    0,
  );

  return {
    satisfactionCentiemes: enquetes.length === 0 ? null : Math.round((enquetes.reduce((s, e) => s + e.note, 0) / enquetes.length) * 100),
    reponses: enquetes.length,
    renouvellementCentiemes: tauxCentiemes(renouvelees, comptees.length),
    missionsAEcheance: comptees.length,
    delaiPremierCvJours: mediane(delais),
    besoinsServis: delais.length,
    besoinsEnAttente: besoins.length - servis.length,
    besoinsNonMesurables: ecarts.length - delais.length,
    reclamationsOuvertes: reclamations,
    actionsEnRetard: actions,
    pointsSuiviEnRetard: pointsEnRetard,
  };
}

/** La valeur d'un indicateur d'objectif qualité, dans l'unité de l'objectif. */
export function valeurPourObjectif(mesures: MesuresQualite, indicateur: string): number | null {
  switch (indicateur) {
    case "QUALITE_SATISFACTION":
      return mesures.satisfactionCentiemes;
    case "QUALITE_RENOUVELLEMENT":
      return mesures.renouvellementCentiemes === null ? null : Math.round(mesures.renouvellementCentiemes);
    case "QUALITE_DELAI_CV":
      return mesures.delaiPremierCvJours;
    case "QUALITE_RECLAMATIONS_OUVERTES":
      return mesures.reclamationsOuvertes;
    case "QUALITE_ACTIONS_EN_RETARD":
      return mesures.actionsEnRetard;
    default:
      return null;
  }
}

const schemaPeriode = z.object({
  echelle: z.enum(["TRIMESTRE", "ANNEE"]).default("TRIMESTRE"),
  periode: z.string().trim().max(20).optional(),
});

/**
 * L'onglet « Qualité » : les mesures du périmètre de qui regarde, sur un
 * trimestre ou une année.
 */
export async function lireTableauQualite(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<
  ResultatService<{
    echelle: "TRIMESTRE" | "ANNEE";
    periode: string;
    debut: Date;
    fin: Date;
    mesures: MesuresQualite;
    /**
     * Les objectifs qualité de qui regarde, sur la période — ils portent sur
     * son périmètre. Les confronter aux mesures (« tenu », « non tenu ») est un
     * CONSEIL DE DIRECTION (lot 11c, C5, décision D2) : `null` pour qui ne lit
     * pas les conseils, qui garde les mesures et les actions concrètes.
     */
    objectifs: Record<string, number> | null;
  }>
> {
  // Lot D : une LECTURE, ouverte aussi aux Founders (`voitLesIndicateursQualite`).
  if (!voitLesIndicateursQualite(contexte)) return echecIntrouvable("Cette page n'existe pas.");
  const analyse = schemaPeriode.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { echelle } = analyse.data;
  const periode = analyse.data.periode && /^\d{4}-\d{2}-\d{2}$/.test(analyse.data.periode) ? analyse.data.periode : clePeriode(maintenant, echelle);
  const { debut, fin } = bornesPeriode(periode, echelle);
  const perimetre = await perimetreDe(contexte, { partages: false });
  const porteurs = perimetre.total ? null : [...perimetre.utilisateurIds];
  const [mesures, objectifs] = await Promise.all([
    mesurerQualite({ porteurs, debut, fin, maintenant }),
    contexte.utilisateurId && voitLesConseils(contexte)
      ? lireObjectifsSurPeriode({
          utilisateurIds: [contexte.utilisateurId],
          debut: periode,
          fin: cleJour(fin),
          indicateurs: INDICATEURS_OBJECTIF.filter((i) => estIndicateurQualite(i.valeur)).map((i) => i.valeur),
        })
      : Promise.resolve([]),
  ]);
  return reussite({
    echelle,
    periode,
    debut,
    fin,
    mesures,
    objectifs: voitLesConseils(contexte)
      ? Object.fromEntries(objectifs.map((objectif) => [objectif.indicateur, Math.round(enNombre(objectif.cible))]))
      : null,
  });
}
