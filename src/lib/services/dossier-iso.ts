/**
 * =============================================================================
 *  Service — le dossier ISO 9001 et la revue de direction (Q5)
 * =============================================================================
 *  Pour une période, RASSEMBLE les preuves déjà tenues par le CRM, exigence
 *  par exigence, sans rien recalculer : chaque chiffre vient de son service
 *  (règle 21) — `mesurerQualite` pour les indicateurs, les mêmes règles de
 *  visibilité que les fiches pour les lignes (`refusSurReclamation`,
 *  `vueDuPointDeSuivi`, `exigerLecture`, `peutVoirLeRh`).
 *
 *  MINIMISATION (RGPD) : le dossier prouve qu'un processus est tenu, il ne
 *  montre pas des personnes. Candidats et consultants y sont désignés par un
 *  IDENTIFIANT COURT, sans nom ni coordonnées ; les textes libres (titres,
 *  descriptions, causes, commentaires) n'en sortent que sur demande
 *  explicite. Les collaborateurs (qui a mené, qui a validé) sont nommés :
 *  c'est la preuve des responsabilités (5.3).
 *
 *  Réservé à `QUALITE_PILOTER` ; la section « Compétences » à qui porte aussi
 *  `RH_ENTRETIENS`. Chaque export écrit sa ligne `EXPORT` au journal AVANT le
 *  fichier (règle 22). Rien n'est au catalogue d'API.
 * =============================================================================
 */

import { endOfDay, startOfDay, startOfYear } from "date-fns";
import { z } from "zod";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { fonctionActive, refusFonctionEteinte } from "@/lib/interrupteurs";
import { etapeReclamation, numeroReclamation } from "@/lib/qualite";
import {
  AVEC_QUI_POINT_SUIVI,
  CONCLUSIONS_EVALUATION,
  ETAPES_RECLAMATION,
  GRAVITES_RECLAMATION,
  MOTIFS_ENQUETE,
  MOTIFS_EVALUATION,
  ORIGINES_RECLAMATION,
  SIGNAUX_POINT_SUIVI,
  STATUTS_BILAN,
  STATUTS_DOCUMENT,
  TYPES_ENTRETIEN_PARCOURS,
  TYPES_RECLAMATION,
  ETAPES_RECRUTEMENT,
  libelle,
} from "@/lib/referentiels";
import { lireInformationDocumentee } from "@/lib/services/bibliotheque";
import { moyenneDesNotes } from "@/lib/suivi";
import { formaterDate, nomComplet } from "@/lib/utils";
import {
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerLecture, exigerPermission } from "@/lib/services/droits";
import { journaliserArchivage, journaliserCreation, journaliserExport, journaliserModification } from "@/lib/services/journal";
import { mesurerQualite, type MesuresQualite } from "@/lib/services/indicateurs-qualite";
import { descendanceDe, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, RELECTURE_RECLAMATION, refusSurPersonne, refusSurReclamation, vueDuPointDeSuivi } from "@/lib/services/visibilite";

// -----------------------------------------------------------------------------
//  La période et le droit
// -----------------------------------------------------------------------------

const jour = z.preprocess(
  (valeur) => (valeur === undefined || valeur === null || valeur === "" ? undefined : valeur),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date attendue au format AAAA-MM-JJ.").optional(),
);
const schemaDossier = z.object({
  du: jour,
  au: jour,
  textes: z.preprocess((valeur) => valeur === "1" || valeur === "oui" || valeur === true, z.boolean()),
});

export type ParametresDossier = { du: Date; au: Date; textes: boolean };

function lirePeriode(entree: unknown, maintenant: Date): ParametresDossier | { erreur: z.ZodError } | { refus: string } {
  const analyse = schemaDossier.safeParse(entree ?? {});
  if (!analyse.success) return { erreur: analyse.error };
  const du = analyse.data.du ? new Date(`${analyse.data.du}T00:00:00`) : startOfYear(maintenant);
  const au = analyse.data.au ? endOfDay(new Date(`${analyse.data.au}T00:00:00`)) : endOfDay(maintenant);
  if (au < du) return { refus: "La fin de la période précède son début." };
  return { du: startOfDay(du), au, textes: analyse.data.textes };
}

