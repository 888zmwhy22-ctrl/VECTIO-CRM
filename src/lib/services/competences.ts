/**
 * =============================================================================
 *  Service — compétences : bilans annuels, entretiens de parcours, formations
 * =============================================================================
 *  Lot « Qualité ISO 9001 », sous-lot Q3b (exigence 7.2). Règles R1 à R12 :
 *  `docs/ISO9001-CORRESPONDANCE.md`, § C.5 et C.6. Interrupteur `BILANS_RH`.
 *
 *  LA PERSONNE est un collaborateur du CRM ou un consultant SALARIÉ. Les
 *  freelances et les portés ont leur évaluation de prestataire (Q3a).
 *
 *  QUI VOIT (`peutVoirLeRh`) : la personne elle-même, sa LIGNE HIÉRARCHIQUE
 *  — ses ascendants dans la pyramide, ou, pour un consultant, son MANAGER et
 *  les ascendants de celui-ci —, et qui porte `RH_ENTRETIENS`. JAMAIS par la
 *  portée, jamais un pair : une portée « groupe » ouvrirait tout le monde
 *  (même raisonnement que le point hebdo, règle 36). Toute lecture d'un
 *  dossier par quelqu'un d'autre laisse une trace (`CONSULTATION_BILAN`).
 *
 *  QUI ÉCRIT : la ligne hiérarchique et `RH_ENTRETIENS` ; la personne
 *  elle-même ses propres rubriques et sa validation. Un consultant n'a pas
 *  d'accès : son manager saisit ses rubriques et enregistre sa validation en
 *  déposant le bilan SIGNÉ (décision Q10 du 19/11/2026).
 *
 *  AUCUN CONTENU SENSIBLE : rappel affiché à l'écran
 *  (`RAPPEL_DONNEES_SENSIBLES`), aucune détection automatique. L'entretien de
 *  parcours n'a aucun texte libre (R10). Rien ne part vers une IA (règle 23),
 *  rien ne sort par l'API (aucune fonction de ce fichier n'est au catalogue).
 * =============================================================================
 */

import { endOfDay, startOfDay } from "date-fns";
import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import {
  bilanAttendu,
  DELAIS_ENTRETIEN_PAR_DEFAUT,
  prochainEntretien,
  type DelaisEntretien,
  type EcheanceEntretien,
} from "@/lib/entretiens-parcours";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { ascendantsDe, validateurAttendu, type MaillonPyramide } from "@/lib/point-hebdo";
import { TYPES_ENTRETIEN_PARCOURS, remunerationDe, valeursAutorisees } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import {
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerEcriture, exigerPermission } from "@/lib/services/droits";
import {
  ecrireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  retirerFichierOrphelin,
  verifierFichierDocument,
  type FichierRecu,
} from "@/lib/services/documents";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
  tracerConsultationBilan,
} from "@/lib/services/journal";

export type Genre = "UTILISATEUR" | "CANDIDAT";
export type PersonneRh = { genre: Genre; id: string };

const ID_GENERAL = "GENERAL";

// -----------------------------------------------------------------------------
//  Validation des entrées
// -----------------------------------------------------------------------------

const vide = (valeur: unknown) => (valeur === undefined || valeur === null ? "" : valeur);
const date = (message: string) =>
  z.preprocess(
    vide,
    z
      .string()
      .trim()
      .min(1, message)
      .transform((valeur) => new Date(`${valeur}T00:00:00`))
      .refine((valeur) => !Number.isNaN(valeur.getTime()), "Date invalide."),
  );
const dateFacultative = z.preprocess(
  vide,
  z
    .string()
    .trim()
    .transform((valeur) => (valeur === "" ? null : new Date(`${valeur}T00:00:00`)))
    .refine((valeur) => valeur === null || !Number.isNaN(valeur.getTime()), "Date invalide."),
);
const texte = (min: number, max: number, message: string) =>
  z.preprocess(vide, z.string().trim().min(min, message).max(max, `${max} caractères au plus.`));
const LONGUEUR_RUBRIQUE = 6000;

const schemaPersonne = z.object({
  genre: z.enum(["UTILISATEUR", "CANDIDAT"], { error: () => "Personne inconnue." }),
  id: z.string().trim().min(1).max(64),
});
const schemaDateEntree = z.object({ entreeLe: date("La date d'entrée est obligatoire.") });
const schemaManager = z.object({ managerId: texte(1, 64, "Choisissez le manager.") });
const schemaNonConcerne = z.object({ motif: z.preprocess(vide, z.string().trim().max(300, "300 caractères au plus.")) });
const schemaAnnee = z.object({ annee: z.coerce.number().int().min(2020, "Année invalide.").max(2100, "Année invalide.") });
const schemaReponse = z.object({
  rubriqueId: texte(1, 64, "Rubrique inconnue."),
  texte: z.preprocess(vide, z.string().trim().max(LONGUEUR_RUBRIQUE, `${LONGUEUR_RUBRIQUE} caractères au plus.`)),
});
// Facultatif depuis le 07/12/2026 (décision de Louis : aucune justification exigée).
const schemaMotif = z.object({ motif: z.preprocess(vide, z.string().trim().max(600, "600 caractères au plus.")) });
const schemaEntretien = z.object({
  type: z.enum(valeursAutorisees(TYPES_ENTRETIEN_PARCOURS), { error: () => "Type d'entretien inconnu." }),
  tenuLe: date("La date de l'entretien est obligatoire."),
  compteRenduRemisLe: dateFacultative,
});
const schemaFormation = z.object({
  intitule: texte(2, 200, "L'intitulé est obligatoire."),
  organisme: z.preprocess(vide, z.string().trim().max(200).transform((v) => v || null)),
  debutLe: date("La date de début est obligatoire."),
  finLe: dateFacultative,
  dureeHeures: z.preprocess(
    (valeur) => (valeur === "" || valeur === undefined || valeur === null ? null : valeur),
    z.coerce.number().int("Un nombre entier d'heures.").min(1).max(2000).nullable(),
  ),
  obligatoire: z.preprocess((valeur) => valeur === "on" || valeur === "oui" || valeur === true, z.boolean()),
});
/** 09/12/2026 (indicateurs qualité) : une visite médicale et la date de la suivante. */
const schemaVisiteMedicale = z.object({
  faiteLe: date("La date de la visite est obligatoire."),
  prochaineLe: date("La date de la prochaine visite est obligatoire (elle figure sur l'attestation de suivi)."),
});
const entier = (libelle: string, min: number, max: number) =>
  z.coerce.number({ error: () => `${libelle} : un nombre est attendu.` }).int().min(min, `${libelle} : au moins ${min}.`).max(max, `${libelle} : au plus ${max}.`);
const schemaDelais = z.object({
  delaiPremierEntretienMois: entier("Premier entretien", 1, 48),
  periodiciteEntretienMois: entier("Entretien de parcours", 6, 96),
  periodiciteEtatDesLieuxMois: entier("État des lieux", 24, 180),
  alerteEntretienAvantMois: entier("Alerte", 0, 12),
});
/** Une rubrique par ligne : « [R] Titre : aide » ou « [C] Titre : aide » ; « * » après la lettre = facultative. */
const schemaModele = z.object({
  rubriques: z.preprocess(
    vide,
    z
      .string()
      .transform((brut) =>
        brut
          .split("\n")
          .map((ligne) => ligne.trim())
          .filter(Boolean)
          .map((ligne) => {
            const motif = /^\[([RC])(\*?)\]\s*(.+)$/i.exec(ligne);
            if (!motif) return null;
            const [titre, ...aide] = motif[3].split(" : ");
            return {
              redigeePar: motif[1].toUpperCase() === "R" ? "RESPONSABLE" : "COLLABORATEUR",
              obligatoire: motif[2] !== "*",
              titre: titre.trim().slice(0, 160),
              aide: aide.join(" : ").trim().slice(0, 400) || null,
            };
          }),
      )
      .refine((rubriques) => rubriques.every((r) => r !== null), "Chaque ligne commence par [R] (responsable) ou [C] (collaborateur).")
      .refine((rubriques) => rubriques.length >= 2 && rubriques.length <= 12, "Entre deux et douze rubriques.")
      .refine((rubriques) => rubriques.some((r) => r?.redigeePar === "COLLABORATEUR"), "Au moins une rubrique revient au collaborateur."),
  ),
});

