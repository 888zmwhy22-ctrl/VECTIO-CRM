/**
 * =============================================================================
 *  Service — Les contrats, la vigilance, le contrat client (lot 11b)
 * =============================================================================
 *  Plan, étape 2 (docs/PLAN-BIBLIOTHEQUE-DOCUMENTAIRE.md). Interrupteur
 *  `CONTRATS_VIGILANCE` (règle 40) : éteint, tout ici est « introuvable ».
 *
 *  1. LES DONNÉES D'UN CONTRAT sur la fiche candidat : cadre, CDI / CDD,
 *     période d'essai, adresse, société de portage, Syntec. Jamais la
 *     naissance ni la sécurité sociale (D3).
 *  2. LES CONTRATS GÉNÉRÉS AU BON MOMENT : le CRM PROPOSE le modèle de la
 *     bibliothèque qui convient à l'étape et à la fiche (`proposerModeles`),
 *     le remplit, le range comme BROUILLON. La pièce SIGNÉE se redépose sur
 *     ce brouillon : elle en garde le lien, et elle seule compte (règle 47).
 *  3. LA VIGILANCE D'UN SOUS-TRAITANT (L8222-1, D8222-5) : pièces datées sur
 *     la mission, échéances calculées à l'affichage (règle 20), D+ bloqué
 *     sans elles (`manquesVigilanceDeLaMission`, appelé par `demarrage.ts`).
 *  4. LE CONTRAT CLIENT, rattaché au compte, rappelé deux mois avant son
 *     échéance.
 *
 *  LES DROITS sont ceux de la fiche (règle 15) : modifier la mission, le
 *  compte ou le candidat ; pour un collaborateur, les RH ou qui gère les
 *  variables (`refusEcritureSurDocument`). On voit ce qu'on verrait de sa
 *  fiche (`voitLeDocument`).
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { cleJour } from "@/lib/periodes";
import type { Prisma } from "@/generated/prisma/client";
import { filtreMissions, filtrePyramide, type Perimetre } from "@/lib/perimetre";
import { finQuiFaitFoi } from "@/lib/missions";
import { lireChamps, ModeleIllisible, remplirModele } from "@/lib/documents/docx";
import {
  CONTRATS_TRAVAIL,
  ETAPES_MODELE,
  libelle,
  MOTIFS_CDD,
  STATUTS_CADRE,
  TYPES_DOCUMENT,
  valeursAutorisees,
  type EtapeModele,
  remunerationDe,
} from "@/lib/referentiels";
import {
  champsAcompleter,
  etapesDeLaSource,
  etapeHorsCrm,
  etatContratClient,
  etatVigilance,
  GENERATION_PAR_ETAPE,
  manquesVigilanceAuDPlus,
  decrireModeleManquant,
  montantPrevu,
  proposerModeles,
  statutContractuel,
  valeursContratCandidat,
  valeursContratCollaborateur,
  valeursContratMission,
  vigilanceExigee,
  type EtatContratClient,
  type EtatPiece,
  type FaitsPersonneContrat,
  type MontantPrevu,
  type SourceContrat,
  type ValeursContrat,
} from "@/lib/contrats";
import { PREFIXES_REFERENCE, referenceDeFiche } from "@/lib/plan-classement";
import { voitLesConseils } from "@/lib/conseils-direction";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { lireCalendrier } from "@/lib/services/calendrier";
import { societesPorteusesDe } from "@/lib/services/societes";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import { exigerDroitSurFiche, exigerLectureDansPerimetre, perimetreDe } from "@/lib/services/perimetre";
import { compteVisible } from "@/lib/perimetre";
import { refusSurPersonne, MISSIONS_QUI_OCCUPENT } from "@/lib/services/visibilite";
import { peutVoirLeDossierDuCollaborateur } from "@/lib/services/competences";
import {
  PARENTS_DU_DOCUMENT,
  refusEcritureSurDocument,
  voitLeDocument,
} from "@/lib/services/visibilite-documents";
import {
  ecrireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  rangerFichierDeFiche,
  retirerFichierOrphelin,
  verifierFichierDocument,
  type FichierRange,
  type FichierRecu,
  type FichierVerifie,
} from "@/lib/services/documents";
import type { Document } from "@/generated/prisma/client";

const MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const eteinte = () => refusFonctionEteinte("CONTRATS_VIGILANCE");

// -----------------------------------------------------------------------------
//  1. Les données d'un contrat
// -----------------------------------------------------------------------------

const videEnNull = (valeur: unknown) => (valeur === undefined || valeur === null || valeur === "" ? null : valeur);
const dateFacultative = z.preprocess(
  videEnNull,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Une date s'écrit AAAA-MM-JJ.")
    .transform((cle) => new Date(`${cle}T12:00:00`))
    .nullable(),
);
const texteFacultatif = (max: number) => z.preprocess(videEnNull, z.string().trim().max(max).nullable());
const entierFacultatif = (min: number, max: number, message: string) =>
  z.preprocess(videEnNull, z.coerce.number().int(message).min(min, message).max(max, message).nullable());
const choixFacultatif = (valeurs: readonly string[], message: string) =>
  z.preprocess(videEnNull, z.string().refine((valeur) => valeurs.includes(valeur), message).nullable());

const schemaDonneesContrat = z
  .object({
    statutCadre: choixFacultatif(valeursAutorisees(STATUTS_CADRE), "Choisissez cadre ou non cadre."),
    contratTravail: choixFacultatif(valeursAutorisees(CONTRATS_TRAVAIL), "Choisissez CDI ou CDD."),
    cddFinLe: dateFacultative,
    cddMotif: choixFacultatif(valeursAutorisees(MOTIFS_CDD), "Ce motif de CDD n'existe pas."),
    essaiDureeMois: entierFacultatif(1, 8, "Une période d'essai dure de 1 à 8 mois."),
    essaiFinLe: dateFacultative,
    essaiRenouvelleJusquAu: dateFacultative,
    adressePostale: texteFacultatif(300),
    portageRaisonSociale: texteFacultatif(160),
    portageSiren: z.preprocess(
      (valeur) => (typeof valeur === "string" ? valeur.replace(/\s+/g, "") : valeur),
      z.preprocess(videEnNull, z.string().regex(/^\d{9}$/, "Un SIREN compte neuf chiffres.").nullable()),
    ),
    portageAdresse: texteFacultatif(300),
    syntecPosition: z.preprocess(videEnNull, z.string().trim().regex(/^\d(\.\d){0,2}$/, "Une position Syntec s'écrit « 2.2 » ou « 3.1 ».").nullable()),
    syntecCoefficient: entierFacultatif(95, 500, "Un coefficient Syntec est un entier (de 95 à 500)."),
  })
  // UN CDD A UNE FIN ET UN MOTIF (L1242-12) : le refuser sans eux évite un
  // contrat généré qu'on signerait avec deux « [à compléter] ».
  .superRefine((donnees, ctx) => {
    if (donnees.contratTravail === "CDD") {
      if (!donnees.cddFinLe) ctx.addIssue({ code: "custom", path: ["cddFinLe"], message: "Un CDD a une date de fin." });
      if (!donnees.cddMotif) ctx.addIssue({ code: "custom", path: ["cddMotif"], message: "Un CDD a un motif de recours." });
    }
    if (donnees.essaiRenouvelleJusquAu && donnees.essaiFinLe && donnees.essaiRenouvelleJusquAu <= donnees.essaiFinLe) {
      ctx.addIssue({ code: "custom", path: ["essaiRenouvelleJusquAu"], message: "Le renouvellement prolonge la période d'essai : après sa fin." });
    }
  });

/**
 * Renseigne les données d'un contrat sur la fiche candidat. Un champ ABSENT
 * de la demande garde sa valeur ; un champ vidé s'efface. Un CDI efface la
 * fin et le motif d'un CDD : ils ne s'appliquent plus.
 */
