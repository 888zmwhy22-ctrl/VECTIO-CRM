/**
 * =============================================================================
 *  Service — Le plan de classement (lot 11a, ISO 9001, 7.5)
 * =============================================================================
 *  Processus, types de document et règle de rangement : des DONNÉES, réglées
 *  par le COSMIC FOUNDER (`GERER_MODELES_DOCUMENTS`, décision D1). Interrupteur
 *  `BIBLIOTHEQUE_DOCUMENTAIRE`.
 *
 *  - UN CODE NE CHANGE JAMAIS (règle 14) : il entre dans les chemins et les
 *    codes de modèles. Un processus ou un type se RETIRE (`actif` faux) ; rien
 *    ne se supprime.
 *  - UN TYPE « PIÈCE » EXISTE DANS LE CODE : son code est la valeur de
 *    `Document.type`, dont dépendent des règles (le contrat du RH+, l'ordre
 *    de mission du D+). On en règle le processus et la conservation ; on n'en
 *    crée pas un depuis l'écran, qui ne ferait rien. Les NATURES de modèle
 *    (formulaire, procédure…), elles, se créent librement.
 *  - LA RÈGLE EST VERSIONNÉE par date d'effet, jamais dans le passé, comme les
 *    paramètres financiers : un document garde le chemin qu'il a reçu.
 *  - Tout se journalise dans la transaction de l'écriture (règle 9).
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { cleJour } from "@/lib/periodes";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { TYPES_DOCUMENT } from "@/lib/referentiels";
import {
  DEPARTS_CONSERVATION,
  MOTIF_CODE_CLASSEMENT,
  NATURES_TYPE_DOCUMENTAIRE,
  problemesGabarit,
  regleEnVigueur,
} from "@/lib/plan-classement";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import type { ProcessusDocumentaire, RegleClassement, TypeDocumentaire } from "@/generated/prisma/client";

const PERMISSION = "GERER_MODELES_DOCUMENTS" as const;

/** Les types « pièce » que le code connaît : les seuls qu'un document puisse porter. */
const CODES_PIECES: readonly string[] = TYPES_DOCUMENT.map((type) => type.valeur);

function garde(contexte: Contexte) {
  return refusFonctionEteinte("BIBLIOTHEQUE_DOCUMENTAIRE") ?? exigerPermission(contexte, PERMISSION);
}

export type PlanClassement = {
  aujourdhui: string;
  processus: ProcessusDocumentaire[];
  types: TypeDocumentaire[];
  regles: RegleClassement[];
  regleEnVigueur: RegleClassement | null;
  /** Les pièces du code qui n'ont pas encore de ligne : à classer. */
  piecesNonClassees: string[];
};

/**
 * Le plan, pour l'écran d'administration. Réservé comme les modèles : c'est
 * la même personne qui codifie et qui dépose (D1).
 */
export async function lirePlanClassement(contexte: Contexte, maintenant: Date = new Date()): Promise<ResultatService<PlanClassement>> {
  const refus = garde(contexte);
  if (refus) return refus;
  const [processus, types, regles] = await Promise.all([
    db.processusDocumentaire.findMany({ orderBy: [{ ordre: "asc" }, { code: "asc" }] }),
    db.typeDocumentaire.findMany({ orderBy: [{ nature: "desc" }, { ordre: "asc" }, { code: "asc" }] }),
    db.regleClassement.findMany({ orderBy: { dateEffet: "desc" } }),
  ]);
  const aujourdhui = cleJour(maintenant);
  const classes = new Set(types.map((type) => type.code));
  return reussite({
    aujourdhui,
    processus,
    types,
    regles,
    regleEnVigueur: regleEnVigueur(regles, aujourdhui),
    piecesNonClassees: CODES_PIECES.filter((code) => !classes.has(code)),
  });
}

/**
 * Le plan tel que le rangement le lit — SANS CONTEXTE : décider où va un
 * fichier n'est pas un droit, c'est une règle. Seul l'appelant (le dépôt
 * d'un document) décide de qui dépose.
 */