// -----------------------------------------------------------------------------
//  La personne, sa ligne, ses droits
// -----------------------------------------------------------------------------

type Pyramide = Map<string, MaillonPyramide>;

async function lirePyramideRh(): Promise<Pyramide> {
  const maillons = await db.utilisateur.findMany({ select: { id: true, responsableId: true, actif: true } });
  return new Map(maillons.map((maillon) => [maillon.id, maillon]));
}

type FichePersonne = {
  genre: Genre;
  id: string;
  nom: string;
  entreeLe: Date | null;
  /** Le haut de la ligne : la personne elle-même (collaborateur) ou son manager (consultant). */
  ancre: string | null;
  concernee: boolean;
  motifNonConcerne: string | null;
  figee: boolean;
  /** Consultant : pour les propositions de date d'entrée et de manager. */
  consultant: { candidat: { prenom: string; nom: string }; managerId: string | null; premierDemarrage: Date | null; porteurActuel: string | null } | null;
};

async function chargerPersonne(personne: PersonneRh): Promise<FichePersonne | null> {
  if (personne.genre === "UTILISATEUR") {
    const fiche = await db.utilisateur.findUnique({
      where: { id: personne.id },
      select: { id: true, prenom: true, nom: true, entreeLe: true, actif: true, anonymiseLe: true, rhNonConcerneMotif: true },
    });
    if (!fiche) return null;
    return {
      genre: "UTILISATEUR",
      id: fiche.id,
      nom: nomComplet(fiche.prenom, fiche.nom),
      entreeLe: fiche.entreeLe,
      ancre: fiche.id,
      concernee: fiche.actif && !fiche.rhNonConcerneMotif && !fiche.anonymiseLe,
      motifNonConcerne: fiche.rhNonConcerneMotif,
      figee: fiche.anonymiseLe !== null,
      consultant: null,
    };
  }
  const fiche = await db.candidat.findUnique({
    where: { id: personne.id },
    select: {
      id: true,
      prenom: true,
      nom: true,
      entreeLe: true,
      managerId: true,
      consultantDepuisLe: true,
      typeContrat: true,
      propositionContrat: true,
      archiveLe: true,
      anonymiseLe: true,
      missions: { where: ACTIF, orderBy: { demarragePrevuLe: "asc" }, select: { statut: true, demarrageReelLe: true, proprietaireId: true } },
    },
  });
  if (!fiche) return null;
  const salarie = remunerationDe(fiche.propositionContrat ?? fiche.typeContrat) === "SALAIRE";
  const demarrees = fiche.missions.filter((mission) => mission.demarrageReelLe);
  const actuelle = [...fiche.missions].reverse().find((mission) => mission.statut === "EN_COURS") ?? demarrees.at(-1);
  return {
    genre: "CANDIDAT",
    id: fiche.id,
    nom: nomComplet(fiche.prenom, fiche.nom),
    entreeLe: fiche.entreeLe,
    ancre: fiche.managerId,
    concernee: salarie && fiche.consultantDepuisLe !== null && !fiche.archiveLe && !fiche.anonymiseLe,
    motifNonConcerne: salarie ? null : "Freelance ou porté : il a son évaluation de prestataire.",
    figee: fiche.archiveLe !== null || fiche.anonymiseLe !== null,
    consultant: {
      candidat: { prenom: fiche.prenom, nom: fiche.nom },
      managerId: fiche.managerId,
      premierDemarrage: demarrees[0]?.demarrageReelLe ?? null,
      porteurActuel: actuelle?.proprietaireId ?? null,
    },
  };
}

/**
 * La LIGNE HIÉRARCHIQUE d'une personne : pour un collaborateur, ses
 * ascendants ; pour un consultant, son manager puis les ascendants de
 * celui-ci. Jamais la personne elle-même.
 */
function ligneDe(fiche: FichePersonne, pyramide: Pyramide): string[] {
  if (!fiche.ancre) return [];
  return fiche.genre === "UTILISATEUR" ? ascendantsDe(fiche.ancre, pyramide) : [fiche.ancre, ...ascendantsDe(fiche.ancre, pyramide)];
}

/** Qui valide comme responsable : le premier actif de la ligne (comme le point hebdo). */
function responsableAttendu(fiche: FichePersonne, pyramide: Pyramide): string | null {
  return validateurAttendu(ligneDe(fiche, pyramide), pyramide);
}

function estLaPersonne(contexte: Contexte, fiche: FichePersonne): boolean {
  return fiche.genre === "UTILISATEUR" && contexte.utilisateurId === fiche.id;
}

function estDeLaLigne(contexte: Contexte, fiche: FichePersonne, pyramide: Pyramide): boolean {
  return contexte.utilisateurId !== null && ligneDe(fiche, pyramide).includes(contexte.utilisateurId);
}

/** LA règle de lecture (§ C.6) : la personne, sa ligne, `RH_ENTRETIENS` — jamais un pair. */
export function peutVoirLeRh(contexte: Contexte, fiche: FichePersonne, pyramide: Pyramide): boolean {
  return aLaPermission(contexte, "RH_ENTRETIENS") || estLaPersonne(contexte, fiche) || estDeLaLigne(contexte, fiche, pyramide);
}

/** Écrire comme RESPONSABLE : la ligne ou `RH_ENTRETIENS`, jamais soi-même. « Voir comme » n'écrit rien. */
function refusResponsable(contexte: Contexte, fiche: FichePersonne, pyramide: Pyramide): EchecService | null {
  const lectureSeule = exigerEcriture(contexte);
  if (lectureSeule) return lectureSeule;
  if (estDeLaLigne(contexte, fiche, pyramide)) return null;
  if (estLaPersonne(contexte, fiche)) return echecDroit("Votre propre bilan se rédige et se valide par votre responsable.");
  return exigerPermission(contexte, "RH_ENTRETIENS");
}

/** Relit la personne et vérifie qu'on la voit ; un refus se dit « introuvable » (règle 10). */
async function personneVisible(personne: PersonneRh, contexte: Contexte) {
  const fiche = await chargerPersonne(personne);
  const pyramide = await lirePyramideRh();
  if (!fiche || !peutVoirLeRh(contexte, fiche, pyramide)) {
    return { refus: echecIntrouvable("Ce dossier est introuvable."), fiche: null, pyramide };
  }
  return { refus: null, fiche, pyramide };
}

function cle(personne: PersonneRh) {
  return personne.genre === "UTILISATEUR" ? { utilisateurId: personne.id } : { candidatId: personne.id };
}

// -----------------------------------------------------------------------------
//  Réglages
// -----------------------------------------------------------------------------

export async function lireDelaisEntretien(): Promise<DelaisEntretien> {
  const ligne = await db.parametresQualite.findUnique({ where: { id: ID_GENERAL } });
  return ligne
    ? {
        delaiPremierEntretienMois: ligne.delaiPremierEntretienMois,
        periodiciteEntretienMois: ligne.periodiciteEntretienMois,
        periodiciteEtatDesLieuxMois: ligne.periodiciteEtatDesLieuxMois,
        alerteEntretienAvantMois: ligne.alerteEntretienAvantMois,
      }
    : DELAIS_ENTRETIEN_PAR_DEFAUT;
}

export async function modifierDelaisEntretien(entree: unknown, contexte: Contexte): Promise<ResultatService<DelaisEntretien>> {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "RH_ENTRETIENS");
  if (refus) return refus;
  const analyse = schemaDelais.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.parametresQualite.findUnique({ where: { id: ID_GENERAL } })) ??
      (await transaction.parametresQualite.create({ data: { id: ID_GENERAL } }));
    const modifie = await transaction.parametresQualite.update({
      where: { id: ID_GENERAL },
      data: { ...analyse.data, modifieParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "PARAMETRES_QUALITE", ID_GENERAL, actuel, modifie, contexte);
  });
  return reussite(await lireDelaisEntretien());
}

