/**
 * =============================================================================
 *  Service — documents de mission (lot « Documents de mission »)
 * =============================================================================
 *  Décisions de Louis du 02/12/2026 :
 *
 *    · UN MODÈLE PAR TYPE ET PAR SOCIÉTÉ, déposé par qui porte
 *      `GERER_MODELES_DOCUMENTS` (les Founders). Chaque dépôt est une VERSION,
 *      jamais modifiée, journalisée ; la plus récente fait foi. Le dépôt
 *      refuse un champ inconnu et SIGNALE les formulations à risque, sans les
 *      corriger : les modèles sont à faire valider par un avocat.
 *    · LA PTC SE GÉNÈRE DEPUIS LE BESOIN, DÈS LE SHOOTÉ, pour un candidat
 *      positionné (cité par son trigramme). L'ordre de mission et le suivi se
 *      génèrent depuis la mission. Le droit est celui de MODIFIER la fiche
 *      d'origine (règle 15).
 *    · LE DOCUMENT GÉNÉRÉ EST UNE PIÈCE ORDINAIRE : rangé dans le dossier du
 *      candidat (SharePoint en production), rattaché au besoin ou à la
 *      mission, avec la version du modèle qui l'a produit. Il n'est pas signé :
 *      il ne compte JAMAIS comme la pièce exigée au D+ (`ACTIF_DEPOSE`).
 *    · RIEN N'EST INVENTÉ : ce que le CRM ne sait pas s'imprime « [à
 *      compléter] », et l'aperçu le nomme avant la génération.
 * =============================================================================
 */

import { dossierCompetencesOuvert } from "@/lib/services/activation-claude";
import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { fonctionActive, refusFonctionEteinte } from "@/lib/interrupteurs";
import { analyserModeleDossier } from "@/lib/documents/dossier-docx";
import { AVEC_QUI_POINT_SUIVI, SIGNAUX_POINT_SUIVI, libelle, remunerationDe } from "@/lib/referentiels";
import { lireChamps, ModeleIllisible, remplirModele, texteDuDocx } from "@/lib/documents/docx";
import {
  analyserModele,
  BLOCS_SUIVI,
  champsACompleter,
  champsInconnus,
  interrupteurDuModele,
  MENTION_AVOCAT,
  reference,
  TYPES_MODELE_DOCUMENT,
  typeModele,
  valeursOrdreDeMission,
  valeursPtc,
  valeursEntretien,
  valeursSuiviDeMission,
  CHAMPS_MODELE,
  type FaitsMission,
  type Personne,
  type TypeModeleDocument,
  type ValeursDocument,
} from "@/lib/documents-mission";
import {
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerDroit, exigerPermission } from "@/lib/services/droits";
import { voitLesConseils } from "@/lib/conseils-direction";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { PARENTS_DU_DOCUMENT, voitLeDocument } from "@/lib/services/visibilite-documents";
import { journaliserModification } from "@/lib/services/journal";
import {
  ecrireDocument,
  nouvelIdentifiantDocument,
  rangerFichierCandidat,
  retirerFichierOrphelin,
  verifierFichierDocument,
  type FichierRecu,
} from "@/lib/services/documents";
import type { Document } from "@/generated/prisma/client";
import { champsEnMarchandage } from "@/lib/marchandage";
import { representantLegal, SANS_SIGNATAIRE, signataireDuBmEnCharge, signataireDuDocument, signataireDuManagerDuConsultant } from "@/lib/services/signataires";
import { lireRedactionDuBesoin } from "@/lib/services/redaction-documents";
import { refusEcritureRhDuConsultant } from "@/lib/services/competences";

/**
 * Une pièce DÉPOSÉE : un document généré par le CRM n'est jamais signé, et ne
 * doit pas faire passer un D+ qui exige l'ordre de mission signé.
 */
export const ACTIF_DEPOSE = { ...ACTIF, modeleVersionId: null } as const;

const TYPES = TYPES_MODELE_DOCUMENT.map((type) => type.valeur) as [TypeModeleDocument, ...TypeModeleDocument[]];

const MIME_DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// -----------------------------------------------------------------------------
//  Les modèles
// -----------------------------------------------------------------------------

export type VersionModele = {
  id: string;
  numero: number;
  nomFichier: string;
  tailleOctets: number;
  commentaire: string | null;
  /**
   * Les points à faire relire (formulations à risque, sections ou rubriques
   * absentes) : des CONSEILS DE DIRECTION (lot 11c, C2 à C4). `null` pour qui
   * ne les lit pas — ce n'est pas « aucun point ».
   */
  alertes: string[] | null;
  deposeLe: Date;
  deposePar: string | null;
};