/** Lire le dossier : `QUALITE_PILOTER`, et la fonction allumée. */
function refusLecture(contexte: Contexte) {
  const eteinte = refusFonctionEteinte("QUALITE_ISO");
  if (eteinte) return eteinte;
  if (!aLaPermission(contexte, "QUALITE_PILOTER")) {
    return echecDroit("Le dossier ISO 9001 est réservé à qui pilote la qualité.");
  }
  return null;
}

/** L'identifiant court d'une personne : stable, sans nom (« C-8F2K1A »). */
export function identifiantCourt(prefixe: "C" | "M", id: string): string {
  return `${prefixe}-${id.slice(-6).toUpperCase()}`;
}

// -----------------------------------------------------------------------------
//  Les sections
// -----------------------------------------------------------------------------

export type SectionDossier = {
  cle: string;
  exigence: string;
  titre: string;
  description: string;
  colonnes: string[];
  lignes: string[][];
  /** Une section qu'on ne voit pas dit pourquoi, plutôt que d'être vide. */
  reserve: string | null;
};

export type DossierIso = {
  du: Date;
  au: Date;
  textes: boolean;
  mesures: MesuresQualite;
  sections: SectionDossier[];
  piecesHorsCrm: { id: string; exigence: string; libelle: string; emplacement: string; revisionLe: Date | null }[];
  /** Les données d'entrée de la revue de direction (9.3.2), comptées sur ce que l'on voit. */
  synthese: {
    reclamationsParType: Record<string, number>;
    reclamationsParOrigine: Record<string, number>;
    reclamationsCloses: number;
    reclamationsOuvertes: number;
    actionsVerifieesEfficaces: number;
    actionsVerifieesInefficaces: number;
    evaluationsParConclusion: Record<string, number>;
    enquetes: number;
    satisfactionMoyenne: number | null;
  };
};

const date = (valeur: Date | null | undefined) => (valeur ? formaterDate(valeur) : "");
const PERSONNE = { select: { prenom: true, nom: true } } as const;
const nom = (personne: { prenom: string; nom: string } | null | undefined) => (personne ? nomComplet(personne.prenom, personne.nom) : "");

