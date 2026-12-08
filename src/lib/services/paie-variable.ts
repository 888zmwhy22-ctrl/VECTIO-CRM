/**
 * =============================================================================
 *  Service — Le variable validé pour la paie (lot « Variable »)
 * =============================================================================
 *  Chaque mois, Louis valide les montants DUS ; ils sont alors FIGÉS, comme le
 *  classement d'un challenge clos, et exportés pour la paie.
 *
 *  TROIS RÈGLES, et elles tiennent ensemble :
 *    1. UN MOIS VALIDÉ NE SE ROUVRE JAMAIS. `mois` est unique en base : deux
 *       clics simultanés n'écrivent qu'une validation.
 *    2. CE QUI EST PAYÉ = CE QUI EST DÛ − CE QUI A DÉJÀ ÉTÉ PAYÉ, clé par clé
 *       (`DPLUS:<mission>`, `BONUS:<personne>:<trimestre>:<poste>`…), quand
 *       c'est positif : un palier relevé après la fin du trimestre se paie
 *       en RÉGULARISATION à la validation suivante. Une prime payée devenue
 *       non due n'est JAMAIS déduite d'office : elle est SIGNALÉE, et une
 *       personne décide de la reprendre ou non (motif obligatoire). Une
 *       reprise se déduit du variable à venir, jamais au-delà d'un mois.
 *    3. LE PASSÉ VALIDÉ VERROUILLE LES RÈGLES : un poste ou une version de
 *       barème ne peut plus prendre effet dans un mois déjà validé
 *       (`refusDansLePasseValide`, `verrou-variable.ts`, appelé par
 *       `postes.ts` et `baremes.ts`).
 *
 *  HORS DU CATALOGUE D'API, comme le départ d'un utilisateur : une validation
 *  ne se défait pas, et `tests/architecture.test.ts` le vérifie.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { decalerMois, moisDe, type Mois } from "@/lib/finance/valeurs";
import { TYPES_COMPOSANTE_VARIABLE } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { schemaDecisionPrimeNonDue, schemaJoursVariable, schemaMoisVariable } from "@/lib/validations";
import type { LigneVariable } from "@/lib/variable";
import {
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserExport, journaliserModification } from "@/lib/services/journal";
import { refusExport } from "@/lib/services/exports";
import { calculerVariable, lireJoursParMission } from "@/lib/services/variables";
import { lireCalendrier } from "@/lib/services/calendrier";
import { ACTIF } from "@/lib/archivage";
import { bornesDuMois } from "@/lib/finance";
import type { SourceJours } from "@/lib/variable";
import { dernierMoisValide, reprisesEnCours } from "@/lib/services/verrou-variable";

const LIBELLES = new Map<string, string>(TYPES_COMPOSANTE_VARIABLE.map((entree) => [entree.valeur, entree.libelle]));

// -----------------------------------------------------------------------------
//  Ce qui est dû
// -----------------------------------------------------------------------------

export type LigneAPayer = {
  utilisateurId: string;
  personne: string;
  cle: string;
  type: string;
  libelle: string;
  compte: string | null;
  consultant: string | null;
  posteId: string | null;
  baremeId: string | null;
  /** Ce qui est dû au total pour cette clé, fin du mois. */
  duCentimes: number;
  /** Ce qui a déjà été payé pour cette clé, net des reprises décidées. */
  dejaPayeCentimes: number;
  /** Ce que cette validation paie (négatif seulement pour une ligne « Reprise »). */
  montantCentimes: number;
  regularisation: boolean;
  /** Le motif d'une reprise, recopié dans le fichier de paie. */
  motif: string | null;
};

/** Une prime PAYÉE devenue NON DUE : signalée, jamais déduite d'office. */
export type PrimeNonDue = {
  utilisateurId: string;
  personne: string;
  cle: string;
  libelle: string;
  compte: string | null;
  consultant: string | null;
  /** Ce qui a été payé pour cette clé (brut, toutes validations). */
  payeCentimes: number;
  duCentimes: number;
  /** Ce qui a été payé en trop et sur quoi personne n'a encore décidé. */
  ecartCentimes: number;
};

const EST_REPRISE = (cle: string) => cle.startsWith("REPRISE:");

