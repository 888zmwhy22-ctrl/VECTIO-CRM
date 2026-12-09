/**
 * =============================================================================
 *  Service — Les sources des candidats et « Sourcé par » (09/12/2026)
 * =============================================================================
 *  Décision de Louis : la source dit l'OUTIL (LinkedIn, Malt, Indeed…), pas
 *  « Job board » ; la liste se règle dans Administration › Sources des
 *  candidats par qui porte `GERER_SOURCING` (les deux Founders), sans
 *  livraison. Rien ne se supprime : une source s'archive, les fiches qui la
 *  portent la gardent (règle 8). Le `code` ne change jamais (règle 14).
 *
 *  « SOURCÉ PAR » EST DISTINCT DU PORTEUR : posé par qui CRÉE la fiche, il ne
 *  change que par `GERER_SOURCING`. Le porteur, lui, suit le candidat.
 *
 *  `preparerSourceEtSourcePar` est la SEULE vérification de ces champs : la
 *  création (formulaire, API), la modification et le sourcing éclair
 *  l'appellent. Écrite deux fois, elle aurait divergé.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { SOURCES_CANDIDAT, SOURCES_TECHNIQUES, libelle } from "@/lib/referentiels";
import { echec, echecEtat, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";

export type SourceDuCandidat = { code: string; libelle: string; ordre: number; archivee: boolean };

/** Toutes les sources, archivées comprises, dans l'ordre réglé. */
export async function lireSourcesCandidat(): Promise<SourceDuCandidat[]> {
  const lignes = await db.sourceCandidat.findMany({ orderBy: [{ ordre: "asc" }, { libelle: "asc" }] });
  return lignes.map((ligne) => ({ code: ligne.code, libelle: ligne.libelle, ordre: ligne.ordre, archivee: ligne.archiveLe !== null }));
}

/**
 * Le libellé d'un code : la table d'abord (une source ajoutée à l'écran),
 * puis le catalogue du code (techniques, anciennes), sinon le code lui-même.
 */
export function libelleDeSource(code: string, sources: readonly SourceDuCandidat[]): string {
  return sources.find((source) => source.code === code)?.libelle ?? libelle(SOURCES_CANDIDAT, code);
}

/** Les options d'une liste à choix : les actives, plus la valeur actuelle si elle ne l'est plus. */
export function optionsDeSources(sources: readonly SourceDuCandidat[], actuelle?: string | null) {
  const options = sources
    .filter((source) => !source.archivee || source.code === actuelle)
    .map((source) => ({ valeur: source.code, libelle: source.archivee ? `${source.libelle} (archivée)` : source.libelle }));
  if (actuelle && !options.some((option) => option.valeur === actuelle)) {
    options.push({ valeur: actuelle, libelle: libelle(SOURCES_CANDIDAT, actuelle) });
  }
  return options;
}

// -----------------------------------------------------------------------------
//  À l'écriture d'un candidat
// -----------------------------------------------------------------------------

type ChampsSourcing = {
  source?: string;
  sourceParId?: string | null;
  coopteParUtilisateurId?: string | null;
  coopteParCandidatId?: string | null;
  coopteParNom?: string | null;
};

type Actuel = {
  source: string;
  sourceParId: string | null;
  coopteParUtilisateurId: string | null;
  coopteParCandidatId: string | null;
  coopteParNom: string | null;
} | null;

export type ChampsSourcingEcrits = {
  source: string;
  sourceParId: string | null;
  coopteParUtilisateurId: string | null;
  coopteParCandidatId: string | null;
  coopteParNom: string | null;
};

/**
 * Vérifie la source, « Sourcé par » et la cooptation, et rend ce qu'il faut
 * écrire. `actuel` vide = une création.
 *
 *   · LA SOURCE est une source ACTIVE de la table, ou la valeur actuelle (une
 *     fiche « Job board » se modifie sans être reclassée). Une source
 *     technique ne se choisit pas.
 *   · « SOURCÉ PAR » vaut, à la création, qui crée ; le changer (ou le poser
 *     sur quelqu'un d'autre) demande `GERER_SOURCING`. Une personne active.
 *   · LA COOPTATION n'a de sens qu'avec la source « Cooptation » : une autre
 *     source la vide. Un collègue actif, un consultant, ou un nom libre.
 */
