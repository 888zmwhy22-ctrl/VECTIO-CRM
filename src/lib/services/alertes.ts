/**
 * =============================================================================
 *  Service — Les alertes du placement
 * =============================================================================
 *  Trois choses à surveiller sur des missions (section 6 du lot 5) :
 *
 *    1. UNE MISSION « À DÉMARRER » DONT LA DATE EST PASSÉE sans D+ — un
 *       consultant que le client attend, ou un D+ que personne n'a
 *       enregistré. Dans les deux cas, du chiffre d'affaires qui ne tourne pas.
 *    2. UN CONSULTANT EN INTERCONTRAT — de la marge qui ne rentre pas.
 *    3. UNE FIN QUI APPROCHE — le renouvellement se négocie maintenant.
 *
 *  TOUT SE CALCULE À L'AFFICHAGE, rien ne s'écrit (règle 16) : l'outil
 *  signale, l'humain décide. La seule chose que le CRM écrit vraiment, ce sont
 *  les trois tâches de renouvellement, et elles naissent d'une action humaine
 *  — le D+ (voir `synchroniserAlertesDeFin` dans `missions.ts`).
 *
 *  POURQUOI UN SERVICE À PART plutôt que trois requêtes dans trois écrans :
 *  les mêmes alertes alimenteront l'accueil, les tableaux de bord et, au lot
 *  6, l'assistant IA. Comptées deux fois, elles finiraient par différer.
 * =============================================================================
 */

