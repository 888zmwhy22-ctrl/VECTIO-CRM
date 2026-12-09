/**
 * =============================================================================
 *  Service — Tableau de bord du recrutement (lecture seule)
 * =============================================================================
 *  Tout ce que l'écran `/recrutement` montre, calculé en un seul endroit pour
 *  que l'API et l'assistant du lot 6 donnent les MÊMES chiffres.
 *
 *  PORTÉE (règle 11) : les candidats sont partagés par le groupe, comme les
 *  contacts ; leur entonnoir est donc celui du groupe. Les positionnements,
 *  eux, suivent l'entité de leur besoin : RT, R+ et besoins sans candidat
 *  changent avec la portée.
 *
 *  Les candidats ANONYMISÉS comptent dans l'entonnoir et les taux : c'est
 *  précisément pour cela que l'anonymisation garde l'étape et les avis.
 * =============================================================================
 */

import { addDays, endOfDay, subDays } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { ecFacultatif, parcoursExpress } from "@/lib/services/recrutement";
import { filtreEcheanceAvant } from "@/lib/conservation";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import {
  ETAPES_RECRUTEMENT,
  ETAPES_RECRUTEMENT_EN_USAGE,
  MOTIFS_NO_GO,
  STATUTS_BESOIN_ACTIFS,
} from "@/lib/referentiels";

/** Fenêtre des indicateurs « récents ». */
export const JOURS_RECENTS = 30;
/** Un candidat « disponible bientôt » l'est sous ce délai. */
export const JOURS_DISPONIBILITE = 30;
/** On prévient ce nombre de jours avant la fin d'un titre de séjour. */
export const PREAVIS_TITRE_SEJOUR_JOURS = 60;

export type MarcheEntonnoir = {
  etape: string;
  libelle: string;
  /** Candidats ayant atteint au moins cette étape. */
  atteinte: number;
  /** Part de l'étape précédente qui est arrivée jusqu'ici, en %. */
  tauxDePassage: number | null;
  /**
   * Candidats allés au-delà sans avoir mené cette étape (lot S4). Retirés de
   * la marche pour un EC facultatif ; COMPRIS dans celle de l'EC1, qui le dit
   * (« dont N sautés ») — sans quoi la Propal dépasserait 100 %.
   */
  sautes: number;
};

/**
 * Entonnoir cumulé : un candidat en EC2 est aussi passé par Sourcing et EC1.
 * À partir du nombre de candidats ARRÊTÉS à chaque étape, on calcule combien
 * l'ont atteinte, et le taux de passage d'une marche à la suivante.
 *
 * SAUF UN EC FACULTATIF SAUTÉ (corrections terrain V1, 26/11/2026) : un
 * candidat passé d'EC1 en Propal n'a pas « atteint » l'EC2. `sautes` donne,
 * par étape facultative, le nombre de candidats allés au-delà sans l'avoir
 * menée ; ils sont retirés de cette marche seulement. Et le taux d'une marche
 * se calcule sur la dernière marche OBLIGATOIRE qui la précède : rapportée à
 * un EC2 facultatif, la Propal pourrait dépasser 100 %.
 *
 * Fonction pure : elle se teste sans base.
 */