/**
 * CE QUI EST À PAYER POUR UN MOIS, sans rien écrire, et ce qui est à
 * SIGNALER. Pour chaque personne qui a (ou a eu) un poste — désactivée
 * comprise : une prime gagnée avant un départ reste due —, clé par clé :
 *
 *   net payé  = payé − reprises décidées sur cette clé
 *   à payer   = dû − net payé, s'il est positif (une régularisation à la
 *               hausse se paie toujours) ;
 *   signalé   = net payé − dû − ce qu'on a décidé de NE PAS reprendre,
 *               s'il est positif. Rien n'est déduit d'office.
 *
 * Puis les reprises décidées se déduisent du variable positif du mois, dans
 * l'ordre où elles ont été décidées, SANS JAMAIS LE DÉPASSER : un mois n'est
 * jamais négatif, et le reste attend les mois suivants.
 */
async function calculerMois(
  mois: Mois,
  maintenant: Date,
  seulement?: readonly string[],
): Promise<{ lignes: LigneAPayer[]; signalements: PrimeNonDue[] }> {
  const annee = Number(mois.slice(0, 4));
  const personnes = await db.utilisateur.findMany({
    where: { postes: { some: { posteId: { not: null } } }, ...(seulement ? { id: { in: [...seulement] } } : {}) },
    select: { id: true, prenom: true, nom: true },
  });
  const [dejaPaye, decisions, enCours] = await Promise.all([
    db.ligneVariableValidee.groupBy({ by: ["utilisateurId", "cle"], _sum: { montantCentimes: true } }),
    db.repriseVariable.groupBy({ by: ["utilisateurId", "cle", "decision"], _sum: { montantCentimes: true } }),
    reprisesEnCours(personnes.map((personne) => personne.id)),
  ]);
  const paye = new Map(dejaPaye.map((ligne) => [`${ligne.utilisateurId}|${ligne.cle}`, ligne._sum.montantCentimes ?? 0]));
  const decide = (utilisateurId: string, cle: string, decision: string) =>
    decisions
      .filter((ligne) => ligne.utilisateurId === utilisateurId && ligne.cle === cle && ligne.decision === decision)
      .reduce((total, ligne) => total + (ligne._sum.montantCentimes ?? 0), 0);

  const aPayer: LigneAPayer[] = [];
  const signalements: PrimeNonDue[] = [];
  for (const personne of personnes) {
    const nom = nomComplet(personne.prenom, personne.nom);
    // L'année du mois et la précédente : un bonus du 4e trimestre se
    // régularise encore en janvier.
    const lignes = new Map<string, LigneVariable>();
    for (const calcul of [await calculerVariable(personne.id, annee - 1, maintenant), await calculerVariable(personne.id, annee, maintenant)]) {
      for (const ligne of calcul.lignes) lignes.set(ligne.cle, ligne);
    }
    const dues = new Map<string, LigneVariable>();
    for (const ligne of lignes.values()) {
      if (ligne.statut === "ACQUISE" && ligne.acquisLe !== null && ligne.acquisLe <= mois) dues.set(ligne.cle, ligne);
    }
    // Une clé déjà payée qui n'est plus due doit figurer même si le calcul ne
    // la rend plus. Les lignes « Reprise » ont leur propre comptabilité.
    const cles = new Set([
      ...dues.keys(),
      ...[...paye.keys()]
        .filter((cle) => cle.startsWith(`${personne.id}|`))
        .map((cle) => cle.split("|")[1])
        .filter((cle) => !EST_REPRISE(cle)),
    ]);
    const noms = await nomsDesLignes([...lignes.values()]);
    const decrire = (cle: string) => {
      const ligne = lignes.get(cle);
      return {
        ligne,
        libelle: ligne ? (LIBELLES.get(ligne.type) ?? ligne.type) : "Prime retirée du calcul",
        compte: ligne?.compteId ? (noms.comptes.get(ligne.compteId) ?? null) : null,
        consultant: ligne?.candidatId ? (noms.candidats.get(ligne.candidatId) ?? null) : null,
      };
    };

    const sesLignes: LigneAPayer[] = [];
    for (const cle of cles) {
      const { ligne, libelle, compte, consultant } = decrire(cle);
      const du = dues.get(cle)?.montantCentimes ?? 0;
      const brut = paye.get(`${personne.id}|${cle}`) ?? 0;
      const net = brut - decide(personne.id, cle, "REPRENDRE");
      if (du > net) {
        sesLignes.push({
          utilisateurId: personne.id,
          personne: nom,
          cle,
          type: ligne?.type ?? cle.split(":")[0],
          libelle,
          compte,
          consultant,
          posteId: ligne?.posteId ?? null,
          baremeId: ligne?.baremeId ?? null,
          duCentimes: du,
          dejaPayeCentimes: net,
          montantCentimes: du - net,
          regularisation: net !== 0,
          motif: null,
        });
      }
      const ecart = net - du - decide(personne.id, cle, "NE_PAS_REPRENDRE");
      if (ecart > 0) {
        signalements.push({ utilisateurId: personne.id, personne: nom, cle, libelle, compte, consultant, payeCentimes: brut, duCentimes: du, ecartCentimes: ecart });
      }
    }

    // Les reprises décidées, plafonnées au variable positif du mois.
    let disponible = sesLignes.reduce((total, ligne) => total + ligne.montantCentimes, 0);
    for (const reprise of enCours.filter((r) => r.utilisateurId === personne.id)) {
      const retenu = Math.min(reprise.resteCentimes, disponible);
      if (retenu <= 0) break;
      disponible -= retenu;
      sesLignes.push({
        utilisateurId: personne.id,
        personne: nom,
        cle: `REPRISE:${reprise.id}`,
        type: "REPRISE",
        libelle: `Reprise — ${reprise.libelle}`,
        compte: null,
        consultant: null,
        posteId: null,
        baremeId: null,
        duCentimes: 0,
        dejaPayeCentimes: 0,
        montantCentimes: -retenu,
        regularisation: false,
        motif: reprise.motif,
      });
    }
    aPayer.push(...sesLignes);
  }
  return {
    lignes: aPayer.sort((a, b) => a.personne.localeCompare(b.personne) || a.cle.localeCompare(b.cle)),
    signalements: signalements.sort((a, b) => a.personne.localeCompare(b.personne) || a.cle.localeCompare(b.cle)),
  };
}

