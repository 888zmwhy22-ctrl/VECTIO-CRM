/**
 * =============================================================================
 *  Service — L'origine d'un besoin et l'appel d'offres (09/12/2026)
 * =============================================================================
 *  Décisions de Louis (indicateurs qualité MGT-TAB-001) :
 *
 *   · L'ORIGINE se choisit d'un clic À LA CRÉATION À L'ÉCRAN, et là
 *     seulement : un import, le mode appel ou l'API posent « Non renseigné »
 *     sans bloquer. Les besoins d'avant gardent « Non renseigné ».
 *   · « Plateforme de référencement » demande LAQUELLE.
 *   · LES DEUX LISTES (origines, plateformes) se règlent par les Founders
 *     (`GERER_ORIGINES_BESOIN`), comme les sources des candidats (règle 72) :
 *     le code ne change jamais, on renomme, on ordonne, on archive.
 *   · LA CASE « APPEL D'OFFRES » se coche d'office pour une plateforme ou un
 *     appel d'offres public ; puis « répondu » (oui / non, date) et
 *     « gagné / perdu ». C'est d'elle que viennent les AO reçus, le taux de
 *     réponse et le taux de transformation du tableau qualité.
 *
 *  `preparerOrigineDuBesoin` est la SEULE vérification de ces champs : la
 *  création et la modification d'un besoin l'appellent.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import {
  LIBELLE_ORIGINE_NON_RENSEIGNEE,
  LISTES_BESOIN,
  ORIGINE_NON_RENSEIGNEE,
  ORIGINE_PLATEFORME,
  ORIGINES_APPEL_OFFRES,
  REPONSES_AO,
  RESULTATS_AO,
  type ListeBesoin,
} from "@/lib/referentiels";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { codeDeSource } from "@/lib/services/sources-candidat";

export type ValeurDeListe = { code: string; libelle: string; ordre: number; archivee: boolean };
export type ListesDuBesoin = { origines: ValeurDeListe[]; plateformes: ValeurDeListe[] };

/** Les deux listes, archivées comprises, dans l'ordre réglé. */
export async function lireListesBesoin(): Promise<ListesDuBesoin> {
  const lignes = await db.valeurListeBesoin.findMany({ orderBy: [{ ordre: "asc" }, { libelle: "asc" }] });
  const de = (liste: ListeBesoin) =>
    lignes
      .filter((ligne) => ligne.liste === liste)
      .map((ligne) => ({ code: ligne.code, libelle: ligne.libelle, ordre: ligne.ordre, archivee: ligne.archiveLe !== null }));
  return { origines: de("ORIGINE"), plateformes: de("PLATEFORME") };
}

/** Le libellé d'une origine ou d'une plateforme ; « Non renseigné » pour la valeur technique. */
export function libelleDeValeur(code: string | null, valeurs: readonly ValeurDeListe[]): string {
  if (!code || code === ORIGINE_NON_RENSEIGNEE) return LIBELLE_ORIGINE_NON_RENSEIGNEE;
  return valeurs.find((valeur) => valeur.code === code)?.libelle ?? code;
}

/** Les options d'une liste : les actives, plus la valeur actuelle si elle ne l'est plus. */
export function optionsDeValeurs(valeurs: readonly ValeurDeListe[], actuelle?: string | null) {
  return valeurs
    .filter((valeur) => !valeur.archivee || valeur.code === actuelle)
    .map((valeur) => ({ valeur: valeur.code, libelle: valeur.archivee ? `${valeur.libelle} (archivée)` : valeur.libelle }));
}

// -----------------------------------------------------------------------------
//  À l'écriture d'un besoin
// -----------------------------------------------------------------------------

type ChampsOrigine = { origine?: string; plateformeCode?: string; appelOffres?: boolean };
type ActuelOrigine = { origine: string; plateformeCode: string | null; appelOffres: boolean } | null;
export type OrigineEcrite = { origine: string; plateformeCode: string | null; appelOffres: boolean };

/**
 * Vérifie l'origine, la plateforme et la case « Appel d'offres », et rend ce
 * qu'il faut écrire. `actuel` vide = une création. `origineExigee` : la
 * création À L'ÉCRAN (décision de Louis) — partout ailleurs, l'absence vaut
 * « Non renseigné ».
 */
