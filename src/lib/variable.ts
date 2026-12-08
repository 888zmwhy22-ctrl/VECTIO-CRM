/**
 * =============================================================================
 *  Le calcul du variable — fonctions pures (lot « Variable »)
 * =============================================================================
 *  Le service (`src/lib/services/variables.ts`) LIT ; ce fichier CALCULE, sans
 *  base, pour être testé ligne à ligne. Trois idées le gouvernent :
 *
 *  1. UNE PRIME SE GAGNE SUR DES JOURS RÉELLEMENT TRAVAILLÉS : le CRA validé
 *     d'abord, et pour un mois sans CRA, les factures rapprochées à la
 *     mission (leur quantité en jours, ou le montant HT ÷ le TJM en vigueur).
 *     Une estimation « jours ouvrés × occupation » ne sert qu'à deux choses :
 *     annoncer une date d'acquisition PRÉVUE, marquée « estimée », et déclarer
 *     une prime PERDUE quand une mission terminée est clairement restée sous
 *     le seuil. Elle ne rend JAMAIS une prime acquise.
 *  2. LE BARÈME EST CELUI DU JOUR DU D+, pour le poste qu'occupait ce jour-là
 *     le porteur figé au D+ (`porteurAuDPlusId`). Un BM passé BUM garde les
 *     primes gagnées comme BM.
 *  3. TOUT EST EN ENTIERS : centimes, centièmes de jour (règle 27).
 * =============================================================================
 */

import {
  baremeDuTrimestre,
  baremeEnVigueur,
  composanteActive,
  DELAI_CONFIRMATION_PAR_DEFAUT,
  JOURS_ACQUISITION_PAR_DEFAUT,
  palierAtteint,
  pourcent,
  euros,
  type BaremeLu,
  type ComposanteLue,
} from "@/lib/baremes";
import type { Calendrier } from "@/lib/calendrier";
import { bornesDuMois } from "@/lib/finance";
import type { Mois } from "@/lib/finance/valeurs";
import { tjmEnVigueur } from "@/lib/missions";
import { cleJour } from "@/lib/periodes";
import { periodesDePoste, posteEnVigueur, type AffectationPoste } from "@/lib/postes";
import type { TypeComposanteVariable } from "@/lib/referentiels";

// -----------------------------------------------------------------------------
//  Les données que le calcul attend
// -----------------------------------------------------------------------------

export type MissionDuVariable = {
  id: string;
  compteId: string;
  candidatId: string;
  porteurAuDPlusId: string | null;
  statut: string;
  motifFin: string | null;
  demarrageReelLe: Date | null;
  finReelleLe: Date | null;
  /** En pourcent ; vide = plein temps. */
  tauxOccupation: number | null;
  tjmVendu: number;
  renouvellements: readonly { prendEffetLe: Date; tjmVendu: number | null; signeLe: Date | null }[];
  /** Le compte était déclaré client avant le CRM : il ne s'« ouvre » pas. */
  compteDejaClientAvantCrm: boolean;
  /** Ce D+ a ouvert le compte (ligne de `ouvertures_de_compte`). */
  ouvreLeCompte: boolean;
};

/** Une facture (ou ses lignes) rapprochée à UNE mission, ramenée à un mois de prestation. */
export type FactureDuVariable = {
  mois: Mois;
  /** La quantité facturée en JOURS, en centièmes, quand la facture la donne. */
  quantiteJoursCentiemes: number | null;
  montantHtCentimes: number;
};

/**
 * D'où viennent les jours d'un mois, du plus fort au plus faible :
 * CORRIGE (une correction de « Variable à valider »), CRA validé, FACTURE,
 * THEORIQUE (jours ouvrés de la mission, fériés exclus, × occupation).
 */
export type SourceJours = "CORRIGE" | "CRA" | "FACTURE" | "THEORIQUE";
export type JoursDuMois = { mois: Mois; centiemes: number; source: SourceJours };

export type StatutPrime = "ACQUISE" | "EN_ATTENTE" | "PERDUE";

// -----------------------------------------------------------------------------
//  Les jours travaillés d'une mission
// -----------------------------------------------------------------------------

/** Une unité de facture qui compte des jours : « jour », « jours », « j », « day »… */
export function uniteEnJours(unite: string | null | undefined): boolean {
  if (!unite) return false;
  return /^(j|jh|jour|jours|jour\(s\)|journee|journée|journees|journées|day|days)$/i.test(unite.trim());
}

/**
 * Le mois de prestation d'une facture : le début de sa période si elle la
 * porte, sinon le mois PRÉCÉDANT son émission — une prestation se facture
 * presque toujours début du mois suivant (`factureCouvreLeMois`, même
 * convention). Seul le cumul compte pour atteindre le seuil ; ce mois ne fait
 * que dire QUAND la prime a été acquise, et éviter de compter deux fois un
 * mois déjà couvert par un CRA.
 */
