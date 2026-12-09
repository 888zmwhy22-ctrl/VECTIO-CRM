/**
 * =============================================================================
 *  Service — Les registres et les saisies des indicateurs qualité
 *  (09/12/2026, MGT-TAB-001)
 * =============================================================================
 *  Ce que le CRM ne sait pas calculer, il le GARDE, pour que le tableau
 *  qualité le relise :
 *
 *   · enquêtes internes (satisfaction des collaborateurs /5, perception du
 *     système qualité /10) : date, note moyenne, répondants, lien SharePoint ;
 *   · réunions (pilotage, revue de direction) : date, participants, compte
 *     rendu, et leurs DÉCISIONS (responsable, échéance, statut) ;
 *   · audits internes : prévu, réalisé, constats ;
 *   · registre des risques : date de la mise à jour, échéance de la suivante ;
 *   · réglages de chaque indicateur : cible, fréquence, pilote, commentaire ;
 *   · chiffres mensuels saisis : CA réalisé, DSO, trésorerie, factures
 *     échues, absentéisme — par société, avec qui et quand.
 *
 *  Les pièces restent dans SharePoint : on ne garde qu'un LIEN.
 *
 *  QUI (décision de Louis du 09/12/2026) : les Founders LISENT
 *  (`voitLesIndicateursQualite`) ; seul qui pilote la qualité ÉCRIT
 *  (`refusQualite`, `QUALITE_PILOTER`, le COSMIC FOUNDER), jamais en « voir
 *  comme » (`exigerPermission`, donc `exigerEcriture`). Tout se journalise.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import {
  CODES_SAISIE_MENSUELLE,
  FREQUENCES_INDICATEUR,
  indicateurMgt,
  INDICATEURS_MGT,
  lireValeurSaisie,
  moisValide,
} from "@/lib/indicateurs-mgt";
import {
  NOTE_MAX_ENQUETE_INTERNE,
  STATUTS_DECISION_QUALITE,
  TYPES_ENQUETE_INTERNE,
  TYPES_REUNION_QUALITE,
} from "@/lib/referentiels";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission, refusQualite, voitLesIndicateursQualite } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";

// -----------------------------------------------------------------------------
//  Les portes
// -----------------------------------------------------------------------------

/** Écrire : qui pilote la qualité, hors « voir comme ». */
function refusEcriture(contexte: Contexte): EchecService | null {
  return refusQualite(contexte) ?? exigerPermission(contexte, "QUALITE_PILOTER");
}

/** Lire : les Founders et qui pilote la qualité. */
export function refusLectureIndicateursQualite(contexte: Contexte): EchecService | null {
  return voitLesIndicateursQualite(contexte) ? null : echecIntrouvable("Cette page n'existe pas.");
}

// -----------------------------------------------------------------------------
//  Morceaux de schéma
// -----------------------------------------------------------------------------

const vide = (valeur: unknown) => (valeur === "" || valeur === undefined ? null : valeur);
const date = (message: string) =>
  z.preprocess(
    (valeur) => (valeur instanceof Date ? valeur.toISOString().slice(0, 10) : valeur),
    z
      .string({ error: message })
      .regex(/^\d{4}-\d{2}-\d{2}$/, message)
      .transform((valeur) => new Date(`${valeur}T00:00:00`)),
  );
const dateFacultative = z.preprocess(vide, date("Date au format AAAA-MM-JJ.").nullable());
const texteFacultatif = (max: number) => z.preprocess(vide, z.string().trim().max(max).nullable());
/** Un lien SharePoint : une adresse https, rien d'autre (la pièce reste là-bas). */
const lienSharePoint = z.preprocess(
  vide,
  z
    .string()
    .trim()
    .max(1000)
    .refine((valeur) => /^https:\/\/[^\s]+$/i.test(valeur), "Un lien https:// (SharePoint).")
    .nullable(),
);
const entierPositif = (libelle: string, max: number) =>
  z.coerce.number({ error: `${libelle} : un nombre est attendu.` }).int(`${libelle} : un nombre entier.`).min(0).max(max);

// -----------------------------------------------------------------------------
//  Enquêtes internes
// -----------------------------------------------------------------------------

