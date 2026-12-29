/**
 * =============================================================================
 *  Service — Conservation des données des candidats (RGPD), À LA MAIN
 * =============================================================================
 *  Décision du propriétaire du projet : AUCUNE anonymisation ni suppression
 *  automatique. Pas de tâche planifiée, pas de robot, pas de route appelée en
 *  arrière-plan. L'outil calcule les échéances (`src/lib/conservation.ts`) et
 *  les signale ; un humain décide, candidat par candidat ou par sélection
 *  confirmée :
 *
 *    - RENOUVELER LE CONSENTEMENT : le candidat a dit oui, on repart pour
 *      24 mois à compter de ce jour-là ;
 *    - PROLONGER AVEC UN MOTIF : on garde, et on écrit pourquoi — c'est la
 *      trace de la décision, utile face à la CNIL ;
 *    - ANONYMISER : réservé à l'ADMIN, irréversible.
 *
 *  ANONYMISER, CE N'EST PAS SUPPRIMER (règle 8) : aucune ligne ne disparaît de
 *  la base. L'identité, les coordonnées et tous les textes libres sont
 *  effacés, ainsi que les FICHIERS des documents ; les données structurées
 *  (étape, statut, source, avis des entretiens, positionnements) restent, pour
 *  que les statistiques du recrutement restent justes.
 *
 *  C'est le SEUL endroit du code qui efface un fichier de document.
 * =============================================================================
 */

import { addDays } from "date-fns";
import { db } from "@/lib/db";
import {
  filtreEcheanceAvant,
  finDeConservation,
  PREAVIS_CONSERVATION_JOURS,
} from "@/lib/conservation";
import { stockageDocuments } from "@/lib/documents/stockage";
import { nomDossierCandidat } from "@/lib/services/documents";
import {
  schemaConsentement,
  schemaProlongation,
  schemaSelectionCandidats,
} from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { echecFicheAnonymisee } from "@/lib/services/candidats";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { exigerDroit, exigerPermission } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserAnonymisation, journaliserModification } from "@/lib/services/journal";
import type { Candidat, Prisma } from "@/generated/prisma/client";

/** Ce qui remplace l'identité d'un candidat anonymisé. */
export const PRENOM_ANONYME = "Candidat";
export const NOM_ANONYME = "anonymisé";

/**
 * Ce que l'anonymisation efface, en mots : la fenêtre de confirmation
 * l'énumère, pour qu'on sache exactement ce qu'on décide.
 */
export const CE_QUI_EST_EFFACE = [
  "le prénom, le nom, l'email, le téléphone et le profil LinkedIn",
  "le poste, les compétences, la localisation, la nationalité, la mobilité et l'autorisation de travail",
  "les notes et tous les commentaires libres, motifs de refus de démarrage compris",
  "le sujet et le compte rendu de ses échanges, de ses relances et de ses entretiens",
  "les fichiers de ses documents (CV, contrats, titre de séjour), leur dossier et le texte lu dans ses CV",
  "les anciennes valeurs qui le concernent dans le journal des modifications",
] as const;

/** Ce qui reste, pour que les chiffres du recrutement restent justes. */
export const CE_QUI_RESTE = [
  "l'étape atteinte, le statut, la source et les dates",
  "les avis go / no go et leurs motifs",
  "les positionnements sur les besoins",
  "une ligne « Anonymisation » au journal : qui, quand",
] as const;

// -----------------------------------------------------------------------------
//  Lecture — l'écran de conservation
// -----------------------------------------------------------------------------

const CHAMPS_LISTE = {
  id: true,
  prenom: true,
  nom: true,
  titre: true,
  etape: true,
  statut: true,
  optOut: true,
  archiveLe: true,
  dateCollecte: true,
  dernierContactLe: true,
  consentementLe: true,
  consentementMoyen: true,
  conservationJusquau: true,
  conservationMotif: true,
  consultantDepuisLe: true,
  anonymiseLe: true,
  proprietaire: { select: { prenom: true, nom: true } },
} as const;