export type ModelesDocuments = {
  modeles: ModeleDeSociete[];
  /** « À faire valider par un avocat » (C1) : `null` pour qui ne lit pas les conseils. */
  mentionAvocat: string | null;
};

/**
 * Les personnes actives qui peuvent déposer un modèle (`GERER_MODELES_DOCUMENTS`),
 * désignées par leur PERMISSION, jamais par le nom d'une habilitation (règle 15).
 */
async function quiDeposeLesModeles(): Promise<string[]> {
  const personnes = await db.utilisateur.findMany({
    where: {
      actif: true,
      habilitation: { archiveLe: null, permissions: { some: { permission: "GERER_MODELES_DOCUMENTS" } } },
    },
    orderBy: { creeLe: "asc" },
    take: 3,
    select: { prenom: true, nom: true },
  });
  return personnes.map((personne) => `${personne.prenom} ${personne.nom}`.trim());
}

/** « Demandez à X » : la phrase d'un modèle manquant, pour qui ne peut pas le déposer. */
function aQuiDemander(qui: string[]): string {
  return qui.length > 0 ? `demandez à ${qui.join(" ou ")} de le déposer` : "demandez à la direction de le déposer";
}

export type ModeleDeSociete = {
  type: TypeModeleDocument;
  libelleType: string;
  societe: { code: string; nom: string };
  versions: VersionModele[];
};

function versVersion(
  version: {
  id: string;
  numero: number;
  nomFichier: string;
  tailleOctets: number;
  commentaire: string | null;
  alertes: string | null;
  creeLe: Date;
  deposePar: { prenom: string; nom: string } | null;
  },
  voitConseils: boolean,
): VersionModele {
  return {
    id: version.id,
    numero: version.numero,
    nomFichier: version.nomFichier,
    tailleOctets: version.tailleOctets,
    commentaire: version.commentaire,
    alertes: voitConseils ? (version.alertes ? version.alertes.split("\n") : []) : null,
    deposeLe: version.creeLe,
    deposePar: version.deposePar ? `${version.deposePar.prenom} ${version.deposePar.nom}` : null,
  };
}

/** Tous les modèles, société par société, versions les plus récentes d'abord. */
/**
 * Les modèles servent deux lots : l'écran s'ouvre dès que l'un est allumé, et
 * ne montre que les types dont la fonction l'est.
 */
async function typesOuverts() {
  // Le dossier de compétences s'ouvre par la case « Dossier de compétences »
  // d'Administration › IA (décision de Louis du 08/12/2026) : son modèle doit
  // pouvoir se déposer dès qu'elle est cochée, sinon le bouton paraîtrait
  // sans rien pouvoir générer.
  const dossierOuvert = await dossierCompetencesOuvert();
  return TYPES_MODELE_DOCUMENT.filter((type) =>
    type.valeur === "DOSSIER_COMPETENCES" ? dossierOuvert : fonctionActive(interrupteurDuModele(type.valeur)),
  );
}

export async function listerModelesDocuments(contexte: Contexte): Promise<ResultatService<ModelesDocuments>> {
  if ((await typesOuverts()).length === 0) return refusFonctionEteinte("DOCUMENTS_MISSION")!;
  if (!aLaPermission(contexte, "GERER_MODELES_DOCUMENTS")) return echecDroit("Les modèles de documents se règlent avec la permission dédiée.");

  const [societes, modeles] = await Promise.all([
    db.societe.findMany({ where: { couvreLeGroupe: false }, orderBy: { ordre: "asc" }, select: { code: true, nom: true } }),
    db.modeleDocument.findMany({
      where: { supprimeLe: null },
      include: {
        versions: {
          orderBy: { numero: "desc" },
          select: {
            id: true,
            numero: true,
            nomFichier: true,
            tailleOctets: true,
            commentaire: true,
            alertes: true,
            creeLe: true,
            deposePar: { select: { prenom: true, nom: true } },
          },
        },
      },
    }),
  ]);
  const liste: ModeleDeSociete[] = [];
  for (const societe of societes) {
    for (const type of await typesOuverts()) {
      const modele = modeles.find((m) => m.entite === societe.code && m.type === type.valeur);
      const versions = (modele?.versions ?? []).map((version) => versVersion(version, voitLesConseils(contexte)));
      liste.push({ type: type.valeur, libelleType: type.libelle, societe, versions });
    }
  }
  return reussite({ modeles: liste, mentionAvocat: voitLesConseils(contexte) ? MENTION_AVOCAT : null });
}