const schemaEnquete = z.object({
  type: z.enum(TYPES_ENQUETE_INTERNE.map((t) => t.valeur) as ["COLLABORATEURS", "SMQ"]),
  societe: z.string().trim().min(1, "La société est obligatoire."),
  realiseeLe: date("La date de l'enquête est obligatoire."),
  note: z.string().trim().min(1, "La note moyenne est obligatoire."),
  repondants: entierPositif("Répondants", 100_000),
  lienSharePoint,
});

export async function enregistrerEnqueteInterne(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaEnquete.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { type, societe, realiseeLe, note, repondants, lienSharePoint: lien } = analyse.data;
  const noteCentiemes = lireValeurSaisie(note);
  const max = NOTE_MAX_ENQUETE_INTERNE[type];
  if (noteCentiemes === null || noteCentiemes < 0 || noteCentiemes > max) {
    return echec(`La note moyenne va de 0 à ${max / 100}.`, { note: [`Entre 0 et ${max / 100}, deux décimales au plus.`] });
  }
  if (realiseeLe > maintenant) return echec("Une enquête se saisit une fois faite.", { realiseeLe: ["Date passée ou du jour."] });
  const refusSociete = await verifierSociete(societe);
  if (refusSociete) return refusSociete;
  const cree = await db.$transaction(async (transaction) => {
    const enquete = await transaction.enqueteInterne.create({
      data: { type, societe, realiseeLe, noteCentiemes, repondants, lienSharePoint: lien, saisieParId: contexte.utilisateurId },
    });
    await journaliserCreation(transaction, "ENQUETE_INTERNE", enquete.id, contexte);
    await journaliserModification(transaction, "ENQUETE_INTERNE", enquete.id, {}, enquete, contexte);
    return { id: enquete.id };
  });
  return reussite(cree);
}

async function verifierSociete(code: string): Promise<EchecService | null> {
  const societe = await db.societe.findUnique({ where: { code }, select: { code: true } });
  if (!societe) return echec("Cette société n'existe pas.", { societe: ["Choisissez une société."] });
  return null;
}

// -----------------------------------------------------------------------------
//  Réunions et décisions
// -----------------------------------------------------------------------------

const listeIds = z.preprocess(
  (valeur) => (valeur === undefined || valeur === null || valeur === "" ? [] : Array.isArray(valeur) ? valeur : [valeur]),
  z.array(z.string().trim().min(1)).max(100),
);

const schemaReunion = z.object({
  type: z.enum(TYPES_REUNION_QUALITE.map((t) => t.valeur) as ["PILOTAGE", "REVUE_DIRECTION"]),
  tenueLe: date("La date de la réunion est obligatoire."),
  participants: listeIds,
  compteRendu: texteFacultatif(20_000),
  lienSharePoint,
});

export async function enregistrerReunionQualite(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaReunion.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { participants, ...donnees } = analyse.data;
  if (donnees.tenueLe > maintenant) return echec("Une réunion se saisit une fois tenue.", { tenueLe: ["Date passée ou du jour."] });
  const uniques = [...new Set(participants)];
  const connus = await db.utilisateur.count({ where: { id: { in: uniques } } });
  if (connus !== uniques.length) return echec("Un participant n'existe pas.", { participants: ["Choisissez dans la liste."] });
  const cree = await db.$transaction(async (transaction) => {
    const reunion = await transaction.reunionQualite.create({
      data: { ...donnees, creeParId: contexte.utilisateurId, participants: { create: uniques.map((utilisateurId) => ({ utilisateurId })) } },
    });
    await journaliserCreation(transaction, "REUNION_QUALITE", reunion.id, contexte);
    await journaliserModification(transaction, "REUNION_QUALITE", reunion.id, {}, reunion, contexte);
    return { id: reunion.id };
  });
  return reussite(cree);
}

const schemaDecision = z.object({
  reunionId: z.string().trim().min(1),
  libelle: z.string().trim().min(2, "La décision est obligatoire.").max(500),
  responsableId: z.preprocess(vide, z.string().trim().min(1).nullable()),
  echeanceLe: date("L'échéance est obligatoire."),
});

