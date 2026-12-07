/**
 * =============================================================================
 *  Service — La fin de mois en cinq minutes (audit « Business first »,
 *  interrupteur `FIN_DE_MOIS_RAPIDE`)
 * =============================================================================
 *  Sans Payfit ni Qonto, fermer un mois demandait d'ouvrir chaque ligne de
 *  Finance › Saisie : un CRA, puis une facture, puis la date de règlement,
 *  puis les charges. Quatre gestes groupés, et rien de plus :
 *
 *    · VALIDER LES CRA PRÉVUS : chaque mission du mois sans CRA reçoit un CRA
 *      validé de ses jours prévus ; un CRA saisi mais pas validé est validé
 *      tel quel. Une mission dont Payfit a déjà parlé n'est pas touchée.
 *    · FACTURER LES CRA VALIDÉS : une facture par mission dont le CRA est
 *      validé et qui n'a pas de facture ce mois-ci — HT proposé par le calcul
 *      de `finance.ts` (règle 21), émise aujourd'hui, échéance à 30 jours,
 *      TVA 20 %, numérotée par société (`MISTRAL-2026-0007`).
 *    · MARQUER DES FACTURES RÉGLÉES : cochées dans une liste, une date.
 *    · REPRENDRE LES CHARGES DU MOIS PRÉCÉDENT, pour chaque société qui n'a
 *      rien saisi ce mois-ci.
 *
 *  CHAQUE LIGNE PASSE PAR LE SERVICE ORDINAIRE (`enregistrerCra`,
 *  `enregistrerFacture`, `enregistrerCharges`) : mêmes refus, même journal.
 *  Un geste groupé n'est donc PAS une transaction unique : chaque ligne est
 *  écrite ou refusée seule, et le compte rendu NOMME ce qui a été écarté
 *  (règle 26 : une ligne écartée n'est jamais comptée en silence). Rejouer le
 *  geste ne refait rien de ce qui est fait.
 * =============================================================================
 */

import { addDays, format } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { SOURCE_SAISIE } from "@/lib/referentiels";
import { decalerMois, type Mois } from "@/lib/finance/valeurs";
import { filtreMissions } from "@/lib/perimetre";
import { schemaReglementsGroupes } from "@/lib/validations";
import {
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireSaisieFinance, SOCIETE_GROUPE, type MissionDuMoisFinance } from "@/lib/services/pilotage";
import { enregistrerCharges, enregistrerCra, enregistrerFacture } from "@/lib/services/finance-saisie";

/** Ce qu'un geste groupé a fait, et ce qu'il a laissé — chaque ligne nommée. */
export type BilanFinDeMois = { faits: number; ecartes: { ligne: string; raison: string }[] };

type Demande = { societe: string; annee: number; mois: number };

function refusFinDeMois(contexte: Contexte) {
  return refusFonctionEteinte("FIN_DE_MOIS_RAPIDE") ?? exigerPermission(contexte, "SAISIR_FINANCE");
}

const nomDeLigne = (mission: Pick<MissionDuMoisFinance, "consultant" | "client">) => `${mission.consultant} · ${mission.client}`;

/** Le texte d'un montant en centimes, tel que la saisie le relit (« 12400,50 »). */
const euros = (centimes: number) => (centimes / 100).toFixed(2).replace(".", ",");

// -----------------------------------------------------------------------------
//  Ce que la page annonce avant le clic
// -----------------------------------------------------------------------------

/** Une mission dont le CRA est à valider d'un clic : pas de Payfit, des jours prévus ou un CRA non validé. */
export function craAValider(mission: MissionDuMoisFinance): boolean {
  if (!mission.demarree || mission.craPayfit) return false;
  if (mission.cra) return !mission.cra.valide;
  return mission.joursPrevusCentiemes > 0;
}

/** Une mission à facturer d'un clic : CRA validé, un HT calculable, aucune facture ce mois-ci. */
export function aFacturer(mission: MissionDuMoisFinance): boolean {
  const valide = mission.cra?.valide || mission.craPayfit?.valide;
  return Boolean(valide) && mission.htProposeCentimes !== null && mission.factures.length === 0;
}

// -----------------------------------------------------------------------------
//  Valider les CRA prévus
// -----------------------------------------------------------------------------

