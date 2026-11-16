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
import { cleJour, dateDeCle } from "@/lib/periodes";
import { composanteActive } from "@/lib/baremes";
import type { Perimetre } from "@/lib/perimetre";
import { remunerationDe } from "@/lib/referentiels";
import {
  joursIntercontratImputes,
  lignesDuSegment,
  segmentsDuTrimestre,
  trimestresDeLAnnee,
  type DonneesSegment,
  type LigneVariable,
  type Segment,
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
import { lireEtpEnMission } from "@/lib/services/indicateurs";
import { lireObjectifsSurPeriode } from "@/lib/services/objectifs";
import { descendanceDe } from "@/lib/services/perimetre";
import { calculerMargeReelle } from "@/lib/services/pilotage";
import type { Calendrier } from "@/lib/calendrier";
import { enNombre } from "@/lib/rythmes-objectifs";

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

// -----------------------------------------------------------------------------
//  Les composantes trimestrielles
// -----------------------------------------------------------------------------

/**
 * Le périmètre d'une personne pour SON variable : elle et toute sa
 * descendance dans la pyramide, toutes sociétés confondues. Ni la portée ni
 * le lecteur n'y entrent : la prime d'un BUM ne peut pas dépendre de qui la
 * regarde.
 */
async function perimetreDuVariable(personneId: string): Promise<{ membres: string[]; perimetre: Perimetre }> {
  const membres = await descendanceDe(personneId);
  return { membres, perimetre: { total: false, utilisateurIds: membres, societes: "TOUTES", partages: [] } };
}

/** Le dernier instant d'un jour « AAAA-MM-JJ ». */
function finDuJour(jour: string): Date {
  const date = dateDeCle(jour);
  date.setHours(23, 59, 59, 999);
  return date;
}

function unAnPlusTot(jour: string): string {
  return `${Number(jour.slice(0, 4)) - 1}${jour.slice(4)}`;
}

/** Ce que le barème d'un segment demande de lire, et seulement cela. */
async function lireDonneesSegment(p: {
  personneId: string;
  segment: Segment;
  aujourdhui: string;
  maintenant: Date;
  calendrier: Calendrier;
}): Promise<DonneesSegment> {
  const { segment, personneId } = p;
  const bareme = segment.bareme;
  const organique = composanteActive(bareme, "CROISSANCE_ORGANIQUE");
  const financiere = composanteActive(bareme, "CROISSANCE_FINANCIERE");
  const veutMarge =
    composanteActive(bareme, "MARGE_PERIMETRE") !== null ||
    financiere !== null ||
    (organique?.paliers.some((palier) => palier.tauxCentiemes !== null) ?? false);
  const modulation = composanteActive(bareme, "MODULATION_INTERCONTRAT");
  const termine = p.aujourdhui > segment.trimestre.fin;
  const au = segment.au < p.aujourdhui ? segment.au : p.aujourdhui;

  const donnees: DonneesSegment = {
    termine,
    marge: null,
    margeN1Centimes: null,
    objectifMargeCentimes: null,
    etp: null,
    joursIntercontrat: null,
  };
  if (!veutMarge && !organique && !modulation) return donnees;
  const { membres, perimetre } = await perimetreDuVariable(personneId);

  const margeEntre = async (du: string, jusquA: string) => {
    const marge = await calculerMargeReelle(
      { du: dateDeCle(du), au: finDuJour(jusquA), utilisateurIds: membres, perimetre },
      p.maintenant,
    );
    let centimes = 0;
    const manquants: string[] = [];
    for (const membre of membres) {
      const ligne = marge.parPersonne.get(membre);
      if (!ligne) continue;
      centimes += ligne.caFactureCentimes - ligne.coutsCentimes;
      manquants.push(...ligne.manquants);
    }
    return { centimes, manquants, complete: marge.arreteAu !== null && cleJour(marge.arreteAu) >= jusquA };
  };

  if (veutMarge) {
    donnees.marge = await margeEntre(segment.du, segment.au);
    const [objectif] = await lireObjectifsSurPeriode({
      utilisateurIds: [personneId],
      debut: segment.du,
      fin: segment.au,
      indicateurs: ["MARGE_REELLE"],
      calendrier: p.calendrier,
    });
    donnees.objectifMargeCentimes = objectif ? Math.round(enNombre(objectif.cible)) : null;
    if (financiere) donnees.margeN1Centimes = (await margeEntre(unAnPlusTot(segment.du), unAnPlusTot(segment.au))).centimes;
  }

  if (organique) {
    const veille = new Date(dateDeCle(segment.du));
    veille.setDate(veille.getDate() - 1);
    const [debut, fin, objectifs] = await Promise.all([
      lireEtpEnMission(perimetre, { debut: veille, fin: finDuJour(cleJour(veille)) }),
      lireEtpEnMission(perimetre, { debut: dateDeCle(segment.du), fin: finDuJour(au) }),
      lireObjectifsSurPeriode({
        utilisateurIds: [personneId],
        debut: segment.du,
        fin: segment.au,
        indicateurs: ["ETP"],
        calendrier: p.calendrier,
      }),
    ]);
    donnees.etp = {
      debutCentiemes: debut.ensemble.etpCentiemes,
      finCentiemes: fin.ensemble.etpCentiemes,
      objectifCentiemes: objectifs[0] ? Math.round(enNombre(objectifs[0].cible)) : null,
    };
  }

  if (modulation) {
    const consultants = await db.candidat.findMany({
      where: { missions: { some: { ...ACTIF, proprietaireId: personneId, demarrageReelLe: { not: null } } } },
      select: {
        typeContrat: true,
        propositionContrat: true,
        missions: {
          where: { ...ACTIF, demarrageReelLe: { not: null }, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } },
          select: { proprietaireId: true, demarrageReelLe: true, finReelleLe: true, motifFin: true },
        },
      },
    });
    donnees.joursIntercontrat =
      joursIntercontratImputes({
        consultants: consultants.map((consultant) => ({
          salarie: remunerationDe(consultant.propositionContrat ?? consultant.typeContrat) === "SALAIRE",
          missions: consultant.missions.map((mission) => ({
            proprietaireId: mission.proprietaireId,
            debut: mission.demarrageReelLe as Date,
            fin: mission.finReelleLe,
            motifFin: mission.motifFin,
          })),
        })),
        du: segment.du,
        au,
        calendrier: p.calendrier,
      }).get(personneId) ?? 0;
  }
  return donnees;
}