export async function preparerSourceEtSourcePar(
  champs: ChampsSourcing,
  actuel: Actuel,
  contexte: Contexte,
  sourceParDefaut = "SAISIE_MANUELLE",
): Promise<ResultatService<ChampsSourcingEcrits>> {
  const source = champs.source ?? actuel?.source ?? sourceParDefaut;
  if (source !== actuel?.source) {
    const refus = await verifierSource(source, sourceParDefaut);
    if (refus) return refus;
  }

  // « Sourcé par ».
  const parDefaut = actuel ? actuel.sourceParId : contexte.utilisateurId;
  const sourceParId = champs.sourceParId === undefined ? parDefaut : champs.sourceParId;
  if (sourceParId !== parDefaut) {
    const refus = exigerPermission(contexte, "GERER_SOURCING");
    if (refus) return echec("Seul un Founder change « Sourcé par » : il est posé par qui crée la fiche.", { sourceParId: ["Réservé aux Founders."] });
    if (sourceParId) {
      const personne = await db.utilisateur.findUnique({ where: { id: sourceParId }, select: { actif: true } });
      if (!personne?.actif) return echec("Choisissez une personne active.", { sourceParId: ["Personne introuvable ou désactivée."] });
    }
  }

  // La cooptation.
  if (source !== "COOPTATION") {
    return reussite({ source, sourceParId, coopteParUtilisateurId: null, coopteParCandidatId: null, coopteParNom: null });
  }
  const coopte = {
    coopteParUtilisateurId:
      champs.coopteParUtilisateurId === undefined ? (actuel?.coopteParUtilisateurId ?? null) : champs.coopteParUtilisateurId,
    coopteParCandidatId: champs.coopteParCandidatId === undefined ? (actuel?.coopteParCandidatId ?? null) : champs.coopteParCandidatId,
    coopteParNom: champs.coopteParNom === undefined ? (actuel?.coopteParNom ?? null) : champs.coopteParNom,
  };
  const renseignes = [coopte.coopteParUtilisateurId, coopte.coopteParCandidatId, coopte.coopteParNom].filter(Boolean);
  if (renseignes.length > 1) {
    return echec("« Coopté par » : un collègue, un consultant OU un nom, pas plusieurs.", { coopteParNom: ["Un seul choix."] });
  }
  if (coopte.coopteParUtilisateurId && coopte.coopteParUtilisateurId !== actuel?.coopteParUtilisateurId) {
    const collegue = await db.utilisateur.findUnique({ where: { id: coopte.coopteParUtilisateurId }, select: { actif: true } });
    if (!collegue?.actif) return echec("Ce collègue n'existe pas ou n'est plus actif.", { coopteParUtilisateurId: ["Introuvable."] });
  }
  if (coopte.coopteParCandidatId && coopte.coopteParCandidatId !== actuel?.coopteParCandidatId) {
    const consultant = await db.candidat.findUnique({
      where: { id: coopte.coopteParCandidatId },
      select: { statut: true, anonymiseLe: true, supprimeLe: true },
    });
    if (!consultant || consultant.anonymiseLe || consultant.supprimeLe || consultant.statut !== "CONSULTANT") {
      return echec("Choisissez un consultant du groupe.", { coopteParCandidatId: ["Introuvable."] });
    }
  }
  return reussite({ source, sourceParId, ...coopte });
}

async function verifierSource(code: string, sourceParDefaut: string) {
  // La source technique d'une création (saisie, import) se pose sans se choisir.
  if (SOURCES_TECHNIQUES.includes(code)) {
    return code === sourceParDefaut ? null : echec("Cette source ne se choisit pas.", { source: ["Choisissez une source de la liste."] });
  }
  const ligne = await db.sourceCandidat.findUnique({ where: { code }, select: { archiveLe: true } });
  if (!ligne) return echec("Cette source n'existe pas.", { source: ["Choisissez une source de la liste."] });
  if (ligne.archiveLe) return echec("Cette source est archivée.", { source: ["Choisissez une source active."] });
  return null;
}

// -----------------------------------------------------------------------------
//  Administration › Sources des candidats
// -----------------------------------------------------------------------------

const schemaNouvelleSource = z.object({
  libelle: z.string().trim().min(2, "Deux lettres au moins.").max(60, "60 signes au plus."),
});

const schemaSourceModifiee = z.object({
  code: z.string().trim().min(1),
  libelle: z.string().trim().min(2, "Deux lettres au moins.").max(60, "60 signes au plus.").optional(),
  ordre: z.coerce.number().int().min(0).max(10_000).optional(),
});

/** Un code lisible, tiré du libellé (« Talent.io » → « TALENT_IO »), unique. */
export function codeDeSource(libelleSource: string, pris: ReadonlySet<string>): string {
  const base =
    libelleSource
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 30) || "SOURCE";
  let code = base.length >= 2 ? base : `SOURCE_${base}`;
  for (let n = 2; pris.has(code); n += 1) code = `${base}_${n}`;
  return code;
}