export type ModeleAffiche = {
  id: string;
  version: number;
  effetLe: Date;
  rubriques: { id: string; ordre: number; titre: string; aide: string | null; redigeePar: string; obligatoire: boolean }[];
};

export async function lireModeleEnVigueur(maintenant = new Date()): Promise<ModeleAffiche | null> {
  return db.modeleBilan.findFirst({
    where: { effetLe: { lte: endOfDay(maintenant) } },
    orderBy: { version: "desc" },
    include: { rubriques: { orderBy: { ordre: "asc" } } },
  });
}

/** Publie une nouvelle version du modèle ; les bilans déjà ouverts gardent la leur. */
export async function publierModeleBilan(entree: unknown, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<{ version: number }>> {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "RH_ENTRETIENS");
  if (refus) return refus;
  const analyse = schemaModele.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const rubriques = analyse.data.rubriques.filter((r): r is NonNullable<typeof r> => r !== null);
  const cree = await db.$transaction(async (transaction) => {
    const derniere = await transaction.modeleBilan.findFirst({ orderBy: { version: "desc" }, select: { version: true } });
    const modele = await transaction.modeleBilan.create({
      data: {
        version: (derniere?.version ?? 0) + 1,
        effetLe: startOfDay(maintenant),
        publieParId: contexte.utilisateurId,
        rubriques: { create: rubriques.map((rubrique, index) => ({ ordre: index + 1, ...rubrique })) },
      },
      select: { id: true, version: true },
    });
    await journaliserCreation(transaction, "MODELE_BILAN", modele.id, contexte);
    return modele;
  });
  return reussite({ version: cree.version });
}

// -----------------------------------------------------------------------------
//  Date d'entrée, manager, « non concerné »
// -----------------------------------------------------------------------------

/** R2 : la date d'entrée, saisie par les RH — jamais posée sans confirmation. */
export async function definirDateEntree(personne: PersonneRh, entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "RH_ENTRETIENS");
  if (refus) return refus;
  const analysePersonne = schemaPersonne.safeParse(personne);
  const analyse = schemaDateEntree.safeParse(entree);
  if (!analysePersonne.success) return echecValidation(analysePersonne.error);
  if (!analyse.success) return echecValidation(analyse.error);
  if (analyse.data.entreeLe.getTime() > endOfDay(maintenant).getTime()) {
    return echecEtat("Une date d'entrée ne peut pas être future.", { entreeLe: ["Date future."] });
  }
  if (personne.genre === "UTILISATEUR") {
    const avant = await db.utilisateur.findUnique({ where: { id: personne.id } });
    if (!avant) return echecIntrouvable("Ce collaborateur est introuvable.");
    await db.$transaction(async (transaction) => {
      const apres = await transaction.utilisateur.update({ where: { id: personne.id }, data: { entreeLe: analyse.data.entreeLe } });
      await journaliserModification(transaction, "UTILISATEUR", personne.id, avant, apres, contexte);
    });
  } else {
    const avant = await db.candidat.findUnique({ where: { id: personne.id } });
    if (!avant) return echecIntrouvable("Ce consultant est introuvable.");
    await db.$transaction(async (transaction) => {
      const apres = await transaction.candidat.update({ where: { id: personne.id }, data: { entreeLe: analyse.data.entreeLe } });
      await journaliserModification(transaction, "CANDIDAT", personne.id, avant, apres, contexte);
    });
  }
  return reussite({ id: personne.id });
}

/**
 * Le manager d'un consultant salarié (Q9) : proposé après le D+ (le porteur
 * de la mission), confirmé ici, journalisé ; il ne change pas tout seul en
 * intercontrat. Le fixe qui porte `RH_ENTRETIENS`, ou qui est de la ligne
 * actuelle, ou — tant qu'il n'y en a pas — le porteur proposé lui-même.
 */
export async function definirManager(candidatId: string, entree: unknown, contexte: Contexte) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const lectureSeule = exigerEcriture(contexte);
  if (lectureSeule) return lectureSeule;
  const analyse = schemaManager.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const fiche = await chargerPersonne({ genre: "CANDIDAT", id: candidatId });
  if (!fiche?.consultant) return echecIntrouvable("Ce consultant est introuvable.");
  const pyramide = await lirePyramideRh();
  const proposePourLui = !fiche.consultant.managerId && fiche.consultant.porteurActuel === contexte.utilisateurId;
  if (!proposePourLui && !estDeLaLigne(contexte, fiche, pyramide)) {
    const refus = exigerPermission(contexte, "RH_ENTRETIENS");
    if (refus) return refus;
  }
  if (!pyramide.get(analyse.data.managerId)?.actif) {
    return echecEtat("Ce manager n'est pas un collaborateur actif.", { managerId: ["Choisissez une personne active."] });
  }
  const avant = await db.candidat.findUniqueOrThrow({ where: { id: candidatId } });
  await db.$transaction(async (transaction) => {
    const apres = await transaction.candidat.update({ where: { id: candidatId }, data: { managerId: analyse.data.managerId } });
    await journaliserModification(transaction, "CANDIDAT", candidatId, avant, apres, contexte);
  });
  return reussite({ id: candidatId });
}

/** R1 : un collaborateur qui n'est pas salarié du groupe est « non concerné », avec un motif. Vide = concerné. */
export async function declarerNonConcerne(utilisateurId: string, entree: unknown, contexte: Contexte) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "RH_ENTRETIENS");
  if (refus) return refus;
  const analyse = schemaNonConcerne.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const avant = await db.utilisateur.findUnique({ where: { id: utilisateurId } });
  if (!avant) return echecIntrouvable("Ce collaborateur est introuvable.");
  await db.$transaction(async (transaction) => {
    const apres = await transaction.utilisateur.update({
      where: { id: utilisateurId },
      data: { rhNonConcerneMotif: analyse.data.motif || null },
    });
    await journaliserModification(transaction, "UTILISATEUR", utilisateurId, avant, apres, contexte);
  });
  return reussite({ id: utilisateurId });
}

// -----------------------------------------------------------------------------
//  Le bilan annuel
// -----------------------------------------------------------------------------

export async function ouvrirBilan(personne: PersonneRh, entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const analyse = schemaAnnee.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { refus: invisible, fiche, pyramide } = await personneVisible(personne, contexte);
  if (invisible) return invisible;
  const refus = refusResponsable(contexte, fiche, pyramide);
  if (refus) return refus;
  if (!fiche.concernee) return echecEtat(fiche.motifNonConcerne ?? "Cette personne n'a pas de bilan annuel.");
  const modele = await lireModeleEnVigueur(maintenant);
  if (!modele) return echecEtat("Aucun modèle de bilan n'est en vigueur : publiez-en un dans Administration › Bilans et entretiens.");
  const existant = await db.bilanAnnuel.findFirst({ where: { ...cle(personne), annee: analyse.data.annee }, select: { id: true } });
  if (existant) return reussite(existant);
  const cree = await db.$transaction(async (transaction) => {
    const bilan = await transaction.bilanAnnuel.create({
      data: { ...cle(personne), annee: analyse.data.annee, modeleId: modele.id, responsableId: responsableAttendu(fiche, pyramide) },
      select: { id: true },
    });
    await journaliserCreation(transaction, "BILAN_ANNUEL", bilan.id, contexte);
    return bilan;
  });
  return reussite(cree);
}

