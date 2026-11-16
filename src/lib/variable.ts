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

import { baremeEnVigueur, composanteActive, DELAI_CONFIRMATION_PAR_DEFAUT, JOURS_ACQUISITION_PAR_DEFAUT, type BaremeLu } from "@/lib/baremes";
import type { Calendrier } from "@/lib/calendrier";
import { bornesDuMois } from "@/lib/finance";
import type { Mois } from "@/lib/finance/valeurs";
import { tjmEnVigueur } from "@/lib/missions";
import { cleJour } from "@/lib/periodes";
import { posteEnVigueur, type AffectationPoste } from "@/lib/postes";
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

export type JoursDuMois = { mois: Mois; centiemes: number; source: "CRA" | "FACTURE" };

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
  return [...parMois.values()].sort((a, b) => a.mois.localeCompare(b.mois));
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
    return { ...base, statut: "EN_ATTENTE", cumulCentiemes: cumul, motif: "Mission terminée : en attente des CRA ou des factures" };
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
    const seuilJours = demarrage?.joursAcquisition ?? JOURS_ACQUISITION_PAR_DEFAUT;
    const etat = etatDuDemarrage({
      mission,
      jours: p.joursParMission.get(mission.id) ?? [],
      seuilJours,
      calendrier: p.calendrier,
      aujourdhui: p.aujourdhui,
    });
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
      seuilJours: etat.seuilJours,
      motif: etat.motif,
    });

    if (demarrage) lignes.push(ligne("PRIME_DEMARRAGE", "DPLUS", demarrage.montantCentimes ?? 0));

    const ouverture = composanteActive(bareme, "PRIME_OUVERTURE");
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