/**
 * LE VARIABLE D'UNE PERSONNE POUR UNE ANNÉE : toutes ses primes de D+, et
 * les composantes trimestrielles des trimestres commencés. SANS CONTEXTE :
 * `lireVariable` (étape suivante) décide d'abord qui peut le voir.
 */
export async function calculerVariable(personneId: string, annee: number, maintenant = new Date()) {
  const aujourdhui = cleJour(maintenant);
  const [demarrages, affectations, baremes, calendrier] = await Promise.all([
    calculerPrimesDeDemarrage([personneId], maintenant),
    lireAffectations([personneId]),
    lireVersionsDeBaremes(),
    lireCalendrier(),
  ]);
  const etats = [...demarrages.etats.values()];

  const lignesTrimestrielles: LigneVariable[] = [];
  const segments: Segment[] = [];
  for (const trimestre of trimestresDeLAnnee(annee)) {
    if (trimestre.debut > aujourdhui) continue;
    for (const segment of segmentsDuTrimestre(trimestre, affectations.get(personneId) ?? [], baremes)) {
      segments.push(segment);
      const donnees = await lireDonneesSegment({ personneId, segment, aujourdhui, maintenant, calendrier });
      lignesTrimestrielles.push(...lignesDuSegment({ personneId, segment, donnees, demarrages: etats }));
    }
  }
  return {
    lignes: [...demarrages.lignes, ...lignesTrimestrielles],
    etats: demarrages.etats,
    segments,
    calendrier,
  };
}