/** Relit un bilan, sa personne, et vérifie qu'on le voit. */
async function relireBilan(bilanId: string, contexte: Contexte) {
  const bilan = await db.bilanAnnuel.findUnique({
    where: { id: bilanId },
    include: { modele: { include: { rubriques: { orderBy: { ordre: "asc" } } } }, reponses: true },
  });
  if (!bilan) return { refus: echecIntrouvable("Ce bilan est introuvable.") } as const;
  const personne: PersonneRh = bilan.utilisateurId ? { genre: "UTILISATEUR", id: bilan.utilisateurId } : { genre: "CANDIDAT", id: bilan.candidatId! };
  const { refus, fiche, pyramide } = await personneVisible(personne, contexte);
  if (refus) return { refus } as const;
  return { refus: null, bilan, fiche, pyramide, personne } as const;
}

/** Rubriques obligatoires d'un rédacteur encore vides. */
function manquantes(bilan: { modele: { rubriques: { id: string; titre: string; redigeePar: string; obligatoire: boolean }[] }; reponses: { rubriqueId: string; texte: string }[] }, redacteur: string): string[] {
  return bilan.modele.rubriques
    .filter((rubrique) => rubrique.redigeePar === redacteur && rubrique.obligatoire)
    .filter((rubrique) => !bilan.reponses.some((reponse) => reponse.rubriqueId === rubrique.id && reponse.texte.trim() !== ""))
    .map((rubrique) => rubrique.titre);
}

/**
 * Écrit une rubrique. Les rubriques du RESPONSABLE : la ligne ou les RH. Celles
 * du COLLABORATEUR : la personne elle-même — ou, pour un consultant sans accès
 * au CRM, son manager et sa ligne (Q10). Un bilan validé par les deux parties
 * est figé : on le rouvre d'abord. Écrire après la validation du collaborateur
 * l'ANNULE : aucune validation ne porte sur un texte qu'elle n'a pas vu.
 */
export async function ecrireRubrique(bilanId: string, entree: unknown, contexte: Contexte) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const analyse = schemaReponse.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const lu = await relireBilan(bilanId, contexte);
  if (lu.refus) return lu.refus;
  const { bilan, fiche, pyramide } = lu;
  if (bilan.statut === "VALIDE") return echecEtat("Ce bilan est validé par les deux parties : rouvrez-le pour le modifier.");
  const rubrique = bilan.modele.rubriques.find((r) => r.id === analyse.data.rubriqueId);
  if (!rubrique) return echecIntrouvable("Cette rubrique n'appartient pas au modèle de ce bilan.");

  const parLaPersonne = rubrique.redigeePar === "COLLABORATEUR" && estLaPersonne(contexte, fiche);
  const refus = parLaPersonne ? exigerEcriture(contexte) : refusResponsable(contexte, fiche, pyramide);
  if (refus) {
    return rubrique.redigeePar === "COLLABORATEUR" && fiche.genre === "UTILISATEUR"
      ? echecDroit("Cette rubrique est écrite par le collaborateur lui-même.")
      : refus;
  }
  if (rubrique.redigeePar === "COLLABORATEUR" && fiche.genre === "UTILISATEUR" && !parLaPersonne) {
    return echecDroit("Cette rubrique est écrite par le collaborateur lui-même.");
  }

  await db.$transaction(async (transaction) => {
    const existante = bilan.reponses.find((reponse) => reponse.rubriqueId === rubrique.id);
    if (existante) {
      if (existante.texte === analyse.data.texte) return;
      const apres = await transaction.reponseBilan.update({
        where: { id: existante.id },
        data: { texte: analyse.data.texte, auteurId: contexte.utilisateurId },
      });
      await journaliserModification(transaction, "REPONSE_BILAN", existante.id, existante, apres, contexte);
    } else {
      const creee = await transaction.reponseBilan.create({
        data: { bilanId, rubriqueId: rubrique.id, texte: analyse.data.texte, auteurId: contexte.utilisateurId },
      });
      await journaliserCreation(transaction, "REPONSE_BILAN", creee.id, contexte);
    }
    if (bilan.statut === "VALIDE_COLLABORATEUR") {
      const avant = await transaction.bilanAnnuel.findUniqueOrThrow({ where: { id: bilanId } });
      const apres = await transaction.bilanAnnuel.update({
        where: { id: bilanId },
        data: { statut: "SOUMIS", valideCollaborateurLe: null, valideCollaborateurParId: null, documentSigneId: null },
      });
      await journaliserModification(transaction, "BILAN_ANNUEL", bilanId, avant, apres, contexte);
    }
  });
  return reussite({ id: bilanId });
}

async function changerBilan(
  bilanId: string,
  contexte: Contexte,
  donnees: Record<string, unknown>,
): Promise<void> {
  await db.$transaction(async (transaction) => {
    const avant = await transaction.bilanAnnuel.findUniqueOrThrow({ where: { id: bilanId } });
    const apres = await transaction.bilanAnnuel.update({ where: { id: bilanId }, data: donnees });
    await journaliserModification(transaction, "BILAN_ANNUEL", bilanId, avant, apres, contexte);
  });
}

/** Le responsable a écrit ses rubriques : il soumet le bilan au collaborateur. */
export async function soumettreBilan(bilanId: string, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const lu = await relireBilan(bilanId, contexte);
  if (lu.refus) return lu.refus;
  const refus = refusResponsable(contexte, lu.fiche, lu.pyramide);
  if (refus) return refus;
  if (lu.bilan.statut !== "BROUILLON") return echecEtat("Ce bilan est déjà soumis.");
  const manque = manquantes(lu.bilan, "RESPONSABLE");
  if (manque.length > 0) return echecEtat(`Avant de soumettre, remplissez : ${manque.join(", ")}.`);
  await changerBilan(bilanId, contexte, { statut: "SOUMIS", soumisLe: maintenant });
  return reussite({ id: bilanId });
}

/** Le collaborateur valide SON bilan (collaborateur du CRM seulement). */
export async function validerParLeCollaborateur(bilanId: string, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const lu = await relireBilan(bilanId, contexte);
  if (lu.refus) return lu.refus;
  const lectureSeule = exigerEcriture(contexte);
  if (lectureSeule) return lectureSeule;
  if (!estLaPersonne(contexte, lu.fiche)) {
    return echecDroit(
      lu.fiche.genre === "CANDIDAT"
        ? "Un consultant valide son bilan en le signant : déposez le bilan signé."
        : "Seul le collaborateur valide lui-même son bilan.",
    );
  }
  if (lu.bilan.statut !== "SOUMIS") return echecEtat("Ce bilan n'attend pas votre validation.");
  const manque = manquantes(lu.bilan, "COLLABORATEUR");
  if (manque.length > 0) return echecEtat(`Avant de valider, remplissez : ${manque.join(", ")}.`);
  await changerBilan(bilanId, contexte, { statut: "VALIDE_COLLABORATEUR", valideCollaborateurLe: maintenant, valideCollaborateurParId: contexte.utilisateurId });
  return reussite({ id: bilanId });
}

/**
 * Q10 : un consultant n'a pas d'accès au CRM. Son manager (ou sa ligne, ou
 * les RH) ENREGISTRE sa validation en déposant le bilan SIGNÉ, obligatoire.
 * Tout ou rien, fichier compris (règle 37) : le fichier est rangé, puis la
 * transaction ; en cas d'échec, le fichier est retiré.
 */