export async function lireReglesDeRangement(jour: string) {
  const [types, regles] = await Promise.all([
    db.typeDocumentaire.findMany({ select: { code: true, processusCode: true, actif: true } }),
    db.regleClassement.findMany({ select: { dateEffet: true, gabaritChemin: true, gabaritCode: true } }),
  ]);
  return { types, regle: regleEnVigueur(regles, jour) };
}

const champCode = z
  .string()
  .trim()
  .transform((valeur) => valeur.toUpperCase())
  .pipe(z.string().regex(MOTIF_CODE_CLASSEMENT, "Un code s'écrit en majuscules, chiffres et « _ », de 2 à 30 signes, et commence par une lettre."));
const champLibelle = z.string().trim().min(1, "Donnez un libellé.").max(120);
const champOrdre = z.coerce.number().int().min(0).max(999).default(0);
const champActif = z
  .union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")])
  .optional()
  .transform((valeur) => valeur === undefined || valeur === true || valeur === "on" || valeur === "true");

const schemaProcessus = z.object({ code: champCode, libelle: champLibelle, ordre: champOrdre, actif: champActif });

/** Crée un processus, ou en corrige le libellé, l'ordre et l'état. Le code reste. */
export async function enregistrerProcessus(entree: unknown, contexte: Contexte): Promise<ResultatService<ProcessusDocumentaire>> {
  const analyse = schemaProcessus.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = garde(contexte);
  if (refus) return refus;
  const { code, ...valeurs } = analyse.data;

  return reussite(
    await db.$transaction(async (transaction) => {
      const existant = await transaction.processusDocumentaire.findUnique({ where: { code } });
      if (existant) {
        const modifie = await transaction.processusDocumentaire.update({ where: { id: existant.id }, data: valeurs });
        await journaliserModification(transaction, "PROCESSUS_DOCUMENTAIRE", existant.id, existant, modifie, contexte);
        return modifie;
      }
      const cree = await transaction.processusDocumentaire.create({ data: { code, ...valeurs } });
      await journaliserCreation(transaction, "PROCESSUS_DOCUMENTAIRE", cree.id, contexte);
      await journaliserModification(transaction, "PROCESSUS_DOCUMENTAIRE", cree.id, {}, cree, contexte);
      return cree;
    }),
  );
}

const schemaType = z.object({
  code: champCode,
  libelle: champLibelle,
  nature: z.enum(NATURES_TYPE_DOCUMENTAIRE.map((n) => n.valeur) as ["PIECE", "MODELE"]),
  processusCode: champCode,
  dureeConservationMois: z
    .union([z.literal(""), z.coerce.number().int("Un nombre de mois entier.").min(1, "Au moins un mois.").max(1200)])
    .optional()
    .transform((valeur) => (valeur === "" || valeur === undefined ? null : valeur)),
  departConservation: z
    .union([z.literal(""), z.enum(DEPARTS_CONSERVATION.map((d) => d.valeur) as ["CREATION", "SIGNATURE", "FIN_MISSION", "DEPART_SALARIE"])])
    .optional()
    .transform((valeur) => valeur || null),
  ordre: champOrdre,
  actif: champActif,
});

/**
 * Crée une nature de modèle, ou règle un type existant : libellé, processus,
 * conservation, ordre, état. Une durée sans point de départ est refusée — elle
 * ne dirait pas d'où l'on compte.
 */
