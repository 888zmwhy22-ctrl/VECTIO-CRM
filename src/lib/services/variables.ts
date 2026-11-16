/**
 * =============================================================================
 *  Service — Le variable (lot « Variable »)
 * =============================================================================
 *  UN SEUL SERVICE CALCULE LE VARIABLE, et il ne recalcule rien de ce qui
 *  existe déjà (règle 21) : la ventilation d'un CRA vient de `ventilerCra`,
 *  la marge réelle de `lireMargeReelle`, les ETP de `lireEtpEnMission`, les
 *  objectifs de `lireObjectifsSurPeriodes`. Ce fichier LIT et assemble ; le
 *  calcul lui-même est pur, dans `src/lib/variable.ts`.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { compteDansLesChiffres, ventilerCra, type MissionPourChiffres } from "@/lib/finance";
import type { AffectationPoste } from "@/lib/postes";
import { cleJour } from "@/lib/periodes";
import {
  joursTravailles,
  moisDePrestation,
  primesDeDemarrage,
  uniteEnJours,
  type FactureDuVariable,
  type JoursDuMois,
  type MissionDuVariable,
} from "@/lib/variable";
import { lireCalendrier } from "@/lib/services/calendrier";
import { lireVersionsDeBaremes } from "@/lib/services/baremes";

const RENOUVELLEMENTS = {
  where: ACTIF,
  select: { prendEffetLe: true, finPrevueLe: true, tjmVendu: true, signeLe: true },
} as const;

/**
 * Les missions DÉMARRÉES de ces porteurs au D+ — et, pour juger d'une
 * confirmation de compte, toutes les missions démarrées des mêmes comptes,
 * quel qu'en soit le porteur.
 */
async function lireMissionsDuVariable(personneIds: readonly string[]): Promise<MissionDuVariable[]> {
  const SELECTION = {
    id: true,
    compteId: true,
    candidatId: true,
    porteurAuDPlusId: true,
    statut: true,
    motifFin: true,
    demarrageReelLe: true,
    finReelleLe: true,
    tauxOccupation: true,
    tjmVendu: true,
    renouvellements: RENOUVELLEMENTS,
    compte: { select: { dejaClientAvantCrm: true } },
    ouvertureDeCompte: { select: { id: true } },
  } as const;
  const siennes = await db.mission.findMany({
    where: { ...ACTIF, porteurAuDPlusId: { in: [...personneIds] }, demarrageReelLe: { not: null } },
    select: { compteId: true },
  });
  const comptes = [...new Set(siennes.map((mission) => mission.compteId))];
  const missions = await db.mission.findMany({
    where: { ...ACTIF, compteId: { in: comptes }, demarrageReelLe: { not: null } },
    select: SELECTION,
  });
  return missions.map(({ compte, ouvertureDeCompte, ...mission }) => ({
    ...mission,
    compteDejaClientAvantCrm: compte.dejaClientAvantCrm,
    ouvreLeCompte: ouvertureDeCompte !== null,
  }));
}

/**
 * Les jours travaillés de chaque mission : CRA VALIDÉS ventilés (sur TOUTES
 * les missions du consultant, règle 21), puis factures rapprochées pour les
 * mois sans CRA.
 */