export function calculerEntonnoir(
  parEtape: Record<string, number>,
  etapes: readonly { valeur: string; libelle: string }[] = ETAPES_RECRUTEMENT_EN_USAGE,
  sautes: Record<string, number> = {},
): MarcheEntonnoir[] {
  // Un candidat resté à une étape retirée du paramétrage (EC3 quand on n'en
  // fait plus que deux) compte à la dernière étape en usage qui la précède.
  const ordre = ETAPES_RECRUTEMENT.map((etape) => etape.valeur);
  const enUsage = etapes.map((etape) => etape.valeur);
  const arretes = new Map<string, number>(enUsage.map((etape) => [etape, 0]));
  for (const [etape, nombre] of Object.entries(parEtape)) {
    const rang = ordre.indexOf(etape as (typeof ordre)[number]);
    const cible = [...enUsage].reverse().find((valeur) => ordre.indexOf(valeur as (typeof ordre)[number]) <= rang);
    if (cible) arretes.set(cible, (arretes.get(cible) ?? 0) + nombre);
  }

  let cumul = 0;
  const atteintes = [...enUsage]
    .reverse()
    .map((etape) => {
      cumul += arretes.get(etape) ?? 0;
      return Math.max(0, cumul - (ecFacultatif(etape) ? (sautes[etape] ?? 0) : 0));
    })
    .reverse();

  return etapes.map((etape, index) => {
    let rangPrecedent = index - 1;
    while (rangPrecedent > 0 && ecFacultatif(etapes[rangPrecedent].valeur)) rangPrecedent -= 1;
    const precedente = index > 0 ? atteintes[rangPrecedent] : null;
    return {
      etape: etape.valeur,
      libelle: etape.libelle,
      atteinte: atteintes[index],
      tauxDePassage:
        precedente === null ? null : precedente === 0 ? 0 : Math.round((atteintes[index] / precedente) * 100),
      sautes: sautes[etape.valeur] ?? 0,
    };
  });
}

/** Tout l'écran en un appel : chaque bloc est une requête, lancées ensemble. */
export async function lireTableauRecrutement({
  portee,
  maintenant = new Date(),
}: {
  portee: Portee;
  maintenant?: Date;
}) {
  const depuis = subDays(maintenant, JOURS_RECENTS);
  const besoinsDeLaPortee = filtreBesoinsParPortee(portee);
  const positionnementsDeLaPortee = { ...ACTIF, besoin: { is: { ...ACTIF, ...besoinsDeLaPortee } } };
  const candidatJoignable = { ...ACTIF, anonymiseLe: null, optOut: false };

  const [
    parEtape,
    enProcess,
    sources30j,
    rtEnCours,
    rPlus30j,
    noGo,
    disponibles,
    besoinsSansCandidat,
    relances,
    titresSejour,
    conservationEchue,
  ] = await Promise.all([
    db.candidat.groupBy({ by: ["etape"], where: ACTIF, _count: { _all: true } }),
    db.candidat.count({ where: { ...ACTIF, anonymiseLe: null, statut: "EN_PROCESS" } }),
    db.candidat.count({ where: { ...ACTIF, creeLe: { gte: depuis } } }),
    db.positionnement.count({ where: { ...positionnementsDeLaPortee, etape: "RT" } }),
    db.positionnement.count({ where: { ...positionnementsDeLaPortee, rPlusLe: { gte: depuis } } }),
    lireMotifsNoGo(),
    db.candidat.findMany({
      where: {
        ...candidatJoignable,
        statut: { in: ["EN_PROCESS", "EN_VEILLE"] },
        disponibleLe: { lte: addDays(maintenant, JOURS_DISPONIBILITE) },
      },
      orderBy: { disponibleLe: "asc" },
      take: 8,
      select: { id: true, prenom: true, nom: true, titre: true, disponibleLe: true, etape: true },
    }),
    db.besoin.findMany({
      where: {
        ...ACTIF,
        ...besoinsDeLaPortee,
        statut: { in: STATUTS_BESOIN_ACTIFS },
        positionnements: { none: ACTIF },
      },
      orderBy: { creeLe: "asc" },
      take: 8,
      select: { id: true, titre: true, creeLe: true, compte: { select: { nom: true } } },
    }),
    db.tache.findMany({
      where: {
        ...ACTIF,
        candidatId: { not: null },
        statut: "A_FAIRE",
        echeanceLe: { lte: endOfDay(maintenant) },
      },
      orderBy: { echeanceLe: "asc" },
      take: 8,
      select: {
        id: true,
        titre: true,
        echeanceLe: true,
        candidat: { select: { id: true, prenom: true, nom: true } },
        assigneA: { select: { prenom: true, nom: true } },
      },
    }),
    // Consultants compris : c'est pour eux que l'échéance compte le plus.
    db.candidat.findMany({
      where: {
        ...ACTIF,
        anonymiseLe: null,
        autorisationTravail: "TITRE_SEJOUR",
        titreSejourJusquau: { lte: addDays(maintenant, PREAVIS_TITRE_SEJOUR_JOURS) },
        statut: { notIn: ["ECARTE", "DESISTE"] },
      },
      orderBy: { titreSejourJusquau: "asc" },
      take: 8,
      select: { id: true, prenom: true, nom: true, statut: true, titreSejourJusquau: true },
    }),
    db.candidat.count({ where: filtreEcheanceAvant(maintenant) }),
  ]);

  const comptesParEtape = Object.fromEntries(parEtape.map((ligne) => [ligne.etape, ligne._count._all]));
  const sautes = await compterEcSautes();

  return {
    indicateurs: { enProcess, sources30j, rtEnCours, rPlus30j },
    entonnoir: calculerEntonnoir(comptesParEtape, ETAPES_RECRUTEMENT_EN_USAGE, sautes),
    motifsNoGo: noGo.motifs,
    totalNoGo: noGo.total,
    disponibles,
    besoinsSansCandidat,
    relances,
    titresSejour,
    conservationEchue,
  };
}