function memeLibelle(a: string, b: string) {
  return a.toLocaleLowerCase("fr") === b.toLocaleLowerCase("fr");
}

export async function ajouterSourceCandidat(entree: unknown, contexte: Contexte): Promise<ResultatService<{ code: string }>> {
  const refus = exigerPermission(contexte, "GERER_SOURCING");
  if (refus) return refus;
  const analyse = schemaNouvelleSource.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const sources = await lireSourcesCandidat();
  const homonyme = sources.find((source) => memeLibelle(source.libelle, analyse.data.libelle));
  if (homonyme) {
    return echecEtat(
      homonyme.archivee
        ? `« ${homonyme.libelle} » existe, archivée : réactivez-la plutôt que d'en créer une seconde.`
        : `« ${homonyme.libelle} » existe déjà.`,
    );
  }
  const pris = new Set([...sources.map((source) => source.code), ...SOURCES_CANDIDAT.map((source) => source.valeur)]);
  const code = codeDeSource(analyse.data.libelle, pris);
  const ordre = Math.max(0, ...sources.filter((source) => !source.archivee).map((source) => source.ordre)) + 10;
  await db.$transaction(async (transaction) => {
    const creee = await transaction.sourceCandidat.create({ data: { code, libelle: analyse.data.libelle, ordre } });
    await journaliserCreation(transaction, "SOURCE_CANDIDAT", code, contexte);
    await journaliserModification(transaction, "SOURCE_CANDIDAT", code, {}, creee, contexte);
  });
  return reussite({ code });
}

export async function modifierSourceCandidat(entree: unknown, contexte: Contexte): Promise<ResultatService<{ code: string }>> {
  const refus = exigerPermission(contexte, "GERER_SOURCING");
  if (refus) return refus;
  const analyse = schemaSourceModifiee.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { code, libelle: nouveau, ordre } = analyse.data;
  const avant = await db.sourceCandidat.findUnique({ where: { code } });
  if (!avant) return echecIntrouvable("Cette source n'existe pas.");
  if (nouveau && !memeLibelle(nouveau, avant.libelle)) {
    const homonyme = (await lireSourcesCandidat()).find((source) => source.code !== code && memeLibelle(source.libelle, nouveau));
    if (homonyme) return echecEtat(`« ${homonyme.libelle} » existe déjà.`);
  }
  const donnees = { libelle: nouveau ?? avant.libelle, ordre: ordre ?? avant.ordre };
  if (donnees.libelle === avant.libelle && donnees.ordre === avant.ordre) return reussite({ code });
  await db.$transaction(async (transaction) => {
    const apres = await transaction.sourceCandidat.update({ where: { code }, data: donnees });
    await journaliserModification(transaction, "SOURCE_CANDIDAT", code, avant, apres, contexte);
  });
  return reussite({ code });
}

/** Archiver ou réactiver : jamais supprimer — les fiches gardent leur source. */
export async function archiverSourceCandidat(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ code: string; archivee: boolean }>> {
  const refus = exigerPermission(contexte, "GERER_SOURCING");
  if (refus) return refus;
  const analyse = z.object({ code: z.string().trim().min(1), archiver: z.boolean() }).safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { code, archiver } = analyse.data;
  const avant = await db.sourceCandidat.findUnique({ where: { code } });
  if (!avant) return echecIntrouvable("Cette source n'existe pas.");
  if ((avant.archiveLe !== null) === archiver) return reussite({ code, archivee: archiver });
  if (archiver) {
    const actives = await db.sourceCandidat.count({ where: { archiveLe: null } });
    if (actives <= 1) return echecEtat("Gardez au moins une source active : sans elle, on ne crée plus de candidat.");
  }
  await db.$transaction(async (transaction) => {
    const apres = await transaction.sourceCandidat.update({ where: { code }, data: { archiveLe: archiver ? new Date() : null } });
    await journaliserModification(transaction, "SOURCE_CANDIDAT", code, avant, apres, contexte);
  });
  return reussite({ code, archivee: archiver });
}

/** Pour l'écran d'administration : la liste, et le nombre de candidats de chacune. */
export async function lireAdministrationSources(contexte: Contexte) {
  if (!aLaPermission(contexte, "GERER_SOURCING")) return echecIntrouvable("Cette page n'existe pas.");
  const [sources, comptes] = await Promise.all([
    lireSourcesCandidat(),
    db.candidat.groupBy({ by: ["source"], where: { anonymiseLe: null, supprimeLe: null }, _count: { _all: true } }),
  ]);
  const nombre = new Map(comptes.map((ligne) => [ligne.source, ligne._count._all]));
  return reussite(sources.map((source) => ({ ...source, candidats: nombre.get(source.code) ?? 0 })));
}