import { voitLaFinance } from "@/lib/services/droits";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import {
  caDunJour,
  bornesDuMois,
  compteDansLesChiffres,
  ecartDeFacturation,
  factureCouvreLeMois,
  ventilerCra,
} from "@/lib/finance";
import { decalerMois, moisClos, moisDe, type Mois } from "@/lib/finance/valeurs";
import { nomComplet } from "@/lib/utils";
import {
  calculerIntercontrats,
  estOccupeLe,
  finQuiFaitFoi,
  joursAvant,
  joursEntre,
  PALIERS_ALERTE_FIN,
} from "@/lib/missions";
import { filtreMissions } from "@/lib/perimetre";
import type { Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";
import { sansCraEnDouble } from "@/lib/finance/cra-en-double";

/** Au-delà de ce délai, une fin de mission n'appelle pas encore d'action. */
export const PREAVIS_FIN_JOURS = Math.max(...PALIERS_ALERTE_FIN);

/** Statuts de mission qui occupent un consultant (voir `consultants.ts`). */
const STATUTS_OCCUPANTS: readonly string[] = ["A_DEMARRER", "EN_COURS", "TERMINEE"];

export type AlertesPlacement = Awaited<ReturnType<typeof lireAlertes>>;

/**
 * Les alertes du périmètre, pour la portée demandée.
 *
 * Cloisonnées comme les missions (règle 17) : on n'alerte personne sur
 * l'affaire d'une autre équipe, qui ne pourrait rien en faire.
 */
export async function lireAlertes(
  { portee }: { portee: Portee },
  contexte: Contexte,
  maintenant = new Date(),
) {
  // Sans les accès partagés (règle 32) : une alerte appelle un geste sur la
  // mission, et la mission d'un compte partagé reste à sa société.
  const perimetre = await perimetreDe(contexte, { partages: false });
  const dansLePerimetre = {
    ...ACTIF,
    ...filtreBesoinsParPortee(portee),
    ...filtreMissions(perimetre),
  };

  const [aDemarrer, enCours] = await Promise.all([
    db.mission.findMany({
      where: { ...dansLePerimetre, statut: "A_DEMARRER" },
      orderBy: { demarragePrevuLe: "asc" },
      include: {
        candidat: { select: { id: true, prenom: true, nom: true } },
        compte: { select: { id: true, nom: true } },
        proprietaire: { select: { id: true, prenom: true, nom: true } },
      },
    }),
    db.mission.findMany({
      where: { ...dansLePerimetre, statut: "EN_COURS" },
      include: {
        candidat: { select: { id: true, prenom: true, nom: true } },
        compte: { select: { id: true, nom: true } },
        proprietaire: { select: { id: true, prenom: true, nom: true } },
        renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
      },
    }),
  ]);

  // 1. Démarrages en retard.
  const demarragesEnRetard = aDemarrer
    .filter((mission) => mission.demarrageReelLe === null && mission.demarragePrevuLe < maintenant)
    .map((mission) => ({
      ...mission,
      joursDeRetard: -joursAvant(mission.demarragePrevuLe, maintenant),
    }));

  // 2. Fins proches, du plus urgent au moins urgent.
  const finsProches = enCours
    .map((mission) => ({ mission, fin: finQuiFaitFoi(mission) }))
    .filter(
      (ligne): ligne is { mission: (typeof enCours)[number]; fin: Date } =>
        ligne.fin !== null && joursAvant(ligne.fin, maintenant) <= PREAVIS_FIN_JOURS,
    )
    .map(({ mission, fin }) => ({
      ...mission,
      fin,
      joursRestants: joursAvant(fin, maintenant),
      /**
       * Une mission déjà finie mais toujours « En cours » : la date est
       * passée et personne ne l'a close. À signaler, pas à masquer.
       */
      depassee: fin < maintenant,
    }))
    .sort((a, b) => a.joursRestants - b.joursRestants);

  // 3. Intercontrats.
  //
  // CALCULÉS SUR TOUTES LES MISSIONS, hors périmètre comprises (règle 19) :
  // l'intercontrat est une information RH, qui ne doit pas dépendre de qui
  // regarde. En revanche, on ne signale que les consultants du périmètre —
  // alerter sur quelqu'un qu'une autre équipe suit ne servirait à rien.
  const consultants = await db.candidat.findMany({
    where: {
      ...ACTIF,
      anonymiseLe: null,
      statut: "CONSULTANT",
      missions: { some: { ...ACTIF, ...filtreMissions(perimetre) } },
    },
    select: {
      id: true,
      prenom: true,
      nom: true,
      titre: true,
      missions: {
        where: { ...ACTIF, statut: { in: [...STATUTS_OCCUPANTS] } },
        select: {
          demarragePrevuLe: true,
          demarrageReelLe: true,
          finPrevueLe: true,
          finReelleLe: true,
          renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
        },
      },
    },
  });

  const intercontrats = consultants
    .map(({ missions, ...consultant }) => {
      const occupations = missions.map((mission) => ({
        debut: mission.demarrageReelLe ?? mission.demarragePrevuLe,
        fin: mission.finReelleLe ?? finQuiFaitFoi(mission),
      }));
      if (estOccupeLe(occupations, maintenant)) return null;

      const enCoursPeriode =
        calculerIntercontrats(occupations, maintenant).find((periode) => periode.fin === null) ??
        null;
      return { ...consultant, depuis: enCoursPeriode?.debut ?? null, jours: enCoursPeriode?.jours ?? null };
    })
    .filter((ligne): ligne is NonNullable<typeof ligne> => ligne !== null)
    .sort((a, b) => (b.jours ?? 0) - (a.jours ?? 0));

  return {
    demarragesEnRetard,
    finsProches,
    intercontrats,
    /** Pour afficher une pastille sans parcourir les trois listes. */
    total: demarragesEnRetard.length + finsProches.length + intercontrats.length,
  };
}

// -----------------------------------------------------------------------------
//  Les contrôles financiers (lot 7)
// -----------------------------------------------------------------------------
//
//  CINQ CONTRÔLES, ET PAS UN DE PLUS. Ils répondent chacun à une question
//  qu'un business manager se pose en fin de mois, et à laquelle il répondait
//  jusqu'ici en ouvrant trois onglets :
//
//    1. le CRA du mois dernier est-il rentré, et validé ?
//    2. ce qui a été travaillé a-t-il été facturé ?
//    3. ce qui a été facturé correspond-il à ce qui a été travaillé ?
//    4. qui me doit de l'argent, et depuis combien de temps ?
//    5. y a-t-il une mission dont plus personne ne déclare de temps ?
//
//  TOUT SE CALCULE À L'AFFICHAGE, RIEN NE S'ÉCRIT (règles 16 et 20). Ces
//  contrôles ne posent aucune tâche, ne déclenchent aucun minuteur, ne
//  modifient aucune fiche. Ils signalent, et une personne décide. Les seules
//  tâches que le CRM écrive restent les trois alertes de renouvellement, et
//  elles naissent d'un geste humain.
//
//  CLOISONNÉS PAR PÉRIMÈTRE, comme les missions dont ils parlent : on
//  n'alerte personne sur une facture qu'il ne peut pas lire.
//
//  AUCUNE DONNÉE RÉSERVÉE N'Y FIGURE : ni coût employeur, ni marge réelle.
//  Ces contrôles portent sur des jours, des TJM et des montants facturés —
//  tout ce qu'un ingénieur d'affaires voit déjà sur ses missions (règle 18).
//  C'est ce qui permet de les montrer à qui doit agir, et non seulement à la
//  direction.
// -----------------------------------------------------------------------------

/**
 * Pour le contrôle 5 : au-delà de combien de mois clos sans aucun CRA une
 * mission en cours devient-elle suspecte ?
 *
 * DEUX MOIS, et c'est ce qui le distingue du contrôle 1. Un mois sans CRA est
 * un retard de saisie — fréquent, et le contrôle 1 le dit déjà. Deux mois, ce
 * n'est plus un retard : c'est une mission qui s'est arrêtée sans que
 * personne ne la clôture, ou un consultant parti. Les deux appellent une
 * action différente, et les confondre ferait passer la seconde pour la
 * première.
 */
const MOIS_SANS_CRA_SUSPECT = 2;

export type AlerteCraManquant = {
  mission: { id: string; compteNom: string; consultantNom: string };
  mois: Mois;
  /** « ABSENT » quand rien n'est remonté, « SAISI » quand il n'est pas validé. */
  etat: "ABSENT" | "SAISI";
};

export type AlerteNonFacture = {
  mission: { id: string; compteNom: string; consultantNom: string };
  mois: Mois;
  joursCentiemes: number;
  /** Jours × TJM : ce qu'il reste à facturer, en centimes. */
  attenduCentimes: number;
};

export type AlerteEcart = {
  mission: { id: string; compteNom: string; consultantNom: string };
  mois: Mois;
  attenduCentimes: number;
  factureCentimes: number;
  ecartCentimes: number;
  ecartPourcent: number | null;
  sousFacture: boolean;
  factures: { id: string; numero: string | null }[];
};

export type AlerteImpayee = {
  factureId: string;
  numero: string | null;
  compteNom: string | null;
  echeanceLe: Date;
  joursDeRetard: number;
  resteCentimes: number;
};

export type AlerteMissionSansCra = {
  mission: { id: string; compteNom: string; consultantNom: string };
  /** Dernier mois pour lequel un CRA est remonté, ou `null` si jamais. */
  dernierMois: Mois | null;
  moisDeSilence: number;
};

export type AlertesFinancieres = {
  /** Le mois sur lequel portent les contrôles 1 à 3 : le dernier mois CLOS. */
  moisControle: Mois;
  craManquants: AlerteCraManquant[];
  nonFactures: AlerteNonFacture[];
  ecarts: AlerteEcart[];
  impayees: AlerteImpayee[];
  missionsSansCra: AlerteMissionSansCra[];
  total: number;
};

/**
 * Les cinq contrôles, sur le périmètre de qui regarde.
 *
 * LE MOIS CONTRÔLÉ EST LE DERNIER MOIS CLOS, jamais le mois en cours : on ne
 * reproche pas un CRA manquant sur un mois qui n'est pas fini. C'est aussi ce
 * qui rend l'écran stable — il ne change pas d'avis le 1er du mois.
 */
export async function lireAlertesFinancieres(
  { portee }: { portee: Portee },
  contexte: Contexte,
  maintenant = new Date(),
): Promise<AlertesFinancieres> {
  // Lot 15 : les contrôles financiers ne s'adressent qu'à qui voit la finance.
  if (!voitLaFinance(contexte)) {
    return { moisControle: moisClos(maintenant), craManquants: [], nonFactures: [], ecarts: [], impayees: [], missionsSansCra: [], total: 0 };
  }
  // Des CHIFFRES : jamais à travers un accès partagé (règle 32).
  const perimetre = await perimetreDe(contexte, { partages: false });
  const missionsDuPerimetre = {
    ...ACTIF,
    ...filtreBesoinsParPortee(portee),
    ...filtreMissions(perimetre),
  };

  const moisControle = moisClos(maintenant);
  // Les mois qu'on interroge : celui contrôlé, et les précédents pour le
  // contrôle 5.
  const moisRegardes = Array.from({ length: MOIS_SANS_CRA_SUSPECT + 1 }, (_, recul) =>
    decalerMois(moisControle, -recul),
  );

  const missions = await db.mission.findMany({
    where: { ...missionsDuPerimetre, statut: "EN_COURS" },
    select: {
      id: true,
      candidatId: true,
      tjmVendu: true,
      compteId: true,
      statut: true,
      demarragePrevuLe: true,
      demarrageReelLe: true,
      finPrevueLe: true,
      finReelleLe: true,
      coutJournalier: true,
      compte: { select: { nom: true } },
      candidat: { select: { prenom: true, nom: true } },
      renouvellements: {
        where: ACTIF,
        select: { prendEffetLe: true, finPrevueLe: true, tjmVendu: true, signeLe: true },
      },
    },
  });

  const candidatIds = [...new Set(missions.map((mission) => mission.candidatId))];

  const [cra, factures] = await Promise.all([
    candidatIds.length === 0
      ? Promise.resolve([])
      : db.craMensuel.findMany({
          where: { candidatId: { in: candidatIds }, mois: { in: moisRegardes } },
          select: {
            mois: true,
            candidatId: true,
            quantiteCentiemes: true,
            unite: true,
            statut: true, missionId: true,
            sourceExterne: true,
          },
        }).then(sansCraEnDouble),
    db.factureClient.findMany({
      where: {
        absenteDepuisLe: null,
        mission: { is: missionsDuPerimetre },
      },
      select: {
        id: true,
        numero: true,
        statut: true,
        absenteDepuisLe: true,
        emiseLe: true,
        echeanceLe: true,
        prestationDu: true,
        prestationAu: true,
        montantHtCentimes: true,
        montantTtcCentimes: true,
        montantPayeCentimes: true,
        missionId: true,
        compte: { select: { nom: true } },
      },
    }),
  ]);

  const etiquette = (mission: (typeof missions)[number]) => ({
    id: mission.id,
    compteNom: mission.compte.nom,
    consultantNom: nomComplet(mission.candidat.prenom, mission.candidat.nom),
  });

  // --- Contrôle 5 d'abord : il décide de ce que le contrôle 1 doit taire ---
  const craParConsultant = new Map<string, typeof cra>();
  for (const ligne of cra) {
    if (!ligne.candidatId) continue;
    const connues = craParConsultant.get(ligne.candidatId) ?? [];
    connues.push(ligne);
    craParConsultant.set(ligne.candidatId, connues);
  }

  const missionsSansCra: AlerteMissionSansCra[] = [];
  const silencieuses = new Set<string>();

  for (const mission of missions) {
    const debut = mission.demarrageReelLe ?? mission.demarragePrevuLe;
    // Une mission qui vient de démarrer n'a pas encore de CRA à produire :
    // l'alerter serait signaler le fonctionnement normal.
    const demarreeAvant = moisDe(debut) <= decalerMois(moisControle, -MOIS_SANS_CRA_SUSPECT + 1);
    if (!demarreeAvant) continue;

    const siens = craParConsultant.get(mission.candidatId) ?? [];
    if (siens.length > 0) continue;

    // Aucun CRA sur les mois regardés : on cherche le dernier connu, pour
    // dire depuis quand le silence dure.
    silencieuses.add(mission.id);
    missionsSansCra.push({
      mission: etiquette(mission),
      dernierMois: null,
      moisDeSilence: MOIS_SANS_CRA_SUSPECT + 1,
    });
  }

  // --- Contrôle 1 : le CRA du mois clos ---
  const craDuMois = new Map(
    cra
      .filter((ligne) => ligne.mois === moisControle && ligne.candidatId)
      .map((ligne) => [ligne.candidatId!, ligne]),
  );

  const craManquants: AlerteCraManquant[] = [];

  for (const mission of missions) {
    // Déjà dit, et plus gravement, par le contrôle 5.
    if (silencieuses.has(mission.id)) continue;
    // La mission couvrait-elle le mois contrôlé ?
    if (!missionCouvreLeMois(mission, moisControle)) continue;

    const ligne = craDuMois.get(mission.candidatId);
    if (!ligne) {
      craManquants.push({ mission: etiquette(mission), mois: moisControle, etat: "ABSENT" });
      continue;
    }
    if (ligne.statut !== "VALIDE") {
      craManquants.push({ mission: etiquette(mission), mois: moisControle, etat: "SAISI" });
    }
  }

  // --- Contrôles 2 et 3 : le réalisé face au facturé ---
  const nonFactures: AlerteNonFacture[] = [];
  const ecarts: AlerteEcart[] = [];

  // La ventilation du mois contrôlé, sur TOUTES les missions du consultant
  // (règle 19) : un CRA non ventilable ne se compare à aucune facture.
  const missionsParConsultant = new Map<string, (typeof missions)[number][]>();
  for (const mission of missions) {
    const connues = missionsParConsultant.get(mission.candidatId) ?? [];
    connues.push(mission);
    missionsParConsultant.set(mission.candidatId, connues);
  }

  for (const [candidatId, ligne] of craDuMois) {
    if (ligne.statut !== "VALIDE") continue;

    const ventile = ventilerCra(ligne, missionsParConsultant.get(candidatId) ?? []);
    if (ventile.mission === null || ventile.tjmEuros === null) continue;

    const mission = missions.find((candidate) => candidate.id === ventile.mission!.id);
    if (!mission) continue;

    const attenduCentimes = caDunJour(ventile.tjmEuros, ligne.quantiteCentiemes);
    const sesFactures = factures.filter(
      (facture) =>
        facture.missionId === mission.id &&
        compteDansLesChiffres(facture) &&
        factureCouvreLeMois(facture, moisControle),
    );

    if (sesFactures.length === 0) {
      nonFactures.push({
        mission: etiquette(mission),
        mois: moisControle,
        joursCentiemes: ligne.quantiteCentiemes,
        attenduCentimes,
      });
      continue;
    }

    const factureCentimes = sesFactures.reduce(
      (total, facture) => total + facture.montantHtCentimes,
      0,
    );
    const ecart = ecartDeFacturation(attenduCentimes, factureCentimes);
    if (!ecart.significatif) continue;

    ecarts.push({
      mission: etiquette(mission),
      mois: moisControle,
      attenduCentimes,
      factureCentimes,
      ecartCentimes: ecart.centimes,
      ecartPourcent: ecart.pourcent,
      sousFacture: ecart.sousFacture,
      factures: sesFactures.map((facture) => ({ id: facture.id, numero: facture.numero })),
    });
  }

  // --- Contrôle 4 : les impayées échues ---
  const impayees: AlerteImpayee[] = factures
    .filter((facture) => {
      if (!compteDansLesChiffres(facture)) return false;
      if (!facture.echeanceLe || facture.echeanceLe >= maintenant) return false;
      return facture.montantTtcCentimes - facture.montantPayeCentimes > 0;
    })
    .map((facture) => ({
      factureId: facture.id,
      numero: facture.numero,
      compteNom: facture.compte?.nom ?? null,
      echeanceLe: facture.echeanceLe!,
      // En jours CIVILS : une créance « de 30 jours » ne doit pas en afficher
      // 31 le lendemain d'un changement d'heure.
      joursDeRetard: joursEntre(facture.echeanceLe!, maintenant),
      resteCentimes: facture.montantTtcCentimes - facture.montantPayeCentimes,
    }))
    // Du plus ancien au plus récent : c'est l'ordre dans lequel on relance.
    .sort((a, b) => b.joursDeRetard - a.joursDeRetard);

  return {
    moisControle,
    craManquants,
    nonFactures,
    ecarts,
    impayees,
    missionsSansCra,
    total:
      craManquants.length +
      nonFactures.length +
      ecarts.length +
      impayees.length +
      missionsSansCra.length,
  };
}

/**
 * La mission couvrait-elle ce mois, ne serait-ce qu'un jour ?
 *
 * Sans cette borne, une mission démarrée le 15 du mois suivant déclencherait
 * une alerte « CRA manquant » sur un mois pendant lequel elle n'existait pas.
 */
function missionCouvreLeMois(
  mission: {
    demarragePrevuLe: Date;
    demarrageReelLe: Date | null;
    finPrevueLe: Date | null;
    finReelleLe: Date | null;
    renouvellements: readonly { finPrevueLe: Date; signeLe: Date | null }[];
  },
  mois: Mois,
): boolean {
  const { debut, fin } = bornesDuMois(mois);
  const debutMission = mission.demarrageReelLe ?? mission.demarragePrevuLe;
  const finMission = mission.finReelleLe ?? finQuiFaitFoi(mission);

  return debutMission <= fin && (finMission === null || finMission >= debut);
}
