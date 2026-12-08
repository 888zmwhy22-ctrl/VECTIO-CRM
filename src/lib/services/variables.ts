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
  joursTheoriques,
  moisDePrestation,
  primesDeDemarrage,
  lignesDePaliers,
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
import { calculerMargeReelle, type MissionPourJoursVariable } from "@/lib/services/pilotage";
import type { Calendrier } from "@/lib/calendrier";
import { baremeEnVigueur, palierAtteint, type BaremeLu } from "@/lib/baremes";
import { decalerMois, moisDe, type Mois } from "@/lib/finance/valeurs";
import { posteEnVigueur } from "@/lib/postes";
import { TYPES_COMPOSANTE_VARIABLE, type TypeComposanteVariable } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { schemaLectureVariable } from "@/lib/validations";
import { echecDroit, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission } from "@/lib/services/droits";
import { tracerConsultationVariable } from "@/lib/services/journal";
import { reprisesEnCours } from "@/lib/services/verrou-variable";
import { enNombre } from "@/lib/rythmes-objectifs";
import { sansCraEnDouble } from "@/lib/finance/cra-en-double";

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
export async function lireJoursParMission(
  missions: readonly MissionPourJoursVariable[],
  calendrier: Calendrier,
  maintenant: Date,
  options: { sansCorrections?: boolean } = {},
): Promise<Map<string, JoursDuMois[]>> {
  const ids = missions.map((mission) => mission.id);
  const candidats = [...new Set(missions.map((mission) => mission.candidatId))];
  // Les jours théoriques ne valent que pour les mois CLOS : le mois en cours
  // n'est pas fini, et le variable se valide après la fin du mois.
  const dernierMoisClos = decalerMois(moisDe(maintenant), -1);

  const [toutesLesMissions, cra, factures, lignes, corrections] = await Promise.all([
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
    db.craMensuel
      .findMany({
        where: { candidatId: { in: candidats }, statut: "VALIDE", unite: "JOURS" },
        select: { mois: true, candidatId: true, quantiteCentiemes: true, unite: true, statut: true, missionId: true, sourceExterne: true },
      })
      .then(sansCraEnDouble),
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
    // Les corrections de « Variable à valider » : elles l'emportent sur tout.
    db.joursVariable.findMany({ where: { missionId: { in: ids } }, select: { missionId: true, mois: true, joursCentiemes: true } }),
  ]);
  const corrigesParMission = new Map<string, Map<string, number>>();
  for (const ligne of corrections) {
    const siennes = corrigesParMission.get(ligne.missionId) ?? new Map<string, number>();
    // Une correction vidée ne compte plus : on revient au calcul.
    if (ligne.joursCentiemes !== null) siennes.set(ligne.mois, ligne.joursCentiemes);
    corrigesParMission.set(ligne.missionId, siennes);
  }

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
        theoriques: joursTheoriques({ mission, jusquA: dernierMoisClos, calendrier }),
        corriges: options.sansCorrections ? undefined : corrigesParMission.get(mission.id),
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
    lireJoursParMission(missions, await lireCalendrier(), maintenant),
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
    // Variable sans CRA (08/12/2026) : la marge se calcule sur les jours que
    // le variable retient — corrigés, CRA, factures, sinon théoriques.
    const marge = await calculerMargeReelle(
      { du: dateDeCle(du), au: finDuJour(jusquA), utilisateurIds: membres, perimetre },
      p.maintenant,
      (missions) => lireJoursParMission(missions, p.calendrier, p.maintenant),
    );
    let centimes = 0;
    const manquants: string[] = [];
    for (const membre of membres) {
      const ligne = marge.parPersonne.get(membre);
      if (!ligne) continue;
      centimes += ligne.caFactureCentimes - ligne.coutsCentimes;
      manquants.push(...ligne.manquants.map((manquant) => manquant.libelle));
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
  // Lot B : les paliers de consultants en mission sur son périmètre —
  // ses missions et celles de toute sa descendance, D+ fait, non annulées.
  const membres = await descendanceDe(personneId);
  const missionsDuPerimetre = await db.mission.findMany({
    where: {
      ...ACTIF,
      proprietaireId: { in: membres },
      demarrageReelLe: { not: null },
      statut: { not: "ANNULEE_AVANT_DEMARRAGE" },
    },
    select: { candidatId: true, demarrageReelLe: true, finReelleLe: true },
    orderBy: { id: "asc" },
  });
  const lignesDePalier = lignesDePaliers({
    personneId,
    missions: missionsDuPerimetre.map((mission) => ({
      candidatId: mission.candidatId,
      debut: cleJour(mission.demarrageReelLe!),
      fin: mission.finReelleLe ? cleJour(mission.finReelleLe) : null,
    })),
    affectations: affectations.get(personneId) ?? [],
    baremes,
    aujourdhui,
  });
  return {
    lignes: [...demarrages.lignes, ...lignesTrimestrielles, ...lignesDePalier],
    etats: demarrages.etats,
    segments,
    calendrier,
  };
}


// -----------------------------------------------------------------------------
//  Qui voit le variable de qui
// -----------------------------------------------------------------------------

/**
 * SON variable, et celui de toute sa descendance dans la pyramide — jamais un
 * pair, jamais une autre branche. LA PYRAMIDE, PAS LA PORTÉE : une portée
 * « groupe » ouvrirait tout le monde, y compris un autre Founder (même
 * raisonnement que le point hebdo, règle 36). En « voir comme », le contexte
 * est celui de la personne regardée : on voit ce qu'elle voit.
 */
export async function peutVoirLeVariable(contexte: Contexte, personneId: string): Promise<boolean> {
  if (!contexte.utilisateurId) return false;
  if (personneId === contexte.utilisateurId) return true;
  return (await personnesDuVariable(contexte)).includes(personneId);
}

/**
 * Les personnes dont on voit le variable : soi et sa descendance (N-1, N-2…),
 * ou TOUT LE MONDE avec « Voir le variable de tout le monde » (lot 15, posée
 * sur les deux Founders). Une permission, pas une portée : la règle ci-dessus
 * tient pour tous les autres.
 */
async function personnesDuVariable(contexte: Contexte): Promise<string[]> {
  if (!contexte.utilisateurId) return [];
  if (aLaPermission(contexte, "VOIR_VARIABLES_DE_TOUS")) {
    return (await db.utilisateur.findMany({ select: { id: true } })).map((personne) => personne.id);
  }
  return descendanceDe(contexte.utilisateurId);
}

/**
 * L'onglet « Mon variable » s'affiche pour qui a un poste business, ou a dans
 * sa descendance quelqu'un qui en a un. Pour les autres, il est ABSENT —
 * jamais une page vide.
 */
export async function aUnVariableAVoir(contexte: Contexte): Promise<boolean> {
  if (!contexte.utilisateurId) return false;
  const personnes = await personnesDuVariable(contexte);
  return (await db.posteUtilisateur.count({ where: { utilisateurId: { in: personnes }, posteId: { not: null } } })) > 0;
}

// -----------------------------------------------------------------------------
//  Ce que l'onglet affiche
// -----------------------------------------------------------------------------

export type LigneAffichee = {
  cle: string;
  type: TypeComposanteVariable;
  libelle: string;
  /** « AAAA-MM-JJ » : le D+, ou la fin du trimestre. */
  date: string;
  compte: string | null;
  consultant: string | null;
  statut: "ACQUISE" | "EN_ATTENTE" | "PERDUE";
  /** « 18 / 60 jours travaillés », « Mission arrêtée… », « 3 D+ acquis · … ». */
  precision: string | null;
  montantCentimes: number;
  potentielCentimes: number | null;
  acquisLe: Mois | null;
  prevueLe: string | null;
};

export type MoisDuGraphique = {
  mois: Mois;
  acquisCentimes: number;
  prevuCentimes: number;
  /** Le cumul ACQUIS de l'année à la fin de ce mois. */
  cumulAnneeCentimes: number;
  aVenir: boolean;
};

export type TrimestreAffiche = {
  cle: string;
  libelle: string;
  enCours: boolean;
  aVenir: boolean;
  bonus: {
    acquis: number;
    enAttente: number;
    paliers: { seuil: number; montantCentimes: number }[];
    montantCentimes: number;
    potentielCentimes: number;
    /** D+ qu'il manque pour le palier suivant, en comptant ceux en attente. */
    manquePourSuivant: number | null;
  } | null;
  autres: { type: TypeComposanteVariable; libelle: string; montantCentimes: number; statut: LigneAffichee["statut"]; precision: string | null }[];
};

export type VariableAffiche = {
  personne: { id: string; nom: string };
  annee: number;
  poste: { id: string; libelle: string } | null;
  baremeDepuis: string | null;
  /** Ce que le barème en vigueur paie : la « base de calcul » de l'écran d'équipe. */
  composantesActives: TypeComposanteVariable[];
  lettreSigneeLe: string | null;
  cartes: {
    acquisCentimes: number;
    enAttenteCentimes: number;
    demarragesVersLeSeuil: number;
    prochainDemarrage: { totalCentimes: number; primeCentimes: number; effetPalierCentimes: number } | null;
    ouverture: { totalCentimes: number; primeOuvertureCentimes: number } | null;
  };
  graphique: MoisDuGraphique[];
  statistiques: { meilleurMois: { mois: Mois; centimes: number } | null; moyenneCentimes: number; aTomberTroisMoisCentimes: number };
  trimestres: TrimestreAffiche[];
  lignes: LigneAffichee[];
  /** Le détail des lignes sur la marge est masqué à qui ne voit pas les coûts (règle 19). */
  detailMargeMasque: boolean;
  /** Ce qui reste à reprendre sur le variable à venir (primes payées devenues non dues). */
  repriseRestanteCentimes: number;
};

const LIBELLES = new Map<string, string>(TYPES_COMPOSANTE_VARIABLE.map((entree) => [entree.valeur, entree.libelle]));
const SUR_LA_MARGE: readonly TypeComposanteVariable[] = ["MARGE_PERIMETRE", "CROISSANCE_FINANCIERE"];

/** Ce qu'on dit d'une ligne à côté de son statut. */
function precisionDe(ligne: LigneVariable, masque: boolean): string | null {
  if (masque && SUR_LA_MARGE.includes(ligne.type)) return ligne.motif ?? "Détail réservé à qui voit les coûts";
  if (ligne.statut === "EN_ATTENTE" && ligne.seuilJours !== null && ligne.cumulCentiemes !== null) {
    const jours = (ligne.cumulCentiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
    return `${jours} / ${ligne.seuilJours} jours travaillés${ligne.motif ? ` · ${ligne.motif}` : ""}`;
  }
  return [ligne.detail, ligne.motif].filter(Boolean).join(" · ") || null;
}

/**
 * LE VARIABLE D'UNE PERSONNE, tel que l'onglet l'affiche. Le sien par
 * défaut ; celui d'un n-1 si on est au-dessus de lui. Consulter celui d'un
 * autre laisse une trace au journal, une par jour.
 */
export async function lireVariable(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<VariableAffiche>> {
  const analyse = schemaLectureVariable.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const personneId = analyse.data.personneId ?? contexte.utilisateurId;
  const annee = analyse.data.annee ?? maintenant.getFullYear();
  if (!personneId) return echecDroit("Connectez-vous pour voir votre variable.");
  if (!(await peutVoirLeVariable(contexte, personneId))) {
    return echecDroit("Vous ne voyez que votre variable et celui des personnes placées sous vous.", "PERIMETRE");
  }
  const fiche = await db.utilisateur.findUnique({
    where: { id: personneId },
    select: { id: true, prenom: true, nom: true, lettresObjectifs: { where: { annee }, select: { signeeLe: true } } },
  });
  if (!fiche) return echecIntrouvable("Cette personne n'existe plus.");

  await tracerConsultationVariable(personneId, contexte, maintenant);

  const calcul = await calculerVariable(personneId, annee, maintenant);
  const aujourdhui = cleJour(maintenant);
  const masque = !aLaPermission(contexte, "FINANCE_VOIR_COUTS");

  // --- Le poste et le barème d'aujourd'hui --------------------------------------
  const [affectations, baremes] = await Promise.all([lireAffectations([personneId]), lireVersionsDeBaremes()]);
  const posteId = posteEnVigueur(affectations.get(personneId) ?? [], aujourdhui);
  const poste = posteId ? await db.poste.findUnique({ where: { id: posteId }, select: { id: true, libelle: true } }) : null;
  const bareme = posteId ? baremeEnVigueur(baremes.get(posteId) ?? [], aujourdhui) : null;

  // --- Les lignes, avec les noms ----------------------------------------------
  const [comptes, candidats] = await Promise.all([
    db.compte.findMany({
      where: { id: { in: calcul.lignes.flatMap((ligne) => (ligne.compteId ? [ligne.compteId] : [])) } },
      select: { id: true, nom: true },
    }),
    db.candidat.findMany({
      where: { id: { in: calcul.lignes.flatMap((ligne) => (ligne.candidatId ? [ligne.candidatId] : [])) } },
      select: { id: true, prenom: true, nom: true, anonymiseLe: true },
    }),
  ]);
  const nomCompte = new Map(comptes.map((compte) => [compte.id, compte.nom]));
  const nomCandidat = new Map(
    candidats.map((c) => [c.id, c.anonymiseLe ? "Consultant anonymisé" : nomComplet(c.prenom, c.nom)]),
  );
  const debutAnnee = `${annee}-01-01`;
  const finAnnee = `${annee}-12-31`;
  // Un trimestre à zéro sans rien en vue n'est pas une ligne : sa carte de
  // trimestre le dit déjà, et dix lignes « 0 € » noieraient les vraies primes.
  const parlantes = calcul.lignes.filter(
    (ligne) => ligne.missionId !== null || ligne.montantCentimes > 0 || (ligne.potentielCentimes ?? 0) > 0,
  );
  const concernees = parlantes.filter(
    (ligne) =>
      (ligne.acquisLe !== null && ligne.acquisLe.startsWith(String(annee))) ||
      (ligne.evenementLe >= debutAnnee && ligne.evenementLe <= finAnnee) ||
      (ligne.statut === "EN_ATTENTE" && ligne.evenementLe < debutAnnee),
  );
  const lignes: LigneAffichee[] = concernees
    .map((ligne) => ({
      cle: ligne.cle,
      type: ligne.type,
      libelle: LIBELLES.get(ligne.type) ?? ligne.type,
      date: ligne.evenementLe,
      compte: ligne.compteId ? (nomCompte.get(ligne.compteId) ?? null) : null,
      consultant: ligne.candidatId ? (nomCandidat.get(ligne.candidatId) ?? null) : null,
      statut: ligne.statut,
      precision: precisionDe(ligne, masque),
      montantCentimes: ligne.montantCentimes,
      potentielCentimes: ligne.potentielCentimes ?? null,
      acquisLe: ligne.acquisLe,
      prevueLe: ligne.prevueLe,
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.cle.localeCompare(b.cle));

  // --- Les cartes --------------------------------------------------------------
  const acquisCentimes = lignes
    .filter((ligne) => ligne.statut === "ACQUISE" && ligne.acquisLe?.startsWith(String(annee)))
    .reduce((total, ligne) => total + ligne.montantCentimes, 0);
  const enAttenteCentimes = lignes.reduce((total, ligne) => {
    if (ligne.statut === "EN_ATTENTE") return total + (ligne.potentielCentimes ?? ligne.montantCentimes);
    if (ligne.statut === "ACQUISE" && ligne.potentielCentimes) return total + Math.max(0, ligne.potentielCentimes - ligne.montantCentimes);
    return total;
  }, 0);
  const demarragesVersLeSeuil = lignes.filter((ligne) => ligne.type === "PRIME_DEMARRAGE" && ligne.statut === "EN_ATTENTE").length;

  const trimestreCourant = trimestresDeLAnnee(maintenant.getFullYear()).find((t) => t.debut <= aujourdhui && aujourdhui <= t.fin);
  const etats = [...calcul.etats.values()];
  const dPlusDuTrimestre = trimestreCourant
    ? etats.filter((etat) => etat.jourDPlus >= trimestreCourant.debut && etat.jourDPlus <= trimestreCourant.fin && etat.statut !== "PERDUE").length
    : 0;
  const primeDemarrage = composanteActive(bareme, "PRIME_DEMARRAGE")?.montantCentimes ?? 0;
  const bonusCourant = trimestreCourant ? composanteActive(baremeDuTrimestreDe(baremes, posteId, trimestreCourant.debut), "BONUS_TRIMESTRIEL") : null;
  const effetPalierCentimes = bonusCourant
    ? (palierAtteint(bonusCourant.paliers, dPlusDuTrimestre + 1)?.montantCentimes ?? 0) -
      (palierAtteint(bonusCourant.paliers, dPlusDuTrimestre)?.montantCentimes ?? 0)
    : 0;
  const ouverture = composanteActive(bareme, "PRIME_OUVERTURE");

  // --- Le graphique : 12 mois passés et 2 à venir ------------------------------
  const moisCourant = moisDe(maintenant);
  const fenetre = Array.from({ length: 14 }, (_, rang) => decalerMois(moisCourant, rang - 11));
  const moisPrevu = (ligne: LigneAffichee): Mois | null => {
    if (ligne.statut !== "EN_ATTENTE" && !(ligne.statut === "ACQUISE" && ligne.potentielCentimes)) return null;
    if (ligne.prevueLe) return ligne.prevueLe.slice(0, 7);
    // Une composante trimestrielle tombe à la fin de son trimestre, ou ce mois-ci.
    const fin = ligne.date.slice(0, 7);
    return fin > moisCourant ? fin : moisCourant;
  };
  const toutesLignes = calcul.lignes.map((ligne) => lignes.find((affichee) => affichee.cle === ligne.cle)).filter(
    (ligne): ligne is LigneAffichee => ligne !== undefined,
  );
  let cumul = 0;
  const graphique: MoisDuGraphique[] = fenetre.map((mois) => {
    const acquis = toutesLignes
      .filter((ligne) => ligne.statut === "ACQUISE" && ligne.acquisLe === mois)
      .reduce((total, ligne) => total + ligne.montantCentimes, 0);
    const prevu = toutesLignes
      .filter((ligne) => moisPrevu(ligne) === mois)
      .reduce(
        (total, ligne) =>
          total +
          (ligne.statut === "ACQUISE"
            ? Math.max(0, (ligne.potentielCentimes ?? 0) - ligne.montantCentimes)
            : (ligne.potentielCentimes ?? ligne.montantCentimes)),
        0,
      );
    if (mois.startsWith(String(annee))) cumul += acquis;
    return { mois, acquisCentimes: acquis, prevuCentimes: prevu, cumulAnneeCentimes: mois.startsWith(String(annee)) ? cumul : 0, aVenir: mois > moisCourant };
  });
  const passes = graphique.filter((mois) => !mois.aVenir);
  const meilleur = passes.reduce<MoisDuGraphique | null>((max, mois) => (!max || mois.acquisCentimes > max.acquisCentimes ? mois : max), null);
  const dansTroisMois = new Set([moisCourant, decalerMois(moisCourant, 1), decalerMois(moisCourant, 2)]);

  // --- Les trimestres ----------------------------------------------------------
  const trimestres: TrimestreAffiche[] = trimestresDeLAnnee(annee).map((trimestre) => {
    const siennes = calcul.lignes.filter((ligne) => ligne.cle.includes(`:${trimestre.cle}:`));
    const ligneBonus = siennes.find((ligne) => ligne.type === "BONUS_TRIMESTRIEL");
    const segment = calcul.segments.find((s) => s.trimestre.cle === trimestre.cle && composanteActive(s.bareme, "BONUS_TRIMESTRIEL"));
    const composanteBonus = segment ? composanteActive(segment.bareme, "BONUS_TRIMESTRIEL") : null;
    const duTrimestre = etats.filter((etat) => etat.jourDPlus >= trimestre.debut && etat.jourDPlus <= trimestre.fin);
    const acquis = duTrimestre.filter((etat) => etat.statut === "ACQUISE").length;
    const enAttente = duTrimestre.filter((etat) => etat.statut === "EN_ATTENTE").length;
    const paliers = (composanteBonus?.paliers ?? [])
      .map((palier) => ({ seuil: palier.seuil, montantCentimes: palier.montantCentimes ?? 0 }))
      .sort((a, b) => a.seuil - b.seuil);
    const suivant = paliers.find((palier) => palier.seuil > acquis + enAttente);
    return {
      cle: trimestre.cle,
      libelle: `T${trimestre.cle.slice(-1)} ${annee}`,
      enCours: trimestre.debut <= aujourdhui && aujourdhui <= trimestre.fin,
      aVenir: trimestre.debut > aujourdhui,
      bonus: composanteBonus
        ? {
            acquis,
            enAttente,
            paliers,
            montantCentimes: ligneBonus?.montantCentimes ?? 0,
            potentielCentimes: ligneBonus?.potentielCentimes ?? 0,
            manquePourSuivant: suivant ? suivant.seuil - (acquis + enAttente) : null,
          }
        : null,
      autres: siennes
        .filter((ligne) => ligne.type !== "BONUS_TRIMESTRIEL")
        .map((ligne) => ({
          type: ligne.type,
          libelle: LIBELLES.get(ligne.type) ?? ligne.type,
          montantCentimes: ligne.montantCentimes,
          statut: ligne.statut,
          precision: precisionDe(ligne, masque),
        })),
    };
  });

  return reussite({
    personne: { id: fiche.id, nom: nomComplet(fiche.prenom, fiche.nom) },
    annee,
    poste,
    baremeDepuis: bareme?.dateEffet ?? null,
    composantesActives: (bareme?.composantes ?? []).filter((c) => c.active).map((c) => c.type),
    lettreSigneeLe: fiche.lettresObjectifs[0]?.signeeLe ?? null,
    cartes: {
      acquisCentimes,
      enAttenteCentimes,
      demarragesVersLeSeuil,
      prochainDemarrage:
        primeDemarrage > 0 || effetPalierCentimes > 0
          ? { totalCentimes: primeDemarrage + effetPalierCentimes, primeCentimes: primeDemarrage, effetPalierCentimes }
          : null,
      ouverture: ouverture
        ? { totalCentimes: (ouverture.montantCentimes ?? 0) + primeDemarrage, primeOuvertureCentimes: ouverture.montantCentimes ?? 0 }
        : null,
    },
    graphique,
    statistiques: {
      meilleurMois: meilleur && meilleur.acquisCentimes > 0 ? { mois: meilleur.mois, centimes: meilleur.acquisCentimes } : null,
      moyenneCentimes: Math.round(passes.slice(-12).reduce((total, mois) => total + mois.acquisCentimes, 0) / 12),
      aTomberTroisMoisCentimes: graphique
        .filter((mois) => dansTroisMois.has(mois.mois))
        .reduce((total, mois) => total + mois.prevuCentimes, 0),
    },
    trimestres,
    lignes,
    detailMargeMasque: masque,
    repriseRestanteCentimes: (await reprisesEnCours([personneId])).reduce((total, reprise) => total + reprise.resteCentimes, 0),
  });
}

/** La version du barème d'un poste qui gouverne le trimestre de ce jour. */
function baremeDuTrimestreDe(baremes: ReadonlyMap<string, readonly BaremeLu[]>, posteId: string | null, debutTrimestre: string) {
  return posteId ? baremeEnVigueur(baremes.get(posteId) ?? [], debutTrimestre) : null;
}

// -----------------------------------------------------------------------------
//  « Mon équipe »
// -----------------------------------------------------------------------------

export type LigneEquipe = {
  id: string;
  nom: string;
  poste: string | null;
  /** Ce sur quoi la personne est payée : « D+ », « marge du périmètre »… */
  baseDeCalcul: string;
  acquisCentimes: number;
  enAttenteCentimes: number;
  /** D+ de l'année (hors perdus) contre l'objectif annuel de D+. */
  progression: { realise: number; objectif: number | null };
};

/**
 * Le variable de toute sa descendance, une ligne par personne qui a (ou a eu)
 * un poste cette année. Les mêmes chiffres que l'onglet de chacun — c'est
 * `lireVariable` qui les calcule, une personne à la fois.
 */
export async function lireVariableEquipe(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<LigneEquipe[]>> {
  const analyse = schemaLectureVariable.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous pour voir votre équipe.");
  const annee = analyse.data.annee ?? maintenant.getFullYear();
  const descendance = (await personnesDuVariable(contexte)).filter((id) => id !== contexte.utilisateurId);
  const avecPoste = await db.utilisateur.findMany({
    where: { id: { in: descendance }, postes: { some: { posteId: { not: null }, du: { lte: `${annee}-12-31` } } } },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    select: { id: true },
  });
  const objectifs = await lireObjectifsSurPeriode({
    utilisateurIds: avecPoste.map((personne) => personne.id),
    debut: `${annee}-01-01`,
    fin: `${annee}-12-31`,
    indicateurs: ["D_PLUS"],
  });

  const lignes: LigneEquipe[] = [];
  for (const { id } of avecPoste) {
    const variable = await lireVariable({ personneId: id, annee }, contexte, maintenant);
    if (!variable.succes) continue;
    const v = variable.donnees;
    const types = new Set(v.composantesActives);
    const bases = [
      types.has("PRIME_DEMARRAGE") || types.has("BONUS_TRIMESTRIEL") ? "D+" : null,
      types.has("MARGE_PERIMETRE") || types.has("CROISSANCE_FINANCIERE") ? "marge du périmètre" : null,
      types.has("CROISSANCE_ORGANIQUE") ? "croissance" : null,
    ].filter(Boolean);
    const objectif = objectifs.find((ligne) => ligne.utilisateurId === id);
    lignes.push({
      id,
      nom: v.personne.nom,
      poste: v.poste?.libelle ?? null,
      baseDeCalcul: bases.length > 0 ? bases.join(" · ") : "—",
      acquisCentimes: v.cartes.acquisCentimes,
      enAttenteCentimes: v.cartes.enAttenteCentimes,
      progression: {
        realise: v.lignes.filter((ligne) => ligne.type === "PRIME_DEMARRAGE" && ligne.statut !== "PERDUE" && ligne.date.startsWith(String(annee))).length,
        objectif: objectif ? Math.round(enNombre(objectif.cible) * 10) / 10 : null,
      },
    });
  }
  return reussite(lignes);
}