const schemaDepotModele = z.object({
  type: z.enum(TYPES),
  entite: z.string().trim().min(1, "Choisissez la société."),
  commentaire: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((valeur) => valeur || null),
  // Lot 11a : l'indice de révision ISO (« V3 »), facultatif.
  indiceIso: z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((valeur) => valeur || null),
});

/**
 * Dépose une nouvelle version d'un modèle. Refuse un fichier qui n'est pas un
 * .docx sain (le contrôle de contenu unique, règle 37) ou qui porte un champ
 * inconnu ; rend les formulations signalées, que l'écran affiche.
 */
export async function deposerVersionModele(
  entree: unknown,
  fichier: FichierRecu,
  contexte: Contexte,
): Promise<ResultatService<VersionModele>> {
  const analyse = schemaDepotModele.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  if (!(await typesOuverts()).some((type) => type.valeur === analyse.data.type)) {
    return refusFonctionEteinte(interrupteurDuModele(analyse.data.type))!;
  }
  const refus = exigerPermission(contexte, "GERER_MODELES_DOCUMENTS");
  if (refus) return refus;

  const societe = await db.societe.findUnique({ where: { code: analyse.data.entite }, select: { code: true, couvreLeGroupe: true } });
  if (!societe) return echecIntrouvable("Cette société n'existe pas.");
  if (societe.couvreLeGroupe) return echec("Un modèle appartient à une société, pas au Groupe.");

  if (!fichier.nom.toLowerCase().endsWith(".docx")) return echec("Un modèle est un document Word (.docx).");
  const verifie = verifierFichierDocument(fichier);
  if (!verifie.succes) return verifie;
  const contenu = verifie.donnees.contenu;

  let champs: string[];
  let texte: string;
  try {
    champs = lireChamps(contenu);
    texte = texteDuDocx(contenu);
  } catch (erreur) {
    if (erreur instanceof ModeleIllisible) return echec(erreur.message);
    throw erreur;
  }
  const inconnus = champsInconnus(champs, analyse.data.type);
  if (inconnus.length > 0) {
    return echec(
      `Champ${inconnus.length > 1 ? "s" : ""} inconnu${inconnus.length > 1 ? "s" : ""} pour ce type de document : ${inconnus.map((c) => `{${c}}`).join(", ")}. La liste des champs est sur cet écran.`,
    );
  }
  const alertes = analyserModele(texte, analyse.data.type);
  if (analyse.data.type === "DOSSIER_COMPETENCES") {
    // Un modèle de dossier se remplit en clonant ses lignes d'exemple : sans
    // elles, rien ne s'imprimerait. Refusé au dépôt, pas à la génération.
    const structure = analyserModeleDossier(contenu);
    if (structure.manques.length > 0) {
      return echec(`Ce modèle de dossier ne se remplirait pas, rubriques introuvables : ${structure.manques.join(", ")}.`);
    }
    alertes.push(...structure.signalements);
  }

  const version = await db.$transaction(async (transaction) => {
    const modele = await transaction.modeleDocument.upsert({
      where: { type_entite: { type: analyse.data.type, entite: societe.code } },
      create: { type: analyse.data.type, entite: societe.code },
      update: {},
      include: { versions: { orderBy: { numero: "desc" }, take: 1 } },
    });
    const precedente = modele.versions[0] ?? null;
    const creee = await transaction.modeleDocumentVersion.create({
      data: {
        modeleId: modele.id,
        numero: (precedente?.numero ?? 0) + 1,
        nomFichier: fichier.nom.slice(0, 200),
        tailleOctets: contenu.byteLength,
        contenu: Buffer.from(contenu),
        commentaire: analyse.data.commentaire,
        indiceIso: analyse.data.indiceIso,
        alertes: alertes.length > 0 ? alertes.join("\n") : null,
        deposeParId: contexte.utilisateurId,
      },
      include: { deposePar: { select: { prenom: true, nom: true } } },
    });
    await journaliserModification(
      transaction,
      "MODELE_DOCUMENT",
      modele.id,
      precedente
        ? {
            version: precedente.numero,
            nomFichier: precedente.nomFichier,
            commentaire: precedente.commentaire,
            alertes: precedente.alertes,
            indiceIso: precedente.indiceIso,
          }
        : {},
      { version: creee.numero, nomFichier: creee.nomFichier, commentaire: creee.commentaire, alertes: creee.alertes, indiceIso: creee.indiceIso },
      contexte,
    );
    return creee;
  });
  return reussite(versVersion(version, voitLesConseils(contexte)));
}