async function nomsDesLignes(lignes: readonly LigneVariable[]) {
  const [comptes, candidats] = await Promise.all([
    db.compte.findMany({
      where: { id: { in: lignes.flatMap((ligne) => (ligne.compteId ? [ligne.compteId] : [])) } },
      select: { id: true, nom: true },
    }),
    db.candidat.findMany({
      where: { id: { in: lignes.flatMap((ligne) => (ligne.candidatId ? [ligne.candidatId] : [])) } },
      select: { id: true, prenom: true, nom: true, anonymiseLe: true },
    }),
  ]);
  return {
    comptes: new Map(comptes.map((compte) => [compte.id, compte.nom])),
    candidats: new Map(candidats.map((c) => [c.id, c.anonymiseLe ? "Consultant anonymisé" : nomComplet(c.prenom, c.nom)])),
  };
}

/** Un mois qu'on peut valider : clos, et après le dernier mois validé. */
async function refusDuMois(mois: Mois, maintenant: Date): Promise<string | null> {
  if (mois >= moisDe(maintenant)) return "Un mois se valide une fois terminé.";
  const dernier = await dernierMoisValide();
  if (dernier && mois <= dernier) return "Ce mois est déjà validé, ou précède un mois validé : il ne se rouvre pas.";
  return null;
}

// -----------------------------------------------------------------------------
//  Les trois gestes : prévisualiser, valider, exporter
// -----------------------------------------------------------------------------

export type ApercuValidation = {
  mois: Mois;
  /** Le mois proposé par défaut : le dernier mois clos non validé. */
  refus: string | null;
  lignes: LigneAPayer[];
  /** Les primes payées devenues non dues, en attente d'une décision. */
  signalements: PrimeNonDue[];
  totalCentimes: number;
};