async function construireDossier(p: ParametresDossier, contexte: Contexte, maintenant: Date): Promise<DossierIso> {
  const { du, au, textes } = p;
  const perimetre = await perimetreDe(contexte, { partages: false });
  const porteurs = perimetre.total ? null : [...perimetre.utilisateurIds];

  const [mesures, reclamations, points, enquetes, evaluations, passages, pointsHebdo, pieces] = await Promise.all([
    mesurerQualite({ porteurs, debut: du, fin: au, maintenant }),
    db.reclamation.findMany({
      where: { ...ACTIF, constateeLe: { lte: au }, OR: [{ clotureLe: null }, { clotureLe: { gte: du } }] },
      orderBy: { numero: "asc" },
      include: {
        ...RELECTURE_RECLAMATION,
        pilote: PERSONNE,
        actions: { where: ACTIF, select: { responsableId: true, realiseeLe: true, efficaciteVerifieeLe: true, efficace: true, echeanceLe: true, archiveLe: true } },
      },
    }),
    db.pointSuivi.findMany({
      where: { ...ACTIF, faitLe: { gte: du, lte: au } },
      orderBy: { faitLe: "asc" },
      include: {
        menePar: PERSONNE,
        mission: { select: { id: true, proprietaireId: true, entite: true, compteId: true } },
        candidat: { select: { id: true, statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } },
      },
    }),
    db.enqueteSatisfaction.findMany({
      where: { ...ACTIF, reponduLe: { gte: du, lte: au } },
      orderBy: { reponduLe: "asc" },
      include: { mission: { select: { id: true, proprietaireId: true, entite: true, compteId: true, compte: { select: { nom: true } } } } },
    }),
    db.evaluationPrestataire.findMany({
      where: { ...ACTIF, evalueeLe: { gte: du, lte: au } },
      orderBy: { evalueeLe: "asc" },
      include: {
        evaluateur: PERSONNE,
        notes: { select: { note: true } },
        candidat: { select: { id: true, statut: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT } },
      },
    }),
    db.journalModification.findMany({
      where: { objet: "CANDIDAT", champ: "etape", creeLe: { gte: du, lte: au } },
      orderBy: { creeLe: "asc" },
      select: { objetId: true, creeLe: true, ancienneValeur: true, nouvelleValeur: true, auteur: PERSONNE },
    }),
    contexte.utilisateurId
      ? descendanceDe(contexte.utilisateurId).then((ligne) =>
          db.pointHebdo.findMany({
            where: { valideLe: { gte: du, lte: au }, utilisateurId: { in: ligne } },
            orderBy: { valideLe: "asc" },
            select: { semaine: true, valideLe: true, utilisateur: PERSONNE, validePar: PERSONNE },
          }),
        )
      : Promise.resolve([]),
    db.pieceDossierIso.findMany({ where: ACTIF, orderBy: [{ exigence: "asc" }, { libelle: "asc" }] }),
  ]);

  const sections: SectionDossier[] = [];

  sections.push({
    cle: "objectifs",
    exigence: "6.2 / 9.1.3",
    titre: "Indicateurs qualité",
    description: "Mesurés sur la période, périmètre de qui exporte. Définitions : docs/VISION.md § 4 bis.",
    colonnes: ["Indicateur", "Valeur", "Base"],
    lignes: [
      ["Satisfaction client moyenne (/5)", mesures.satisfactionCentiemes === null ? "" : (mesures.satisfactionCentiemes / 100).toFixed(2), `${mesures.reponses} réponse(s)`],
      ["Taux de renouvellement (%)", mesures.renouvellementCentiemes === null ? "" : (mesures.renouvellementCentiemes / 100).toFixed(1), `${mesures.missionsAEcheance} mission(s) à échéance`],
      ["Délai jusqu'au premier CV (jours, médiane)", mesures.delaiPremierCvJours === null ? "" : String(mesures.delaiPremierCvJours), `${mesures.besoinsServis} besoin(s) servi(s)`],
      ["Réclamations ouvertes en fin de période", String(mesures.reclamationsOuvertes), ""],
      ["Actions correctives en retard", String(mesures.actionsEnRetard), ""],
      ["Points de suivi en retard (aujourd'hui)", String(mesures.pointsSuiviEnRetard), ""],
    ],
    reserve: null,
  });

  const visibles = reclamations.filter((r) => refusSurReclamation(contexte, perimetre, r) === null);
  sections.push({
    cle: "reclamations",
    exigence: "8.7 / 10.2",
    titre: "Registre des réclamations et actions",
    description: "Réclamations ouvertes pendant la période ou closes pendant la période.",
    colonnes: [
      "Numéro", "Type", "Origine", "Gravité", "Constatée le", "Étape", "Pilote", "Actions", "Actions vérifiées efficaces", "Close le",
      ...(textes ? ["Titre", "Description", "Cause"] : []),
    ],
    lignes: visibles.map((r) => [
      numeroReclamation(r.numero),
      libelle(TYPES_RECLAMATION, r.type),
      libelle(ORIGINES_RECLAMATION, r.origine),
      libelle(GRAVITES_RECLAMATION, r.gravite),
      date(r.constateeLe),
      libelle(ETAPES_RECLAMATION, etapeReclamation(r, r.actions)),
      nom(r.pilote),
      String(r.actions.length),
      String(r.actions.filter((a) => a.efficace === true).length),
      date(r.clotureLe),
      ...(textes ? [r.titre, r.description, r.cause ?? ""] : []),
    ]),
    reserve: null,
  });

  sections.push({
    cle: "suivi",
    exigence: "8.5.1",
    titre: "Points de suivi de mission",
    description: "Points tenus sur la période. Consultant et mission désignés par un identifiant court.",
    colonnes: ["Date", "Avec qui", "Consultant", "Mission", "Signal", "Mené par", ...(textes ? ["Compte rendu"] : [])],
    lignes: points
      .map((point) => ({ point, vue: vueDuPointDeSuivi(contexte, perimetre, point) }))
      .filter(({ vue }) => vue !== null)
      .map(({ point, vue }) => [
        date(point.faitLe),
        libelle(AVEC_QUI_POINT_SUIVI, point.avecQui),
        identifiantCourt("C", point.candidatId),
        point.missionId ? (vue === "COMPLETE" ? identifiantCourt("M", point.missionId) : "hors périmètre") : "intercontrat",
        libelle(SIGNAUX_POINT_SUIVI, point.signal),
        nom(point.menePar),
        ...(textes ? [[vue === "COMPLETE" ? point.compteRenduMission : null, point.compteRenduPersonne].filter(Boolean).join(" — ")] : []),
      ]),
    reserve: null,
  });

  const enquetesVisibles = enquetes.filter((e) => exigerLecture(contexte, "MISSION", e.mission, perimetre) === null);
  sections.push({
    cle: "satisfaction",
    exigence: "9.1.2",
    titre: "Enquêtes de satisfaction",
    description: `Réponses recueillies sur la période — moyenne ${moyenneDesNotes(enquetesVisibles.map((e) => e.note))?.toLocaleString("fr-FR") ?? "—"} / 5.`,
    colonnes: ["Date", "Client", "Mission", "Motif", "Note /5", ...(textes ? ["Commentaire"] : [])],
    lignes: enquetesVisibles.map((e) => [
      date(e.reponduLe),
      e.mission.compte.nom,
      identifiantCourt("M", e.mission.id),
      libelle(MOTIFS_ENQUETE, e.motif),
      String(e.note),
      ...(textes ? [e.commentaire ?? ""] : []),
    ]),
    reserve: null,
  });

  sections.push({
    cle: "prestataires",
    exigence: "8.4",
    titre: "Évaluations des prestataires",
    description: "Freelances et portés, évalués en fin de mission et chaque année.",
    colonnes: ["Date", "Prestataire", "Motif", "Moyenne /5", "Conclusion", "Évalué par"],
    lignes: evaluations
      .filter((e) => refusSurPersonne(contexte, perimetre, e.candidat) === null)
      .map((e) => [
        date(e.evalueeLe),
        identifiantCourt("C", e.candidatId),
        libelle(MOTIFS_EVALUATION, e.motif),
        moyenneDesNotes(e.notes.map((n) => n.note))?.toLocaleString("fr-FR") ?? "",
        libelle(CONCLUSIONS_EVALUATION, e.conclusion),
        nom(e.evaluateur),
      ]),
    reserve: null,
  });

  sections.push(await sectionCompetences(du, au, contexte));
  sections.push(await sectionInformationDocumentee(du, au, contexte));

  sections.push({
    cle: "recrutement",
    exigence: "8.1 / 7.2",
    titre: "Journal du processus de recrutement",
    description: "Chaque passage d'étape d'un candidat, daté, avec son auteur. Candidat désigné par un identifiant court.",
    colonnes: ["Date", "Candidat", "De", "Vers", "Par"],
    lignes: passages.map((ligne) => [
      date(ligne.creeLe),
      identifiantCourt("C", ligne.objetId),
      ligne.ancienneValeur ? libelle(ETAPES_RECRUTEMENT, ligne.ancienneValeur) : "",
      ligne.nouvelleValeur ? libelle(ETAPES_RECRUTEMENT, ligne.nouvelleValeur) : "",
      nom(ligne.auteur),
    ]),
    reserve: null,
  });

  sections.push({
    cle: "points-hebdo",
    exigence: "5.1 / 9.1.3",
    titre: "Points hebdo validés",
    description: "Les points de la semaine validés par la ligne hiérarchique, dans votre descendance.",
    colonnes: ["Semaine du", "Collaborateur", "Validé le", "Par"],
    lignes: pointsHebdo.map((point) => [point.semaine, nom(point.utilisateur), date(point.valideLe), nom(point.validePar)]),
    reserve: null,
  });

  const compter = <T,>(liste: readonly T[], cle: (element: T) => string) =>
    liste.reduce<Record<string, number>>((total, element) => ({ ...total, [cle(element)]: (total[cle(element)] ?? 0) + 1 }), {});
  const actions = visibles.flatMap((r) => r.actions);
  const evaluationsVisibles = evaluations.filter((e) => refusSurPersonne(contexte, perimetre, e.candidat) === null);
  return {
    du,
    au,
    textes,
    mesures,
    sections,
    piecesHorsCrm: pieces,
    synthese: {
      reclamationsParType: compter(visibles, (r) => r.type),
      reclamationsParOrigine: compter(visibles, (r) => r.origine),
      reclamationsCloses: visibles.filter((r) => r.statut === "CLOSE" || r.statut === "SANS_SUITE").length,
      reclamationsOuvertes: visibles.filter((r) => r.statut === "OUVERTE" || r.statut === "ANALYSEE").length,
      actionsVerifieesEfficaces: actions.filter((a) => a.efficace === true).length,
      actionsVerifieesInefficaces: actions.filter((a) => a.efficace === false).length,
      evaluationsParConclusion: compter(evaluationsVisibles, (e) => e.conclusion),
      enquetes: enquetesVisibles.length,
      satisfactionMoyenne: moyenneDesNotes(enquetesVisibles.map((e) => e.note)),
    },
  };
}