/** Le fichier d'une version, pour le relire dans Word. */
export async function lireVersionModele(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ nomFichier: string; typeMime: string; contenu: Uint8Array }>> {
  if ((await typesOuverts()).length === 0) return refusFonctionEteinte("DOCUMENTS_MISSION")!;
  if (!aLaPermission(contexte, "GERER_MODELES_DOCUMENTS")) return echecIntrouvable("Ce modèle n'existe plus.");
  const version = await db.modeleDocumentVersion.findUnique({ where: { id }, select: { nomFichier: true, contenu: true } });
  if (!version) return echecIntrouvable("Ce modèle n'existe plus.");
  return reussite({ nomFichier: version.nomFichier, typeMime: MIME_DOCX, contenu: new Uint8Array(version.contenu) });
}

// -----------------------------------------------------------------------------
//  La génération
// -----------------------------------------------------------------------------

const schemaGeneration = z.object({
  // Le dossier de compétences a son propre chemin (`dossier-competences.ts`).
  type: z.enum(["PTC", "ORDRE_MISSION", "SUIVI_MISSION", "ENTRETIEN_ANNUEL", "ENTRETIEN_PROFESSIONNEL"]),
  /** L'identifiant du besoin (PTC), de la mission (ordre, suivi) ou du consultant (entretiens). */
  ficheId: z.string().trim().min(1),
  /** PTC : le candidat positionné à proposer. */
  candidatId: z
    .string()
    .trim()
    .optional()
    .transform((valeur) => valeur || null),
});

type Preparation = {
  type: TypeModeleDocument;
  entite: string;
  candidat: { id: string; prenom: string; nom: string };
  besoinId: string | null;
  missionId: string | null;
  valeurs: ValeursDocument;
  nomFichier: string;
  /** Les points de suivi au-delà des cinq blocs du modèle : comptés, jamais tus. */
  pointsHorsModele: number;
  /** « Louis DUBARRY, par délégation de … » : l'écran le dit avant de générer ; `null` sans signataire. */
  signataire?: string | null;
};

/**
 * DÉLIT DE MARCHANDAGE (décision de Louis du 09/12/2026) : un champ REMPLI
 * PAR LE CRM qui laisse entendre une subordination au client fait refuser la
 * génération. Le texte du modèle n'est pas lu ici : il se signale au dépôt.
 */
function marchandageDe(preparation: Pick<Preparation, "type" | "valeurs">): string[] {
  const libelles = new Map(CHAMPS_MODELE[preparation.type].map((champ) => [champ.nom, champ.libelle]));
  return champsEnMarchandage(preparation.valeurs, libelles);
}

function personne(fiche: { prenom: string; nom: string; email: string | null; telephone?: string | null } | null): Personne | null {
  return fiche ? { prenom: fiche.prenom, nom: fiche.nom, email: fiche.email, telephone: fiche.telephone ?? null } : null;
}

const CHAMPS_BESOIN = { numero: true, titre: true, description: true, dateDebut: true, dureeMois: true, lieu: true } as const;
const CHAMPS_COMPTE = { nom: true, adresse: true, codePostal: true, ville: true } as const;
const CHAMPS_PERSONNE = { prenom: true, nom: true, email: true, telephone: true } as const;