/** Ce qu'une validation paierait, sans rien écrire. Une LECTURE. */
export async function apercevoirValidation(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ApercuValidation>> {
  const analyse = schemaMoisVariable.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  if (!aLaPermission(contexte, "VALIDER_VARIABLES")) {
    return echecDroit("Valider le variable demande « Valider le variable du mois pour la paie ».");
  }
  const { mois } = analyse.data;
  const { lignes, signalements } = await calculerMois(mois, maintenant);
  return reussite({
    mois,
    refus: await refusDuMois(mois, maintenant),
    lignes,
    signalements,
    totalCentimes: lignes.reduce((total, ligne) => total + ligne.montantCentimes, 0),
  });
}

/**
 * VALIDER UN MOIS : recalcule, puis fige — validation, lignes et journal dans
 * une transaction. Ne se défait pas.
 */
export async function validerVariablesDuMois(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; totalCentimes: number; lignes: number }>> {
  const analyse = schemaMoisVariable.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "VALIDER_VARIABLES");
  if (refus) return refus;
  const { mois } = analyse.data;
  const refusMois = await refusDuMois(mois, maintenant);
  if (refusMois) return echecEtat(refusMois);

  const { lignes } = await calculerMois(mois, maintenant);
  const totalCentimes = lignes.reduce((total, ligne) => total + ligne.montantCentimes, 0);

  try {
    const id = await db.$transaction(async (transaction) => {
      const validation = await transaction.validationVariable.create({
        data: {
          mois,
          valideParId: contexte.utilisateurId,
          totalCentimes,
          lignes: {
            create: lignes.map((ligne) => ({
              utilisateurId: ligne.utilisateurId,
              cle: ligne.cle,
              type: ligne.type,
              libelle: ligne.libelle,
              compte: ligne.compte,
              consultant: ligne.consultant,
              posteId: ligne.posteId,
              baremeId: ligne.baremeId,
              montantCentimes: ligne.montantCentimes,
              regularisation: ligne.regularisation,
              motif: ligne.motif,
            })),
          },
        },
      });
      await journaliserCreation(transaction, "VALIDATION_VARIABLE", validation.id, contexte);
      await journaliserModification(
        transaction,
        "VALIDATION_VARIABLE",
        validation.id,
        {},
        { mois, totalCentimes, lignes: lignes.length },
        contexte,
      );
      return validation.id;
    });
    return reussite({ id, totalCentimes, lignes: lignes.length });
  } catch (erreur) {
    // La contrainte d'unicité sur le mois : quelqu'un l'a validé entre-temps.
    if (erreur instanceof Error && "code" in erreur && (erreur as { code?: string }).code === "P2002") {
      return echecEtat("Ce mois vient d'être validé : il ne se rouvre pas.");
    }
    throw erreur;
  }
}

export type ValidationAffichee = { id: string; mois: Mois; valideLe: Date; validePar: string | null; totalCentimes: number; lignes: number };

/** L'historique des mois validés, du plus récent au plus ancien. Une LECTURE. */
export async function listerValidations(contexte: Contexte): Promise<ResultatService<ValidationAffichee[]>> {
  if (!aLaPermission(contexte, "VALIDER_VARIABLES")) {
    return echecDroit("Valider le variable demande « Valider le variable du mois pour la paie ».");
  }
  const validations = await db.validationVariable.findMany({
    orderBy: { mois: "desc" },
    select: {
      id: true,
      mois: true,
      valideLe: true,
      totalCentimes: true,
      validePar: { select: { prenom: true, nom: true } },
      _count: { select: { lignes: true } },
    },
  });
  return reussite(
    validations.map((validation) => ({
      id: validation.id,
      mois: validation.mois,
      valideLe: validation.valideLe,
      validePar: validation.validePar ? nomComplet(validation.validePar.prenom, validation.validePar.nom) : null,
      totalCentimes: validation.totalCentimes,
      lignes: validation._count.lignes,
    })),
  );
}

/** Le mois proposé par défaut : celui qui suit le dernier validé, s'il est clos, sinon le dernier mois clos. */
export async function moisAValider(maintenant = new Date()): Promise<Mois> {
  const dernier = await dernierMoisValide();
  const clos = decalerMois(moisDe(maintenant), -1);
  if (!dernier) return clos;
  const suivant = decalerMois(dernier, 1);
  return suivant <= clos ? suivant : clos;
}

/**
 * LE FICHIER DE PAIE d'un mois validé, en CSV (point-virgule, montants à la
 * française, BOM pour Excel). Il relit les lignes FIGÉES, jamais un calcul :
 * l'export d'octobre se relit à l'identique dans deux ans. Chaque export
 * laisse une ligne au journal.
 */