export async function preparerOrigineDuBesoin(
  champs: ChampsOrigine,
  actuel: ActuelOrigine,
  options: { origineExigee?: boolean } = {},
): Promise<ResultatService<OrigineEcrite>> {
  const origine = champs.origine ?? actuel?.origine ?? ORIGINE_NON_RENSEIGNEE;
  if (options.origineExigee && origine === ORIGINE_NON_RENSEIGNEE) {
    return echec("Dites d'où vient le besoin.", { origine: ["Choisissez l'origine du besoin."] });
  }
  if (origine !== (actuel?.origine ?? ORIGINE_NON_RENSEIGNEE)) {
    if (origine === ORIGINE_NON_RENSEIGNEE) {
      return echec("« Non renseigné » ne se choisit pas.", { origine: ["Choisissez une origine de la liste."] });
    }
    const refus = await verifierValeur("ORIGINE", origine, "origine");
    if (refus) return refus;
  }

  let plateformeCode: string | null = null;
  if (origine === ORIGINE_PLATEFORME) {
    plateformeCode = champs.plateformeCode ?? (actuel?.origine === ORIGINE_PLATEFORME ? actuel.plateformeCode : null);
    if (!plateformeCode && options.origineExigee) {
      return echec("Dites de quelle plateforme vient le besoin.", { plateformeCode: ["Choisissez la plateforme."] });
    }
    if (plateformeCode && plateformeCode !== actuel?.plateformeCode) {
      const refus = await verifierValeur("PLATEFORME", plateformeCode, "plateformeCode");
      if (refus) return refus;
    }
  }

  // Une plateforme ou un AO public EST un appel d'offres : la case suit.
  const appelOffres = ORIGINES_APPEL_OFFRES.includes(origine) ? true : (champs.appelOffres ?? actuel?.appelOffres ?? false);
  return reussite({ origine, plateformeCode, appelOffres });
}

async function verifierValeur(liste: ListeBesoin, code: string, champ: string) {
  const ligne = await db.valeurListeBesoin.findUnique({ where: { liste_code: { liste, code } }, select: { archiveLe: true } });
  const quoi = liste === "ORIGINE" ? "Cette origine" : "Cette plateforme";
  if (!ligne) return echec(`${quoi} n'existe pas.`, { [champ]: ["Choisissez dans la liste."] });
  if (ligne.archiveLe) return echec(`${quoi} est archivée.`, { [champ]: ["Choisissez une valeur active."] });
  return null;
}

// -----------------------------------------------------------------------------
//  Répondu, gagné, perdu
// -----------------------------------------------------------------------------

const dateTexte = z.preprocess(
  (valeur) => (valeur === "" || valeur === null || valeur === undefined ? null : valeur),
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date au format AAAA-MM-JJ.")
    .transform((valeur) => new Date(`${valeur}T00:00:00`))
    .nullable(),
);

const schemaAppelOffres = z.object({
  aoReponse: z.preprocess(
    (valeur) => (valeur === "" ? null : valeur),
    z.enum(REPONSES_AO.map((r) => r.valeur) as ["OUI", "NON"]).nullable(),
  ),
  aoReponseLe: dateTexte.optional(),
  aoResultat: z.preprocess(
    (valeur) => (valeur === "" || valeur === undefined ? null : valeur),
    z.enum(RESULTATS_AO.map((r) => r.valeur) as ["GAGNE", "PERDU"]).nullable(),
  ),
});

/**
 * La suite d'un appel d'offres : y a-t-on répondu (et quand), l'a-t-on gagné.
 * Le droit est celui de modifier le besoin. « Gagné / perdu » n'a de sens
 * qu'après une réponse ; sa date se pose au moment où on le dit.
 */
export async function enregistrerAppelOffres(
  besoinId: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaAppelOffres.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const actuel = await db.besoin.findUnique({ where: { id: besoinId } });
  if (!actuel || actuel.supprimeLe) return echecIntrouvable("Ce besoin n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce besoin est archivé");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", actuel);
  if (refus) return refus;
  if (!actuel.appelOffres) return echecEtat("Ce besoin n'est pas un appel d'offres : cochez d'abord la case sur la fiche.");

  const { aoReponse, aoResultat } = analyse.data;
  const aoReponseLe = aoReponse === "OUI" ? (analyse.data.aoReponseLe ?? actuel.aoReponseLe ?? maintenant) : null;
  if (aoReponseLe && aoReponseLe > maintenant) {
    return echec("La date de réponse ne peut pas être à venir.", { aoReponseLe: ["Date passée ou du jour."] });
  }
  if (aoResultat && aoReponse !== "OUI") {
    return echec("On ne gagne ou ne perd qu'un appel d'offres auquel on a répondu.", { aoResultat: ["Répondez d'abord « répondu »."] });
  }
  const aoResultatLe = aoResultat ? (aoResultat === actuel.aoResultat ? (actuel.aoResultatLe ?? maintenant) : maintenant) : null;

  await db.$transaction(async (transaction) => {
    const modifie = await transaction.besoin.update({
      where: { id: besoinId },
      data: { aoReponse, aoReponseLe, aoResultat, aoResultatLe },
    });
    await journaliserModification(transaction, "BESOIN", besoinId, actuel, modifie, contexte);
  });
  return reussite({ id: besoinId });
}

