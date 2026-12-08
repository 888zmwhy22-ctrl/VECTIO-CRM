/**
 * LES CHARGES DÉTAILLÉES D'UNE SOCIÉTÉ (lot « Charges détaillées »).
 *
 * Elles remplacent la saisie globale du lot 17 (`charges_mensuelles`, gardée
 * en base mais plus lue ni écrite) : des POSTES que Louis gère lui-même, par
 * société, chacun d'un type — exploitation (EBITDA) ou amortissement (EBIT) —
 * et un montant par poste et par mois. Le calcul est pur (`src/lib/charges.ts`) ;
 * ce service lit, vérifie et écrit.
 *
 * Mêmes portes que l'ancienne saisie : `SAISIR_FINANCE` pour écrire, hors
 * « voir comme » (`refusSaisie`) ; `VOIR_FINANCE` pour lire (`refusLecture`).
 * Le Groupe n'a pas de charges à lui : il est la SOMME de ses sociétés.
 * Tout se journalise dans la transaction de l'écriture (règle 9), et rien ne
 * se supprime : un poste se RETIRE à partir d'un mois (règle 8).
 */

import { db } from "@/lib/db";
import {
  chargesParMois,
  montantsDuMois,
  posteActif,
  totauxDesCharges,
  type MontantPourCalcul,
  type PostePourCalcul,
  type TotauxCharges,
} from "@/lib/charges";
import type { ChargesDuMois } from "@/lib/finance";
import { decalerMois, type Mois } from "@/lib/finance/valeurs";
import type { TypePosteCharge } from "@/lib/referentiels";
import {
  schemaMoisDeCharges,
  schemaMontantCharge,
  schemaPosteChargeModifie,
  schemaPosteChargeNouveau,
  schemaPosteChargeRetire,
} from "@/lib/validations";
import {
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { exigerPermission } from "@/lib/services/droits";
import { refusLecture } from "@/lib/services/finance-acces";
import { journaliserCreation, journaliserModification, type ClientTransaction } from "@/lib/services/journal";

/** Les deux portes de toute écriture : l'interrupteur de l'espace Finance, puis la permission. */
function refusSaisie(contexte: Contexte) {
  return refusFonctionEteinte("ESPACE_FINANCE") ?? exigerPermission(contexte, "SAISIR_FINANCE");
}

// -----------------------------------------------------------------------------
//  Lecture des données d'une société
// -----------------------------------------------------------------------------

type PosteLu = PostePourCalcul & { libelle: string; type: TypePosteCharge };

/** Une société qui porte des charges : elle existe, et ce n'est pas le Groupe. */
async function refusSociete(entite: string) {
  const societe = await db.societe.findUnique({ where: { code: entite }, select: { couvreLeGroupe: true } });
  if (!societe) return echecIntrouvable("Cette société n'existe pas.");
  if (societe.couvreLeGroupe) return echecEtat("Les charges se saisissent par société : le Groupe en est la somme.");
  return null;
}

/** Les postes d'une société, exploitation d'abord, dans l'ordre de leur création. */
async function postesDe(entite: string): Promise<PosteLu[]> {
  const postes = await db.posteCharge.findMany({
    // Lot J : un poste supprimé (jamais saisi) n'apparaît plus nulle part.
    where: { entite, supprimeLe: null },
    orderBy: [{ creeLe: "asc" }, { id: "asc" }],
    select: { id: true, libelle: true, type: true, retireDepuis: true },
  });
  return postes
    .map((poste) => ({ ...poste, type: poste.type as TypePosteCharge }))
    .sort((a, b) => (a.type === b.type ? 0 : a.type === "EXPLOITATION" ? -1 : 1));
}

async function retiresSansMontant(postes: PosteLu[]): Promise<{ id: string; libelle: string }[]> {
  const retires = postes.filter((poste) => poste.retireDepuis !== null);
  if (retires.length === 0) return [];
  const avecMontant = new Set(
    (
      await db.montantCharge.findMany({
        where: { posteId: { in: retires.map((p) => p.id) }, montantCentimes: { not: 0 } },
        select: { posteId: true },
        distinct: ["posteId"],
      })
    ).map((ligne) => ligne.posteId),
  );
  return retires.filter((poste) => !avecMontant.has(poste.id)).map((poste) => ({ id: poste.id, libelle: poste.libelle }));
}

async function montantsDe(posteIds: readonly string[], jusquAu: Mois): Promise<MontantPourCalcul[]> {
  if (posteIds.length === 0) return [];
  return db.montantCharge.findMany({
    where: { posteId: { in: [...posteIds] }, mois: { lte: jusquAu } },
    select: { posteId: true, mois: true, montantCentimes: true },
  });
}

/**
 * Les charges d'une société par mois, pour l'EBITDA et l'EBIT de l'espace
 * Finance. Sans contexte : c'est un CALCUL, que `lireEspaceFinance` appelle
 * après avoir vérifié `VOIR_FINANCE` (règle 21) — hors du catalogue d'API.
 */
export async function chargesDeLaSociete(entite: string, jusquAu: Mois): Promise<Map<Mois, ChargesDuMois>> {
  const postes = await postesDe(entite);
  return chargesParMois(postes, await montantsDe(postes.map((p) => p.id), jusquAu), jusquAu);
}

// -----------------------------------------------------------------------------
//  Lire un mois, lire une année
// -----------------------------------------------------------------------------

export type LignePosteDuMois = {
  id: string;
  libelle: string;
  type: TypePosteCharge;
  montantCentimes: number | null;
};

export type ChargesDuMoisLues = {
  entite: string;
  mois: Mois;
  postes: LignePosteDuMois[];
  /** Le mois n'est pas saisi : les montants sont ceux de `proposeDepuis`, à confirmer. */
  propose: boolean;
  proposeDepuis: Mois | null;
  totaux: TotauxCharges;
  /** Postes retirés avant ce mois : ils ne sont plus montés, seulement comptés. */
  postesRetires: number;
  /**
   * Lot J : les postes retirés qui n'ont JAMAIS porté de montant — eux seuls
   * se suppriment définitivement (un montant fait l'EBITDA passé).
   */
  retiresSansMontant: { id: string; libelle: string }[];
};

export async function lireChargesDuMois(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ChargesDuMoisLues>> {
  const refus = refusLecture(contexte);
  if (refus) return refus;
  const analyse = schemaMoisDeCharges.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { entite, mois } = analyse.data;
  const refusS = await refusSociete(entite);
  if (refusS) return refusS;

  const postes = await postesDe(entite);
  const lu = montantsDuMois(postes, await montantsDe(postes.map((p) => p.id), mois), mois);
  const actifs = postes.filter((poste) => posteActif(poste, mois));
  return reussite({
    entite,
    mois,
    postes: actifs.map((poste) => ({
      id: poste.id,
      libelle: poste.libelle,
      type: poste.type,
      montantCentimes: lu.valeurs.get(poste.id) ?? null,
    })),
    propose: lu.propose,
    proposeDepuis: lu.proposeDepuis,
    totaux: totauxDesCharges(actifs, lu.valeurs),
    postesRetires: postes.length - actifs.length,
    retiresSansMontant: await retiresSansMontant(postes),
  });
}

export type LignePosteDeLAnnee = {
  id: string;
  libelle: string;
  type: TypePosteCharge;
  /** Un montant par mois ; `undefined` = le poste n'existe plus ce mois-là. */
  mois: (number | null | undefined)[];
};

export type ChargesDeLAnneeLues = {
  entite: string;
  annee: number;
  mois: Mois[];
  postes: LignePosteDeLAnnee[];
  /** Pour chaque mois : proposé (non saisi) ou non. */
  proposes: boolean[];
  totaux: TotauxCharges[];
  totalAnnee: TotauxCharges;
};

/**
 * Les douze mois d'une société, pour la vue « Année » : les postes en lignes,
 * les mois en colonnes. Un mois non saisi montre sa PROPOSITION, marquée.
 */
export async function lireChargesDeLAnneeDetaillees(
  { entite, annee }: { entite: string; annee: number },
  contexte: Contexte,
): Promise<ResultatService<ChargesDeLAnneeLues>> {
  const refus = refusLecture(contexte);
  if (refus) return refus;
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) return echecEtat("Année invalide.");
  const refusS = await refusSociete(entite);
  if (refusS) return refusS;

  const moisDeLAnnee: Mois[] = Array.from({ length: 12 }, (_, i) => `${annee}-${String(i + 1).padStart(2, "0")}`);
  const postes = await postesDe(entite);
  const montants = await montantsDe(postes.map((p) => p.id), `${annee}-12`);
  const lus = moisDeLAnnee.map((mois) => montantsDuMois(postes, montants, mois));
  // Un poste retiré avant janvier n'a rien à dire de cette année.
  const visibles = postes.filter((poste) => posteActif(poste, moisDeLAnnee[0]));
  const totaux = lus.map((lu, i) => totauxDesCharges(postes.filter((p) => posteActif(p, moisDeLAnnee[i])), lu.valeurs));
  return reussite({
    entite,
    annee,
    mois: moisDeLAnnee,
    postes: visibles.map((poste) => ({
      id: poste.id,
      libelle: poste.libelle,
      type: poste.type,
      mois: lus.map((lu, i) => (posteActif(poste, moisDeLAnnee[i]) ? (lu.valeurs.get(poste.id) ?? null) : undefined)),
    })),
    proposes: lus.map((lu) => lu.propose),
    totaux,
    totalAnnee: totaux.reduce(
      (somme, t) => ({
        exploitationCentimes: somme.exploitationCentimes + t.exploitationCentimes,
        amortissementsCentimes: somme.amortissementsCentimes + t.amortissementsCentimes,
        totalCentimes: somme.totalCentimes + t.totalCentimes,
      }),
      { exploitationCentimes: 0, amortissementsCentimes: 0, totalCentimes: 0 },
    ),
  });
}

// -----------------------------------------------------------------------------
//  Les postes
// -----------------------------------------------------------------------------

export async function ajouterPosteCharge(entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const refus = refusSaisie(contexte);
  if (refus) return refus;
  const analyse = schemaPosteChargeNouveau.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { entite, libelle, type } = analyse.data;
  const refusS = await refusSociete(entite);
  if (refusS) return refusS;
  const homonyme = (await postesDe(entite)).find(
    (poste) => poste.retireDepuis === null && poste.libelle.toLocaleLowerCase("fr") === libelle.toLocaleLowerCase("fr"),
  );
  if (homonyme) return echecEtat(`Le poste « ${homonyme.libelle} » existe déjà pour cette société.`);

  const id = await db.$transaction(async (transaction) => {
    const cree = await transaction.posteCharge.create({ data: { entite, libelle, type, creeParId: contexte.utilisateurId } });
    await journaliserCreation(transaction, "POSTE_CHARGE", cree.id, contexte);
    await journaliserModification(transaction, "POSTE_CHARGE", cree.id, {}, cree, contexte);
    return cree.id;
  });
  return reussite({ id });
}

function posteOuRefus(posteId: string) {
  return db.posteCharge.findUnique({ where: { id: posteId } });
}

export async function modifierPosteCharge(entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const refus = refusSaisie(contexte);
  if (refus) return refus;
  const analyse = schemaPosteChargeModifie.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { posteId, libelle, type } = analyse.data;
  const avant = await posteOuRefus(posteId);
  if (!avant) return echecIntrouvable("Ce poste de charges n'existe pas.");
  if (avant.retireDepuis !== null) return echecEtat("Ce poste est retiré : il ne se modifie plus.");
  const donnees = { libelle: libelle ?? avant.libelle, type: type ?? avant.type };
  if (donnees.libelle === avant.libelle && donnees.type === avant.type) return reussite({ id: posteId });
  if (donnees.libelle.toLocaleLowerCase("fr") !== avant.libelle.toLocaleLowerCase("fr")) {
    const homonyme = (await postesDe(avant.entite)).find(
      (poste) =>
        poste.id !== posteId &&
        poste.retireDepuis === null &&
        poste.libelle.toLocaleLowerCase("fr") === donnees.libelle.toLocaleLowerCase("fr"),
    );
    if (homonyme) return echecEtat(`Le poste « ${homonyme.libelle} » existe déjà pour cette société.`);
  }
  await db.$transaction(async (transaction) => {
    const apres = await transaction.posteCharge.update({ where: { id: posteId }, data: donnees });
    await journaliserModification(transaction, "POSTE_CHARGE", posteId, avant, apres, contexte);
  });
  return reussite({ id: posteId });
}

/**
 * LA CORBEILLE : le poste ne compte plus à partir du mois affiché. Les mois
 * d'avant le gardent, montants compris — l'historique ne change pas, et les
 * mois proposés à partir de celui-ci ne le reprennent plus.
 */
export async function retirerPosteCharge(entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const refus = refusSaisie(contexte);
  if (refus) return refus;
  const analyse = schemaPosteChargeRetire.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { posteId, mois } = analyse.data;
  const avant = await posteOuRefus(posteId);
  if (!avant) return echecIntrouvable("Ce poste de charges n'existe pas.");
  if (avant.retireDepuis !== null && avant.retireDepuis <= mois) return echecEtat("Ce poste est déjà retiré.");

  await db.$transaction(async (transaction) => {
    const apres = await transaction.posteCharge.update({ where: { id: posteId }, data: { retireDepuis: mois } });
    await journaliserModification(transaction, "POSTE_CHARGE", posteId, avant, apres, contexte);
  });
  return reussite({ id: posteId });
}

// -----------------------------------------------------------------------------
//  Les montants
// -----------------------------------------------------------------------------

/** Écrit un montant s'il change, journalisé dans la transaction. */
async function ecrireMontant(
  transaction: ClientTransaction,
  { posteId, mois, montantCentimes }: { posteId: string; mois: Mois; montantCentimes: number | null },
  contexte: Contexte,
): Promise<boolean> {
  const existant = await transaction.montantCharge.findUnique({ where: { posteId_mois: { posteId, mois } } });
  if (existant) {
    if (existant.montantCentimes === montantCentimes) return false;
    const apres = await transaction.montantCharge.update({
      where: { id: existant.id },
      data: { montantCentimes, saisiParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "MONTANT_CHARGE", existant.id, existant, apres, contexte);
    return true;
  }
  // Une ligne vide qui n'existe pas encore n'a rien à dire.
  if (montantCentimes === null) return false;
  const cree = await transaction.montantCharge.create({
    data: { posteId, mois, montantCentimes, saisiParId: contexte.utilisateurId },
  });
  await journaliserCreation(transaction, "MONTANT_CHARGE", cree.id, contexte);
  await journaliserModification(transaction, "MONTANT_CHARGE", cree.id, {}, cree, contexte);
  return true;
}

/**
 * Ce qu'il faut écrire pour qu'un mois proposé devienne SAISI : les montants
 * proposés, tels quels. Vide pour un mois déjà saisi.
 */
async function propositionAEcrire(entite: string, mois: Mois) {
  const postes = await postesDe(entite);
  const lu = montantsDuMois(postes, await montantsDe(postes.map((p) => p.id), mois), mois);
  if (!lu.propose) return { postes, lu, aEcrire: [] as { posteId: string; mois: Mois; montantCentimes: number | null }[] };
  return {
    postes,
    lu,
    aEcrire: [...lu.valeurs].map(([posteId, montantCentimes]) => ({ posteId, mois, montantCentimes })),
  };
}

/**
 * Le montant d'un poste pour un mois, tapé dans la ligne. Sur un mois encore
 * PROPOSÉ, les autres postes reçoivent d'abord leur montant proposé : sinon
 * saisir le loyer ferait disparaître tous les autres postes du mois.
 */
export async function enregistrerMontantCharge(entree: unknown, contexte: Contexte): Promise<ResultatService<{ mois: Mois }>> {
  const refus = refusSaisie(contexte);
  if (refus) return refus;
  const analyse = schemaMontantCharge.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { posteId, mois } = analyse.data;
  const montantCentimes = analyse.data.montant ?? null;
  const poste = await posteOuRefus(posteId);
  if (!poste) return echecIntrouvable("Ce poste de charges n'existe pas.");
  if (!posteActif(poste, mois)) return echecEtat("Ce poste est retiré pour ce mois.");

  const { aEcrire } = await propositionAEcrire(poste.entite, mois);
  await db.$transaction(async (transaction) => {
    for (const ligne of aEcrire) {
      if (ligne.posteId !== posteId) await ecrireMontant(transaction, ligne, contexte);
    }
    await ecrireMontant(transaction, { posteId, mois, montantCentimes }, contexte);
  });
  return reussite({ mois });
}

/** « Confirmer » : un mois proposé devient saisi, tel quel. Rejouer ne refait rien. */
export async function confirmerMoisDeCharges(entree: unknown, contexte: Contexte): Promise<ResultatService<{ ecrits: number }>> {
  const refus = refusSaisie(contexte);
  if (refus) return refus;
  const analyse = schemaMoisDeCharges.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { entite, mois } = analyse.data;
  const refusS = await refusSociete(entite);
  if (refusS) return refusS;
  const { aEcrire } = await propositionAEcrire(entite, mois);
  const ecrits = await db.$transaction(async (transaction) => {
    let n = 0;
    for (const ligne of aEcrire) if (await ecrireMontant(transaction, ligne, contexte)) n += 1;
    return n;
  });
  return reussite({ ecrits });
}

/**
 * « Recopier jusqu'en décembre » : les montants du mois affiché REMPLACENT
 * ceux des mois suivants de la même année, poste par poste — y compris un
 * montant déjà saisi plus loin (le bouton le dit). Un poste retiré entre-temps
 * n'est pas recopié au-delà de son retrait. Chaque changement est journalisé.
 */
export async function recopierChargesJusquEnDecembre(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ mois: number; ecrits: number }>> {
  const refus = refusSaisie(contexte);
  if (refus) return refus;
  const analyse = schemaMoisDeCharges.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { entite, mois } = analyse.data;
  const refusS = await refusSociete(entite);
  if (refusS) return refusS;
  const decembre: Mois = `${mois.slice(0, 4)}-12`;
  if (mois === decembre) return echecEtat("Décembre est le dernier mois de l'année : il n'y a rien après lui.");

  const { postes, lu, aEcrire } = await propositionAEcrire(entite, mois);
  if (![...lu.valeurs.values()].some((valeur) => valeur !== null)) {
    return echecEtat("Ce mois n'a aucun montant à recopier.");
  }
  const cibles: Mois[] = [];
  for (let suivant = decalerMois(mois, 1); suivant <= decembre; suivant = decalerMois(suivant, 1)) cibles.push(suivant);

  const ecrits = await db.$transaction(async (transaction) => {
    let n = 0;
    for (const ligne of aEcrire) if (await ecrireMontant(transaction, ligne, contexte)) n += 1;
    for (const cible of cibles) {
      for (const poste of postes) {
        if (!posteActif(poste, mois) || !posteActif(poste, cible)) continue;
        if (await ecrireMontant(transaction, { posteId: poste.id, mois: cible, montantCentimes: lu.valeurs.get(poste.id) ?? null }, contexte)) {
          n += 1;
        }
      }
    }
    return n;
  });
  return reussite({ mois: cibles.length, ecrits });
}