export function moisDePrestation(facture: { emiseLe: Date; prestationDu: Date | null }): Mois {
  const repere = facture.prestationDu ?? new Date(facture.emiseLe.getFullYear(), facture.emiseLe.getMonth() - 1, 1);
  return `${repere.getFullYear()}-${String(repere.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Les jours travaillés d'une mission, mois par mois. Un mois qui a un CRA ne
 * lit QUE le CRA ; un mois sans CRA lit les factures. Facture sans quantité
 * en jours : montant HT ÷ TJM en vigueur à la fin du mois.
 */
export function joursTravailles(p: {
  mission: Pick<MissionDuVariable, "tjmVendu" | "renouvellements">;
  /** Les CRA VALIDÉS déjà ventilés sur cette mission. */
  cra: readonly { mois: Mois; centiemes: number }[];
  factures: readonly FactureDuVariable[];
  /**
   * VARIABLE SANS CRA (décision de Louis du 08/12/2026) : les jours théoriques
   * des mois CLOS de la mission, pour les mois sans CRA ni facture — une prime
   * ne reste jamais « en attente » faute de CRA.
   */
  theoriques?: readonly { mois: Mois; centiemes: number }[];
  /** Les corrections de « Variable à valider » : elles l'emportent sur tout. */
  corriges?: ReadonlyMap<string, number>;
}): JoursDuMois[] {
  const parMois = new Map<Mois, JoursDuMois>();
  for (const ligne of p.cra) {
    const existant = parMois.get(ligne.mois);
    parMois.set(ligne.mois, { mois: ligne.mois, centiemes: (existant?.centiemes ?? 0) + ligne.centiemes, source: "CRA" });
  }
  const moisCra = new Set(parMois.keys());
  for (const facture of p.factures) {
    if (moisCra.has(facture.mois)) continue;
    const tjm = tjmEnVigueur(p.mission, bornesDuMois(facture.mois).fin);
    // TJM en euros, montant en centimes : jours = HT / (TJM × 100), donc des
    // centièmes de jour = HT / TJM. Arrondi au centième, une seule fois.
    const centiemes =
      facture.quantiteJoursCentiemes ?? (tjm > 0 ? Math.round(facture.montantHtCentimes / tjm) : 0);
    const existant = parMois.get(facture.mois);
    parMois.set(facture.mois, { mois: facture.mois, centiemes: (existant?.centiemes ?? 0) + centiemes, source: "FACTURE" });
  }
  for (const ligne of p.theoriques ?? []) {
    if (!parMois.has(ligne.mois)) parMois.set(ligne.mois, { mois: ligne.mois, centiemes: ligne.centiemes, source: "THEORIQUE" });
  }
  for (const [mois, centiemes] of p.corriges ?? []) {
    parMois.set(mois as Mois, { mois: mois as Mois, centiemes, source: "CORRIGE" });
  }
  return [...parMois.values()].sort((a, b) => a.mois.localeCompare(b.mois));
}

/**
 * Les jours THÉORIQUES d'une mission, mois par mois, jusqu'au mois `jusquA`
 * compris : chaque jour ouvré (fériés exclus) entre le D+ et la fin réelle,
 * × le taux d'occupation, en centièmes, arrondi une fois par mois. Rien pour
 * une mission annulée ou pas encore démarrée. Le même calcul que le CRA
 * théorique de l'espace Finance, à la granularité du mois.
 */
export function joursTheoriques(p: {
  mission: Pick<MissionDuVariable, "statut" | "demarrageReelLe" | "finReelleLe" | "tauxOccupation">;
  jusquA: Mois;
  calendrier: Calendrier;
}): { mois: Mois; centiemes: number }[] {
  const { mission } = p;
  if (mission.statut === "ANNULEE_AVANT_DEMARRAGE" || !mission.demarrageReelLe) return [];
  const debut = cleJour(mission.demarrageReelLe);
  const fin = mission.finReelleLe ? cleJour(mission.finReelleLe) : null;
  const taux = mission.tauxOccupation ?? 100;
  const resultat: { mois: Mois; centiemes: number }[] = [];
  let mois = debut.slice(0, 7) as Mois;
  while (mois <= p.jusquA && (!fin || mois <= fin.slice(0, 7))) {
    const bornes = bornesDuMois(mois);
    const du = cleJour(bornes.debut) > debut ? cleJour(bornes.debut) : debut;
    const au = fin && fin < cleJour(bornes.fin) ? fin : cleJour(bornes.fin);
    const centiemes = Math.round(p.calendrier.joursOuvres(du, au) * taux);
    if (centiemes > 0) resultat.push({ mois, centiemes });
    const suivant = new Date(bornes.fin);
    suivant.setDate(suivant.getDate() + 1);
    mois = cleJour(suivant).slice(0, 7) as Mois;
  }
  return resultat;
}

// -----------------------------------------------------------------------------
//  L'acquisition d'un démarrage
// -----------------------------------------------------------------------------

export type EtatDemarrage = {
  statut: StatutPrime;
  /** Le mois où le cumul a franchi le seuil. */
  acquisLe: Mois | null;
  cumulCentiemes: number;
  seuilJours: number;
  /** Date d'acquisition PRÉVUE, toujours estimée, jamais une acquisition. */
  prevueLe: string | null;
  motif: string | null;
};

/**
 * Où en est un D+ : acquis (le cumul réel a franchi le seuil), perdu, ou en
 * attente — avec une date prévue estimée.
 *
 * PERDU dans trois cas seulement : période d'essai rompue (toujours, même au-
 * delà du seuil), mission annulée, ou mission TERMINÉE dont l'estimation
 * jours ouvrés × occupation reste sous le seuil. Une mission terminée qui
 * l'atteint en estimation reste EN ATTENTE des CRA ou des factures.
 */
export function etatDuDemarrage(p: {
  mission: MissionDuVariable;
  jours: readonly JoursDuMois[];
  seuilJours: number;
  calendrier: Calendrier;
  aujourdhui: string;
}): EtatDemarrage {
  const seuilCentiemes = p.seuilJours * 100;
  const base = { seuilJours: p.seuilJours, acquisLe: null, prevueLe: null } as const;
  const cumulTotal = p.jours.reduce((total, ligne) => total + ligne.centiemes, 0);

  if (p.mission.motifFin === "RUPTURE_PERIODE_ESSAI") {
    return { ...base, statut: "PERDUE", cumulCentiemes: cumulTotal, motif: "Période d'essai rompue" };
  }
  if (p.mission.statut === "ANNULEE_AVANT_DEMARRAGE" || !p.mission.demarrageReelLe) {
    return { ...base, statut: "PERDUE", cumulCentiemes: cumulTotal, motif: "Mission annulée" };
  }

  let cumul = 0;
  for (const ligne of p.jours) {
    cumul += ligne.centiemes;
    if (cumul >= seuilCentiemes) {
      return { ...base, statut: "ACQUISE", acquisLe: ligne.mois, cumulCentiemes: cumulTotal, motif: null };
    }
  }

  const debut = cleJour(p.mission.demarrageReelLe);
  const taux = (p.mission.tauxOccupation ?? 100) / 100;

  if (p.mission.finReelleLe) {
    const estimation = p.calendrier.joursOuvres(debut, cleJour(p.mission.finReelleLe)) * taux;
    if (estimation < p.seuilJours) {
      return {
        ...base,
        statut: "PERDUE",
        cumulCentiemes: cumul,
        motif: `Mission arrêtée avant ${p.seuilJours} jours travaillés`,
      };
    }
    return { ...base, statut: "EN_ATTENTE", cumulCentiemes: cumul, motif: "Mission terminée ce mois-ci : ses jours se comptent à la clôture du mois" };
  }

  return {
    ...base,
    statut: "EN_ATTENTE",
    cumulCentiemes: cumul,
    prevueLe: datePrevue({ debut, dernierMois: p.jours.at(-1)?.mois ?? null, cumul, seuilCentiemes, taux, calendrier: p.calendrier, aujourdhui: p.aujourdhui }),
    motif: null,
  };
}

/**
 * Le jour où le seuil devrait être atteint, au rythme jours ouvrés ×
 * occupation, à partir de ce qui est déjà compté. ESTIMÉE : elle ne sert qu'à
 * l'affichage (« acquisition prévue en mars, estimée »).
 */
function datePrevue(p: {
  debut: string;
  dernierMois: Mois | null;
  cumul: number;
  seuilCentiemes: number;
  taux: number;
  calendrier: Calendrier;
  aujourdhui: string;
}): string | null {
  if (p.taux <= 0) return null;
  // On repart du lendemain du dernier mois compté, ou du D+.
  let jour = p.debut;
  if (p.dernierMois) {
    const lendemain = new Date(bornesDuMois(p.dernierMois).fin);
    lendemain.setDate(lendemain.getDate() + 1);
    const cle = cleJour(lendemain);
    if (cle > jour) jour = cle;
  }
  let reste = (p.seuilCentiemes - p.cumul) / 100;
  // Garde-fou : deux ans de jours ouvrés suffisent à n'importe quel seuil.
  for (let n = 0; n < 800 && reste > 0; n += 1) {
    if (p.calendrier.estOuvre(jour)) reste -= p.taux;
    if (reste <= 0) return jour < p.aujourdhui ? p.aujourdhui : jour;
    const suivant = new Date(`${jour}T12:00:00`);
    suivant.setDate(suivant.getDate() + 1);
    jour = cleJour(suivant);
  }
  return null;
}

// -----------------------------------------------------------------------------
//  Les primes d'un démarrage : D+, ouverture, confirmation
// -----------------------------------------------------------------------------

export type LigneVariable = {
  /** Clé stable d'une ligne : c'est elle que la validation fige, une fois. */
  cle: string;
  personneId: string;
  type: TypeComposanteVariable;
  /** Le jour de l'événement (le D+), « AAAA-MM-JJ ». */
  evenementLe: string;
  missionId: string | null;
  compteId: string | null;
  candidatId: string | null;
  posteId: string | null;
  baremeId: string | null;
  montantCentimes: number;
  statut: StatutPrime;
  acquisLe: Mois | null;
  prevueLe: string | null;
  cumulCentiemes: number | null;
  seuilJours: number | null;
  motif: string | null;
  /** Ce que dit la ligne en plus de son montant (« 3 D+ acquis · palier 2 »). */
  detail?: string | null;
  /** Bonus : ce que la ligne vaudrait si tous les D+ en attente étaient acquis. */
  potentielCentimes?: number | null;  /**
   * Lot B : le mois de paie d'une prime acquise — le mois qui suit la fin du
   * trimestre d'acquisition. Absent, la prime se paie dès son mois
   * d'acquisition (règle d'avant, gardée pour les anciens barèmes).
   */
  payableLe?: Mois | null;
};

/**
 * La confirmation de compte : est-ce que CE D+ confirme le compte ? Second D+
 * du compte (dans l'ordre des dates), même porteur au D+ que le premier, dans
 * le délai qui suit le premier, et pendant que la première mission est
 * toujours en cours. Le premier D+ doit avoir OUVERT le compte : un compte
 * déjà client avant le CRM ne s'ouvre pas, donc ne se confirme pas.
 */
export function confirmeLeCompte(
  mission: MissionDuVariable,
  missionsDuCompte: readonly MissionDuVariable[],
  delaiMois: number,
): boolean {
  if (!mission.demarrageReelLe || !mission.porteurAuDPlusId) return false;
  const demarrees = missionsDuCompte
    .filter((autre) => autre.demarrageReelLe && autre.statut !== "ANNULEE_AVANT_DEMARRAGE")
    .sort((a, b) => a.demarrageReelLe!.getTime() - b.demarrageReelLe!.getTime() || a.id.localeCompare(b.id));
  if (demarrees[1]?.id !== mission.id) return false;

  const premiere = demarrees[0];
  if (!premiere.ouvreLeCompte || premiere.compteDejaClientAvantCrm) return false;
  if (premiere.porteurAuDPlusId !== mission.porteurAuDPlusId) return false;

  const limite = new Date(premiere.demarrageReelLe!);
  limite.setMonth(limite.getMonth() + delaiMois);
  if (mission.demarrageReelLe > limite) return false;

  // « Toujours en cours » au jour du second D+.
  return premiere.finReelleLe === null || premiere.finReelleLe > mission.demarrageReelLe;
}

/**
 * Les lignes de primes de démarrage de toutes ces missions. Chacune revient
 * au porteur au D+, selon le barème de SON poste au jour du D+. Rend aussi
 * l'état de chaque démarrage : le bonus trimestriel le relit.
 */
export function primesDeDemarrage(p: {
  missions: readonly MissionDuVariable[];
  joursParMission: ReadonlyMap<string, readonly JoursDuMois[]>;
  postes: ReadonlyMap<string, readonly AffectationPoste[]>;
  baremes: ReadonlyMap<string, readonly BaremeLu[]>;
  calendrier: Calendrier;
  aujourdhui: string;
}): { lignes: LigneVariable[]; etats: Map<string, EtatDemarrage & { personneId: string; jourDPlus: string; posteId: string | null }> } {
  const lignes: LigneVariable[] = [];
  const etats = new Map<string, EtatDemarrage & { personneId: string; jourDPlus: string; posteId: string | null }>();
  const parCompte = new Map<string, MissionDuVariable[]>();
  for (const mission of p.missions) {
    parCompte.set(mission.compteId, [...(parCompte.get(mission.compteId) ?? []), mission]);
  }

  for (const mission of p.missions) {
    const personneId = mission.porteurAuDPlusId;
    if (!personneId || !mission.demarrageReelLe) continue;
    const jourDPlus = cleJour(mission.demarrageReelLe);
    const posteId = posteEnVigueur(p.postes.get(personneId) ?? [], jourDPlus);
    const bareme = posteId ? baremeEnVigueur(p.baremes.get(posteId) ?? [], jourDPlus) : null;

    const demarrage = composanteActive(bareme, "PRIME_DEMARRAGE");
    const ouverture = composanteActive(bareme, "PRIME_OUVERTURE");
    // Lot B : un barème qui dit une durée en MOIS suit la règle des trois mois
    // (acquise au jour anniversaire, payée le mois qui suit la fin du
    // trimestre) ; un ancien barème garde ses jours travaillés.
    const moisAcquisition = demarrage?.moisAcquisition ?? ouverture?.moisAcquisition ?? null;
    let payableLe: Mois | null = null;
    let detail: string | null = null;
    let etat: EtatDemarrage;
    if (moisAcquisition !== null) {
      const parDuree = etatApresDuree({ mission, moisAcquisition, aujourdhui: p.aujourdhui });
      etat = parDuree;
      if (mission.motifFin === "RUPTURE_PERIODE_ESSAI") {
        etat = { ...parDuree, statut: "PERDUE", acquisLe: null, prevueLe: null, motif: "Période d'essai rompue" };
      } else if (parDuree.statut === "ACQUISE" && parDuree.acquisLeJour) {
        payableLe = moisDePaiement(parDuree.acquisLeJour);
        detail = `${moisAcquisition} mois le ${jourLisible(parDuree.acquisLeJour)} · payée avec la paie de ${moisLisible(payableLe)}`;
      } else if (parDuree.statut === "EN_ATTENTE" && parDuree.prevueLe) {
        detail = `${moisAcquisition} mois le ${jourLisible(parDuree.prevueLe)} · payée avec la paie de ${moisLisible(moisDePaiement(parDuree.prevueLe))}`;
      }
    } else {
      etat = etatDuDemarrage({
        mission,
        jours: p.joursParMission.get(mission.id) ?? [],
        seuilJours: demarrage?.joursAcquisition ?? JOURS_ACQUISITION_PAR_DEFAUT,
        calendrier: p.calendrier,
        aujourdhui: p.aujourdhui,
      });
    }
    etats.set(mission.id, { ...etat, personneId, jourDPlus, posteId });

    const ligne = (type: TypeComposanteVariable, prefixe: string, montantCentimes: number): LigneVariable => ({
      cle: `${prefixe}:${mission.id}`,
      personneId,
      type,
      evenementLe: jourDPlus,
      missionId: mission.id,
      compteId: mission.compteId,
      candidatId: mission.candidatId,
      posteId,
      baremeId: bareme?.id ?? null,
      montantCentimes,
      statut: etat.statut,
      acquisLe: etat.acquisLe,
      prevueLe: etat.prevueLe,
      cumulCentiemes: etat.cumulCentiemes,
      seuilJours: moisAcquisition !== null ? null : etat.seuilJours,
      motif: etat.motif,
      ...(moisAcquisition !== null ? { payableLe, detail, cumulCentiemes: null } : {}),
    });

    if (demarrage) lignes.push(ligne("PRIME_DEMARRAGE", "DPLUS", demarrage.montantCentimes ?? 0));

    if (ouverture && mission.ouvreLeCompte && !mission.compteDejaClientAvantCrm) {
      lignes.push(ligne("PRIME_OUVERTURE", "OUVERTURE", ouverture.montantCentimes ?? 0));
    }

    const confirmation = composanteActive(bareme, "PRIME_CONFIRMATION");
    if (
      confirmation &&
      confirmeLeCompte(mission, parCompte.get(mission.compteId) ?? [], confirmation.delaiMois ?? DELAI_CONFIRMATION_PAR_DEFAUT)
    ) {
      lignes.push(ligne("PRIME_CONFIRMATION", "CONFIRMATION", confirmation.montantCentimes ?? 0));
    }
  }
  return { lignes, etats };
}

// -----------------------------------------------------------------------------
//  Lot B — le variable du Business Manager (décisions de Louis du 08/12/2026)
// -----------------------------------------------------------------------------

/** « AAAA-MM-JJ » + n mois, même jour (le 31 janvier + 1 mois = le 3 mars, comme `setMonth`). */
export function jourPlusMois(jour: string, mois: number): string {
  const date = new Date(`${jour}T12:00:00`);
  date.setMonth(date.getMonth() + mois);
  return cleJour(date);
}

/**
 * LE MOIS DE PAIE D'UNE PRIME ACQUISE LE `jour` : le mois qui suit la fin du
 * trimestre où elle est acquise. Exemple de Louis : un D+ le 1er mars atteint
 * trois mois le 1er juin (2e trimestre) ; le trimestre se clôt le 30 juin, la
 * prime part avec la paie de juillet.
 */
export function moisDePaiement(jour: string): Mois {
  const annee = Number(jour.slice(0, 4));
  const mois = Number(jour.slice(5, 7));
  const finDeTrimestre = Math.ceil(mois / 3) * 3;
  const suivant = finDeTrimestre + 1;
  return suivant > 12 ? `${annee + 1}-01` : `${annee}-${String(suivant).padStart(2, "0")}`;
}

/**
 * Où en est un D+ quand la prime s'acquiert à une DURÉE de mission (lot B) :
 * acquise le jour où la mission atteint `moisAcquisition` mois, si elle n'a
 * pas pris fin avant ; perdue si elle s'arrête avant ; sinon en attente, avec
 * la date d'acquisition — certaine, pas estimée : elle ne dépend que du
 * calendrier.
 */
export function etatApresDuree(p: {
  mission: MissionDuVariable;
  moisAcquisition: number;
  aujourdhui: string;
}): EtatDemarrage & { acquisLeJour: string | null } {
  const base = { seuilJours: 0, cumulCentiemes: 0, acquisLe: null, prevueLe: null, acquisLeJour: null } as const;
  if (p.mission.statut === "ANNULEE_AVANT_DEMARRAGE" || !p.mission.demarrageReelLe) {
    return { ...base, statut: "PERDUE", motif: "Mission annulée" };
  }
  const echeance = jourPlusMois(cleJour(p.mission.demarrageReelLe), p.moisAcquisition);
  // La mission doit être en cours LE JOUR de l'échéance : finie la veille, elle
  // n'a pas duré trois mois.
  if (p.mission.finReelleLe && cleJour(p.mission.finReelleLe) < echeance) {
    return { ...base, statut: "PERDUE", motif: `Mission arrêtée avant ${p.moisAcquisition} mois` };
  }
  if (echeance <= p.aujourdhui) {
    return { ...base, statut: "ACQUISE", acquisLe: echeance.slice(0, 7) as Mois, acquisLeJour: echeance, motif: null };
  }
  return { ...base, statut: "EN_ATTENTE", prevueLe: echeance, motif: null };
}

/**
 * LES PALIERS DE CONSULTANTS EN MISSION (lot B) : le jour où le nombre de
 * consultants SIMULTANÉMENT en mission sur un périmètre atteint chaque
 * multiple de `pas` POUR LA PREMIÈRE FOIS. Un consultant compte une fois, même
 * s'il a deux missions qui se chevauchent. Rend les seuils atteints et leur
 * premier jour, jusqu'à `aujourdhui`.
 */
export function premiersPaliers(p: {
  missions: readonly { candidatId: string; debut: string; fin: string | null }[];
  pas: number;
  aujourdhui: string;
}): { seuil: number; jour: string; nombre: number }[] {
  if (p.pas <= 0) return [];
  // Les périodes de chaque consultant, fusionnées.
  const parConsultant = new Map<string, { debut: string; fin: string }[]>();
  for (const mission of p.missions) {
    if (mission.debut > p.aujourdhui) continue;
    const fin = mission.fin === null || mission.fin > p.aujourdhui ? p.aujourdhui : mission.fin;
    if (fin < mission.debut) continue;
    parConsultant.set(mission.candidatId, [...(parConsultant.get(mission.candidatId) ?? []), { debut: mission.debut, fin }]);
  }
  const evenements: { jour: string; delta: number }[] = [];
  for (const periodes of parConsultant.values()) {
    periodes.sort((a, b) => a.debut.localeCompare(b.debut));
    let courante: { debut: string; fin: string } | null = null;
    const fusionnees: { debut: string; fin: string }[] = [];
    for (const periode of periodes) {
      if (courante && periode.debut <= lendemain(courante.fin)) {
        if (periode.fin > courante.fin) courante.fin = periode.fin;
      } else {
        if (courante) fusionnees.push(courante);
        courante = { ...periode };
      }
    }
    if (courante) fusionnees.push(courante);
    for (const periode of fusionnees) {
      evenements.push({ jour: periode.debut, delta: 1 });
      evenements.push({ jour: lendemain(periode.fin), delta: -1 });
    }
  }
  // Le même jour, les sorties d'abord : un consultant qui part la veille
  // d'une arrivée n'est pas « simultané » avec elle.
  evenements.sort((a, b) => a.jour.localeCompare(b.jour) || a.delta - b.delta);
  const atteints: { seuil: number; jour: string; nombre: number }[] = [];
  let nombre = 0;
  let prochain = p.pas;
  let i = 0;
  while (i < evenements.length) {
    const jour = evenements[i].jour;
    while (i < evenements.length && evenements[i].jour === jour) {
      nombre += evenements[i].delta;
      i += 1;
    }
    while (nombre >= prochain && jour <= p.aujourdhui) {
      atteints.push({ seuil: prochain, jour, nombre });
      prochain += p.pas;
    }
  }
  return atteints;
}

/**
 * LES LIGNES DES PALIERS DE CONSULTANTS (lot B) : une prime par palier
 * atteint pour la première fois, si le barème du poste de la personne, CE
 * JOUR-LÀ, porte la composante active. Un palier atteint avant le barème ne
 * paie rien et ne se rejoue pas : le suivant reste le prochain multiple.
 */
export function lignesDePaliers(p: {
  personneId: string;
  missions: readonly { candidatId: string; debut: string; fin: string | null }[];
  affectations: readonly AffectationPoste[];
  baremes: ReadonlyMap<string, readonly BaremeLu[]>;
  aujourdhui: string;
}): LigneVariable[] {
  const posteDuJour = posteEnVigueur(p.affectations, p.aujourdhui);
  const baremeDuJour = posteDuJour ? baremeEnVigueur(p.baremes.get(posteDuJour) ?? [], p.aujourdhui) : null;
  const pas = composanteActive(baremeDuJour, "PALIER_CONSULTANTS")?.pasConsultants ?? null;
  if (!pas) return [];
  const lignes: LigneVariable[] = [];
  for (const palier of premiersPaliers({ missions: p.missions, pas, aujourdhui: p.aujourdhui })) {
    const posteId = posteEnVigueur(p.affectations, palier.jour);
    const bareme = posteId ? baremeEnVigueur(p.baremes.get(posteId) ?? [], palier.jour) : null;
    const composante = composanteActive(bareme, "PALIER_CONSULTANTS");
    if (!composante) continue;
    const payableLe = moisDePaiement(palier.jour);
    lignes.push({
      cle: `PALIER:${p.personneId}:${palier.seuil}`,
      personneId: p.personneId,
      type: "PALIER_CONSULTANTS",
      evenementLe: palier.jour,
      missionId: null,
      compteId: null,
      candidatId: null,
      posteId,
      baremeId: bareme?.id ?? null,
      montantCentimes: composante.montantCentimes ?? 0,
      statut: "ACQUISE",
      acquisLe: palier.jour.slice(0, 7) as Mois,
      prevueLe: null,
      cumulCentiemes: null,
      seuilJours: null,
      motif: null,
      detail: `${palier.seuil} consultants en mission le ${jourLisible(palier.jour)} · payée avec la paie de ${moisLisible(payableLe)}`,
      payableLe,
    });
  }
  return lignes;
}

const NOMS_DES_MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « juillet 2026 ». */
export function moisLisible(mois: Mois): string {
  return `${NOMS_DES_MOIS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;
}

/** « 01/06/2026 ». */
function jourLisible(jour: string): string {
  return `${jour.slice(8, 10)}/${jour.slice(5, 7)}/${jour.slice(0, 4)}`;
}

// -----------------------------------------------------------------------------
//  Les composantes trimestrielles
// -----------------------------------------------------------------------------

export type Trimestre = { cle: string; debut: string; fin: string };

/** Les quatre trimestres d'une année : « 2026-T1 », du 1er janvier au 31 mars… */
export function trimestresDeLAnnee(annee: number): Trimestre[] {
  const fins = ["03-31", "06-30", "09-30", "12-31"];
  return fins.map((fin, rang) => ({
    cle: `${annee}-T${rang + 1}`,
    debut: `${annee}-${String(rang * 3 + 1).padStart(2, "0")}-01`,
    fin: `${annee}-${fin}`,
  }));
}

/**
 * Un SEGMENT : la part d'un trimestre passée sous un même poste. Presque
 * toujours le trimestre entier ; deux segments quand le poste change en cours
 * de trimestre — la marge ne compte qu'à partir du nouveau poste, les D+
 * d'avant restent comptés sous l'ancien. Le barème est celui du PREMIER jour
 * du trimestre, pour chaque poste.
 */
export type Segment = { trimestre: Trimestre; posteId: string; bareme: BaremeLu; du: string; au: string };

export function segmentsDuTrimestre(
  trimestre: Trimestre,
  affectations: readonly AffectationPoste[],
  baremes: ReadonlyMap<string, readonly BaremeLu[]>,
): Segment[] {
  const segments: Segment[] = [];
  for (const periode of periodesDePoste(affectations)) {
    if (!periode.posteId) continue;
    const du = periode.du > trimestre.debut ? periode.du : trimestre.debut;
    const au = periode.au === null || periode.au > trimestre.fin ? trimestre.fin : periode.au;
    if (du > au) continue;
    const bareme = baremeDuTrimestre(baremes.get(periode.posteId) ?? [], trimestre.debut);
    if (bareme) segments.push({ trimestre, posteId: periode.posteId, bareme, du, au });
  }
  return segments;
}

/** Ce que le service a lu pour un segment. `null` = non demandé par le barème. */
export type DonneesSegment = {
  /** Le trimestre est terminé (aujourd'hui en est au-delà). */
  termine: boolean;
  /** Marge réelle du périmètre sur le segment : un montant, ou ce qui manque pour la connaître. */
  marge: { centimes: number; complete: boolean; manquants: string[] } | null;
  /** Même période un an plus tôt, pour information. */
  margeN1Centimes: number | null;
  objectifMargeCentimes: number | null;
  etp: { debutCentiemes: number; finCentiemes: number; objectifCentiemes: number | null } | null;
  /** Jours ouvrés d'intercontrat imputés à la personne sur le segment. */
  joursIntercontrat: number | null;
};

/** Le montant d'un palier : fixe, ou un pourcentage de la marge du segment. */
function montantDuPalier(palier: { montantCentimes: number | null; tauxCentiemes: number | null }, margeCentimes: number): number {
  if (palier.montantCentimes !== null) return palier.montantCentimes;
  return Math.max(0, Math.round((margeCentimes * (palier.tauxCentiemes ?? 0)) / 10_000));
}

/** Le dernier mois « AAAA-MM » d'un jour « AAAA-MM-JJ ». */
const moisDe = (jour: string): Mois => jour.slice(0, 7);

/**
 * Les lignes trimestrielles d'une personne sur un segment : bonus par
 * paliers (avec la modulation d'intercontrat), pourcentage de marge,
 * croissance organique, croissance financière.
 */
export function lignesDuSegment(p: {
  personneId: string;
  segment: Segment;
  donnees: DonneesSegment;
  /** Les états des D+ de la personne (`primesDeDemarrage`). */
  demarrages: readonly (EtatDemarrage & { jourDPlus: string })[];
}): LigneVariable[] {
  const { segment, donnees } = p;
  const { trimestre } = segment;
  const lignes: LigneVariable[] = [];
  const base = (type: TypeComposanteVariable, prefixe: string) => ({
    cle: `${prefixe}:${p.personneId}:${trimestre.cle}:${segment.posteId}`,
    personneId: p.personneId,
    type,
    evenementLe: trimestre.fin,
    missionId: null,
    compteId: null,
    candidatId: null,
    posteId: segment.posteId,
    baremeId: segment.bareme.id,
    prevueLe: null,
    cumulCentiemes: null,
    seuilJours: null,
  });

  // --- Le bonus par paliers, et sa modulation -------------------------------
  const bonus = composanteActive(segment.bareme, "BONUS_TRIMESTRIEL");
  if (bonus) {
    const duSegment = p.demarrages.filter((etat) => etat.jourDPlus >= segment.du && etat.jourDPlus <= segment.au);
    const acquis = duSegment.filter((etat) => etat.statut === "ACQUISE");
    const enAttente = duSegment.filter((etat) => etat.statut === "EN_ATTENTE");
    let montant = palierAtteint(bonus.paliers, acquis.length)?.montantCentimes ?? 0;
    let potentiel = palierAtteint(bonus.paliers, acquis.length + enAttente.length)?.montantCentimes ?? 0;

    const details = [`${acquis.length} D+ acquis`, enAttente.length > 0 ? `${enAttente.length} en attente` : null];
    const modulation = composanteActive(segment.bareme, "MODULATION_INTERCONTRAT");
    if (modulation && donnees.joursIntercontrat !== null && donnees.joursIntercontrat > (modulation.seuilJours ?? 0)) {
      // Jamais sous zéro, et les primes de D+ ne sont pas touchées : seule
      // cette ligne se réduit.
      const garde = Math.max(0, 10_000 - (modulation.tauxCentiemes ?? 0));
      montant = Math.round((montant * garde) / 10_000);
      potentiel = Math.round((potentiel * garde) / 10_000);
      details.push(`réduit de ${pourcent(modulation.tauxCentiemes ?? 0)} : ${donnees.joursIntercontrat} jours d'intercontrat`);
    }

    // Le mois d'acquisition : la fin du trimestre, ou plus tard si le dernier
    // D+ compté n'a franchi ses jours qu'ensuite (le palier monte alors, et la
    // validation suivante régularise la différence).
    const acquisLe = [moisDe(trimestre.fin), ...acquis.map((etat) => etat.acquisLe ?? "")].sort().at(-1) ?? null;
    const statut: StatutPrime = !donnees.termine
      ? "EN_ATTENTE"
      : montant > 0
        ? "ACQUISE"
        : potentiel > 0
          ? "EN_ATTENTE"
          : "PERDUE";
    lignes.push({
      ...base("BONUS_TRIMESTRIEL", "BONUS"),
      montantCentimes: montant,
      potentielCentimes: potentiel,
      statut,
      acquisLe: statut === "ACQUISE" ? acquisLe : null,
      motif: statut === "PERDUE" ? "Aucun palier atteint" : !donnees.termine ? "Trimestre en cours" : null,
      detail: details.filter(Boolean).join(" · "),
    });
  }

  // --- Les composantes sur la marge ------------------------------------------
  const marge = donnees.marge;
  const margeConnue = marge !== null && marge.complete && marge.manquants.length === 0;
  const statutMarge = (montant: number): { statut: StatutPrime; motif: string | null } => {
    if (!donnees.termine) return { statut: "EN_ATTENTE", motif: "Trimestre en cours" };
    if (!margeConnue) {
      return {
        statut: "EN_ATTENTE",
        motif: marge && marge.manquants.length > 0 ? "Coûts non renseignés" : "Mois pas encore clos",
      };
    }
    return montant > 0 ? { statut: "ACQUISE", motif: null } : { statut: "PERDUE", motif: null };
  };

  const pourcentageMarge = composanteActive(segment.bareme, "MARGE_PERIMETRE");
  if (pourcentageMarge && marge) {
    const assiette = Math.max(0, marge.centimes - (pourcentageMarge.seuilCentimes ?? 0));
    const montant = Math.round((assiette * (pourcentageMarge.tauxCentiemes ?? 0)) / 10_000);
    const etat = statutMarge(montant);
    lignes.push({
      ...base("MARGE_PERIMETRE", "MARGE"),
      montantCentimes: montant,
      statut: etat.statut,
      acquisLe: etat.statut === "ACQUISE" ? moisDe(trimestre.fin) : null,
      motif: etat.motif ?? (montant === 0 ? "Marge sous le seuil" : null),
      detail: `${pourcent(pourcentageMarge.tauxCentiemes ?? 0)} de ${euros(assiette)}${
        pourcentageMarge.seuilCentimes ? ` (marge ${euros(marge.centimes)} − seuil ${euros(pourcentageMarge.seuilCentimes)})` : ""
      }`,
    });
  }

  const parPaliers = (
    composante: ComposanteLue,
    type: "CROISSANCE_ORGANIQUE" | "CROISSANCE_FINANCIERE",
    prefixe: string,
    atteinte: { centiemes: number | null; detail: string; nonApplicable: string | null },
  ) => {
    if (atteinte.nonApplicable || atteinte.centiemes === null) {
      lignes.push({
        ...base(type, prefixe),
        montantCentimes: 0,
        statut: donnees.termine ? "PERDUE" : "EN_ATTENTE",
        acquisLe: null,
        motif: atteinte.nonApplicable,
        detail: atteinte.detail,
      });
      return;
    }
    const palier = palierAtteint(composante.paliers, atteinte.centiemes);
    const montant = palier ? montantDuPalier(palier, marge?.centimes ?? 0) : 0;
    // Un palier en POURCENTAGE de la marge attend que la marge soit connue ;
    // un palier en montant fixe sur la croissance organique, non.
    const dependDeLaMarge = type === "CROISSANCE_FINANCIERE" || (palier?.tauxCentiemes ?? null) !== null;
    const etat = dependDeLaMarge
      ? statutMarge(montant)
      : donnees.termine
        ? { statut: (montant > 0 ? "ACQUISE" : "PERDUE") as StatutPrime, motif: null }
        : { statut: "EN_ATTENTE" as StatutPrime, motif: "Trimestre en cours" };
    lignes.push({
      ...base(type, prefixe),
      montantCentimes: montant,
      statut: etat.statut,
      acquisLe: etat.statut === "ACQUISE" ? moisDe(trimestre.fin) : null,
      motif: etat.motif ?? (palier ? null : "Aucun palier atteint"),
      detail: atteinte.detail,
    });
  };

  const organique = composanteActive(segment.bareme, "CROISSANCE_ORGANIQUE");
  if (organique && donnees.etp) {
    parPaliers(organique, "CROISSANCE_ORGANIQUE", "ORGANIQUE", atteinteOrganique(donnees.etp));
  }

  const financiere = composanteActive(segment.bareme, "CROISSANCE_FINANCIERE");
  if (financiere && marge) {
    const objectif = donnees.objectifMargeCentimes;
    const n1 = donnees.margeN1Centimes === null ? "" : ` · l'an passé ${euros(donnees.margeN1Centimes)}`;
    parPaliers(financiere, "CROISSANCE_FINANCIERE", "FINANCIERE", {
      centiemes: objectif && objectif > 0 ? Math.floor((marge.centimes * 10_000) / objectif) : null,
      nonApplicable: objectif && objectif > 0 ? null : "Aucun objectif de marge",
      detail: `marge ${euros(marge.centimes)} pour un objectif de ${objectif ? euros(objectif) : "—"}${n1}`,
    });
  }

  return lignes;
}

/**
 * L'atteinte de la croissance organique : (ETP fin − ETP début) ÷ (objectif −
 * ETP début), en centièmes de pourcent (100 % → 10000). Un objectif qui ne
 * dépasse pas le niveau de départ n'a pas de sens : « objectif non
 * applicable », et aucun palier.
 */
export function atteinteOrganique(etp: { debutCentiemes: number; finCentiemes: number; objectifCentiemes: number | null }): {
  centiemes: number | null;
  detail: string;
  nonApplicable: string | null;
} {
  const enEtp = (centiemes: number) => (centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  const detail = `ETP ${enEtp(etp.debutCentiemes)} → ${enEtp(etp.finCentiemes)}, objectif ${
    etp.objectifCentiemes === null ? "—" : enEtp(etp.objectifCentiemes)
  }`;
  if (etp.objectifCentiemes === null) return { centiemes: null, detail, nonApplicable: "Aucun objectif d'ETP" };
  const ecartVise = etp.objectifCentiemes - etp.debutCentiemes;
  if (ecartVise <= 0) return { centiemes: null, detail, nonApplicable: "Objectif non applicable" };
  return {
    centiemes: Math.floor(((etp.finCentiemes - etp.debutCentiemes) * 10_000) / ecartVise),
    detail,
    nonApplicable: null,
  };
}

// -----------------------------------------------------------------------------
//  L'intercontrat imputé, pour la modulation
// -----------------------------------------------------------------------------

/** Une fin de mission qui met fin au contrat : pas d'intercontrat ensuite. */
const FINS_SANS_INTERCONTRAT = new Set(["DEPART_CONSULTANT", "RUPTURE_PERIODE_ESSAI"]);

/**
 * Les jours OUVRÉS d'intercontrat de chaque porteur entre deux jours. Un jour
 * sans mission d'un consultant SALARIÉ est imputé au porteur de sa dernière
 * mission terminée — même règle que le coût d'intercontrat de la marge
 * réelle. Rien avant la première mission ; rien après un départ ou une
 * période d'essai rompue (le CRM ne connaît pas autrement la fin d'un
 * contrat de travail).
 */
export function joursIntercontratImputes(p: {
  consultants: readonly {
    salarie: boolean;
    missions: readonly { proprietaireId: string | null; debut: Date; fin: Date | null; motifFin: string | null }[];
  }[];
  du: string;
  au: string;
  calendrier: Calendrier;
}): Map<string, number> {
  const parPorteur = new Map<string, number>();
  for (const consultant of p.consultants) {
    if (!consultant.salarie || consultant.missions.length === 0) continue;
    const missions = consultant.missions.map((mission) => ({
      ...mission,
      debutCle: cleJour(mission.debut),
      finCle: mission.fin ? cleJour(mission.fin) : null,
    }));
    for (let jour = p.du; jour <= p.au; jour = lendemain(jour)) {
      if (!p.calendrier.estOuvre(jour)) continue;
      const occupe = missions.some((m) => m.debutCle <= jour && (m.finCle === null || m.finCle >= jour));
      if (occupe) continue;
      const derniere = missions
        .filter((m) => m.finCle !== null && m.finCle < jour)
        .sort((a, b) => (b.finCle as string).localeCompare(a.finCle as string))[0];
      if (!derniere?.proprietaireId || FINS_SANS_INTERCONTRAT.has(derniere.motifFin ?? "")) continue;
      parPorteur.set(derniere.proprietaireId, (parPorteur.get(derniere.proprietaireId) ?? 0) + 1);
    }
  }
  return parPorteur;
}

function lendemain(jour: string): string {
  const date = new Date(`${jour}T12:00:00`);
  date.setDate(date.getDate() + 1);
  return cleJour(date);
}