// -----------------------------------------------------------------------------
//  Administration › Origines des besoins
// -----------------------------------------------------------------------------

const liste = z.enum(LISTES_BESOIN);
const libelleValeur = z.string().trim().min(2, "Deux lettres au moins.").max(60, "60 signes au plus.");
const schemaNouvelle = z.object({ liste, libelle: libelleValeur });
const schemaModifiee = z.object({
  liste,
  code: z.string().trim().min(1),
  libelle: libelleValeur.optional(),
  ordre: z.coerce.number().int().min(0).max(10_000).optional(),
});
const memeLibelle = (a: string, b: string) => a.toLocaleLowerCase("fr") === b.toLocaleLowerCase("fr");
const cleJournal = (listeBesoin: string, code: string) => `${listeBesoin}:${code}`;

export async function ajouterValeurListeBesoin(entree: unknown, contexte: Contexte): Promise<ResultatService<{ code: string }>> {
  const refus = exigerPermission(contexte, "GERER_ORIGINES_BESOIN");
  if (refus) return refus;
  const analyse = schemaNouvelle.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { liste: laListe, libelle } = analyse.data;
  const existantes = await db.valeurListeBesoin.findMany({ where: { liste: laListe } });
  const homonyme = existantes.find((valeur) => memeLibelle(valeur.libelle, libelle));
  if (homonyme) {
    return echecEtat(
      homonyme.archiveLe ? `« ${homonyme.libelle} » existe, archivée : réactivez-la.` : `« ${homonyme.libelle} » existe déjà.`,
    );
  }
  const code = codeDeSource(libelle, new Set([...existantes.map((valeur) => valeur.code), ORIGINE_NON_RENSEIGNEE]));
  const ordre = Math.max(0, ...existantes.filter((valeur) => !valeur.archiveLe).map((valeur) => valeur.ordre)) + 10;
  await db.$transaction(async (transaction) => {
    const creee = await transaction.valeurListeBesoin.create({ data: { liste: laListe, code, libelle, ordre } });
    await journaliserCreation(transaction, "VALEUR_LISTE_BESOIN", cleJournal(laListe, code), contexte);
    await journaliserModification(transaction, "VALEUR_LISTE_BESOIN", cleJournal(laListe, code), {}, creee, contexte);
  });
  return reussite({ code });
}

export async function modifierValeurListeBesoin(entree: unknown, contexte: Contexte): Promise<ResultatService<{ code: string }>> {
  const refus = exigerPermission(contexte, "GERER_ORIGINES_BESOIN");
  if (refus) return refus;
  const analyse = schemaModifiee.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { liste: laListe, code, libelle, ordre } = analyse.data;
  const avant = await db.valeurListeBesoin.findUnique({ where: { liste_code: { liste: laListe, code } } });
  if (!avant) return echecIntrouvable("Cette valeur n'existe pas.");
  if (libelle && !memeLibelle(libelle, avant.libelle)) {
    const autres = await db.valeurListeBesoin.findMany({ where: { liste: laListe, code: { not: code } } });
    const homonyme = autres.find((valeur) => memeLibelle(valeur.libelle, libelle));
    if (homonyme) return echecEtat(`« ${homonyme.libelle} » existe déjà.`);
  }
  const donnees = { libelle: libelle ?? avant.libelle, ordre: ordre ?? avant.ordre };
  if (donnees.libelle === avant.libelle && donnees.ordre === avant.ordre) return reussite({ code });
  await db.$transaction(async (transaction) => {
    const apres = await transaction.valeurListeBesoin.update({ where: { liste_code: { liste: laListe, code } }, data: donnees });
    await journaliserModification(transaction, "VALEUR_LISTE_BESOIN", cleJournal(laListe, code), avant, apres, contexte);
  });
  return reussite({ code });
}