async function lireJoursParMission(missions: readonly MissionDuVariable[]): Promise<Map<string, JoursDuMois[]>> {
  const ids = missions.map((mission) => mission.id);
  const candidats = [...new Set(missions.map((mission) => mission.candidatId))];

  const [toutesLesMissions, cra, factures, lignes] = await Promise.all([
    db.mission.findMany({
      where: { ...ACTIF, candidatId: { in: candidats } },
      select: {
        id: true,
        candidatId: true,
        compteId: true,
        statut: true,
        tjmVendu: true,
        coutJournalier: true,
        demarragePrevuLe: true,
        demarrageReelLe: true,
        finPrevueLe: true,
        finReelleLe: true,
        renouvellements: RENOUVELLEMENTS,
      },
    }),
    db.craMensuel.findMany({
      where: { candidatId: { in: candidats }, statut: "VALIDE", unite: "JOURS" },
      select: { mois: true, candidatId: true, quantiteCentiemes: true, unite: true, statut: true },
    }),
    db.factureClient.findMany({
      where: { missionId: { in: ids }, absenteDepuisLe: null },
      select: {
        missionId: true,
        statut: true,
        absenteDepuisLe: true,
        emiseLe: true,
        prestationDu: true,
        montantHtCentimes: true,
        lignes: {
          where: { absenteDepuisLe: null },
          select: { missionId: true, quantiteCentiemes: true, unite: true, montantHtCentimes: true },
        },
      },
    }),
    // Les lignes rapprochées à une mission sur une facture qui ne l'est pas
    // (une facture qui regroupe plusieurs consultants).
    db.ligneFactureClient.findMany({
      where: { missionId: { in: ids }, absenteDepuisLe: null, facture: { missionId: null, absenteDepuisLe: null } },
      select: {
        missionId: true,
        quantiteCentiemes: true,
        unite: true,
        montantHtCentimes: true,
        facture: { select: { statut: true, absenteDepuisLe: true, emiseLe: true, prestationDu: true } },
      },
    }),
  ]);

  const missionsDuConsultant = new Map<string, MissionPourChiffres[]>();
  for (const mission of toutesLesMissions) {
    missionsDuConsultant.set(mission.candidatId, [...(missionsDuConsultant.get(mission.candidatId) ?? []), mission]);
  }
  const craParMission = new Map<string, { mois: string; centiemes: number }[]>();
  for (const ligne of cra) {
    const ventile = ventilerCra(ligne, missionsDuConsultant.get(ligne.candidatId ?? "") ?? []);
    if (!ventile.mission) continue;
    craParMission.set(ventile.mission.id, [
      ...(craParMission.get(ventile.mission.id) ?? []),
      { mois: ligne.mois, centiemes: ligne.quantiteCentiemes },
    ]);
  }

  const facturesParMission = new Map<string, FactureDuVariable[]>();
  const ajouter = (missionId: string, facture: FactureDuVariable) =>
    facturesParMission.set(missionId, [...(facturesParMission.get(missionId) ?? []), facture]);
  const enJours = (ligne: { quantiteCentiemes: number; unite: string | null }) =>
    uniteEnJours(ligne.unite) ? ligne.quantiteCentiemes : null;

  for (const facture of factures) {
    if (!facture.missionId || !compteDansLesChiffres(facture)) continue;
    const mois = moisDePrestation(facture);
    const siennes = facture.lignes.filter((ligne) => ligne.missionId === null || ligne.missionId === facture.missionId);
    if (siennes.length === 0) {
      ajouter(facture.missionId, { mois, quantiteJoursCentiemes: null, montantHtCentimes: facture.montantHtCentimes });
      continue;
    }
    for (const ligne of siennes) {
      ajouter(facture.missionId, { mois, quantiteJoursCentiemes: enJours(ligne), montantHtCentimes: ligne.montantHtCentimes });
    }
  }
  for (const ligne of lignes) {
    if (!ligne.missionId || !compteDansLesChiffres(ligne.facture)) continue;
    ajouter(ligne.missionId, {
      mois: moisDePrestation(ligne.facture),
      quantiteJoursCentiemes: enJours(ligne),
      montantHtCentimes: ligne.montantHtCentimes,
    });
  }

  return new Map(
    missions.map((mission) => [
      mission.id,
      joursTravailles({
        mission,
        cra: craParMission.get(mission.id) ?? [],
        factures: facturesParMission.get(mission.id) ?? [],
      }),
    ]),
  );
}

/** L'historique des postes de ces personnes, pour retrouver le poste d'un jour. */
async function lireAffectations(personneIds: readonly string[]): Promise<Map<string, AffectationPoste[]>> {
  const lignes = await db.posteUtilisateur.findMany({
    where: { utilisateurId: { in: [...personneIds] } },
    select: { utilisateurId: true, posteId: true, du: true },
  });
  const parPersonne = new Map<string, AffectationPoste[]>();
  for (const ligne of lignes) {
    parPersonne.set(ligne.utilisateurId, [...(parPersonne.get(ligne.utilisateurId) ?? []), ligne]);
  }
  return parPersonne;
}

/**
 * Les primes de démarrage de ces personnes, ligne par ligne, et l'état de
 * chacun de leurs D+. SANS CONTEXTE, et hors du catalogue d'API : la lecture
 * publique (`lireVariable`) vérifie d'abord qui regarde qui.
 */
export async function calculerPrimesDeDemarrage(personneIds: readonly string[], maintenant = new Date()) {
  const missions = await lireMissionsDuVariable(personneIds);
  const [joursParMission, postes, baremes, calendrier] = await Promise.all([
    lireJoursParMission(missions),
    lireAffectations([...new Set(missions.flatMap((mission) => (mission.porteurAuDPlusId ? [mission.porteurAuDPlusId] : [])))]),
    lireVersionsDeBaremes(),
    lireCalendrier(),
  ]);
  const resultat = primesDeDemarrage({ missions, joursParMission, postes, baremes, calendrier, aujourdhui: cleJour(maintenant) });
  const concernees = new Set(personneIds);
  return {
    lignes: resultat.lignes.filter((ligne) => concernees.has(ligne.personneId)),
    etats: new Map([...resultat.etats].filter(([, etat]) => concernees.has(etat.personneId))),
  };
}