export async function validerPourLeConsultant(bilanId: string, fichier: FichierRecu, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const lu = await relireBilan(bilanId, contexte);
  if (lu.refus) return lu.refus;
  if (lu.fiche.genre !== "CANDIDAT" || !lu.fiche.consultant) return echecEtat("Un collaborateur du CRM valide lui-même son bilan.");
  const refus = refusResponsable(contexte, lu.fiche, lu.pyramide);
  if (refus) return refus;
  if (lu.bilan.statut !== "SOUMIS") return echecEtat("Ce bilan n'est pas en attente de la validation du consultant.");
  const manque = manquantes(lu.bilan, "COLLABORATEUR");
  if (manque.length > 0) return echecEtat(`Avant d'enregistrer sa validation, remplissez : ${manque.join(", ")}.`);
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;

  const documentId = nouvelIdentifiantDocument();
  const range = await rangerFichierCandidat({ id: lu.fiche.id, ...lu.fiche.consultant.candidat }, documentId, verifie.donnees, { type: "BILAN_SIGNE" }, contexte, maintenant);
  try {
    await db.$transaction(async (transaction) => {
      await ecrireDocument(
        transaction,
        { documentId, candidatId: lu.fiche.id, missionId: null, type: "BILAN_SIGNE", fichier: verifie.donnees, range },
        contexte,
      );
      const avant = await transaction.bilanAnnuel.findUniqueOrThrow({ where: { id: bilanId } });
      const apres = await transaction.bilanAnnuel.update({
        where: { id: bilanId },
        data: { statut: "VALIDE_COLLABORATEUR", valideCollaborateurLe: maintenant, valideCollaborateurParId: contexte.utilisateurId, documentSigneId: documentId },
      });
      await journaliserModification(transaction, "BILAN_ANNUEL", bilanId, avant, apres, contexte);
    });
  } catch (erreur) {
    await retirerFichierOrphelin(range.cle);
    throw erreur;
  }
  return reussite({ id: bilanId });
}

/** Le responsable valide à son tour : le bilan est FIGÉ. */
export async function validerParLeResponsable(bilanId: string, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const lu = await relireBilan(bilanId, contexte);
  if (lu.refus) return lu.refus;
  const refus = refusResponsable(contexte, lu.fiche, lu.pyramide);
  if (refus) return refus;
  if (lu.bilan.statut !== "VALIDE_COLLABORATEUR") return echecEtat("Le collaborateur doit d'abord valider son bilan.");
  await changerBilan(bilanId, contexte, { statut: "VALIDE", valideResponsableLe: maintenant, valideResponsableParId: contexte.utilisateurId });
  return reussite({ id: bilanId });
}

/** Rouvre un bilan validé, avec un motif : les DEUX validations sont effacées. */
export async function rouvrirBilan(bilanId: string, entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const analyse = schemaMotif.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const lu = await relireBilan(bilanId, contexte);
  if (lu.refus) return lu.refus;
  const refus = refusResponsable(contexte, lu.fiche, lu.pyramide);
  if (refus) return refus;
  if (lu.bilan.statut !== "VALIDE" && lu.bilan.statut !== "VALIDE_COLLABORATEUR") return echecEtat("Ce bilan n'est pas validé.");
  await changerBilan(bilanId, contexte, {
    statut: "BROUILLON",
    soumisLe: null,
    valideCollaborateurLe: null,
    valideCollaborateurParId: null,
    documentSigneId: null,
    valideResponsableLe: null,
    valideResponsableParId: null,
    rouvertLe: maintenant,
    rouvertParId: contexte.utilisateurId,
    motifReouverture: analyse.data.motif,
  });
  return reussite({ id: bilanId });
}

// -----------------------------------------------------------------------------
//  Entretiens de parcours et formations
// -----------------------------------------------------------------------------

/**
 * R10 : aucun texte libre. Pour un CONSULTANT, le compte rendu SIGNÉ est
 * déposé (obligatoire) ; pour un COLLABORATEUR, on dit la date de sa remise.
 */
export async function enregistrerEntretienParcours(
  personne: PersonneRh,
  entree: unknown,
  fichier: FichierRecu | null,
  contexte: Contexte,
  maintenant = new Date(),
) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const analyse = schemaEntretien.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { refus: invisible, fiche, pyramide } = await personneVisible(personne, contexte);
  if (invisible) return invisible;
  const refus = refusResponsable(contexte, fiche, pyramide);
  if (refus) return refus;
  if (!fiche.concernee) return echecEtat(fiche.motifNonConcerne ?? "Cette personne n'a pas d'entretien de parcours.");
  if (analyse.data.tenuLe.getTime() > endOfDay(maintenant).getTime()) {
    return echecEtat("Un entretien se saisit une fois tenu : la date ne peut pas être future.", { tenuLe: ["Date future."] });
  }

  if (fiche.genre === "UTILISATEUR") {
    if (!analyse.data.compteRenduRemisLe) {
      return echecEtat("Dites quand le compte rendu écrit a été remis : la loi l'exige.", { compteRenduRemisLe: ["Date obligatoire."] });
    }
    const cree = await db.$transaction(async (transaction) => {
      const entretien = await transaction.entretienParcours.create({
        data: { utilisateurId: fiche.id, type: analyse.data.type, tenuLe: analyse.data.tenuLe, compteRenduRemisLe: analyse.data.compteRenduRemisLe, meneParId: contexte.utilisateurId },
        select: { id: true },
      });
      await journaliserCreation(transaction, "ENTRETIEN_PARCOURS", entretien.id, contexte);
      return entretien;
    });
    return reussite(cree);
  }

  if (!fichier || fichier.tailleOctets === 0) return echec("Déposez le compte rendu signé : c'est la preuve que la loi demande.");
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;
  const documentId = nouvelIdentifiantDocument();
  const range = await rangerFichierCandidat({ id: fiche.id, ...fiche.consultant!.candidat }, documentId, verifie.donnees, { type: "ENTRETIEN_PARCOURS_SIGNE" }, contexte);
  try {
    const cree = await db.$transaction(async (transaction) => {
      await ecrireDocument(
        transaction,
        { documentId, candidatId: fiche.id, missionId: null, type: "ENTRETIEN_PARCOURS_SIGNE", fichier: verifie.donnees, range },
        contexte,
      );
      const entretien = await transaction.entretienParcours.create({
        data: {
          candidatId: fiche.id,
          type: analyse.data.type,
          tenuLe: analyse.data.tenuLe,
          compteRenduRemisLe: analyse.data.compteRenduRemisLe ?? analyse.data.tenuLe,
          documentId,
          meneParId: contexte.utilisateurId,
        },
        select: { id: true },
      });
      await journaliserCreation(transaction, "ENTRETIEN_PARCOURS", entretien.id, contexte);
      return entretien;
    });
    return reussite(cree);
  } catch (erreur) {
    await retirerFichierOrphelin(range.cle);
    throw erreur;
  }
}

export async function ajouterFormation(personne: PersonneRh, entree: unknown, contexte: Contexte) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const analyse = schemaFormation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { refus: invisible, fiche, pyramide } = await personneVisible(personne, contexte);
  if (invisible) return invisible;
  const refus = refusResponsable(contexte, fiche, pyramide);
  if (refus) return refus;
  if (fiche.figee) return echecEtat("Cette fiche est archivée ou anonymisée.");
  if (analyse.data.finLe && analyse.data.finLe < analyse.data.debutLe) {
    return echecEtat("La fin ne peut pas précéder le début.", { finLe: ["Avant le début."] });
  }
  const cree = await db.$transaction(async (transaction) => {
    const formation = await transaction.formation.create({
      data: { ...cle(personne), ...analyse.data, saisieParId: contexte.utilisateurId },
      select: { id: true },
    });
    await journaliserCreation(transaction, "FORMATION", formation.id, contexte);
    return formation;
  });
  return reussite(cree);
}

// -----------------------------------------------------------------------------
//  Visites médicales (09/12/2026, indicateurs qualité MGT-TAB-001)
// -----------------------------------------------------------------------------

/** Le délai d'alerte avant l'échéance d'une visite (Réglages qualité). */
export async function lireAlerteVisiteMedicaleJours(): Promise<number> {
  const ligne = await db.parametresQualite.findUnique({ where: { id: ID_GENERAL }, select: { alerteVisiteMedicaleJours: true } });
  return ligne?.alerteVisiteMedicaleJours ?? 30;
}

/**
 * La DERNIÈRE visite d'une personne et son échéance. `alerte` : l'échéance
 * tombe dans le délai réglé (ou est passée). Calculé à l'affichage (règle 20).
 */