/** Archiver ou réactiver : jamais supprimer — les besoins gardent leur valeur. */
export async function archiverValeurListeBesoin(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ code: string; archivee: boolean }>> {
  const refus = exigerPermission(contexte, "GERER_ORIGINES_BESOIN");
  if (refus) return refus;
  const analyse = z.object({ liste, code: z.string().trim().min(1), archiver: z.boolean() }).safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { liste: laListe, code, archiver } = analyse.data;
  const avant = await db.valeurListeBesoin.findUnique({ where: { liste_code: { liste: laListe, code } } });
  if (!avant) return echecIntrouvable("Cette valeur n'existe pas.");
  if ((avant.archiveLe !== null) === archiver) return reussite({ code, archivee: archiver });
  if (archiver && laListe === "ORIGINE") {
    const actives = await db.valeurListeBesoin.count({ where: { liste: "ORIGINE", archiveLe: null } });
    if (actives <= 1) return echecEtat("Gardez au moins une origine active : sans elle, on ne crée plus de besoin à l'écran.");
  }
  await db.$transaction(async (transaction) => {
    const apres = await transaction.valeurListeBesoin.update({
      where: { liste_code: { liste: laListe, code } },
      data: { archiveLe: archiver ? new Date() : null },
    });
    await journaliserModification(transaction, "VALEUR_LISTE_BESOIN", cleJournal(laListe, code), avant, apres, contexte);
  });
  return reussite({ code, archivee: archiver });
}

/** L'écran d'administration : les deux listes, et le nombre de besoins de chaque valeur. */
export async function lireAdministrationOrigines(contexte: Contexte) {
  if (!aLaPermission(contexte, "GERER_ORIGINES_BESOIN")) return echecIntrouvable("Cette page n'existe pas.");
  const [listes, parOrigine, parPlateforme] = await Promise.all([
    lireListesBesoin(),
    db.besoin.groupBy({ by: ["origine"], where: { supprimeLe: null }, _count: { _all: true } }),
    db.besoin.groupBy({ by: ["plateformeCode"], where: { supprimeLe: null, plateformeCode: { not: null } }, _count: { _all: true } }),
  ]);
  const nombreOrigine = new Map(parOrigine.map((ligne) => [ligne.origine, ligne._count._all]));
  const nombrePlateforme = new Map(parPlateforme.map((ligne) => [ligne.plateformeCode, ligne._count._all]));
  return reussite({
    origines: listes.origines.map((valeur) => ({ ...valeur, besoins: nombreOrigine.get(valeur.code) ?? 0 })),
    plateformes: listes.plateformes.map((valeur) => ({ ...valeur, besoins: nombrePlateforme.get(valeur.code) ?? 0 })),
    nonRenseignes: nombreOrigine.get(ORIGINE_NON_RENSEIGNEE) ?? 0,
  });
}

/**
 * Ce que la fiche d'un besoin montre de son origine et de son appel d'offres,
 * et si qui regarde peut en dire la suite (le droit de modifier le besoin,
 * jamais en « voir comme »). Le besoin a déjà été lu dans le périmètre.
 */
export async function lireOrigineDeLaFiche(
  besoin: {
    id: string;
    proprietaireId: string | null;
    entite: string;
    archiveLe: Date | null;
    origine: string;
    plateformeCode: string | null;
    appelOffres: boolean;
    aoReponse: string | null;
    aoReponseLe: Date | null;
    aoResultat: string | null;
    aoResultatLe: Date | null;
  },
  contexte: Contexte,
) {
  const [listes, refus] = await Promise.all([
    lireListesBesoin(),
    exigerDroitSurFiche(contexte, "modifier", "BESOIN", besoin as Parameters<typeof exigerDroitSurFiche>[3]),
  ]);
  return {
    origine: libelleDeValeur(besoin.origine, listes.origines),
    nonRenseignee: besoin.origine === ORIGINE_NON_RENSEIGNEE,
    plateforme: besoin.plateformeCode ? libelleDeValeur(besoin.plateformeCode, listes.plateformes) : null,
    appelOffres: besoin.appelOffres,
    aoReponse: besoin.aoReponse,
    aoReponseLe: besoin.aoReponseLe,
    aoResultat: besoin.aoResultat,
    aoResultatLe: besoin.aoResultatLe,
    peutModifier: !refus && !besoin.archiveLe,
  };
}
