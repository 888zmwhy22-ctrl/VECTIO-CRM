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
 *       (`DPLUS:<mission>`, `BONUS:<personne>:<trimestre>:<poste>`…). Un
 *       palier relevé après la fin du trimestre, une prime perdue après coup,
 *       un barème corrigé : tout passe par une ligne de RÉGULARISATION à la
 *       validation suivante, sans réécrire le passé.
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
import { schemaMoisVariable } from "@/lib/validations";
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
import { calculerVariable } from "@/lib/services/variables";
import { dernierMoisValide } from "@/lib/services/verrou-variable";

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
  /** Ce qui a déjà été payé pour cette clé. */
  dejaPayeCentimes: number;
  /** Ce que cette validation paie : dû − déjà payé. */
  montantCentimes: number;
  regularisation: boolean;
};

/**
 * CE QUI EST À PAYER POUR UN MOIS, sans rien écrire. Pour chaque personne qui
 * a (ou a eu) un poste — désactivée comprise : une prime gagnée avant un
 * départ reste due —, les lignes ACQUISES au plus tard ce mois-là, moins ce
 * que les validations précédentes ont déjà payé.
 */
async function calculerAPayer(mois: Mois, maintenant: Date): Promise<LigneAPayer[]> {
  const annee = Number(mois.slice(0, 4));
  const personnes = await db.utilisateur.findMany({
    where: { postes: { some: { posteId: { not: null } } } },
    select: { id: true, prenom: true, nom: true },
  });
  const dejaPaye = await db.ligneVariableValidee.groupBy({
    by: ["utilisateurId", "cle"],
    _sum: { montantCentimes: true },
  });
  const paye = new Map(dejaPaye.map((ligne) => [`${ligne.utilisateurId}|${ligne.cle}`, ligne._sum.montantCentimes ?? 0]));

  const aPayer: LigneAPayer[] = [];
  for (const personne of personnes) {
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
    // Une clé déjà payée qui n'est plus due (prime perdue après coup) se
    // régularise à zéro : elle doit figurer même si le calcul ne la rend plus.
    const cles = new Set([
      ...dues.keys(),
      ...[...paye.keys()].filter((cle) => cle.startsWith(`${personne.id}|`)).map((cle) => cle.split("|")[1]),
    ]);
    const noms = await nomsDesLignes([...lignes.values()]);
    for (const cle of cles) {
      const ligne = lignes.get(cle);
      const du = dues.get(cle)?.montantCentimes ?? 0;
      const dejaPayeCentimes = paye.get(`${personne.id}|${cle}`) ?? 0;
      const montant = du - dejaPayeCentimes;
      if (montant === 0) continue;
      aPayer.push({
        utilisateurId: personne.id,
        personne: nomComplet(personne.prenom, personne.nom),
        cle,
        type: ligne?.type ?? cle.split(":")[0],
        libelle: ligne ? (LIBELLES.get(ligne.type) ?? ligne.type) : "Régularisation",
        compte: ligne?.compteId ? (noms.comptes.get(ligne.compteId) ?? null) : null,
        consultant: ligne?.candidatId ? (noms.candidats.get(ligne.candidatId) ?? null) : null,
        posteId: ligne?.posteId ?? null,
        baremeId: ligne?.baremeId ?? null,
        duCentimes: du,
        dejaPayeCentimes,
        montantCentimes: montant,
        regularisation: dejaPayeCentimes !== 0,
      });
    }
  }
  return aPayer.sort((a, b) => a.personne.localeCompare(b.personne) || a.cle.localeCompare(b.cle));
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
  const lignes = await calculerAPayer(mois, maintenant);
  return reussite({
    mois,
    refus: await refusDuMois(mois, maintenant),
    lignes,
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

  const lignes = await calculerAPayer(mois, maintenant);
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
    ["Mois", "Nom", "Prénom", "Email", "Événement", "Compte", "Consultant", "Montant (€)", "Régularisation", "Référence"],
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
      ligne.cle,
    ]),
  ];
  await db.$transaction(async (transaction) => {
    await journaliserExport(transaction, "VALIDATION_VARIABLE", validation.id, contexte);
  });
  return reussite({
    nomFichier: `variable-${validation.mois}.csv`,
    contenu: `﻿${lignes.map((ligne) => ligne.map(cellule).join(";")).join("\r\n")}\r\n`,
  });
}