export async function ajouterDecisionQualite(entree: unknown, contexte: Contexte) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaDecision.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const reunion = await db.reunionQualite.findUnique({ where: { id: analyse.data.reunionId }, select: { id: true } });
  if (!reunion) return echecIntrouvable("Cette réunion n'existe pas.");
  if (analyse.data.responsableId) {
    const responsable = await db.utilisateur.findUnique({ where: { id: analyse.data.responsableId }, select: { actif: true } });
    if (!responsable?.actif) return echec("Ce responsable n'est pas actif.", { responsableId: ["Choisissez un collaborateur actif."] });
  }
  const cree = await db.$transaction(async (transaction) => {
    const decision = await transaction.decisionQualite.create({ data: analyse.data });
    await journaliserCreation(transaction, "DECISION_QUALITE", decision.id, contexte);
    await journaliserModification(transaction, "DECISION_QUALITE", decision.id, {}, decision, contexte);
    return { id: decision.id };
  });
  return reussite(cree);
}

const schemaStatutDecision = z.object({
  statut: z.enum(STATUTS_DECISION_QUALITE.map((s) => s.valeur) as ["A_FAIRE", "EN_COURS", "FAITE", "ABANDONNEE"]),
});

/** Le statut d'une décision ; « Faite » pose la date de réalisation, un autre statut la retire. */
export async function changerStatutDecisionQualite(id: string, entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaStatutDecision.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const avant = await db.decisionQualite.findUnique({ where: { id } });
  if (!avant) return echecIntrouvable("Cette décision n'existe pas.");
  const { statut } = analyse.data;
  if (statut === avant.statut) return reussite({ id });
  await db.$transaction(async (transaction) => {
    const apres = await transaction.decisionQualite.update({
      where: { id },
      data: { statut, realiseeLe: statut === "FAITE" ? maintenant : null },
    });
    await journaliserModification(transaction, "DECISION_QUALITE", id, avant, apres, contexte);
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Audits internes
// -----------------------------------------------------------------------------

const schemaAudit = z.object({
  intitule: z.string().trim().min(2, "L'intitulé est obligatoire.").max(200),
  processus: texteFacultatif(200),
  prevuLe: date("La date prévue est obligatoire."),
  realiseLe: dateFacultative,
  constats: texteFacultatif(20_000),
  lienSharePoint,
});

/** Planifier un audit ou le corriger (`id`) : prévu, réalisé, constats. */
export async function enregistrerAuditInterne(entree: unknown, contexte: Contexte, id?: string, maintenant = new Date()) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaAudit.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  if (analyse.data.realiseLe && analyse.data.realiseLe > maintenant) {
    return echec("Un audit se dit réalisé une fois fait.", { realiseLe: ["Date passée ou du jour."] });
  }
  if (!id) {
    const cree = await db.$transaction(async (transaction) => {
      const audit = await transaction.auditInterne.create({ data: analyse.data });
      await journaliserCreation(transaction, "AUDIT_INTERNE", audit.id, contexte);
      await journaliserModification(transaction, "AUDIT_INTERNE", audit.id, {}, audit, contexte);
      return { id: audit.id };
    });
    return reussite(cree);
  }
  const avant = await db.auditInterne.findUnique({ where: { id } });
  if (!avant) return echecIntrouvable("Cet audit n'existe pas.");
  await db.$transaction(async (transaction) => {
    const apres = await transaction.auditInterne.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "AUDIT_INTERNE", id, avant, apres, contexte);
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Registre des risques
// -----------------------------------------------------------------------------

const schemaRisques = z.object({
  faiteLe: date("La date de la mise à jour est obligatoire."),
  prochaineLe: date("L'échéance de la prochaine mise à jour est obligatoire."),
  lienSharePoint,
});

export async function enregistrerMiseAJourRisques(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaRisques.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { faiteLe, prochaineLe } = analyse.data;
  if (faiteLe > maintenant) return echec("Une mise à jour se saisit une fois faite.", { faiteLe: ["Date passée ou du jour."] });
  if (prochaineLe <= faiteLe) return echec("La prochaine mise à jour suit celle-ci.", { prochaineLe: ["Après la date de la mise à jour."] });
  const cree = await db.$transaction(async (transaction) => {
    const ligne = await transaction.miseAJourRisques.create({ data: { ...analyse.data, saisieParId: contexte.utilisateurId } });
    await journaliserCreation(transaction, "MISE_A_JOUR_RISQUES", ligne.id, contexte);
    await journaliserModification(transaction, "MISE_A_JOUR_RISQUES", ligne.id, {}, ligne, contexte);
    return { id: ligne.id };
  });
  return reussite(cree);
}

// -----------------------------------------------------------------------------
//  Réglages d'un indicateur
// -----------------------------------------------------------------------------

const schemaReglage = z.object({
  code: z.string().trim().min(1),
  cible: z.preprocess(vide, z.string().trim().nullable()),
  frequence: z.enum(FREQUENCES_INDICATEUR.map((f) => f.valeur) as [string, ...string[]]),
  piloteId: z.preprocess(vide, z.string().trim().min(1).nullable()),
  commentaire: texteFacultatif(2000),
});

/** Cible, fréquence, pilote et commentaire / action d'un indicateur. Absent du schéma = la ligne naît. */
export async function modifierReglageIndicateur(entree: unknown, contexte: Contexte) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaReglage.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { code, cible, frequence, piloteId, commentaire } = analyse.data;
  if (!indicateurMgt(code)) return echecIntrouvable("Cet indicateur n'existe pas.");
  const cibleCentiemes = cible === null ? null : lireValeurSaisie(cible);
  if (cible !== null && cibleCentiemes === null) {
    return echec("La cible est un nombre (deux décimales au plus).", { cible: ["Un nombre, par exemple 80 ou 2,5."] });
  }
  if (cibleCentiemes !== null && Math.abs(cibleCentiemes) > 2_000_000_000) {
    return echec("Cette cible est trop grande.", { cible: ["Moins de 20 millions."] });
  }
  if (piloteId) {
    const pilote = await db.utilisateur.findUnique({ where: { id: piloteId }, select: { actif: true } });
    if (!pilote?.actif) return echec("Ce pilote n'est pas actif.", { piloteId: ["Choisissez un collaborateur actif."] });
  }
  const donnees = { cibleCentiemes, frequence, piloteId, commentaire, modifieParId: contexte.utilisateurId };
  const avant = await db.reglageIndicateurQualite.findUnique({ where: { code } });
  await db.$transaction(async (transaction) => {
    const apres = avant
      ? await transaction.reglageIndicateurQualite.update({ where: { code }, data: donnees })
      : await transaction.reglageIndicateurQualite.create({ data: { code, ...donnees } });
    if (!avant) await journaliserCreation(transaction, "REGLAGE_INDICATEUR_QUALITE", code, contexte);
    await journaliserModification(transaction, "REGLAGE_INDICATEUR_QUALITE", code, avant ?? {}, apres, contexte);
  });
  return reussite({ code });
}

// -----------------------------------------------------------------------------
//  Les chiffres du mois
// -----------------------------------------------------------------------------

const schemaSaisie = z.object({
  code: z.enum(CODES_SAISIE_MENSUELLE),
  societe: z.string().trim().min(1, "La société est obligatoire."),
  mois: z.string().trim().refine(moisValide, "Le mois au format AAAA-MM."),
  valeur: z.preprocess(vide, z.string().trim().nullable()),
});

/**
 * Un chiffre du mois pour une société (ou le Groupe, pour un ratio consolidé).
 * Une valeur vide ne SUPPRIME rien : la saisie d'un mois se corrige, elle ne
 * s'efface pas. Jamais un mois à venir.
 */
export async function enregistrerSaisieMensuelle(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaSaisie.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { code, societe, mois, valeur } = analyse.data;
  if (valeur === null) return echec("Saisissez une valeur.", { valeur: ["Un nombre."] });
  const centiemes = lireValeurSaisie(valeur);
  if (centiemes === null) return echec("La valeur est un nombre (deux décimales au plus).", { valeur: ["Un nombre, par exemple 125 000 ou 3,5."] });
  const indicateur = indicateurMgt(code)!;
  if (centiemes < 0 && indicateur.unite !== "€") return echec("Cette valeur ne peut pas être négative.", { valeur: ["Zéro ou plus."] });
  const moisCourant = `${maintenant.getFullYear()}-${String(maintenant.getMonth() + 1).padStart(2, "0")}`;
  if (mois > moisCourant) return echec("Un mois à venir ne se saisit pas.", { mois: ["Mois en cours ou passé."] });
  const refusSociete = await verifierSociete(societe);
  if (refusSociete) return refusSociete;

  const valeurCentiemes = BigInt(centiemes);
  const avant = await db.saisieIndicateurQualite.findUnique({ where: { code_societe_mois: { code, societe, mois } } });
  if (avant && avant.valeurCentiemes === valeurCentiemes) return reussite({ id: avant.id });
  const id = await db.$transaction(async (transaction) => {
    if (avant) {
      const apres = await transaction.saisieIndicateurQualite.update({
        where: { id: avant.id },
        data: { valeurCentiemes, saisieParId: contexte.utilisateurId, saisieLe: maintenant },
      });
      await journaliserModification(transaction, "SAISIE_INDICATEUR_QUALITE", avant.id, avant, apres, contexte);
      return avant.id;
    }
    const cree = await transaction.saisieIndicateurQualite.create({
      data: { code, societe, mois, valeurCentiemes, saisieParId: contexte.utilisateurId, saisieLe: maintenant },
    });
    await journaliserCreation(transaction, "SAISIE_INDICATEUR_QUALITE", cree.id, contexte);
    await journaliserModification(transaction, "SAISIE_INDICATEUR_QUALITE", cree.id, {}, cree, contexte);
    return cree.id;
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Délais (Réglages qualité)
// -----------------------------------------------------------------------------

const ID_GENERAL = "general";
const schemaDelais = z.object({
  delaiSaisieIndicateursJours: entierPositif("Délai de saisie", 31),
  alerteVisiteMedicaleJours: entierPositif("Alerte visite médicale", 365),
});

/** Le délai de saisie des chiffres du mois, et l'alerte avant une visite médicale. */
export async function lireDelaisIndicateurs() {
  const ligne = await db.parametresQualite.findUnique({
    where: { id: ID_GENERAL },
    select: { delaiSaisieIndicateursJours: true, alerteVisiteMedicaleJours: true },
  });
  return ligne ?? { delaiSaisieIndicateursJours: 10, alerteVisiteMedicaleJours: 30 };
}

export async function modifierDelaisIndicateurs(entree: unknown, contexte: Contexte) {
  const refus = refusEcriture(contexte);
  if (refus) return refus;
  const analyse = schemaDelais.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  if (analyse.data.delaiSaisieIndicateursJours < 1) {
    return echecEtat("Le délai de saisie est d'un jour au moins.", { delaiSaisieIndicateursJours: ["Un jour au moins."] });
  }
  await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.parametresQualite.findUnique({ where: { id: ID_GENERAL } })) ??
      (await transaction.parametresQualite.create({ data: { id: ID_GENERAL } }));
    const modifie = await transaction.parametresQualite.update({ where: { id: ID_GENERAL }, data: analyse.data });
    await journaliserModification(transaction, "PARAMETRES_QUALITE", ID_GENERAL, actuel, modifie, contexte);
  });
  return reussite(analyse.data);
}

// -----------------------------------------------------------------------------
//  Lecture des registres (page « Indicateurs qualité »)
// -----------------------------------------------------------------------------

const NOM = { select: { id: true, prenom: true, nom: true } } as const;

/** Les registres, du plus récent au plus ancien, pour qui lit les indicateurs. */
export async function lireRegistresQualite(contexte: Contexte): Promise<ResultatService<Awaited<ReturnType<typeof chargerRegistres>> & { peutEcrire: boolean }>> {
  const refus = refusLectureIndicateursQualite(contexte);
  if (refus) return refus;
  return reussite({ ...(await chargerRegistres()), peutEcrire: refusEcriture(contexte) === null });
}

async function chargerRegistres() {
  const [enquetes, reunions, audits, risques, reglages] = await Promise.all([
    db.enqueteInterne.findMany({ orderBy: { realiseeLe: "desc" }, take: 50 }),
    db.reunionQualite.findMany({
      orderBy: { tenueLe: "desc" },
      take: 50,
      include: {
        participants: { include: { utilisateur: NOM } },
        decisions: { orderBy: { echeanceLe: "asc" }, include: { responsable: NOM } },
      },
    }),
    db.auditInterne.findMany({ orderBy: { prevuLe: "desc" }, take: 50 }),
    db.miseAJourRisques.findMany({ orderBy: { faiteLe: "desc" }, take: 20 }),
    db.reglageIndicateurQualite.findMany({ include: { pilote: NOM, modifiePar: NOM } }),
  ]);
  return { enquetes, reunions, audits, risques, reglages, codes: INDICATEURS_MGT.map((i) => i.code) };
}