export function echeanceVisite(
  visites: readonly { faiteLe: Date; prochaineLe: Date }[],
  alerteJours: number,
  maintenant: Date,
): { derniereLe: Date; prochaineLe: Date; alerte: boolean; enRetard: boolean } | null {
  const derniere = [...visites].sort((a, b) => b.faiteLe.getTime() - a.faiteLe.getTime())[0];
  if (!derniere) return null;
  const seuil = new Date(maintenant);
  seuil.setDate(seuil.getDate() + alerteJours);
  return {
    derniereLe: derniere.faiteLe,
    prochaineLe: derniere.prochaineLe,
    alerte: derniere.prochaineLe <= seuil,
    enRetard: derniere.prochaineLe < maintenant,
  };
}

/** Enregistre une visite médicale : la ligne hiérarchique ou `RH_ENTRETIENS`, comme une formation. */
export async function enregistrerVisiteMedicale(personne: PersonneRh, entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const analyse = schemaVisiteMedicale.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { refus: invisible, fiche, pyramide } = await personneVisible(personne, contexte);
  if (invisible) return invisible;
  const refus = refusResponsable(contexte, fiche, pyramide);
  if (refus) return refus;
  if (fiche.figee) return echecEtat("Cette fiche est archivée ou anonymisée.");
  const { faiteLe, prochaineLe } = analyse.data;
  if (faiteLe > maintenant) return echecEtat("Une visite se saisit une fois faite.", { faiteLe: ["Date passée ou du jour."] });
  if (prochaineLe <= faiteLe) return echecEtat("La prochaine visite suit la dernière.", { prochaineLe: ["Après la date de la visite."] });
  const cree = await db.$transaction(async (transaction) => {
    const visite = await transaction.visiteMedicale.create({
      data: { ...cle(personne), faiteLe, prochaineLe, saisieParId: contexte.utilisateurId },
    });
    await journaliserCreation(transaction, "VISITE_MEDICALE", visite.id, contexte);
    await journaliserModification(transaction, "VISITE_MEDICALE", visite.id, {}, visite, contexte);
    return { id: visite.id };
  });
  return reussite(cree);
}

/** Archive un entretien ou une formation saisis par erreur (règle 8). */
export async function archiverElementRh(objet: "ENTRETIEN_PARCOURS" | "FORMATION", id: string, contexte: Contexte, maintenant = new Date()) {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const ligne =
    objet === "FORMATION"
      ? await db.formation.findUnique({ where: { id }, select: { utilisateurId: true, candidatId: true, archiveLe: true } })
      : await db.entretienParcours.findUnique({ where: { id }, select: { utilisateurId: true, candidatId: true, archiveLe: true } });
  if (!ligne) return echecIntrouvable("Introuvable.");
  const personne: PersonneRh = ligne.utilisateurId ? { genre: "UTILISATEUR", id: ligne.utilisateurId } : { genre: "CANDIDAT", id: ligne.candidatId! };
  const { refus: invisible, fiche, pyramide } = await personneVisible(personne, contexte);
  if (invisible) return invisible;
  const refus = refusResponsable(contexte, fiche, pyramide);
  if (refus) return refus;
  if (ligne.archiveLe) return reussite({ id });
  await db.$transaction(async (transaction) => {
    const donnees = { archiveLe: maintenant, archiveParId: contexte.utilisateurId };
    if (objet === "FORMATION") await transaction.formation.update({ where: { id }, data: donnees });
    else await transaction.entretienParcours.update({ where: { id }, data: donnees });
    await journaliserArchivage(transaction, objet, id, "ARCHIVAGE", contexte);
  });
  return reussite({ id });
}

// -----------------------------------------------------------------------------
//  Le dossier d'une personne
// -----------------------------------------------------------------------------

export type DossierRh = Awaited<ReturnType<typeof construireDossier>>;

async function construireDossier(personne: PersonneRh, fiche: FichePersonne, pyramide: Pyramide, contexte: Contexte, maintenant: Date) {
  const [bilans, entretiens, formations, delais, modele, personnes, visites, alerteVisiteJours] = await Promise.all([
    db.bilanAnnuel.findMany({
      where: cle(personne),
      orderBy: { annee: "desc" },
      include: {
        modele: { include: { rubriques: { orderBy: { ordre: "asc" } } } },
        reponses: { include: { auteur: { select: { prenom: true, nom: true } } } },
        responsable: { select: { prenom: true, nom: true } },
        valideCollaborateurPar: { select: { prenom: true, nom: true } },
        valideResponsablePar: { select: { prenom: true, nom: true } },
      },
    }),
    db.entretienParcours.findMany({
      where: { ...cle(personne), ...ACTIF },
      orderBy: { tenuLe: "desc" },
      include: { menePar: { select: { prenom: true, nom: true } } },
    }),
    db.formation.findMany({ where: { ...cle(personne), ...ACTIF }, orderBy: { debutLe: "desc" } }),
    lireDelaisEntretien(),
    lireModeleEnVigueur(maintenant),
    db.utilisateur.findMany({ where: { actif: true }, orderBy: [{ prenom: "asc" }, { nom: "asc" }], select: { id: true, prenom: true, nom: true } }),
    db.visiteMedicale.findMany({ where: cle(personne), orderBy: { faiteLe: "desc" }, select: { id: true, faiteLe: true, prochaineLe: true } }),
    lireAlerteVisiteMedicaleJours(),
  ]);
  const nom = (p: { prenom: string; nom: string } | null) => (p ? nomComplet(p.prenom, p.nom) : null);
  const rh = aLaPermission(contexte, "RH_ENTRETIENS") && !contexte.observateur;
  const ligne = estDeLaLigne(contexte, fiche, pyramide) && !contexte.observateur;
  const moi = estLaPersonne(contexte, fiche) && !contexte.observateur;
  const responsable = responsableAttendu(fiche, pyramide);

  const echeance: EcheanceEntretien | null = fiche.concernee
    ? prochainEntretien(fiche.entreeLe, entretiens, formations, delais, maintenant)
    : null;
  const consultant = fiche.consultant;

  return {
    personne,
    nom: fiche.nom,
    entreeLe: fiche.entreeLe,
    concernee: fiche.concernee,
    motifNonConcerne: fiche.motifNonConcerne,
    responsable: responsable ? nom(personnes.find((p) => p.id === responsable) ?? null) : null,
    manager: consultant
      ? {
          id: consultant.managerId,
          nom: consultant.managerId ? nom(personnes.find((p) => p.id === consultant.managerId) ?? null) : null,
          /** Proposé, jamais posé : le porteur de la mission en cours ou de la dernière. */
          propose: !consultant.managerId && consultant.porteurActuel ? { id: consultant.porteurActuel, nom: nom(personnes.find((p) => p.id === consultant.porteurActuel) ?? null) } : null,
        }
      : null,
    /** R2 : proposée (démarrage de la première mission), jamais posée sans confirmation. */
    entreeProposee: !fiche.entreeLe && consultant?.premierDemarrage ? consultant.premierDemarrage : null,
    echeance,
    bilanAttendu: fiche.concernee ? bilanAttendu(fiche.entreeLe, bilans.map((b) => b.annee), maintenant) : null,
    droits: {
      rh,
      ligne,
      moi,
      responsable: rh || ligne,
      choisirManager: !contexte.observateur && (rh || ligne || (!consultant?.managerId && consultant?.porteurActuel === contexte.utilisateurId)),
    },
    personnesActives: personnes.map((p) => ({ valeur: p.id, libelle: nomComplet(p.prenom, p.nom) })),
    modeleEnVigueur: modele,
    bilans: bilans.map((bilan) => ({
      id: bilan.id,
      annee: bilan.annee,
      statut: bilan.statut,
      responsable: nom(bilan.responsable),
      soumisLe: bilan.soumisLe,
      valideCollaborateurLe: bilan.valideCollaborateurLe,
      valideCollaborateurPar: nom(bilan.valideCollaborateurPar),
      documentSigneId: bilan.documentSigneId,
      valideResponsableLe: bilan.valideResponsableLe,
      valideResponsablePar: nom(bilan.valideResponsablePar),
      rouvertLe: bilan.rouvertLe,
      motifReouverture: bilan.motifReouverture,
      version: bilan.modele.version,
      rubriques: bilan.modele.rubriques.map((rubrique) => {
        const reponse = bilan.reponses.find((r) => r.rubriqueId === rubrique.id);
        const deLaPersonne = rubrique.redigeePar === "COLLABORATEUR";
        return {
          id: rubrique.id,
          titre: rubrique.titre,
          aide: rubrique.aide,
          redigeePar: rubrique.redigeePar,
          obligatoire: rubrique.obligatoire,
          texte: reponse?.texte ?? "",
          auteur: nom(reponse?.auteur ?? null),
          modifiable:
            bilan.statut !== "VALIDE" &&
            (deLaPersonne ? (fiche.genre === "UTILISATEUR" ? moi : rh || ligne) : rh || ligne),
        };
      }),
    })),
    entretiens: entretiens.map((entretien) => ({
      id: entretien.id,
      type: entretien.type,
      tenuLe: entretien.tenuLe,
      menePar: nom(entretien.menePar),
      compteRenduRemisLe: entretien.compteRenduRemisLe,
      documentId: entretien.documentId,
    })),
    visites,
    echeanceVisite: echeanceVisite(visites, alerteVisiteJours, maintenant),
    formations: formations.map((formation) => ({
      id: formation.id,
      intitule: formation.intitule,
      organisme: formation.organisme,
      debutLe: formation.debutLe,
      finLe: formation.finLe,
      dureeHeures: formation.dureeHeures,
      obligatoire: formation.obligatoire,
    })),
  };
}