export type LigneConservation = Awaited<ReturnType<typeof chargerLignes>>[number] & {
  finConservation: Date | null;
};

async function chargerLignes(where: Prisma.CandidatWhereInput) {
  return db.candidat.findMany({ where, select: CHAMPS_LISTE });
}

/**
 * Les trois listes de l'écran : conservation échue, échéance proche, et les
 * anonymisations déjà faites (avec qui et quand). Réservé à l'ADMIN : ces
 * listes servent à décider d'une anonymisation.
 */
export async function listerConservation(contexte: Contexte, maintenant: Date = new Date()) {
  const refus = exigerDroit(contexte, "gerer", "CANDIDAT");
  if (refus) return refus;

  const avecFin = (lignes: Awaited<ReturnType<typeof chargerLignes>>): LigneConservation[] =>
    lignes
      .map((ligne) => ({ ...ligne, finConservation: finDeConservation(ligne) }))
      .sort((a, b) => (a.finConservation?.getTime() ?? 0) - (b.finConservation?.getTime() ?? 0));

  // « Bientôt » = échu d'ici 60 jours, moins ce qui l'est déjà. Pas de `NOT`
  // en SQL ici : sur une date vide, NOT (NULL) vaut NULL, et la ligne
  // disparaîtrait des deux listes à la fois.
  const [echus, sousPreavis, anonymises] = await Promise.all([
    chargerLignes(filtreEcheanceAvant(maintenant)),
    chargerLignes(filtreEcheanceAvant(addDays(maintenant, PREAVIS_CONSERVATION_JOURS))),
    db.candidat.findMany({
      where: { anonymiseLe: { not: null } },
      orderBy: { anonymiseLe: "desc" },
      take: 50,
      select: {
        id: true,
        etape: true,
        statut: true,
        anonymiseLe: true,
        anonymisePar: { select: { prenom: true, nom: true } },
      },
    }),
  ]);

  const idsEchus = new Set(echus.map((ligne) => ligne.id));
  const bientot = sousPreavis.filter((ligne) => !idsEchus.has(ligne.id));

  return reussite({ echus: avecFin(echus), bientot: avecFin(bientot), anonymises });
}

// -----------------------------------------------------------------------------
//  Renouveler, prolonger
// -----------------------------------------------------------------------------

async function lireCandidatModifiable(id: string, contexte: Contexte) {
  const actuel = await db.candidat.findUnique({ where: { id } });
  if (!actuel) return { refus: echec("Ce candidat n'existe plus.") };
  if (actuel.anonymiseLe) return { refus: echecFicheAnonymisee() };
  // Règle 8 : une fiche archivée est en lecture seule. On la restaure d'abord,
  // ce qui laisse une trace de la décision de la garder.
  if (actuel.archiveLe) {
    return { refus: echecFicheArchivee("Ce candidat est archivé") };
  }
  const refus = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refus) return { refus };
  return { actuel };
}

/**
 * Le candidat a renouvelé son accord : la conservation repart pour 24 mois à
 * compter de cette date. Possible pour qui suit le candidat, comme toute
 * information de sa fiche.
 */
export async function renouvelerConsentement(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaConsentement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { actuel, refus } = await lireCandidatModifiable(id, contexte);
  if (refus) return refus;

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(candidat);
}

/** On garde au-delà des 24 mois, et l'on écrit pourquoi. */
export async function prolongerConservation(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaProlongation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { actuel, refus } = await lireCandidatModifiable(id, contexte);
  if (refus) return refus;

  // Une « prolongation » plus courte que l'échéance actuelle n'en est pas
  // une : elle ne changerait rien, et laisserait croire qu'on a décidé.
  const finActuelle = finDeConservation({ ...actuel, conservationJusquau: null });
  if (finActuelle && analyse.data.conservationJusquau <= finActuelle) {
    return echec(
      "Cette date est antérieure à l'échéance actuelle : il n'y a rien à prolonger.",
      { conservationJusquau: ["Choisissez une date après l'échéance actuelle."] },
    );
  }

  const candidat = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(candidat);
}