export async function enregistrerTypeDocumentaire(entree: unknown, contexte: Contexte): Promise<ResultatService<TypeDocumentaire>> {
  const analyse = schemaType.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = garde(contexte);
  if (refus) return refus;
  const { code, nature, ...valeurs } = analyse.data;

  if ((valeurs.dureeConservationMois === null) !== (valeurs.departConservation === null)) {
    return echec("Une durée de conservation se donne avec son point de départ, ou pas du tout.", {
      departConservation: ["Choisissez à partir de quand la durée se compte."],
    });
  }
  const processus = await db.processusDocumentaire.findUnique({ where: { code: valeurs.processusCode } });
  if (!processus) return echecIntrouvable("Ce processus n'existe pas.");

  return db.$transaction(async (transaction) => {
    const existant = await transaction.typeDocumentaire.findUnique({ where: { code } });
    if (existant) {
      if (existant.nature !== nature) return echec("La nature d'un type ne change pas : elle décide de ce qu'il range.");
      if (!processus.actif && existant.processusCode !== processus.code) return echec("Ce processus est retiré : il ne reçoit plus de type.");
      const modifie = await transaction.typeDocumentaire.update({ where: { id: existant.id }, data: valeurs });
      await journaliserModification(transaction, "TYPE_DOCUMENTAIRE", existant.id, existant, modifie, contexte);
      return reussite(modifie);
    }
    if (nature === "PIECE" && !CODES_PIECES.includes(code)) {
      return echec(
        "Une pièce rangée sur une fiche est un type que le CRM connaît (CV, contrat, ordre de mission…) : la créer ici ne la ferait déposer nulle part. Créez plutôt une nature de modèle, ou demandez le nouveau type de pièce.",
      );
    }
    if (!processus.actif) return echec("Ce processus est retiré : il ne reçoit plus de type.");
    const cree = await transaction.typeDocumentaire.create({ data: { code, nature, ...valeurs } });
    await journaliserCreation(transaction, "TYPE_DOCUMENTAIRE", cree.id, contexte);
    await journaliserModification(transaction, "TYPE_DOCUMENTAIRE", cree.id, {}, cree, contexte);
    return reussite(cree);
  });
}

const schemaRegle = z.object({
  dateEffet: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Une date au format AAAA-MM-JJ."),
  gabaritChemin: z.string().trim().min(1, "Donnez le chemin de rangement.").max(200),
  gabaritCode: z.string().trim().min(1, "Donnez la codification.").max(100),
});

/**
 * Enregistre une version de la règle : la crée, ou corrige celle qui porte
 * la même date tant qu'elle n'est pas passée. Un gabarit dont un jeton est
 * inconnu, ou un chemin sans `{fiche}`, est refusé.
 */
export async function enregistrerRegleClassement(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<RegleClassement>> {
  const analyse = schemaRegle.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = garde(contexte);
  if (refus) return refus;
  const donnees = analyse.data;

  if (donnees.dateEffet < cleJour(maintenant)) {
    return echec("Une règle ne change jamais le passé : sa date d'effet est aujourd'hui ou plus tard.", {
      dateEffet: ["Choisissez aujourd'hui ou une date à venir."],
    });
  }
  const chemin = problemesGabarit(donnees.gabaritChemin, "CHEMIN");
  const code = problemesGabarit(donnees.gabaritCode, "CODE");
  if (chemin.length > 0 || code.length > 0) {
    return echec([...chemin, ...code].join(" "), {
      ...(chemin.length > 0 ? { gabaritChemin: chemin } : {}),
      ...(code.length > 0 ? { gabaritCode: code } : {}),
    });
  }

  return reussite(
    await db.$transaction(async (transaction) => {
      const existante = await transaction.regleClassement.findUnique({ where: { dateEffet: donnees.dateEffet } });
      if (existante) {
        const modifiee = await transaction.regleClassement.update({ where: { id: existante.id }, data: donnees });
        await journaliserModification(transaction, "REGLE_CLASSEMENT", existante.id, existante, modifiee, contexte);
        return modifiee;
      }
      const creee = await transaction.regleClassement.create({ data: donnees });
      await journaliserCreation(transaction, "REGLE_CLASSEMENT", creee.id, contexte);
      await journaliserModification(transaction, "REGLE_CLASSEMENT", creee.id, {}, creee, contexte);
      return creee;
    }),
  );
}