export async function exporterValidationCsv(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ nomFichier: string; contenu: string }>> {
  const analyse = schemaMoisVariable.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "VALIDER_VARIABLES");
  if (refus) return refus;
  // Le fichier de paie sort du CRM : en plus de valider, il faut le droit
  // d'exporter (lot 12, choix de Louis) — et l'interrupteur EXPORTS allumé.
  const refusDExport = refusExport(contexte);
  if (refusDExport) return refusDExport;

  const validation = await db.validationVariable.findUnique({
    where: { mois: analyse.data.mois },
    select: {
      id: true,
      mois: true,
      lignes: {
        orderBy: [{ utilisateurId: "asc" }, { cle: "asc" }],
        select: {
          cle: true,
          libelle: true,
          compte: true,
          consultant: true,
          montantCentimes: true,
          regularisation: true,
          motif: true,
          utilisateur: { select: { prenom: true, nom: true, email: true } },
        },
      },
    },
  });
  if (!validation) return echecIntrouvable("Ce mois n'a pas été validé.");

  const cellule = (valeur: string | null) => {
    const texte = valeur ?? "";
    return /[;"\n]/.test(texte) ? `"${texte.replace(/"/g, '""')}"` : texte;
  };
  const montant = (centimes: number) => (centimes / 100).toFixed(2).replace(".", ",");
  const lignes = [
    ["Mois", "Nom", "Prénom", "Email", "Événement", "Compte", "Consultant", "Montant (€)", "Régularisation", "Motif", "Référence"],
    ...validation.lignes.map((ligne) => [
      validation.mois,
      ligne.utilisateur.nom,
      ligne.utilisateur.prenom,
      ligne.utilisateur.email,
      ligne.libelle,
      ligne.compte,
      ligne.consultant,
      montant(ligne.montantCentimes),
      ligne.regularisation ? "oui" : "non",
      ligne.motif,
      ligne.cle,
    ]),
  ];
  await db.$transaction(async (transaction) => {
    await journaliserExport(transaction, "VALIDATION_VARIABLE", validation.id, contexte, validation.lignes.length);
  });
  return reussite({
    nomFichier: `variable-${validation.mois}.csv`,
    contenu: `﻿${lignes.map((ligne) => ligne.map(cellule).join(";")).join("\r\n")}\r\n`,
  });
}

/**
 * DÉCIDER D'UNE PRIME PAYÉE DEVENUE NON DUE : la reprendre (elle se déduira
 * du variable à venir) ou non (elle reste acquise). Le montant est l'écart
 * RECALCULÉ ici, jamais pris dans la requête ; un motif est exigé ; la
 * décision est journalisée. Hors du catalogue d'API, comme la validation.
 */
export async function deciderPrimeNonDue(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; montantCentimes: number }>> {
  const analyse = schemaDecisionPrimeNonDue.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "VALIDER_VARIABLES");
  if (refus) return refus;
  const { utilisateurId, cle, decision, motif } = analyse.data;

  const { signalements } = await calculerMois(moisDe(maintenant), maintenant, [utilisateurId]);
  const signale = signalements.find((ligne) => ligne.cle === cle);
  if (!signale) return echecEtat("Cette prime n'est plus signalée : quelqu'un a déjà décidé, ou elle est de nouveau due.");

  try {
    const id = await db.$transaction(async (transaction) => {
      const creee = await transaction.repriseVariable.create({
        data: {
          utilisateurId,
          cle,
          decision,
          montantCentimes: signale.ecartCentimes,
          payeCentimes: signale.payeCentimes,
          motif: motif ?? "",
          libelle: signale.libelle,
          compte: signale.compte,
          consultant: signale.consultant,
          decideParId: contexte.utilisateurId,
        },
      });
      await journaliserCreation(transaction, "REPRISE_VARIABLE", creee.id, contexte);
      await journaliserModification(transaction, "REPRISE_VARIABLE", creee.id, {}, creee, contexte);
      return creee.id;
    });
    return reussite({ id, montantCentimes: signale.ecartCentimes });
  } catch (erreur) {
    // L'unicité (personne, prime, déjà payé) : la même situation vient d'être tranchée.
    if (erreur instanceof Error && "code" in erreur && (erreur as { code?: string }).code === "P2002") {
      return echecEtat("Cette prime vient d'être tranchée.");
    }
    throw erreur;
  }
}


// -----------------------------------------------------------------------------
//  Les jours du mois, par consultant (décision de Louis du 08/12/2026)
// -----------------------------------------------------------------------------

export type LigneJoursDuMois = {
  missionId: string;
  consultant: string;
  client: string;
  porteur: string | null;
  /** Les jours retenus, en centièmes : ceux que le variable compte. */
  joursCentiemes: number;
  source: SourceJours;
  /** Les jours sans la correction : ce que le calcul donnerait seul. */
  calculesCentiemes: number;
  sourceCalculee: SourceJours | null;
};

/**
 * LES JOURS DU MOIS, PRÉ-REMPLIS : pour chaque mission qui a couru ce mois-là,
 * les jours que le variable retient — une correction, sinon le CRA validé,
 * sinon les factures, sinon les jours THÉORIQUES (jours ouvrés, fériés exclus,
 * × occupation). Louis corrige les exceptions avant de valider ; ces jours
 * font les 60 jours d'acquisition ET la prime de marge.
 */
export async function lireJoursDuMois(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ mois: Mois; valide: boolean; lignes: LigneJoursDuMois[] }>> {
  const analyse = schemaMoisVariable.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  if (!aLaPermission(contexte, "VALIDER_VARIABLES")) {
    return echecDroit("Les jours du variable se lisent avec « Valider le variable du mois pour la paie ».");
  }
  const mois = analyse.data.mois as Mois;
  const { debut, fin } = bornesDuMois(mois);
  const missions = await db.mission.findMany({
    orderBy: { id: "asc" },
    where: {
      ...ACTIF,
      statut: { not: "ANNULEE_AVANT_DEMARRAGE" },
      demarrageReelLe: { not: null, lte: fin },
      OR: [{ finReelleLe: null }, { finReelleLe: { gte: debut } }],
    },
    select: {
      id: true,
      candidatId: true,
      statut: true,
      demarrageReelLe: true,
      finReelleLe: true,
      tauxOccupation: true,
      tjmVendu: true,
      renouvellements: { where: ACTIF, select: { prendEffetLe: true, finPrevueLe: true, tjmVendu: true, signeLe: true } },
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });
  // Le mois affiché compte comme clos : on le prépare pour le valider.
  const finDuMoisSuivant = bornesDuMois(decalerMois(mois, 1)).debut;
  const calendrier = await lireCalendrier();
  const [retenus, sansCorrection] = await Promise.all([
    lireJoursParMission(missions, calendrier, finDuMoisSuivant),
    lireJoursParMission(missions, calendrier, finDuMoisSuivant, { sansCorrections: true }),
  ]);
  const dernier = await dernierMoisValide();
  const lignes = missions
    .map((mission): LigneJoursDuMois => {
      const retenu = (retenus.get(mission.id) ?? []).find((ligne) => ligne.mois === mois);
      const calcule = (sansCorrection.get(mission.id) ?? []).find((ligne) => ligne.mois === mois);
      return {
        missionId: mission.id,
        consultant: nomComplet(mission.candidat.prenom, mission.candidat.nom),
        client: mission.compte.nom,
        porteur: mission.proprietaire ? nomComplet(mission.proprietaire.prenom, mission.proprietaire.nom) : null,
        joursCentiemes: retenu?.centiemes ?? 0,
        source: retenu?.source ?? "THEORIQUE",
        calculesCentiemes: calcule?.centiemes ?? 0,
        sourceCalculee: calcule?.source ?? null,
      };
    })
    .sort((a, b) => a.consultant.localeCompare(b.consultant, "fr"));
  return reussite({ mois, valide: dernier !== null && mois <= dernier, lignes });
}

/**
 * CORRIGER LES JOURS D'UNE MISSION, UN MOIS : la correction l'emporte sur le
 * CRA, les factures et le théorique. Vide, elle est retirée — la ligne reste,
 * vide, avec son journal, et l'on revient au calcul. Un mois validé ne se
 * corrige plus. Hors du catalogue d'API, comme la validation.
 */
export async function corrigerJoursVariable(entree: unknown, contexte: Contexte): Promise<ResultatService<{ mois: string }>> {
  const analyse = schemaJoursVariable.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "VALIDER_VARIABLES");
  if (refus) return refus;
  const { missionId, mois, jours } = analyse.data;
  const dernier = await dernierMoisValide();
  if (dernier && mois <= dernier) return echecEtat("Ce mois est déjà validé : ses jours ne se corrigent plus. Un mois validé ne se rouvre pas.");
  const mission = await db.mission.findUnique({ where: { id: missionId }, select: { id: true } });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");

  const existante = await db.joursVariable.findUnique({ where: { missionId_mois: { missionId, mois } } });
  if ((existante?.joursCentiemes ?? null) === jours) return reussite({ mois });
  await db.$transaction(async (transaction) => {
    if (jours === null && !existante) return;
    if (existante) {
      const apres = await transaction.joursVariable.update({
        where: { id: existante.id },
        data: { joursCentiemes: jours, saisiParId: contexte.utilisateurId },
      });
      await journaliserModification(transaction, "JOURS_VARIABLE", existante.id, existante, apres, contexte);
      return;
    }
    const creee = await transaction.joursVariable.create({
      data: { missionId, mois, joursCentiemes: jours, saisiParId: contexte.utilisateurId },
    });
    await journaliserCreation(transaction, "JOURS_VARIABLE", creee.id, contexte);
    await journaliserModification(transaction, "JOURS_VARIABLE", creee.id, {}, creee, contexte);
  });
  return reussite({ mois });
}