/**
 * Section 7.5 (lot 11a) : les modèles en vigueur — code, version, indice,
 * date —, puis le décompte des documents déposés sur la période, par
 * processus et statut. Relu dans la bibliothèque, jamais recalculé ici
 * (règle 42) ; les documents comptés sont ceux que l'on voit.
 */
async function sectionInformationDocumentee(du: Date, au: Date, contexte: Contexte): Promise<SectionDossier> {
  const base = {
    cle: "information-documentee",
    exigence: "7.5",
    titre: "Maîtrise des informations documentées",
    description:
      "Les modèles en vigueur de la bibliothèque, puis les documents déposés sur la période, comptés par processus et statut (ceux que vous voyez).",
    colonnes: ["Quoi", "Code", "Intitulé ou processus", "Version ou statut", "Date ou nombre"],
  };
  const lu = await lireInformationDocumentee(du, au, contexte);
  if (!lu) return { ...base, lignes: [], reserve: "Fonction éteinte ici." };
  return {
    ...base,
    reserve: null,
    lignes: [
      ...lu.modeles.map((m) => [
        `Modèle · ${m.societe.nom}`,
        m.code ?? "à codifier",
        m.intitule,
        m.enVigueur ? `v${m.enVigueur.numero}${m.enVigueur.indiceIso ? ` (${m.enVigueur.indiceIso})` : ""}` : "",
        date(m.enVigueur?.deposeLe),
      ]),
      ...lu.decompte.map((ligne) => [
        "Documents déposés",
        "",
        ligne.processusCode ?? "non classés",
        ligne.statut ? libelle(STATUTS_DOCUMENT, ligne.statut) : "sans statut",
        String(ligne.nombre),
      ]),
    ],
  };
}