/** Lit, vérifie le droit, et compose les valeurs — sans rien écrire. */
async function preparer(
  entree: z.infer<typeof schemaGeneration>,
  contexte: Contexte,
  maintenant: Date,
): Promise<ResultatService<Preparation>> {
  const type = typeModele(entree.type);
  if (!type) return echecIntrouvable("Ce type de document n'existe pas.");

  if (type.depuis === "BESOIN") {
    const besoin = await db.besoin.findUnique({
      where: { id: entree.ficheId },
      select: {
        id: true,
        proprietaireId: true,
        entite: true,
        statut: true,
        archiveLe: true,
        ...CHAMPS_BESOIN,
        compte: { select: CHAMPS_COMPTE },
        proprietaire: { select: CHAMPS_PERSONNE },
        positionnements: {
          where: ACTIF,
          select: { candidat: { select: { id: true, prenom: true, nom: true, titre: true, anneesExperience: true, anonymiseLe: true, archiveLe: true } } },
        },
      },
    });
    if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");
    if (besoin.archiveLe) return echec("Ce besoin est archivé : restaurez-le d'abord.");
    const refus = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", besoin);
    if (refus) return refus;
    if (besoin.statut === "OUVERT") {
      return echecEtat("La PTF se génère dès le Shooté : positionnez d'abord un candidat sur ce besoin.");
    }
    const positionnes = besoin.positionnements.map((p) => p.candidat).filter((c) => !c.anonymiseLe && !c.archiveLe);
    const candidat = entree.candidatId ? positionnes.find((c) => c.id === entree.candidatId) : positionnes.length === 1 ? positionnes[0] : null;
    if (!candidat) {
      return echec(
        positionnes.length === 0
          ? "Aucun candidat positionné sur ce besoin n'a de dossier où ranger la PTF."
          : "Choisissez le candidat proposé : la PTF est rangée dans son dossier.",
      );
    }
    const [ligne, representant, redaction] = await Promise.all([
      signataireDuBmEnCharge(besoin.proprietaireId),
      representantLegal(besoin.entite),
      lireRedactionDuBesoin(besoin.id),
    ]);
    const signataire = await signataireDuDocument(ligne, besoin.entite);
    if (!signataire) return echecEtat(SANS_SIGNATAIRE);
    return reussite({
      type: entree.type,
      entite: besoin.entite,
      candidat,
      besoinId: besoin.id,
      missionId: null,
      signataire: signataire.phrase,
      valeurs: valeursPtc({
        besoin,
        compte: besoin.compte,
        porteur: personne(besoin.proprietaire),
        aujourdHui: maintenant,
        signataire: signataire.nom,
        representant: { nom: representant.nom, qualite: representant.qualiteDansUnePhrase },
        redaction,
        consultant: { prenom: candidat.prenom, nom: candidat.nom, poste: candidat.titre, anneesExperience: candidat.anneesExperience },
      }),
      nomFichier: `PTF ${reference(besoin.numero)} ${besoin.compte.nom}.docx`,
      pointsHorsModele: 0,
    });
  }

  if (type.depuis === "CONSULTANT") return preparerEntretien(entree, contexte, maintenant);

  const mission = await db.mission.findUnique({
    where: { id: entree.ficheId },
    select: {
      id: true,
      proprietaireId: true,
      entite: true,
      archiveLe: true,
      statut: true,
      demarragePrevuLe: true,
      finPrevueLe: true,
      demarrageReelLe: true,
      finReelleLe: true,
      lieu: true,
      fraisTransportsEnCommun: true,
      fraisForfaitSite: true,
      fraisTicketRestaurant: true,
      besoin: { select: { id: true, ...CHAMPS_BESOIN, contact: { select: { ...CHAMPS_PERSONNE, mobile: true, intitulePoste: true } } } },
      compte: { select: CHAMPS_COMPTE },
      contact: { select: { ...CHAMPS_PERSONNE, mobile: true, intitulePoste: true } },
      proprietaire: { select: CHAMPS_PERSONNE },
      candidat: { select: { id: true, ...CHAMPS_PERSONNE, anonymiseLe: true, archiveLe: true, typeContrat: true, propositionContrat: true } },
      pointsSuivi: {
        where: ACTIF,
        select: { faitLe: true, avecQui: true, signal: true, compteRenduMission: true },
      },
    },
  });
  if (!mission) return echecIntrouvable("Cette mission n'existe plus.");
  if (mission.archiveLe) return echec("Cette mission est archivée : restaurez-la d'abord.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "MISSION", mission);
  if (refus) return refus;
  if (mission.candidat.anonymiseLe) return echec("Ce consultant a été anonymisé : on ne lui joint plus de document.");
  if (mission.candidat.archiveLe) return echec("Ce consultant est archivé : restaurez-le d'abord.");

  const interlocuteur = mission.contact ?? mission.besoin.contact;
  const faits: FaitsMission = {
    besoin: mission.besoin,
    compte: mission.compte,
    porteur: personne(mission.proprietaire),
    aujourdHui: maintenant,
    rang: 1,
    interlocuteur: interlocuteur
      ? { ...personne(interlocuteur)!, telephone: interlocuteur.telephone ?? interlocuteur.mobile, fonction: interlocuteur.intitulePoste }
      : null,
    collaborateur: personne(mission.candidat)!,
    mission,
  };
  const candidat = { id: mission.candidat.id, prenom: mission.candidat.prenom, nom: mission.candidat.nom };
  const nomPersonne = `${mission.candidat.nom.toUpperCase()} ${mission.candidat.prenom}`;

  if (entree.type === "ORDRE_MISSION") {
    // Lot A : un ordre de mission ne se donne qu'à un SALARIÉ de VECTIO
    // (CDI, CDD) ; un freelance ou un porté a son contrat de sous-traitance
    // (décisions de Louis du 08 et du 09/12/2026). Un statut « l'un ou
    // l'autre » ou inconnu n'est PAS un salarié : on le précise d'abord.
    if (remunerationDe(mission.candidat.propositionContrat ?? mission.candidat.typeContrat) !== "SALAIRE") {
      return echec(
        "Un ordre de mission ne concerne qu'un salarié de VECTIO (CDI, CDD) : un freelance ou un porté a son contrat de sous-traitance. Précisez le statut du consultant s'il est salarié.",
      );
    }
    // Le rang suit les ordres déjà GÉNÉRÉS pour cette mission : un second
    // ordre (après une correction de dates) ne reprend pas le même numéro.
    const deja = await db.document.count({ where: { missionId: mission.id, type: "ORDRE_MISSION", modeleVersionId: { not: null } } });
    const [ligne, redaction] = await Promise.all([signataireDuBmEnCharge(mission.proprietaireId), lireRedactionDuBesoin(mission.besoin.id)]);
    const signataire = await signataireDuDocument(ligne, mission.entite);
    if (!signataire) return echecEtat(SANS_SIGNATAIRE);
    const valeurs = valeursOrdreDeMission({ ...faits, rang: deja + 1, signataire: signataire.nom, redaction });
    return reussite({
      signataire: signataire.phrase,
      type: entree.type,
      entite: mission.entite,
      candidat,
      besoinId: mission.besoin.id,
      missionId: mission.id,
      valeurs,
      nomFichier: `Ordre de mission ${valeurs.numero} ${nomPersonne}.docx`,
      pointsHorsModele: 0,
    });
  }

  const points = mission.pointsSuivi.map((p) => ({ faitLe: p.faitLe, avecQui: p.avecQui, signal: p.signal, compteRendu: p.compteRenduMission }));
  return reussite({
    type: entree.type,
    entite: mission.entite,
    candidat,
    besoinId: mission.besoin.id,
    missionId: mission.id,
    valeurs: valeursSuiviDeMission({
      ...faits,
      points,
      libelles: { avecQui: (v) => libelle(AVEC_QUI_POINT_SUIVI, v), signal: (v) => libelle(SIGNAUX_POINT_SUIVI, v) },
    }),
    nomFichier: `Suivi de mission ${reference(mission.besoin.numero)} ${nomPersonne}.docx`,
    pointsHorsModele: Math.max(0, points.length - BLOCS_SUIVI),
  });
}

/**
 * ENTRETIEN ANNUEL ET PROFESSIONNEL (décision de Louis du 09/12/2026) :
 * depuis la fiche d'un consultant SALARIÉ, avec le modèle de SA société — celle
 * de sa mission en cours, sinon de la dernière. Signé par son manager, ou le
 * délégataire de celui-ci. Écrit par qui écrit son dossier RH (sa ligne,
 * `RH_ENTRETIENS`), et lu comme lui (`TYPES_DOCUMENT_RH`).
 */
async function preparerEntretien(
  entree: z.infer<typeof schemaGeneration>,
  contexte: Contexte,
  maintenant: Date,
): Promise<ResultatService<Preparation>> {
  const refus = await refusEcritureRhDuConsultant(entree.ficheId, contexte);
  if (refus) return refus;
  const candidat = await db.candidat.findUnique({
    where: { id: entree.ficheId },
    select: {
      id: true,
      prenom: true,
      nom: true,
      titre: true,
      entreeLe: true,
      managerId: true,
      typeContrat: true,
      propositionContrat: true,
      archiveLe: true,
      anonymiseLe: true,
      missions: {
        where: { ...ACTIF, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } },
        orderBy: { demarragePrevuLe: "desc" },
        select: { entite: true, statut: true, proprietaire: { select: CHAMPS_PERSONNE } },
      },
    },
  });
  if (!candidat) return echecIntrouvable("Ce consultant n'existe plus.");
  if (candidat.anonymiseLe) return echec("Ce consultant a été anonymisé : on ne lui joint plus de document.");
  if (candidat.archiveLe) return echec("Ce consultant est archivé : restaurez-le d'abord.");
  if (remunerationDe(candidat.propositionContrat ?? candidat.typeContrat) !== "SALAIRE") {
    return echec("Les entretiens annuel et professionnel concernent un salarié de VECTIO : un freelance ou un porté a son évaluation de prestataire.");
  }
  const mission = candidat.missions.find((m) => m.statut === "EN_COURS") ?? candidat.missions[0];
  if (!mission) return echecEtat("Ce consultant n'a encore aucune mission : sa société, donc son modèle d'entretien, n'est pas connue.");
  const signataire = await signataireDuDocument(await signataireDuManagerDuConsultant(candidat.managerId), mission.entite);
  if (!signataire) return echecEtat(SANS_SIGNATAIRE);
  const libelleType = entree.type === "ENTRETIEN_ANNUEL" ? "Entretien annuel" : "Entretien professionnel";
  return reussite({
    type: entree.type,
    entite: mission.entite,
    candidat: { id: candidat.id, prenom: candidat.prenom, nom: candidat.nom },
    besoinId: null,
    missionId: null,
    signataire: signataire.phrase,
    valeurs: valeursEntretien({
      collaborateur: candidat,
      poste: candidat.titre,
      entreeLe: candidat.entreeLe,
      signataire: signataire.nom,
      porteur: personne(mission.proprietaire),
      aujourdHui: maintenant,
    }),
    nomFichier: `${libelleType} ${candidat.nom.toUpperCase()} ${candidat.prenom}.docx`,
    pointsHorsModele: 0,
  });
}