export async function renseignerDonneesContrat(candidatId: string, entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const refusFonction = eteinte();
  if (refusFonction) return refusFonction;
  const analyse = schemaDonneesContrat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.candidat.findUnique({ where: { id: candidatId } });
  if (!actuel) return echecIntrouvable("Ce candidat n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refus) return refus;
  if (actuel.anonymiseLe) return echec("Ce candidat a été anonymisé.");
  if (actuel.archiveLe) return echec("Ce candidat est archivé : restaurez-le d'abord.");

  const presents = Object.fromEntries(
    Object.entries(analyse.data).filter(([cle]) => entree !== null && typeof entree === "object" && cle in (entree as object)),
  );
  if (presents.contratTravail === "CDI") Object.assign(presents, { cddFinLe: null, cddMotif: null });

  await db.$transaction(async (transaction) => {
    const avant = await transaction.candidat.findUniqueOrThrow({ where: { id: candidatId } });
    const apres = await transaction.candidat.update({ where: { id: candidatId }, data: presents });
    await journaliserModification(transaction, "CANDIDAT", candidatId, avant, apres, contexte);
  });
  return reussite({ id: candidatId });
}

// -----------------------------------------------------------------------------
//  2. Les fiches qui remplissent un contrat
// -----------------------------------------------------------------------------

const CANDIDAT_POUR_CONTRAT = {
  id: true,
  numero: true,
  prenom: true,
  nom: true,
  email: true,
  titre: true,
  statut: true,
  proprietaireId: true,
  typeContrat: true,
  propositionContrat: true,
  propositionSalaireCentimes: true,
  propositionTjm: true,
  salaireAnnuelCentimes: true,
  statutCadre: true,
  contratTravail: true,
  cddFinLe: true,
  cddMotif: true,
  essaiDureeMois: true,
  essaiFinLe: true,
  essaiRenouvelleJusquAu: true,
  adressePostale: true,
  portageRaisonSociale: true,
  portageSiren: true,
  portageAdresse: true,
  syntecPosition: true,
  syntecCoefficient: true,
  anonymiseLe: true,
  archiveLe: true,
  missions: MISSIONS_QUI_OCCUPENT,
} as const;

type CandidatPourContrat = NonNullable<Awaited<ReturnType<typeof lireCandidatPourContrat>>>;

function lireCandidatPourContrat(id: string) {
  return db.candidat.findUnique({ where: { id }, select: CANDIDAT_POUR_CONTRAT });
}

function faitsDeLaPersonne(candidat: CandidatPourContrat): FaitsPersonneContrat {
  return {
    prenom: candidat.prenom,
    nom: candidat.nom,
    email: candidat.email,
    adressePostale: candidat.adressePostale,
    poste: candidat.titre,
    statutCadre: candidat.statutCadre,
    contratTravail: candidat.contratTravail,
    cddFinLe: candidat.cddFinLe,
    cddMotif: candidat.cddMotif,
    essaiDureeMois: candidat.essaiDureeMois,
    essaiFinLe: candidat.essaiFinLe,
    essaiRenouvelleJusquAu: candidat.essaiRenouvelleJusquAu,
    syntecPosition: candidat.syntecPosition,
    syntecCoefficient: candidat.syntecCoefficient,
    // Le salaire PROPOSÉ fait le contrat ; à défaut, la rémunération saisie.
    salaireAnnuelCentimes: candidat.propositionSalaireCentimes ?? candidat.salaireAnnuelCentimes,
    portageRaisonSociale: candidat.portageRaisonSociale,
    portageSiren: candidat.portageSiren,
    portageAdresse: candidat.portageAdresse,
    libelles: {
      cadre: candidat.statutCadre ? libelle(STATUTS_CADRE, candidat.statutCadre) : null,
      contrat: candidat.contratTravail ? libelle(CONTRATS_TRAVAIL, candidat.contratTravail) : null,
      motif: candidat.cddMotif ? libelle(MOTIFS_CDD, candidat.cddMotif) : null,
    },
  };
}

const MISSION_POUR_CONTRAT = {
  id: true,
  numero: true,
  candidatId: true,
  compteId: true,
  entite: true,
  proprietaireId: true,
  statut: true,
  coutJournalier: true,
  demarragePrevuLe: true,
  demarrageReelLe: true,
  finPrevueLe: true,
  tauxOccupation: true,
  lieu: true,
  archiveLe: true,
  compte: { select: { nom: true } },
  renouvellements: {
    where: ACTIF,
    orderBy: { prendEffetLe: "asc" },
    select: { prendEffetLe: true, finPrevueLe: true, signeLe: true, coutJournalier: true },
  },
} as const;

type MissionPourContrat = NonNullable<Awaited<ReturnType<typeof lireMissionPourContrat>>>;

function lireMissionPourContrat(id: string) {
  return db.mission.findUnique({ where: { id }, select: MISSION_POUR_CONTRAT });
}

/** La société au nom de laquelle on écrit, pour une fiche sans société (un candidat, un collaborateur). */
async function societeDeQuiAgit(contexte: Contexte): Promise<string | null> {
  const porteuses = await societesPorteusesDe(contexte);
  return porteuses.find((societe) => societe.code === contexte.entite)?.code ?? porteuses[0]?.code ?? null;
}

/**
 * QUI SIGNE UN CONTRAT (décision de Louis du 09/12/2026) : un contrat ENGAGE
 * la société — sous-traitance, avenant, promesse, annexe —, il est donc signé
 * par son REPRÉSENTANT LÉGAL, réglé dans Administration › Organigramme
 * (coordonnées légales). Plus jamais « la personne qui clique sur Générer » ;
 * absent, il s'imprime « [à compléter] ».
 */
function signataireDuContrat(representant: string | null | undefined): string | null {
  return representant?.trim() || null;
}

/** Le TJM d'achat qui fait foi : celui du dernier renouvellement signé, sinon de la mission, sinon de la Propal. */
function tjmAchatDe(mission: MissionPourContrat, candidat: { propositionTjm: number | null }): number | null {
  const signes = mission.renouvellements.filter((r) => r.signeLe && r.coutJournalier !== null);
  return signes.at(-1)?.coutJournalier ?? mission.coutJournalier ?? candidat.propositionTjm;
}

// -----------------------------------------------------------------------------
//  3. Lire ce qu'une fiche peut générer, et ce qu'elle a
// -----------------------------------------------------------------------------

export type PropositionDEtape = {
  etape: EtapeModele;
  libelle: string;
  modeles: { id: string; code: string | null; intitule: string }[];
  /** Ce qu'il faudrait renseigner sur la fiche pour trouver ou départager un modèle. */
  aRenseigner: string[];
  /** Ce que l'écran dit quand rien ne convient : jamais une liste vide muette. */
  message: string | null;
  /** Où et comment déposer le modèle manquant : conseil de direction (C8), `null` pour les autres. */
  conseil: string | null;
};

export type DocumentDeContrat = {
  id: string;
  type: string;
  libelleType: string;
  nomFichier: string;
  statut: string | null;
  creeLe: Date;
  genere: boolean;
  /** La version signée redéposée sur ce brouillon, s'il y en a une. */
  signeeId: string | null;
};

export type ContratsDeLaFiche = {
  propositions: PropositionDEtape[];
  documents: DocumentDeContrat[];
  peutEcrire: boolean;
};

type FicheSource = { source: SourceContrat; id: string };

const schemaFiche = z.object({
  source: z.enum(["CANDIDAT", "MISSION", "COLLABORATEUR"]),
  id: z.string().trim().min(1),
});

/** Les documents de contrat d'une fiche, avec le lien brouillon → signé. */
async function documentsDeContrat(fiche: FicheSource, types: readonly string[]): Promise<DocumentDeContrat[]> {
  const ou =
    fiche.source === "CANDIDAT"
      ? { candidatId: fiche.id, missionId: null }
      : fiche.source === "MISSION"
        ? { missionId: fiche.id }
        : { utilisateurId: fiche.id, candidatId: null };
  const lus = await db.document.findMany({
    where: { ...ACTIF, fichierEffaceLe: null, type: { in: [...types] }, ...ou },
    orderBy: [{ creeLe: "desc" }, { id: "asc" }],
    select: {
      id: true,
      type: true,
      nomFichier: true,
      statut: true,
      creeLe: true,
      modeleVersionId: true,
      signees: { where: { ...ACTIF, fichierEffaceLe: null }, select: { id: true }, take: 1 },
    },
  });
  return lus.map((document) => ({
    id: document.id,
    type: document.type,
    libelleType: libelle(TYPES_DOCUMENT, document.type),
    nomFichier: document.nomFichier,
    statut: document.statut,
    creeLe: document.creeLe,
    genere: document.modeleVersionId !== null,
    signeeId: document.signees[0]?.id ?? null,
  }));
}

/** Les modèles en vigueur proposables d'une société, avec leurs conditions. */
async function modelesProposables(entite: string | null) {
  if (!entite) return [];
  const modeles = await db.modeleDocument.findMany({
    where: { entite, retireLe: null, supprimeLe: null, etape: { not: null }, versions: { some: {} } },
    orderBy: [{ code: "asc" }, { creeLe: "asc" }],
    select: {
      id: true,
      code: true,
      intitule: true,
      etape: true,
      conditionStatut: true,
      conditionCadre: true,
      conditionContrat: true,
    },
  });
  return modeles;
}

type Lecture = {
  entite: string | null;
  faits: { statut: string | null; cadre: string | null; contrat: string | null };
  peutEcrire: boolean;
};

/** Relit la fiche source et vérifie qu'on la voit ; rend ce qu'il faut pour proposer. */
async function lireLaFiche(fiche: FicheSource, contexte: Contexte): Promise<ResultatService<Lecture>> {
  const introuvable = () => echecIntrouvable("Cette fiche n'existe plus.");
  if (fiche.source === "CANDIDAT") {
    const [candidat, perimetre] = await Promise.all([lireCandidatPourContrat(fiche.id), perimetreDe(contexte)]);
    if (!candidat || refusSurPersonne(contexte, perimetre, candidat)) return introuvable();
    const ecrire = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
    return reussite({
      entite: await societeDeQuiAgit(contexte),
      faits: { statut: statutContractuel(candidat), cadre: candidat.statutCadre, contrat: candidat.contratTravail },
      peutEcrire: !ecrire && !candidat.anonymiseLe && !candidat.archiveLe,
    });
  }
  if (fiche.source === "MISSION") {
    const mission = await lireMissionPourContrat(fiche.id);
    if (!mission) return introuvable();
    const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
    if (refus) return introuvable();
    const candidat = await db.candidat.findUnique({
      where: { id: mission.candidatId },
      select: { propositionContrat: true, typeContrat: true, statutCadre: true, contratTravail: true },
    });
    const ecrire = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
    return reussite({
      entite: mission.entite,
      faits: {
        statut: candidat ? statutContractuel(candidat) : null,
        cadre: candidat?.statutCadre ?? null,
        contrat: candidat?.contratTravail ?? null,
      },
      peutEcrire: !ecrire && !mission.archiveLe,
    });
  }
  const utilisateur = await db.utilisateur.findUnique({
    where: { id: fiche.id },
    select: { id: true, anonymiseLe: true, societes: { select: { societeCode: true } } },
  });
  if (!utilisateur || !(await peutVoirLeDossierDuCollaborateur(utilisateur.id, contexte))) return introuvable();
  const ecrire = await refusEcritureSurDocument(contexte, { missionId: null, mission: null, candidat: null, utilisateurId: utilisateur.id });
  const societes = utilisateur.societes.map((s) => s.societeCode);
  const porteuses = await societesPorteusesDe(contexte);
  return reussite({
    entite: porteuses.find((s) => societes.includes(s.code))?.code ?? (await societeDeQuiAgit(contexte)),
    faits: { statut: "SALARIE", cadre: null, contrat: null },
    peutEcrire: !ecrire && !utilisateur.anonymiseLe,
  });
}

/**
 * CE QU'UNE FICHE PEUT GÉNÉRER, étape par étape, et les contrats qu'elle a
 * déjà. Lecture seule : elle passe en « voir comme ».
 */
export async function lireContrats(entree: unknown, contexte: Contexte): Promise<ResultatService<ContratsDeLaFiche>> {
  const refusFonction = eteinte();
  if (refusFonction) return refusFonction;
  const analyse = schemaFiche.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const fiche = analyse.data;

  const lue = await lireLaFiche(fiche, contexte);
  if (!lue.succes) return lue;
  const etapes = etapesDeLaSource(fiche.source);
  const [modeles, societe] = await Promise.all([
    modelesProposables(lue.donnees.entite),
    lue.donnees.entite ? db.societe.findUnique({ where: { code: lue.donnees.entite }, select: { nom: true } }) : null,
  ]);
  const conseils = voitLesConseils(contexte);
  const propositions = etapes.map((etape): PropositionDEtape => {
    const libelleEtape = libelle(ETAPES_MODELE, etape);
    // Quel document pour qui : une étape que le CRM ne génère pas pour cette
    // fiche le DIT, sans proposer de modèle (CDI dans Payfit, sous-traitance
    // réservée au freelance et au porté).
    const horsCrm = etapeHorsCrm(etape, lue.donnees.faits);
    if (horsCrm) return { etape, libelle: libelleEtape, modeles: [], aRenseigner: [], message: horsCrm, conseil: null };
    const proposition = proposerModeles(modeles, etape, lue.donnees.faits);
    let message: string | null = null;
    let conseil: string | null = null;
    if (proposition.retenus.length === 0) {
      const manquant = decrireModeleManquant(etape, lue.donnees.faits);
      message = `${manquant.constat} pour ${societe?.nom ?? "cette société"}.`;
      if (proposition.aRenseigner.length > 0) message += ` Renseignez d'abord ${proposition.aRenseigner.join(", ")} sur la fiche.`;
      // Où et comment déposer : un conseil de direction (C8, règle 49) — le
      // dépôt d'un modèle est réservé au COSMIC FOUNDER, le dire à un BM ne
      // l'aiderait pas.
      if (conseils) {
        conseil = `Déposez-le dans la Bibliothèque avec l'étape ${libelleEtape}${
          manquant.conditions.length > 0 ? ` et les conditions ${manquant.conditions.join(" / ")}` : ""
        }.`;
      }
    } else if (proposition.retenus.length > 1) {
      message = "Plusieurs modèles conviennent : choisissez lequel.";
    }
    return {
      etape,
      libelle: libelleEtape,
      modeles: proposition.retenus.map((m) => ({ id: m.id, code: m.code, intitule: m.intitule ?? m.code ?? "Modèle" })),
      aRenseigner: proposition.aRenseigner,
      message,
      conseil,
    };
  });
  const types = [...new Set(etapes.map((etape) => GENERATION_PAR_ETAPE[etape].typeDocument))];
  return reussite({
    propositions,
    documents: await documentsDeContrat(fiche, types),
    peutEcrire: lue.donnees.peutEcrire,
  });
}

// -----------------------------------------------------------------------------
//  4. Générer, puis redéposer signé
// -----------------------------------------------------------------------------

const schemaGeneration = schemaFiche.extend({
  etape: z.enum(valeursAutorisees(ETAPES_MODELE) as [EtapeModele, ...EtapeModele[]]),
  modeleId: z.preprocess(videEnNull, z.string().trim().min(1).nullable()).optional(),
});

export type ContratGenere = { document: Document; aCompleter: string[] };

/**
 * GÉNÈRE le document d'une étape depuis sa fiche : le modèle choisi parmi
 * ceux qui conviennent (un seul : il est pris ; plusieurs : il faut choisir),
 * rempli, rangé, né BROUILLON. Tout ou rien : un fichier rangé dont
 * l'écriture échoue est retiré. Une donnée absente s'imprime « [à compléter] »
 * et le résultat la NOMME (règle 47).
 */
export async function genererContrat(entree: unknown, contexte: Contexte, maintenant: Date = new Date()): Promise<ResultatService<ContratGenere>> {
  const refusFonction = eteinte();
  if (refusFonction) return refusFonction;
  const analyse = schemaGeneration.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { etape, modeleId, ...fiche } = analyse.data;
  if (!GENERATION_PAR_ETAPE[etape].sources.includes(fiche.source)) {
    return echec(`L'étape « ${libelle(ETAPES_MODELE, etape)} » ne se génère pas depuis cette fiche.`);
  }
  const refusDocument = exigerDroit(contexte, "creer", "DOCUMENT");
  if (refusDocument) return refusDocument;

  const lue = await lireLaFiche(fiche, contexte);
  if (!lue.succes) return lue;
  if (!lue.donnees.peutEcrire) {
    const refus = await refusDEcritureDeLaFiche(fiche, contexte);
    return refus ?? echecEtat("Cette fiche est archivée ou anonymisée : on n'y génère plus de document.");
  }

  const horsCrm = etapeHorsCrm(etape, lue.donnees.faits);
  if (horsCrm) return echecEtat(horsCrm);
  // 09/12/2026 : le contrat de sous-traitance ne se génère qu'avec ses pièces
  // à jour — immatriculation de moins de trois mois, vigilance URSSAF,
  // régularité fiscale, RC pro —, quel que soit le montant.
  if (etape === "D_PLUS") {
    const manques = await piecesManquantesAvantSousTraitance(fiche.id, maintenant);
    if (manques.length > 0) {
      return echecEtat(`Avant le contrat de sous-traitance, déposez sur la mission ${manques.join(", ")}.`);
    }
  }

  const proposition = proposerModeles(await modelesProposables(lue.donnees.entite), etape, lue.donnees.faits);
  const choisi = modeleId ? proposition.retenus.find((m) => m.id === modeleId) : proposition.retenus.length === 1 ? proposition.retenus[0] : null;
  if (!choisi) {
    if (proposition.retenus.length > 1) return echec("Plusieurs modèles conviennent : choisissez lequel.");
    return echecEtat(
      `Aucun modèle « ${libelle(ETAPES_MODELE, etape)} » ne convient : à déposer dans la bibliothèque.${
        proposition.aRenseigner.length > 0 ? ` Renseignez d'abord ${proposition.aRenseigner.join(", ")}.` : ""
      }`,
    );
  }
  const version = await db.modeleDocumentVersion.findFirst({
    where: { modeleId: choisi.id },
    orderBy: { numero: "desc" },
    select: { id: true, numero: true, contenu: true },
  });
  if (!version) return echecEtat("Ce modèle n'a aucune version déposée.");

  const preparees = await valeursDeLaFiche(fiche, etape, lue.donnees.entite, contexte, maintenant);
  if (!preparees) return echecIntrouvable("Cette fiche n'existe plus.");

  const gabarit = new Uint8Array(version.contenu);
  let contenu: Uint8Array;
  let champs: string[];
  try {
    champs = lireChamps(gabarit);
    contenu = remplirModele(gabarit, preparees.valeurs);
  } catch (erreur) {
    if (erreur instanceof ModeleIllisible) return echec(erreur.message);
    throw erreur;
  }
  const typeDocument = GENERATION_PAR_ETAPE[etape].typeDocument;
  const nomFichier = `${(choisi.code ?? libelle(TYPES_DOCUMENT, typeDocument)).replace(/[^\p{L}\p{N} ._-]+/gu, "")} ${preparees.reference}.docx`;
  const verifie = verifierFichierDocument({ nom: nomFichier, tailleOctets: contenu.byteLength, contenu });
  if (!verifie.succes) return verifie;

  const resultat = await rangerEtEcrire(
    preparees.rattachement,
    { ...verifie.donnees, mime: MIME_DOCX },
    typeDocument,
    { modeleVersionId: version.id },
    contexte,
    maintenant,
  );
  return reussite({ document: resultat, aCompleter: champsAcompleter(preparees.valeurs, champs, etape) });
}

/** Le refus d'écrire, dit par le service de la fiche (droit ou périmètre). */
async function refusDEcritureDeLaFiche(fiche: FicheSource, contexte: Contexte) {
  if (fiche.source === "CANDIDAT") {
    const candidat = await db.candidat.findUnique({ where: { id: fiche.id }, select: { proprietaireId: true } });
    return candidat ? exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat) : null;
  }
  if (fiche.source === "MISSION") {
    const mission = await db.mission.findUnique({ where: { id: fiche.id }, select: { id: true, proprietaireId: true, entite: true, compteId: true } });
    return mission ? exigerDroitSurFiche(contexte, "modifier", "MISSION", mission) : null;
  }
  return refusEcritureSurDocument(contexte, { missionId: null, mission: null, candidat: null, utilisateurId: fiche.id });
}

type Rattachement = {
  candidat: { id: string; prenom: string; nom: string; numero: number } | null;
  missionId: string | null;
  utilisateurId: string | null;
};

/** Les valeurs du modèle et le rattachement du document, selon la fiche source. */
async function valeursDeLaFiche(
  fiche: FicheSource,
  etape: EtapeModele,
  entite: string | null,
  contexte: Contexte,
  maintenant: Date,
): Promise<{ valeurs: ValeursContrat; reference: string; rattachement: Rattachement } | null> {
  // Les coordonnées LÉGALES de la société (Administration › Organigramme) :
  // celles qui manquent s'impriment « [à compléter] ».
  const societe = entite
    ? await db.societe.findUnique({
        where: { code: entite },
        select: { raisonSociale: true, formeJuridique: true, adresseSiege: true, siren: true, representantNom: true, representantQualite: true },
      })
    : null;
  const commun = {
    aujourdhui: maintenant,
    societe: societe
      ? {
          raisonSociale: societe.raisonSociale,
          forme: societe.formeJuridique,
          adresse: societe.adresseSiege,
          siren: societe.siren,
          representant: societe.representantNom,
          representantQualite: societe.representantQualite,
        }
      : null,
    signataire: signataireDuContrat(societe?.representantNom),
  };

  if (fiche.source === "CANDIDAT") {
    const candidat = await lireCandidatPourContrat(fiche.id);
    if (!candidat) return null;
    return {
      valeurs: valeursContratCandidat(faitsDeLaPersonne(candidat), commun),
      reference: referenceDeFiche(PREFIXES_REFERENCE.candidat, candidat.numero),
      rattachement: { candidat, missionId: null, utilisateurId: null },
    };
  }
  if (fiche.source === "MISSION") {
    const mission = await lireMissionPourContrat(fiche.id);
    if (!mission) return null;
    const candidat = await lireCandidatPourContrat(mission.candidatId);
    if (!candidat) return null;
    const reference = referenceDeFiche(PREFIXES_REFERENCE.mission, mission.numero);
    const dernier = etape === "RENOUVELLEMENT" ? mission.renouvellements.at(-1) : undefined;
    return {
      valeurs: valeursContratMission(
        {
          numero: mission.numero,
          client: mission.compte.nom,
          tjmAchat: tjmAchatDe(mission, candidat),
          debut: mission.demarrageReelLe ?? mission.demarragePrevuLe,
          fin: finQuiFaitFoi(mission),
          lieu: mission.lieu,
          renouvellement: dernier ? { debut: dernier.prendEffetLe, fin: dernier.finPrevueLe } : null,
          prevu: (await calculerVigilance(mission, cleJour(maintenant))).montant,
          portage: statutContractuel(candidat) === "PORTAGE",
        },
        faitsDeLaPersonne(candidat),
        commun,
        reference,
      ),
      reference,
      rattachement: { candidat, missionId: mission.id, utilisateurId: null },
    };
  }
  const utilisateur = await db.utilisateur.findUnique({
    where: { id: fiche.id },
    select: {
      id: true,
      numero: true,
      prenom: true,
      nom: true,
      email: true,
      postes: { where: { du: { lte: cleJour(maintenant) } }, orderBy: { du: "desc" }, take: 1, select: { poste: { select: { id: true, libelle: true } } } },
    },
  });
  if (!utilisateur) return null;
  const poste = utilisateur.postes[0]?.poste ?? null;
  const bareme = poste
    ? await db.bareme.findFirst({
        where: { posteId: poste.id, dateEffet: { lte: cleJour(maintenant) } },
        orderBy: { dateEffet: "desc" },
        select: { dateEffet: true },
      })
    : null;
  return {
    valeurs: valeursContratCollaborateur(
      { prenom: utilisateur.prenom, nom: utilisateur.nom, email: utilisateur.email, poste: poste?.libelle ?? null, baremeDateEffet: bareme?.dateEffet ?? null },
      commun,
    ),
    reference: referenceDeFiche(PREFIXES_REFERENCE.collaborateur, utilisateur.numero),
    rattachement: { candidat: null, missionId: null, utilisateurId: utilisateur.id },
  };
}

/** Range le fichier, puis écrit le document dans une transaction ; tout ou rien. */
async function rangerEtEcrire(
  rattachement: Rattachement & { compteId?: string | null; besoinId?: string | null },
  fichier: FichierVerifie,
  type: string,
  extra: { modeleVersionId?: string | null; brouillonId?: string | null; datePiece?: Date | null; echeanceLe?: Date | null },
  contexte: Contexte,
  maintenant: Date,
): Promise<Document> {
  const documentId = nouvelIdentifiantDocument();
  let range: FichierRange;
  if (rattachement.candidat) {
    range = await rangerFichierCandidat(
      rattachement.candidat,
      documentId,
      fichier,
      { type, missionId: rattachement.missionId, besoinId: rattachement.besoinId ?? null },
      contexte,
      maintenant,
    );
  } else if (rattachement.compteId) {
    range = await rangerFichierDeFiche({ type, compteId: rattachement.compteId }, documentId, fichier, contexte, maintenant);
  } else {
    range = await rangerFichierDeFiche({ type, utilisateurId: rattachement.utilisateurId! }, documentId, fichier, contexte, maintenant);
  }
  try {
    return await db.$transaction((transaction) =>
      ecrireDocument(
        transaction,
        {
          documentId,
          candidatId: rattachement.candidat?.id ?? null,
          missionId: rattachement.missionId,
          besoinId: rattachement.besoinId ?? null,
          compteId: rattachement.compteId ?? null,
          utilisateurId: rattachement.utilisateurId,
          type,
          fichier,
          range,
          ...extra,
        },
        contexte,
        maintenant,
      ),
    );
  } catch (erreur) {
    await retirerFichierOrphelin(range.cle);
    throw erreur;
  }
}

/**
 * LA PIÈCE SIGNÉE, REDÉPOSÉE SUR SON BROUILLON (plan, étape 2) : même type,
 * mêmes fiches, le lien vers le brouillon — et elle naît « signée ». C'est
 * elle, et elle seule, qui compte comme le CONTRAT exigé au RH+ et au D+ : un
 * document généré ne compte jamais (règle 47).
 */
export async function deposerVersionSignee(
  brouillonId: string,
  fichier: FichierRecu,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Document>> {
  const refusFonction = eteinte();
  if (refusFonction) return refusFonction;
  const refusDocument = exigerDroit(contexte, "creer", "DOCUMENT");
  if (refusDocument) return refusDocument;

  const [brouillon, perimetre] = await Promise.all([
    db.document.findUnique({
      where: { id: brouillonId },
      include: {
        ...PARENTS_DU_DOCUMENT,
        candidat: { select: { ...PARENTS_DU_DOCUMENT.candidat.select, id: true, prenom: true, nom: true, numero: true, anonymiseLe: true, archiveLe: true } },
        signees: { where: { ...ACTIF, fichierEffaceLe: null }, select: { id: true }, take: 1 },
      },
    }),
    perimetreDe(contexte),
  ]);
  if (!brouillon || brouillon.archiveLe || !(await voitLeDocument(contexte, perimetre, brouillon))) {
    return echecIntrouvable("Ce document n'existe plus.");
  }
  if (!brouillon.modeleVersionId) return echec("La version signée se dépose sur un document GÉNÉRÉ par le CRM.");
  if (brouillon.signees.length > 0) return echecEtat("La version signée de ce document est déjà déposée.");
  if (brouillon.candidat?.anonymiseLe) return echec("Ce candidat a été anonymisé.");
  const refus = await refusEcritureSurDocument(contexte, brouillon);
  if (refus) return refus;
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;

  const document = await rangerEtEcrire(
    {
      candidat: brouillon.candidat,
      missionId: brouillon.missionId,
      besoinId: brouillon.besoinId,
      compteId: brouillon.compteId,
      utilisateurId: brouillon.utilisateurId,
    },
    verifie.donnees,
    brouillon.type,
    { brouillonId: brouillon.id },
    contexte,
    maintenant,
  );
  return reussite(document);
}

// -----------------------------------------------------------------------------
//  5. La vigilance d'un sous-traitant
// -----------------------------------------------------------------------------

export type Vigilance = {
  exigee: boolean;
  /** Freelance ou porté : sinon la vigilance ne se pose pas. */
  sousTraitance: boolean;
  portage: boolean;
  montant: MontantPrevu;
  pieces: EtatPiece[];
  documents: { id: string; type: string; libelleType: string; nomFichier: string; datePiece: Date | null; creeLe: Date }[];
  peutDeposer: boolean;
};

const TYPES_VIGILANCE = ["ATTESTATION_VIGILANCE", "IMMATRICULATION", "LISTE_SALARIES_ETRANGERS", "ATTESTATION_FISCALE", "ATTESTATION_RC_PRO"] as const;

/** Le calcul, sans droit : lu par la fiche, Ma journée et le D+. */
async function calculerVigilance(mission: MissionPourContrat, aujourdhui: string) {
  const [candidat, calendrier, pieces] = await Promise.all([
    db.candidat.findUnique({ where: { id: mission.candidatId }, select: { typeContrat: true, propositionContrat: true, propositionTjm: true } }),
    lireCalendrier(),
    db.document.findMany({
      where: { ...ACTIF, fichierEffaceLe: null, missionId: mission.id, type: { in: [...TYPES_VIGILANCE] } },
      orderBy: [{ datePiece: "desc" }, { creeLe: "desc" }],
      select: { id: true, type: true, nomFichier: true, datePiece: true, creeLe: true },
    }),
  ]);
  const statut = candidat ? statutContractuel(candidat) : null;
  const debut = mission.demarrageReelLe ?? mission.demarragePrevuLe;
  const fin = finQuiFaitFoi(mission);
  const jours = fin ? calendrier.joursOuvres(cleJour(debut), cleJour(fin)) : null;
  const montant = montantPrevu(candidat ? tjmAchatDe(mission, candidat) : null, jours, mission.tauxOccupation);
  const portage = statut === "PORTAGE";
  return {
    statut,
    portage,
    montant,
    exigee: vigilanceExigee(statut, montant),
    sousTraitance: remunerationDe(statut) === "TJM",
    etats: etatVigilance(pieces, { portage, aujourdhui }),
    pieces,
  };
}

/** La vigilance d'une mission, pour sa fiche. Lecture seule. */
export async function lireVigilance(missionId: string, contexte: Contexte, maintenant: Date = new Date()): Promise<ResultatService<Vigilance>> {
  const refusFonction = eteinte();
  if (refusFonction) return refusFonction;
  const mission = await lireMissionPourContrat(missionId);
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  const refus = await exigerLectureDansPerimetre(contexte, "MISSION", mission);
  if (refus) return echecIntrouvable("Cette mission n'existe plus.");
  const calcul = await calculerVigilance(mission, cleJour(maintenant));
  const ecrire = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  return reussite({
    exigee: calcul.exigee,
    sousTraitance: calcul.sousTraitance,
    portage: calcul.portage,
    montant: calcul.montant,
    pieces: calcul.etats,
    documents: calcul.pieces.map((piece) => ({ ...piece, libelleType: libelle(TYPES_DOCUMENT, piece.type) })),
    peutDeposer: !ecrire && !mission.archiveLe,
  });
}

/**
 * Ce qui manque au D+ côté vigilance, en phrases (plan, étape 2). Vide pour un
 * salarié, sous le seuil, ou interrupteur éteint. Sans contexte : le D+ a déjà
 * vérifié le droit sur la mission ; hors du catalogue d'API (règle 22).
 */
export async function manquesVigilanceDeLaMission(missionId: string, maintenant: Date = new Date()): Promise<string[]> {
  if (eteinte()) return [];
  const mission = await lireMissionPourContrat(missionId);
  if (!mission) return [];
  const aujourdhui = cleJour(maintenant);
  const calcul = await calculerVigilance(mission, aujourdhui);
  return calcul.exigee ? manquesVigilanceAuDPlus(calcul.etats, aujourdhui, calcul.portage) : [];
}

/** Les pièces exigées avant le contrat de sous-traitance, en phrases ; vide si tout est à jour. */
async function piecesManquantesAvantSousTraitance(missionId: string, maintenant: Date): Promise<string[]> {
  const mission = await lireMissionPourContrat(missionId);
  if (!mission) return [];
  const aujourdhui = cleJour(maintenant);
  const calcul = await calculerVigilance(mission, aujourdhui);
  return manquesVigilanceAuDPlus(calcul.etats, aujourdhui, calcul.portage);
}

const schemaPieceVigilance = z.object({
  type: z.enum(TYPES_VIGILANCE),
  datePiece: z
    .string({ error: "La date de la pièce est obligatoire : son échéance en dépend." })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "La date de la pièce s'écrit AAAA-MM-JJ.")
    .transform((cle) => new Date(`${cle}T12:00:00`)),
});

/**
 * Dépose une pièce de vigilance sur la mission, AVEC LA DATE QU'ELLE PORTE :
 * c'est d'elle que part l'échéance de six mois. Une date future est refusée —
 * une attestation n'est pas datée d'avance. Le CRM ne vérifie pas
 * l'authenticité (elle se contrôle sur le site de l'URSSAF) : il rappelle.
 */
export async function deposerPieceVigilance(
  missionId: string,
  entree: unknown,
  fichier: FichierRecu,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Document>> {
  const refusFonction = eteinte();
  if (refusFonction) return refusFonction;
  const analyse = schemaPieceVigilance.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  if (cleJour(analyse.data.datePiece) > cleJour(maintenant)) {
    return echec("La date de la pièce ne peut pas être dans le futur.", { datePiece: ["Date future."] });
  }
  const refusDocument = exigerDroit(contexte, "creer", "DOCUMENT");
  if (refusDocument) return refusDocument;

  const mission = await lireMissionPourContrat(missionId);
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refus) return refus;
  if (mission.archiveLe) return echec("Cette mission est archivée : restaurez-la d'abord.");
  const candidat = await db.candidat.findUnique({ where: { id: mission.candidatId }, select: { id: true, prenom: true, nom: true, numero: true } });
  if (!candidat) return echecIntrouvable("Le consultant de cette mission n'existe plus.");
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;

  const document = await rangerEtEcrire(
    { candidat, missionId: mission.id, utilisateurId: null },
    verifie.donnees,
    analyse.data.type,
    { datePiece: analyse.data.datePiece },
    contexte,
    maintenant,
  );
  return reussite(document);
}

// -----------------------------------------------------------------------------
//  6. Le contrat client
// -----------------------------------------------------------------------------

export type ContratClient = {
  id: string;
  nomFichier: string;
  creeLe: Date;
  etat: EtatContratClient;
};

export type ContratsClient = { contrats: ContratClient[]; peutDeposer: boolean };

async function lireCompte(compteId: string) {
  return db.compte.findUnique({ where: { id: compteId }, select: { id: true, entite: true, proprietaireId: true, archiveLe: true } });
}

/** Les contrats d'un compte, lus comme le compte (règle 32). */
export async function lireContratsClient(compteId: string, contexte: Contexte, maintenant: Date = new Date()): Promise<ResultatService<ContratsClient>> {
  const refusFonction = eteinte();
  if (refusFonction) return refusFonction;
  const [compte, perimetre] = await Promise.all([lireCompte(compteId), perimetreDe(contexte)]);
  if (!compte || !compteVisible(perimetre, compte)) return echecIntrouvable("Ce compte n'existe plus.");
  const aujourdhui = cleJour(maintenant);
  const contrats = await db.document.findMany({
    where: { ...ACTIF, fichierEffaceLe: null, compteId, type: "CONTRAT_CLIENT" },
    orderBy: [{ echeanceLe: "desc" }, { creeLe: "desc" }],
    select: { id: true, nomFichier: true, creeLe: true, echeanceLe: true },
  });
  const ecrire = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", compte);
  return reussite({
    contrats: contrats.map((c) => ({ id: c.id, nomFichier: c.nomFichier, creeLe: c.creeLe, etat: etatContratClient(c.echeanceLe, aujourdhui) })),
    peutDeposer: !ecrire && !compte.archiveLe,
  });
}

const schemaContratClient = z.object({
  echeanceLe: z.preprocess(
    videEnNull,
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "L'échéance s'écrit AAAA-MM-JJ.")
      .transform((cle) => new Date(`${cle}T12:00:00`))
      .nullable(),
  ),
});

/**
 * Dépose un contrat client (contrat-cadre, référencement) sur le COMPTE, avec
 * son échéance. Sans échéance, aucun rappel : l'écran le dit.
 */
export async function deposerContratClient(
  compteId: string,
  entree: unknown,
  fichier: FichierRecu,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Document>> {
  const refusFonction = eteinte();
  if (refusFonction) return refusFonction;
  const analyse = schemaContratClient.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const refusDocument = exigerDroit(contexte, "creer", "DOCUMENT");
  if (refusDocument) return refusDocument;
  const compte = await lireCompte(compteId);
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", compte);
  if (refus) return refus;
  if (compte.archiveLe) return echec("Ce compte est archivé : restaurez-le d'abord.");
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;

  const document = await rangerEtEcrire(
    { candidat: null, missionId: null, utilisateurId: null, compteId: compte.id },
    verifie.donnees,
    "CONTRAT_CLIENT",
    { echeanceLe: analyse.data.echeanceLe },
    contexte,
    maintenant,
  );
  return reussite(document);
}

// -----------------------------------------------------------------------------
//  7. Ma journée : les actions requises (règle 20, rien n'est écrit d'avance)
// -----------------------------------------------------------------------------

export type ActionDocumentRequise =
  | { quoi: "VIGILANCE"; missionId: string; reference: string; client: string; pieces: string[]; echue: boolean }
  | { quoi: "CONTRAT_CLIENT"; compteId: string; compte: string; echeanceLe: string; echu: boolean };

/**
 * LES ACTIONS REQUISES de qui est connecté : la vigilance des missions qu'il
 * PORTE (en cours ou à démarrer, sous-traitées, au-dessus du seuil), et les
 * contrats clients des comptes qu'il PORTE, deux mois avant l'échéance.
 * Calculées à l'affichage ; aucune tâche posée.
 */
export async function lireActionsDocumentsRequises(contexte: Contexte, maintenant: Date = new Date()): Promise<ActionDocumentRequise[]> {
  if (eteinte() || !contexte.utilisateurId) return [];
  const moi = contexte.utilisateurId;
  return actionsDocuments({ proprietaireId: moi }, { proprietaireId: moi }, maintenant);
}

/**
 * LES MÊMES ACTIONS, POUR UN PÉRIMÈTRE (lot D, onglet « Alertes ») : les
 * missions et les comptes de toute la pyramide de qui regarde — un Founder
 * voit tout. Même calcul, écrit une fois (`actionsDocuments`).
 */
export async function lireActionsDocumentsDuPerimetre(perimetre: Perimetre, maintenant: Date = new Date()): Promise<ActionDocumentRequise[]> {
  if (eteinte()) return [];
  return actionsDocuments(filtreMissions(perimetre), filtrePyramide(perimetre), maintenant);
}

async function actionsDocuments(
  missionsVues: Prisma.MissionWhereInput,
  comptesVus: Prisma.CompteWhereInput,
  maintenant: Date,
): Promise<ActionDocumentRequise[]> {
  const aujourdhui = cleJour(maintenant);

  const [missions, contrats] = await Promise.all([
    db.mission.findMany({
      where: { ...ACTIF, ...missionsVues, statut: { in: ["EN_COURS", "A_DEMARRER"] }, candidat: { is: { OR: [{ typeContrat: { in: ["FREELANCE", "PORTAGE", "EXTERNE"] } }, { propositionContrat: { in: ["FREELANCE", "PORTAGE", "EXTERNE"] } }] } } },
      select: MISSION_POUR_CONTRAT,
    }),
    db.document.findMany({
      where: { ...ACTIF, fichierEffaceLe: null, type: "CONTRAT_CLIENT", echeanceLe: { not: null }, compte: { is: { ...ACTIF, ...comptesVus } } },
      orderBy: { echeanceLe: "desc" },
      select: { echeanceLe: true, compte: { select: { id: true, nom: true } } },
    }),
  ]);

  const actions: ActionDocumentRequise[] = [];
  for (const mission of missions) {
    const calcul = await calculerVigilance(mission, aujourdhui);
    if (!calcul.exigee) continue;
    const enDefaut = calcul.etats.filter((piece) => piece.obligatoire && piece.etat !== "VALIDE");
    if (enDefaut.length === 0) continue;
    actions.push({
      quoi: "VIGILANCE",
      missionId: mission.id,
      reference: referenceDeFiche(PREFIXES_REFERENCE.mission, mission.numero),
      client: mission.compte.nom,
      pieces: enDefaut.map((piece) => `${libelle(TYPES_DOCUMENT, piece.type).toLowerCase()} (${piece.etat === "MANQUANTE" ? "manquante" : piece.etat === "ECHUE" ? "échue" : "à renouveler"})`),
      echue: enDefaut.some((piece) => piece.etat === "MANQUANTE" || piece.etat === "ECHUE"),
    });
  }
  // Un compte peut avoir plusieurs contrats : seul celui qui court le plus loin compte.
  const vus = new Set<string>();
  for (const contrat of contrats) {
    if (!contrat.compte || vus.has(contrat.compte.id)) continue;
    vus.add(contrat.compte.id);
    const etat = etatContratClient(contrat.echeanceLe, aujourdhui);
    if (etat.etat !== "A_RENOUVELER" && etat.etat !== "ECHU") continue;
    actions.push({ quoi: "CONTRAT_CLIENT", compteId: contrat.compte.id, compte: contrat.compte.nom, echeanceLe: etat.echeanceLe!, echu: etat.etat === "ECHU" });
  }
  return actions;
}