export async function validerLesCraPrevus(
  demande: Demande,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanFinDeMois>> {
  const refus = refusFinDeMois(contexte);
  if (refus) return refus;
  const lue = await lireSaisieFinance(demande, contexte, maintenant);
  if (!lue.succes) return lue;
  const { mois, missions } = lue.donnees;

  const bilan: BilanFinDeMois = { faits: 0, ecartes: [] };
  for (const mission of missions.filter(craAValider)) {
    const jours = mission.cra ? mission.cra.joursCentiemes : mission.joursPrevusCentiemes;
    const resultat = await enregistrerCra(
      { missionId: mission.id, mois, jours: euros(jours), recu: "on", valide: "on" },
      contexte,
      maintenant,
    );
    if (resultat.succes) bilan.faits += 1;
    else bilan.ecartes.push({ ligne: nomDeLigne(mission), raison: resultat.message });
  }
  return reussite(bilan);
}

// -----------------------------------------------------------------------------
//  Facturer les CRA validés
// -----------------------------------------------------------------------------

/**
 * Le prochain numéro d'une société pour une année : `MISTRAL-2026-0007`.
 * Cherché parmi TOUTES les factures (quelle que soit leur source) qui suivent
 * ce motif : un numéro tapé à la main dans le même motif est respecté.
 */
async function prochainNumero(entite: string, annee: number, dejaPris: Set<string>): Promise<string> {
  const prefixe = `${entite.toUpperCase()}-${annee}-`;
  const existants = await db.factureClient.findMany({
    where: { numero: { startsWith: prefixe } },
    select: { numero: true },
  });
  let max = 0;
  for (const numero of [...existants.map((facture) => facture.numero ?? ""), ...dejaPris]) {
    const suite = numero.startsWith(prefixe) ? Number(numero.slice(prefixe.length)) : NaN;
    if (Number.isInteger(suite) && suite > max) max = suite;
  }
  return `${prefixe}${String(max + 1).padStart(4, "0")}`;
}

export async function facturerLesCraValides(
  demande: Demande,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanFinDeMois>> {
  const refus = refusFinDeMois(contexte);
  if (refus) return refus;
  const lue = await lireSaisieFinance(demande, contexte, maintenant);
  if (!lue.succes) return lue;
  const { mois, missions } = lue.donnees;

  const emiseLe = format(maintenant, "yyyy-MM-dd");
  const echeanceLe = format(addDays(maintenant, 30), "yyyy-MM-dd");
  const numerosDuGeste = new Set<string>();
  const bilan: BilanFinDeMois = { faits: 0, ecartes: [] };
  for (const mission of missions) {
    if (!(mission.cra?.valide || mission.craPayfit?.valide) || mission.factures.length > 0) continue;
    if (mission.htProposeCentimes === null) {
      bilan.ecartes.push({ ligne: nomDeLigne(mission), raison: "TJM vendu inconnu : le montant ne se calcule pas." });
      continue;
    }
    const numero = await prochainNumero(mission.entite, maintenant.getFullYear(), numerosDuGeste);
    const resultat = await enregistrerFacture(
      {
        missionId: mission.id,
        mois,
        numero,
        montantHt: euros(mission.htProposeCentimes),
        tauxTva: "2000",
        emiseLe,
        echeanceLe,
      },
      contexte,
      maintenant,
    );
    if (resultat.succes) {
      bilan.faits += 1;
      numerosDuGeste.add(numero);
    } else bilan.ecartes.push({ ligne: nomDeLigne(mission), raison: resultat.message });
  }
  return reussite(bilan);
}

// -----------------------------------------------------------------------------
//  Les règlements, cochés dans une liste
// -----------------------------------------------------------------------------

export type FactureARegler = {
  id: string;
  numero: string | null;
  client: string;
  ttcCentimes: number;
  echeanceLe: Date | null;
};

/** Les factures SAISIES encore à payer d'une société (ou du Groupe), les plus anciennes d'abord. */
export async function listerFacturesARegler(
  demande: { societe: string; codes: readonly string[] },
  contexte: Contexte,
): Promise<FactureARegler[]> {
  if (refusFinDeMois(contexte)) return [];
  const perimetre = await perimetreDe(contexte, { partages: false });
  const factures = await db.factureClient.findMany({
    where: {
      sourceExterne: SOURCE_SAISIE,
      absenteDepuisLe: null,
      statut: "A_PAYER",
      mission: { is: { ...ACTIF, entite: { in: [...demande.codes] }, ...filtreMissions(perimetre) } },
    },
    orderBy: [{ emiseLe: "asc" }, { numero: "asc" }],
    take: 200,
    select: { id: true, numero: true, montantTtcCentimes: true, echeanceLe: true, tiersExterneNom: true, compte: { select: { nom: true } } },
  });
  return factures.map((facture) => ({
    id: facture.id,
    numero: facture.numero,
    client: facture.compte?.nom ?? facture.tiersExterneNom ?? "Client inconnu",
    ttcCentimes: facture.montantTtcCentimes,
    echeanceLe: facture.echeanceLe,
  }));
}

/**
 * « Réglée le … » pour chaque facture cochée. Seulement une facture SAISIE
 * encore à payer : ce que Qonto dit réglé ne se réécrit pas (règle 57).
 */
export async function marquerFacturesReglees(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<BilanFinDeMois>> {
  const refus = refusFinDeMois(contexte);
  if (refus) return refus;
  const analyse = schemaReglementsGroupes.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { factureIds, payeeLe } = analyse.data;

  const perimetre = await perimetreDe(contexte, { partages: false });
  const factures = await db.factureClient.findMany({
    where: { id: { in: factureIds }, mission: { is: filtreMissions(perimetre) } },
  });
  const bilan: BilanFinDeMois = { faits: 0, ecartes: [] };
  for (const id of factureIds.filter((id) => !factures.some((facture) => facture.id === id))) {
    bilan.ecartes.push({ ligne: id, raison: "Facture introuvable." });
  }
  for (const facture of factures) {
    const ligne = facture.numero ?? facture.id;
    if (facture.sourceExterne !== SOURCE_SAISIE) {
      bilan.ecartes.push({ ligne, raison: "Elle vient de Qonto : son règlement se lit dans Qonto." });
      continue;
    }
    if (facture.statut === "PAYEE") {
      bilan.ecartes.push({ ligne, raison: "Déjà réglée." });
      continue;
    }
    if (facture.emiseLe > payeeLe) {
      bilan.ecartes.push({ ligne, raison: "Le règlement ne peut pas précéder l'émission." });
      continue;
    }
    await db.$transaction(async (transaction) => {
      // Relue et conditionnée : un second clic ne la marque pas deux fois.
      const avant = await transaction.factureClient.findUniqueOrThrow({ where: { id: facture.id } });
      if (avant.statut === "PAYEE") return;
      const apres = await transaction.factureClient.update({
        where: { id: facture.id },
        data: {
          statut: "PAYEE",
          payeeLe,
          montantPayeCentimes: avant.montantTtcCentimes,
          reglementSource: SOURCE_SAISIE,
        },
      });
      await journaliserModification(transaction, "FACTURE_SAISIE", facture.id, avant, apres, contexte);
    });
    bilan.faits += 1;
  }
  return reussite(bilan);
}

// -----------------------------------------------------------------------------
//  Les charges du mois précédent
// -----------------------------------------------------------------------------

export async function reprendreChargesDuMoisPrecedent(
  demande: Demande,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanFinDeMois>> {
  const refus = refusFinDeMois(contexte);
  if (refus) return refus;
  const lue = await lireSaisieFinance(demande, contexte, maintenant);
  if (!lue.succes) return lue;
  const { mois, societes, societe } = lue.donnees;
  const codes = societe === SOCIETE_GROUPE ? societes.map((s) => s.code) : [societe];
  const precedent: Mois = decalerMois(mois, -1);

  const lignes = await db.chargesMensuelles.findMany({ where: { entite: { in: codes }, mois: { in: [mois, precedent] } } });
  const bilan: BilanFinDeMois = { faits: 0, ecartes: [] };
  for (const code of codes) {
    const nom = societes.find((s) => s.code === code)?.nom ?? code;
    if (lignes.some((ligne) => ligne.entite === code && ligne.mois === mois)) {
      bilan.ecartes.push({ ligne: nom, raison: "Les charges de ce mois sont déjà saisies." });
      continue;
    }
    const avant = lignes.find((ligne) => ligne.entite === code && ligne.mois === precedent);
    if (!avant) {
      bilan.ecartes.push({ ligne: nom, raison: "Rien de saisi le mois précédent." });
      continue;
    }
    const resultat = await enregistrerCharges(
      {
        entite: code,
        mois,
        chargesExploitation: avant.chargesExploitationCentimes === null ? "" : euros(avant.chargesExploitationCentimes),
        amortissements: avant.amortissementsCentimes === null ? "" : euros(avant.amortissementsCentimes),
      },
      contexte,
    );
    if (resultat.succes) bilan.faits += 1;
    else bilan.ecartes.push({ ligne: nom, raison: resultat.message });
  }
  return reussite(bilan);
}