/** Section 7.2 : des DATES et des ÉTATS, jamais le contenu d'un bilan ; réservée à `RH_ENTRETIENS`. */
async function sectionCompetences(du: Date, au: Date, contexte: Contexte): Promise<SectionDossier> {
  const base = {
    cle: "competences",
    exigence: "7.2",
    titre: "Compétences : bilans, entretiens de parcours, formations",
    description: "Dates et états seulement — aucun texte de bilan. Personne désignée par un identifiant court.",
    colonnes: ["Quoi", "Personne", "Date", "État"],
  };
  if (!fonctionActive("BILANS_RH")) return { ...base, lignes: [], reserve: "Fonction éteinte ici." };
  if (!aLaPermission(contexte, "RH_ENTRETIENS")) return { ...base, lignes: [], reserve: "Réservé à qui porte « Bilans, entretiens et formations de tous »." };
  const qui = (ligne: { utilisateurId: string | null; candidatId: string | null }) =>
    ligne.utilisateurId ? identifiantCourt("C", ligne.utilisateurId) : identifiantCourt("C", ligne.candidatId!);
  const [bilans, entretiens, formations] = await Promise.all([
    db.bilanAnnuel.findMany({
      where: { OR: [{ valideResponsableLe: { gte: du, lte: au } }, { soumisLe: { gte: du, lte: au } }] },
      select: { utilisateurId: true, candidatId: true, annee: true, statut: true, valideResponsableLe: true, soumisLe: true },
    }),
    db.entretienParcours.findMany({ where: { ...ACTIF, tenuLe: { gte: du, lte: au } }, select: { utilisateurId: true, candidatId: true, type: true, tenuLe: true } }),
    db.formation.findMany({ where: { ...ACTIF, debutLe: { gte: du, lte: au } }, select: { utilisateurId: true, candidatId: true, debutLe: true, obligatoire: true, dureeHeures: true } }),
  ]);
  return {
    ...base,
    reserve: null,
    lignes: [
      ...bilans.map((b) => [`Bilan ${b.annee}`, qui(b), date(b.valideResponsableLe ?? b.soumisLe), libelle(STATUTS_BILAN, b.statut)]),
      ...entretiens.map((e) => [libelle(TYPES_ENTRETIEN_PARCOURS, e.type), qui(e), date(e.tenuLe), "Tenu"]),
      ...formations.map((f) => [f.obligatoire ? "Formation obligatoire" : "Formation", qui(f), date(f.debutLe), f.dureeHeures ? `${f.dureeHeures} h` : ""]),
    ],
  };
}