// -----------------------------------------------------------------------------
//  Anonymiser
// -----------------------------------------------------------------------------

export type BilanAnonymisation = {
  anonymises: number;
  /** Déjà anonymisés : rien à refaire, ce n'est pas une erreur. */
  dejaAnonymises: number;
  refus: { id: string; motif: string }[];
};

/**
 * Anonymise UN candidat. Réservé à l'ADMIN (droit « gerer »). Refusé pour un
 * consultant : ses données relèvent du contrat de travail, pas du vivier.
 * Idempotent : anonymiser deux fois ne fait rien de plus.
 *
 * Seule exception à la lecture seule des fiches archivées (règle 8) : un
 * candidat archivé est justement le cas le plus courant d'une conservation
 * échue, et l'anonymiser n'y rattache rien de nouveau.
 */
export async function anonymiserCandidat(
  id: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
  /**
   * Lot J : la suppression définitive anonymise aussi (les données
   * personnelles partent vraiment), sous SA permission — un Founder qui
   * supprime n'a pas à porter « Décider des anonymisations RGPD ».
   */
  autorisation: "RGPD" | "SUPPRESSION" = "RGPD",
): Promise<ResultatService<{ id: string; dejaAnonymise: boolean }>> {
  const refus =
    autorisation === "SUPPRESSION"
      ? exigerPermission(contexte, "SUPPRIMER_DEFINITIVEMENT")
      : exigerDroit(contexte, "gerer", "CANDIDAT");
  if (refus) return refus;

  const candidat = await db.candidat.findUnique({
    where: { id },
    include: {
      documents: { select: { id: true, cleStockage: true, fichierEffaceLe: true } },
      activites: { select: { id: true } },
      taches: { select: { id: true } },
      entretiens: { select: { id: true } },
      positionnements: { select: { id: true } },
    },
  });
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");
  if (candidat.anonymiseLe) return reussite({ id, dejaAnonymise: true });
  if (candidat.consultantDepuisLe || candidat.statut === "CONSULTANT") {
    return echec(
      "Ce candidat est devenu consultant : ses données relèvent du contrat de travail et ne s'anonymisent pas depuis le vivier.",
    );
  }

  // 1. Les FICHIERS d'abord. S'ils ne peuvent pas être effacés (SharePoint
  //    injoignable), rien n'est anonymisé en base : la fiche reste telle
  //    quelle et l'opération peut être relancée. L'ordre inverse laisserait
  //    une fiche « anonymisée » dont le CV traîne encore quelque part.
  const stockage = stockageDocuments();
  try {
    for (const document of candidat.documents) {
      if (!document.fichierEffaceLe) await stockage.effacer(document.cleStockage);
    }
    // Le nom du dossier contient l'identité : il disparaît avec les fichiers.
    await stockage.effacerDossier(candidat.id, nomDossierCandidat(candidat));
  } catch (erreur) {
    return echec(
      `Les fichiers de ce candidat n'ont pas pu être effacés (${
        erreur instanceof Error ? erreur.message : "erreur inconnue"
      }). Rien n'a été anonymisé : réessayez plus tard.`,
    );
  }

  const idsActivites = candidat.activites.map((ligne) => ligne.id);
  const idsTaches = candidat.taches.map((ligne) => ligne.id);
  const idsEntretiens = candidat.entretiens.map((ligne) => ligne.id);
  const idsPositionnements = candidat.positionnements.map((ligne) => ligne.id);
  const idsDocuments = candidat.documents.map((ligne) => ligne.id);
  // Lot 11b : le motif d'un refus de démarrage est un texte libre, qui peut
  // parler de la personne.
  const idsAccords = (
    await db.accordDemarrage.findMany({ where: { mission: { candidatId: id } }, select: { id: true } })
  ).map((ligne) => ligne.id);
  // Lot « Qualité ISO 9001 » : les réclamations sur la personne ou sur ses
  // missions racontent ce qui s'est passé AVEC ELLE. Le registre garde le
  // type, la gravité, les dates et les décisions — ce qui fait la preuve
  // d'audit —, mais plus les textes, qui la nomment ou la décrivent.
  const idsReclamations = (
    await db.reclamation.findMany({
      where: { OR: [{ candidatId: id }, { mission: { is: { candidatId: id } } }] },
      select: { id: true },
    })
  ).map((ligne) => ligne.id);
  // Q2 : les points de suivi de la personne, et les réponses de ses clients
  // sur ses missions — elles parlent d'elle.
  const idsPointsSuivi = (
    await db.pointSuivi.findMany({ where: { candidatId: id }, select: { id: true } })
  ).map((ligne) => ligne.id);
  const idsEnquetes = (
    await db.enqueteSatisfaction.findMany({ where: { mission: { is: { candidatId: id } } }, select: { id: true } })
  ).map((ligne) => ligne.id);
  // Q3a : ses évaluations de prestataire — le commentaire le juge.
  const idsEvaluations = (
    await db.evaluationPrestataire.findMany({ where: { candidatId: id }, select: { id: true } })
  ).map((ligne) => ligne.id);
  // Q3b : ses bilans annuels — les textes des rubriques le décrivent.
  const idsReponsesBilan = (
    await db.reponseBilan.findMany({ where: { bilan: { is: { candidatId: id } } }, select: { id: true } })
  ).map((ligne) => ligne.id);
  // Lot « Intelligence de compte » : ses expériences nomment des TIERS (un
  // ancien manager) et décrivent son parcours. On garde l'entreprise, le
  // compte, la famille de direction et l'accord — ce qui fait les
  // statistiques d'un compte —, plus le nom, la fonction, le rôle, la
  // direction exacte, l'entité ni les dates qui le désigneraient.
  const idsExperiences = (
    await db.experienceCandidat.findMany({ where: { candidatId: id }, select: { id: true } })
  ).map((ligne) => ligne.id);
  // 21/12/2026 : ses références sont des TIERS qu'il a nommés — nom, relation,
  // coordonnées et ce qu'ils ont dit. On garde le statut et l'accord (des
  // faits sans personne), on vide le reste, journal compris.
  const idsReferences = (
    await db.referenceCandidat.findMany({ where: { candidatId: id }, select: { id: true } })
  ).map((ligne) => ligne.id);
  // 23/12/2026 : ses recrutements chez un client — seules les notes parlent de lui.
  const idsRecrutementsClients = (
    await db.recrutementClient.findMany({ where: { candidatId: id }, select: { id: true } })
  ).map((ligne) => ligne.id);
  // 22/12/2026 : ses diplômes. On garde l'intitulé (« BTS électrotechnique »,
  // une statistique sans personne) ; l'école et l'année, qui situent la
  // personne, partent — journal compris.
  const idsDiplomes = (
    await db.formation.findMany({ where: { candidatId: id, nature: "DIPLOME" }, select: { id: true } })
  ).map((ligne) => ligne.id);
  const idsActionsQualite = (
    await db.actionQualite.findMany({ where: { reclamationId: { in: idsReclamations } }, select: { id: true } })
  ).map((ligne) => ligne.id);

  // 2. La base, en UNE transaction : tout ou rien.
  await db.$transaction(async (transaction) => {
    await transaction.candidat.update({
      where: { id },
      data: {
        prenom: PRENOM_ANONYME,
        nom: NOM_ANONYME,
        email: null,
        telephone: null,
        linkedinUrl: null,
        titre: null,
        competences: null,
        localisation: null,
        nationalite: null,
        // 29/12/2026 : le choix aussi — c'est la même donnée personnelle.
        nationaliteCategorie: null,
        mobiliteDetail: null,
        autorisationTravail: null,
        titreSejourJusquau: null,
        // Lot 11b : les données d'un contrat désignent la personne (adresse,
        // société de portage) ou son contrat — vidées comme le reste.
        statutCadre: null,
        contratTravail: null,
        cddFinLe: null,
        cddMotif: null,
        essaiDureeMois: null,
        essaiFinLe: null,
        essaiRenouvelleJusquAu: null,
        adressePostale: null,
        portageRaisonSociale: null,
        portageSiren: null,
        portageAdresse: null,
        syntecPosition: null,
        syntecCoefficient: null,
        levierCommentaire: null,
        notes: null,
        // 09/12/2026 : le nom libre de qui a coopté est un TIERS. Les liens
        // vers un collègue ou un consultant, eux, ne nomment personne ici.
        coopteParNom: null,
        consentementMoyen: null,
        conservationMotif: null,
        // L'adresse à laquelle l'information est partie EST une donnée
        // d'identité ; la DATE d'envoi, elle, reste : c'est la preuve.
        informationRgpdEnvoyeeA: null,
        // Les clés de rapprochement aussi : une fiche anonymisée ne doit plus
        // jamais « ressembler » à personne.
        cleTelephone: null,
        cleLinkedin: null,
        cleNom: "",
        anonymiseLe: maintenant,
        anonymiseParId: contexte.utilisateurId,
      },
    });

    await transaction.activite.updateMany({
      where: { id: { in: idsActivites } },
      // Un appel Flunter peut porter sur un candidat : sa transcription et son
      // résumé (15/12/2026) se vident comme le compte rendu.
      data: { sujet: "Échange anonymisé", compteRendu: null, transcriptFlunter: null, resumeTranscriptFlunter: null },
    });
    await transaction.tache.updateMany({
      where: { id: { in: idsTaches } },
      data: { titre: "Relance anonymisée", description: null },
    });
    await transaction.entretien.updateMany({
      where: { id: { in: idsEntretiens } },
      data: { compteRendu: "Compte rendu anonymisé" },
    });
    await transaction.positionnement.updateMany({
      where: { id: { in: idsPositionnements } },
      data: { notes: null, commentaireRefus: null },
    });
    await transaction.document.updateMany({
      where: { id: { in: idsDocuments } },
      // Le texte lu d'un CV part avec son fichier (lot « Recherche de profils »).
      data: { nomFichier: "document-anonymise", fichierEffaceLe: maintenant, texteCv: null, empreinteContenu: null },
    });
    // Lot I : ce que Claude a écrit sur cette personne part aussi — le
    // dossier rédigé (sous trigramme, mais c'est son parcours) et ses raisons
    // dans une recherche de profils. Les lignes restent : rang et date
    // servent encore au besoin, sans rien dire d'elle.
    await transaction.dossierCompetencesIa.updateMany({ where: { candidatId: id }, data: { contenu: "{}" } });
    await transaction.rechercheProfilsIaLigne.updateMany({ where: { candidatId: id }, data: { raison: null, manque: null } });
    await transaction.accordDemarrage.updateMany({
      where: { id: { in: idsAccords }, motif: { not: null } },
      data: { motif: "Motif anonymisé" },
    });
    await transaction.reclamation.updateMany({
      where: { id: { in: idsReclamations } },
      data: { titre: "Réclamation anonymisée", description: "Texte anonymisé", cause: null, motifSansSuite: null },
    });
    await transaction.pointSuivi.updateMany({
      where: { id: { in: idsPointsSuivi } },
      data: { compteRenduMission: null, compteRenduPersonne: null },
    });
    await transaction.enqueteSatisfaction.updateMany({
      where: { id: { in: idsEnquetes } },
      data: { commentaire: null },
    });
    await transaction.evaluationPrestataire.updateMany({
      where: { id: { in: idsEvaluations } },
      data: { commentaire: null },
    });
    await transaction.reponseBilan.updateMany({
      where: { id: { in: idsReponsesBilan } },
      data: { texte: "Texte anonymisé" },
    });
    await transaction.actionQualite.updateMany({
      where: { id: { in: idsActionsQualite } },
      data: { description: "Action anonymisée", commentaireVerification: null },
    });
    await transaction.experienceCandidat.updateMany({
      where: { id: { in: idsExperiences } },
      data: {
        entiteCitee: null,
        direction: null,
        debut: null,
        fin: null,
        role: null,
        interlocuteurNom: null,
        interlocuteurFonction: null,
        accordReferenceMoyen: null,
      },
    });
    await transaction.referenceCandidat.updateMany({
      where: { id: { in: idsReferences } },
      data: { nom: "Référence anonymisée", relation: null, telephone: null, email: null, note: null },
    });
    await transaction.formation.updateMany({
      where: { id: { in: idsDiplomes } },
      data: { organisme: null, annee: null },
    });
    // 23/12/2026 : ses recrutements chez un client gardent le fait et le fee
    // (le CA d'une société, une statistique sans personne) ; les notes, qui
    // parlent de lui, partent.
    await transaction.recrutementClient.updateMany({ where: { id: { in: idsRecrutementsClients } }, data: { notes: null } });

    // Le journal gardait les anciennes valeurs (un ancien email, un compte
    // rendu…) : elles sont effacées, les lignes restent — on sait toujours
    // QUI a modifié QUOI, QUAND, mais plus ce que c'était.
    await transaction.journalModification.updateMany({
      where: {
        OR: [
          { objet: "CANDIDAT", objetId: id },
          { objet: "ACTIVITE", objetId: { in: idsActivites } },
          { objet: "TACHE", objetId: { in: idsTaches } },
          { objet: "ENTRETIEN", objetId: { in: idsEntretiens } },
          { objet: "POSITIONNEMENT", objetId: { in: idsPositionnements } },
          { objet: "DOCUMENT", objetId: { in: idsDocuments } },
          { objet: "ACCORD_DEMARRAGE", objetId: { in: idsAccords } },
          { objet: "RECLAMATION", objetId: { in: idsReclamations } },
          { objet: "ACTION_QUALITE", objetId: { in: idsActionsQualite } },
          { objet: "POINT_SUIVI", objetId: { in: idsPointsSuivi } },
          { objet: "EVALUATION_PRESTATAIRE", objetId: { in: idsEvaluations } },
          { objet: "REPONSE_BILAN", objetId: { in: idsReponsesBilan } },
          { objet: "ENQUETE_SATISFACTION", objetId: { in: idsEnquetes } },
          { objet: "EXPERIENCE", objetId: { in: idsExperiences } },
          { objet: "REFERENCE_CANDIDAT", objetId: { in: idsReferences } },
          { objet: "DIPLOME", objetId: { in: idsDiplomes } },
          { objet: "RECRUTEMENT_CLIENT", objetId: { in: idsRecrutementsClients }, champ: "notes" },
        ],
      },
      data: { ancienneValeur: null, nouvelleValeur: null },
    });

    await journaliserAnonymisation(transaction, "CANDIDAT", id, contexte);
  });

  return reussite({ id, dejaAnonymise: false });
}

/**
 * Anonymise une sélection, candidat par candidat. Un refus (un consultant,
 * un fichier injoignable) n'arrête pas les autres : le bilan dit qui a été
 * anonymisé et pourquoi les autres ne l'ont pas été.
 */
export async function anonymiserSelection(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<BilanAnonymisation>> {
  const analyse = schemaSelectionCandidats.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerDroit(contexte, "gerer", "CANDIDAT");
  if (refus) return refus;

  const bilan: BilanAnonymisation = { anonymises: 0, dejaAnonymises: 0, refus: [] };
  for (const id of new Set(analyse.data.ids)) {
    const resultat = await anonymiserCandidat(id, contexte);
    if (!resultat.succes) bilan.refus.push({ id, motif: resultat.message });
    else if (resultat.donnees.dejaAnonymise) bilan.dejaAnonymises++;
    else bilan.anonymises++;
  }
  return reussite(bilan);
}