export async function modeleEnVigueur(type: TypeModeleDocument, entite: string) {
  return db.modeleDocumentVersion.findFirst({
    where: { modele: { type, entite } },
    orderBy: { numero: "desc" },
    select: { id: true, numero: true, contenu: true },
  });
}

export type ApercuGeneration = {
  libelleType: string;
  /** Les champs qui s'imprimeront « [à compléter] ». */
  aCompleter: string[];
  pointsHorsModele: number;
  /** La version du modèle qui servira ; `null` = aucun modèle déposé pour la société. */
  version: number | null;
  nomFichier: string;
  /** « À faire valider par un avocat » (C1) : `null` pour qui ne lit pas les conseils. */
  mentionAvocat: string | null;
  /**
   * Sans modèle (audit Business first) : qui peut le déposer, et si c'est
   * le lecteur lui-même — un BM ne doit pas être envoyé vers un écran qu'il
   * ne peut pas ouvrir.
   */
  depot: { peutDeposer: boolean; qui: string[] } | null;
  /** Qui signera, pour un document qui a un signataire ; `null` sinon. */
  signataire: string | null;
  /** Les champs remplis par le CRM qui tombent sous le délit de marchandage : la génération sera refusée. */
  marchandage: string[];
};

/** Ce que la génération produirait : l'écran le montre avant le clic. */
export async function apercevoirGeneration(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ApercuGeneration>> {
  const eteinte = refusFonctionEteinte("DOCUMENTS_MISSION");
  if (eteinte) return eteinte;
  const analyse = schemaGeneration.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const preparation = await preparer(analyse.data, contexte, maintenant);
  if (!preparation.succes) return preparation;
  const { type, entite, valeurs, pointsHorsModele, nomFichier } = preparation.donnees;
  const version = await modeleEnVigueur(type, entite);
  return reussite({
    signataire: preparation.donnees.signataire ?? null,
    marchandage: marchandageDe(preparation.donnees),
    libelleType: typeModele(type)!.libelle,
    aCompleter: champsACompleter(valeurs, type),
    pointsHorsModele,
    version: version?.numero ?? null,
    nomFichier,
    mentionAvocat: voitLesConseils(contexte) ? MENTION_AVOCAT : null,
    depot: version
      ? null
      : { peutDeposer: aLaPermission(contexte, "GERER_MODELES_DOCUMENTS"), qui: await quiDeposeLesModeles() },
  });
}

export type DocumentGenere = { document: Document; aCompleter: string[]; pointsHorsModele: number };

/**
 * Génère le document, le range dans le dossier du candidat et l'y rattache.
 * Tout ou rien : un fichier rangé dont l'écriture en base échoue est retiré.
 */
export async function genererDocumentMission(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<DocumentGenere>> {
  const eteinte = refusFonctionEteinte("DOCUMENTS_MISSION");
  if (eteinte) return eteinte;
  const analyse = schemaGeneration.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refusDocument = exigerDroit(contexte, "creer", "DOCUMENT");
  if (refusDocument) return refusDocument;

  const preparation = await preparer(analyse.data, contexte, maintenant);
  if (!preparation.succes) return preparation;
  const { type, entite, candidat, besoinId, missionId, valeurs, nomFichier, pointsHorsModele } = preparation.donnees;
  const marchandage = marchandageDe(preparation.donnees);
  if (marchandage.length > 0) {
    return echec(
      `Ce document laisserait entendre une subordination au client (délit de marchandage) — corrigez la fiche d'origine : ${marchandage.join(" ; ")}.`,
    );
  }

  const version = await modeleEnVigueur(type, entite);
  if (!version) {
    const societe = await db.societe.findUnique({ where: { code: entite }, select: { nom: true } });
    const ou = aLaPermission(contexte, "GERER_MODELES_DOCUMENTS")
      ? "Administration › Modèles de documents"
      : aQuiDemander(await quiDeposeLesModeles());
    return echecEtat(`Aucun modèle « ${typeModele(type)!.libelle} » n'est déposé pour ${societe?.nom ?? entite} : ${ou}.`);
  }

  let contenu: Uint8Array;
  try {
    contenu = remplirModele(new Uint8Array(version.contenu), valeurs);
  } catch (erreur) {
    if (erreur instanceof ModeleIllisible) return echec(erreur.message);
    throw erreur;
  }
  const verifie = verifierFichierDocument({ nom: nomFichier, tailleOctets: contenu.byteLength, contenu });
  if (!verifie.succes) return verifie;

  const documentId = nouvelIdentifiantDocument();
  const range = await rangerFichierCandidat(
    candidat,
    documentId,
    verifie.donnees,
    { type: typeModele(type)!.typeDocument, missionId, besoinId },
    contexte,
  );
  try {
    const document = await db.$transaction((transaction) =>
      ecrireDocument(
        transaction,
        {
          documentId,
          candidatId: candidat.id,
          missionId,
          besoinId,
          modeleVersionId: version.id,
          type: typeModele(type)!.typeDocument,
          fichier: verifie.donnees,
          range,
        },
        contexte,
      ),
    );
    return reussite({ document, aCompleter: champsACompleter(valeurs, type), pointsHorsModele });
  } catch (erreur) {
    await retirerFichierOrphelin(range.cle);
    throw erreur;
  }
}

/**
 * LES PTF D'UN BESOIN (lot 12) : générées ou déposées, téléchargeables par
 * qui voit le besoin — chacune jugée comme sa fiche (`voitLeDocument`), comme
 * partout ailleurs. Avant, seul qui la générait voyait son lien, le temps
 * d'un écran ; qui ouvrait le besoin ensuite ne la retrouvait pas.
 */
export async function lirePtfDuBesoin(
  besoinId: string,
  contexte: Contexte,
): Promise<{ id: string; nomFichier: string; statut: string | null; genere: boolean; creeLe: Date }[]> {
  const [documents, perimetre] = await Promise.all([
    db.document.findMany({
      where: { ...ACTIF, besoinId, type: "PTC", fichierEffaceLe: null },
      orderBy: { creeLe: "desc" },
      include: PARENTS_DU_DOCUMENT,
    }),
    perimetreDe(contexte),
  ]);
  const visibles = [];
  for (const document of documents) {
    if (await voitLeDocument(contexte, perimetre, document)) {
      visibles.push({ id: document.id, nomFichier: document.nomFichier, statut: document.statut, genere: document.modeleVersionId !== null, creeLe: document.creeLe });
    }
  }
  return visibles;
}

/** Les candidats proposables dans une PTC : positionnés sur le besoin, avec leur trigramme. */
export async function candidatsPourPtc(
  besoinId: string,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; libelle: string }[]>> {
  const eteinte = refusFonctionEteinte("DOCUMENTS_MISSION");
  if (eteinte) return eteinte;
  const besoin = await db.besoin.findUnique({
    where: { id: besoinId },
    select: {
      proprietaireId: true,
      entite: true,
      positionnements: { where: ACTIF, select: { candidat: { select: { id: true, prenom: true, nom: true, anonymiseLe: true, archiveLe: true } } } },
    },
  });
  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", besoin);
  if (refus) return refus;
  return reussite(
    besoin.positionnements
      .map((p) => p.candidat)
      .filter((c) => !c.anonymiseLe && !c.archiveLe)
      .map((c) => ({ id: c.id, libelle: `${c.prenom} ${c.nom}` })),
  );
}