/** Le dossier « bilans, entretiens et formations » d'une personne. Toute lecture par un autre est tracée. */
export async function lireDossierRh(personne: PersonneRh, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<DossierRh>> {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const analyse = schemaPersonne.safeParse(personne);
  if (!analyse.success) return echecIntrouvable("Ce dossier est introuvable.");
  const { refus, fiche, pyramide } = await personneVisible(personne, contexte);
  if (refus) return refus;
  await tracerConsultationBilan(personne, contexte, maintenant);
  return reussite(await construireDossier(personne, fiche, pyramide, contexte, maintenant));
}

/** Peut-on voir le dossier RH de cette personne ? Pour le journal de ses objets. */
export async function peutVoirLeDossierRh(personne: PersonneRh, contexte: Contexte): Promise<boolean> {
  const fiche = await chargerPersonne(personne);
  return fiche !== null && peutVoirLeRh(contexte, fiche, await lirePyramideRh());
}

/**
 * Peut-on voir le dossier RH de ce consultant ? Pour le document signé
 * (bilan, compte rendu) : `lireDocument` l'appelle, puisqu'un document RH ne
 * suit pas la règle ordinaire de sa fiche (qui l'ouvrirait au vivier entier).
 */
export async function peutVoirLeDossierDuConsultant(candidatId: string, contexte: Contexte): Promise<boolean> {
  const fiche = await chargerPersonne({ genre: "CANDIDAT", id: candidatId });
  return fiche !== null && peutVoirLeRh(contexte, fiche, await lirePyramideRh());
}

/**
 * 09/12/2026 : qui peut GÉNÉRER un support d'entretien pour ce consultant —
 * celui qui écrit comme responsable (sa ligne, `RH_ENTRETIENS`), jamais en
 * « voir comme ». Le refus, ou `null`. Un dossier qu'on ne voit pas est
 * « introuvable » (règle 10).
 */
export async function refusEcritureRhDuConsultant(candidatId: string, contexte: Contexte): Promise<EchecService | null> {
  const { refus, fiche, pyramide } = await personneVisible({ genre: "CANDIDAT", id: candidatId }, contexte);
  if (refus) return refus;
  return refusResponsable(contexte, fiche!, pyramide);
}

/**
 * Lot 11b : le dossier d'un COLLABORATEUR (annexe variable, prêt de
 * matériel) se lit comme ses bilans — la personne, sa ligne, `RH_ENTRETIENS`
 * —, jamais par la portée (règle 42).
 */
export async function peutVoirLeDossierDuCollaborateur(utilisateurId: string, contexte: Contexte): Promise<boolean> {
  const fiche = await chargerPersonne({ genre: "UTILISATEUR", id: utilisateurId });
  return fiche !== null && peutVoirLeRh(contexte, fiche, await lirePyramideRh());
}

// -----------------------------------------------------------------------------
//  La liste et Ma journée
// -----------------------------------------------------------------------------

export type LigneDossier = {
  personne: PersonneRh;
  nom: string;
  entreeLe: Date | null;
  echeance: EcheanceEntretien | null;
  bilan: { annee: number; statut: string | null; enRetard: boolean } | null;
};

/** Les personnes concernées que l'on voit : sa descendance et ses consultants, ou tout le monde avec `RH_ENTRETIENS`. */
async function personnesVisibles(contexte: Contexte, pyramide: Pyramide): Promise<PersonneRh[]> {
  if (!contexte.utilisateurId) return [];
  const rh = aLaPermission(contexte, "RH_ENTRETIENS");
  const moi = contexte.utilisateurId;
  const descendance = [...pyramide.keys()].filter((id) => ascendantsDe(id, pyramide).includes(moi));
  const utilisateurs = await db.utilisateur.findMany({
    where: { actif: true, anonymiseLe: null, rhNonConcerneMotif: null, ...(rh ? {} : { id: { in: descendance } }) },
    select: { id: true },
  });
  const candidats = await db.candidat.findMany({
    where: {
      ...ACTIF,
      anonymiseLe: null,
      consultantDepuisLe: { not: null },
      ...(rh ? {} : { managerId: { in: [moi, ...descendance] } }),
    },
    select: { id: true, typeContrat: true, propositionContrat: true },
  });
  return [
    ...utilisateurs.map((u) => ({ genre: "UTILISATEUR" as const, id: u.id })),
    ...candidats
      .filter((c) => remunerationDe(c.propositionContrat ?? c.typeContrat) === "SALAIRE")
      .map((c) => ({ genre: "CANDIDAT" as const, id: c.id })),
  ];
}

async function resumer(personne: PersonneRh, delais: DelaisEntretien, maintenant: Date): Promise<(LigneDossier & { fiche: FichePersonne }) | null> {
  const fiche = await chargerPersonne(personne);
  if (!fiche || !fiche.concernee) return null;
  const [entretiens, formations, bilans] = await Promise.all([
    db.entretienParcours.findMany({ where: { ...cle(personne), ...ACTIF }, select: { type: true, tenuLe: true } }),
    db.formation.findMany({ where: { ...cle(personne), ...ACTIF }, select: { debutLe: true, obligatoire: true } }),
    db.bilanAnnuel.findMany({ where: cle(personne), select: { annee: true, statut: true } }),
  ]);
  const attendu = bilanAttendu(fiche.entreeLe, bilans.map((b) => b.annee), maintenant);
  const campagne = maintenant.getMonth() === 11 ? maintenant.getFullYear() : maintenant.getFullYear() - 1;
  const enCours = bilans.find((b) => b.annee === campagne);
  return {
    fiche,
    personne,
    nom: fiche.nom,
    entreeLe: fiche.entreeLe,
    echeance: prochainEntretien(fiche.entreeLe, entretiens, formations, delais, maintenant),
    bilan: attendu ? { annee: attendu.annee, statut: null, enRetard: attendu.enRetard } : enCours ? { annee: campagne, statut: enCours.statut, enRetard: false } : null,
  };
}

/** La liste « Bilans et entretiens » : qui, où en est son entretien, son bilan de la campagne. */
export async function listerDossiersRh(contexte: Contexte, maintenant = new Date()): Promise<ResultatService<LigneDossier[]>> {
  const eteinte = refusFonctionEteinte("BILANS_RH");
  if (eteinte) return eteinte;
  const [pyramide, delais] = await Promise.all([lirePyramideRh(), lireDelaisEntretien()]);
  const personnes = await personnesVisibles(contexte, pyramide);
  const lignes = (await Promise.all(personnes.map((p) => resumer(p, delais, maintenant)))).filter((l) => l !== null);
  return reussite(lignes.map(({ fiche: _fiche, ...ligne }) => ligne).sort((a, b) => a.nom.localeCompare(b.nom, "fr")));
}

export type RelanceRh = {
  personne: PersonneRh;
  nom: string;
  quoi:
    | "DATE_ENTREE"
    | "ENTRETIEN_PARCOURS"
    | "ETAT_DES_LIEUX"
    | "BILAN_A_OUVRIR"
    | "BILAN_A_SOUMETTRE"
    | "BILAN_A_VALIDER_COLLABORATEUR"
    | "BILAN_A_VALIDER_RESPONSABLE"
    | "VISITE_MEDICALE";
  dueLe: Date | null;
  enRetard: boolean;
};

/**
 * R9 — Ma journée du RESPONSABLE DIRECT (le premier actif de la ligne) :
 * entretiens dans la fenêtre d'alerte, bilans de la campagne, bilans à
 * soumettre ou à valider ; et, pour la personne elle-même, son bilan soumis
 * qui attend sa validation. Calculé à l'affichage (règle 20).
 */
export async function lireRelancesRh(contexte: Contexte, maintenant = new Date()): Promise<RelanceRh[]> {
  if (refusFonctionEteinte("BILANS_RH") || !contexte.utilisateurId) return [];
  const moi = contexte.utilisateurId;
  const [pyramide, delais] = await Promise.all([lirePyramideRh(), lireDelaisEntretien()]);
  const descendance = [...pyramide.keys()].filter((id) => ascendantsDe(id, pyramide).includes(moi));
  const candidats = await db.candidat.findMany({
    where: { ...ACTIF, anonymiseLe: null, consultantDepuisLe: { not: null }, managerId: { in: [moi, ...descendance] } },
    select: { id: true },
  });
  const personnes: PersonneRh[] = [
    ...descendance.map((id) => ({ genre: "UTILISATEUR" as const, id })),
    ...candidats.map((c) => ({ genre: "CANDIDAT" as const, id: c.id })),
  ];

  const alerteVisiteJours = await lireAlerteVisiteMedicaleJours();
  const relances: RelanceRh[] = [];
  for (const personne of personnes) {
    const resume = await resumer(personne, delais, maintenant);
    if (!resume || responsableAttendu(resume.fiche, pyramide) !== moi) continue;
    // 09/12/2026 : la visite médicale approche (ou est passée).
    const visite = echeanceVisite(
      await db.visiteMedicale.findMany({ where: cle(personne), select: { faiteLe: true, prochaineLe: true } }),
      alerteVisiteJours,
      maintenant,
    );
    if (visite?.alerte) {
      relances.push({ personne, nom: resume.nom, quoi: "VISITE_MEDICALE", dueLe: visite.prochaineLe, enRetard: visite.enRetard });
    }
    const { echeance } = resume;
    if (echeance?.manque === "DATE_ENTREE") {
      relances.push({ personne, nom: resume.nom, quoi: "DATE_ENTREE", dueLe: null, enRetard: false });
    } else if (echeance && echeance.alerte) {
      relances.push({ personne, nom: resume.nom, quoi: echeance.type === "ETAT_DES_LIEUX" ? "ETAT_DES_LIEUX" : "ENTRETIEN_PARCOURS", dueLe: echeance.dueLe, enRetard: echeance.enRetard });
    }
    if (resume.bilan?.statut === null) {
      relances.push({ personne, nom: resume.nom, quoi: "BILAN_A_OUVRIR", dueLe: null, enRetard: resume.bilan.enRetard });
    } else if (resume.bilan?.statut === "BROUILLON") {
      relances.push({ personne, nom: resume.nom, quoi: "BILAN_A_SOUMETTRE", dueLe: null, enRetard: false });
    } else if (resume.bilan?.statut === "VALIDE_COLLABORATEUR" || (resume.bilan?.statut === "SOUMIS" && personne.genre === "CANDIDAT")) {
      relances.push({
        personne,
        nom: resume.nom,
        quoi: resume.bilan.statut === "SOUMIS" ? "BILAN_A_VALIDER_COLLABORATEUR" : "BILAN_A_VALIDER_RESPONSABLE",
        dueLe: null,
        enRetard: false,
      });
    }
  }

  // Mon propre bilan, soumis, qui attend ma validation.
  const mien = await db.bilanAnnuel.findFirst({ where: { utilisateurId: moi, statut: "SOUMIS" }, select: { id: true } });
  if (mien) {
    relances.push({ personne: { genre: "UTILISATEUR", id: moi }, nom: "Mon bilan annuel", quoi: "BILAN_A_VALIDER_COLLABORATEUR", dueLe: null, enRetard: false });
  }
  return relances;
}

// -----------------------------------------------------------------------------
//  Indicateurs qualité MGT-TAB-001 (09/12/2026)
// -----------------------------------------------------------------------------

export type SalarieSuivi = LigneDossier & {
  /** Les sociétés d'un collaborateur, celles des missions d'un consultant. */
  societes: string[];
  consultant: boolean;
  visite: ReturnType<typeof echeanceVisite>;
  /** Consultant : un contrat SIGNÉ déposé (pas un brouillon généré). */
  contratSigne: boolean;
};

/**
 * TOUS les salariés suivis en RH — comme les voit `RH_ENTRETIENS` —, résumés
 * avec la même fonction que la liste « Bilans et entretiens » (`resumer`), la
 * visite médicale et le contrat signé. Sans contexte : c'est la page des
 * indicateurs qualité qui décide qui lit (`refusLectureIndicateursQualite`),
 * et elle ne rend que des comptes et des noms à qui les voit déjà.
 */
export async function salariesSuivisEnRh(maintenant = new Date()): Promise<SalarieSuivi[]> {
  const [delais, alerteJours] = await Promise.all([lireDelaisEntretien(), lireAlerteVisiteMedicaleJours()]);
  const [utilisateurs, candidats] = await Promise.all([
    db.utilisateur.findMany({
      where: { actif: true, anonymiseLe: null, rhNonConcerneMotif: null },
      select: { id: true, societes: { select: { societeCode: true } } },
    }),
    db.candidat.findMany({
      where: { ...ACTIF, anonymiseLe: null, consultantDepuisLe: { not: null } },
      select: { id: true, typeContrat: true, propositionContrat: true, missions: { select: { entite: true } } },
    }),
  ]);
  const personnes = [
    ...utilisateurs.map((u) => ({ personne: { genre: "UTILISATEUR" as const, id: u.id }, societes: u.societes.map((s) => s.societeCode), consultant: false })),
    ...candidats
      .filter((c) => remunerationDe(c.propositionContrat ?? c.typeContrat) === "SALAIRE")
      .map((c) => ({ personne: { genre: "CANDIDAT" as const, id: c.id }, societes: [...new Set(c.missions.map((m) => m.entite))], consultant: true })),
  ];
  const lignes = await Promise.all(
    personnes.map(async ({ personne, societes, consultant }) => {
      const resume = await resumer(personne, delais, maintenant);
      if (!resume) return null;
      const [visites, contrats] = await Promise.all([
        db.visiteMedicale.findMany({ where: cle(personne), select: { faiteLe: true, prochaineLe: true } }),
        consultant
          ? db.document.count({ where: { candidatId: personne.id, type: "CONTRAT", modeleVersionId: null, archiveLe: null, supprimeLe: null } })
          : Promise.resolve(0),
      ]);
      const { fiche: _fiche, ...ligne } = resume;
      return { ...ligne, societes, consultant, visite: echeanceVisite(visites, alerteJours, maintenant), contratSigne: contrats > 0 };
    }),
  );
  return lignes.filter((ligne) => ligne !== null);
}