export type TableauRecrutement = Awaited<ReturnType<typeof lireTableauRecrutement>>;

/**
 * POURQUOI ON PERD DES CANDIDATS : les « no go » par motif, du plus fréquent
 * au plus rare. Écrit une fois (règle 21) : l'écran du recrutement les lit
 * pour tout le groupe, le tableau de bord (09/12/2026) pour les entretiens
 * MENÉS par les personnes qu'il montre, sur sa période.
 */
export async function lireMotifsNoGo(
  filtres: { intervieweurIds?: readonly string[]; debut?: Date; fin?: Date } = {},
) {
  const noGo = await db.entretien.groupBy({
    by: ["motifNoGo"],
    where: {
      ...ACTIF,
      avis: "NO_GO",
      ...(filtres.intervieweurIds ? { intervieweurId: { in: [...filtres.intervieweurIds] } } : {}),
      ...(filtres.debut && filtres.fin ? { dateEntretien: { gte: filtres.debut, lte: filtres.fin } } : {}),
    },
    _count: { _all: true },
  });
  const total = noGo.reduce((somme, ligne) => somme + ligne._count._all, 0);
  const motifs = MOTIFS_NO_GO.map((motif) => {
    const nombre = noGo.find((ligne) => ligne.motifNoGo === motif.valeur)?._count._all ?? 0;
    return { ...motif, nombre, part: total === 0 ? 0 : Math.round((nombre / total) * 100) };
  })
    .filter((motif) => motif.nombre > 0)
    .sort((a, b) => b.nombre - a.nombre);
  return { motifs, total };
}

/**
 * Par EC facultatif en usage, les candidats allés AU-DELÀ sans l'avoir mené
 * (aucun entretien de ce niveau, archives exclues). Même ensemble de
 * candidats que l'entonnoir : `ACTIF`.
 */
async function compterEcSautes(): Promise<Record<string, number>> {
  const ordre = ETAPES_RECRUTEMENT_EN_USAGE.map((etape) => etape.valeur);
  // En parcours express (lot S4), l'EC1 aussi peut être sauté : on le compte.
  const express = parcoursExpress();
  const facultatifs = ordre.filter((etape) => ecFacultatif(etape) || (express && etape === "EC1"));
  const comptes = await Promise.all(
    facultatifs.map((etape) =>
      db.candidat.count({
        where: {
          ...ACTIF,
          etape: { in: ordre.slice(ordre.indexOf(etape) + 1) },
          entretiens: { none: { ...ACTIF, niveau: Number(etape.slice(2)) } },
        },
      }),
    ),
  );
  return Object.fromEntries(facultatifs.map((etape, index) => [etape, comptes[index]]));
}