export async function lireDossierIso(entree: unknown, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<DossierIso>> {
  const refus = refusLecture(contexte);
  if (refus) return refus;
  const periode = lirePeriode(entree, maintenant);
  if ("erreur" in periode) return echecValidation(periode.erreur);
  if ("refus" in periode) return echecEtat(periode.refus);
  return reussite(await construireDossier(periode, contexte, maintenant));
}

/**
 * L'export : la ligne `EXPORT` est écrite AVANT de rendre les données
 * (règle 22) — un fichier sorti sans trace serait la seule porte muette.
 */
export async function exporterDossierIso(entree: unknown, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<DossierIso>> {
  const refus = refusLecture(contexte);
  if (refus) return refus;
  const periode = lirePeriode(entree, maintenant);
  if ("erreur" in periode) return echecValidation(periode.erreur);
  if ("refus" in periode) return echecEtat(periode.refus);
  const lecteur = { ...contexte, utilisateurId: contexte.observateur?.utilisateurId ?? contexte.utilisateurId };
  await journaliserExport(db, "DOSSIER_ISO", `${formaterDate(periode.du)} → ${formaterDate(periode.au)}${periode.textes ? " (avec les textes)" : ""}`, lecteur);
  return reussite(await construireDossier(periode, contexte, maintenant));
}

// -----------------------------------------------------------------------------
//  Les pièces hors CRM
// -----------------------------------------------------------------------------

const schemaPiece = z.object({
  exigence: z.preprocess((v) => v ?? "", z.string().trim().min(1, "L'exigence est obligatoire (« 5.2 »).").max(20)),
  libelle: z.preprocess((v) => v ?? "", z.string().trim().min(2, "Nommez la pièce.").max(200)),
  emplacement: z.preprocess((v) => v ?? "", z.string().trim().min(2, "Dites où la trouver.").max(500)),
  revisionLe: z.preprocess(
    (v) => (v === undefined || v === null || v === "" ? null : v),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide.").transform((v) => new Date(`${v}T00:00:00`)).nullable(),
  ),
});

export async function enregistrerPieceDossier(entree: unknown, contexte: Contexte, id?: string): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("QUALITE_ISO");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "QUALITE_PILOTER");
  if (refus) return refus;
  const analyse = schemaPiece.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  if (id) {
    const avant = await db.pieceDossierIso.findUnique({ where: { id } });
    if (!avant) return echecIntrouvable("Cette pièce est introuvable.");
    await db.$transaction(async (transaction) => {
      const apres = await transaction.pieceDossierIso.update({ where: { id }, data: { ...analyse.data, modifieParId: contexte.utilisateurId } });
      await journaliserModification(transaction, "PIECE_DOSSIER_ISO", id, avant, apres, contexte);
    });
    return reussite({ id });
  }
  const creee = await db.$transaction(async (transaction) => {
    const piece = await transaction.pieceDossierIso.create({ data: { ...analyse.data, modifieParId: contexte.utilisateurId }, select: { id: true } });
    await journaliserCreation(transaction, "PIECE_DOSSIER_ISO", piece.id, contexte);
    return piece;
  });
  return reussite(creee);
}

export async function archiverPieceDossier(id: string, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("QUALITE_ISO");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "QUALITE_PILOTER");
  if (refus) return refus;
  const piece = await db.pieceDossierIso.findUnique({ where: { id }, select: { archiveLe: true } });
  if (!piece) return echecIntrouvable("Cette pièce est introuvable.");
  if (piece.archiveLe) return reussite({ id });
  await db.$transaction(async (transaction) => {
    await transaction.pieceDossierIso.update({ where: { id }, data: { archiveLe: maintenant, archiveParId: contexte.utilisateurId } });
    await journaliserArchivage(transaction, "PIECE_DOSSIER_ISO", id, "ARCHIVAGE", contexte);
  });
  return reussite({ id });
}
