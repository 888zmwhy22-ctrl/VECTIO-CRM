/**
 * =============================================================================
 *  Service — Export des données d'une personne (audit I7, droit d'accès RGPD)
 * =============================================================================
 *  « Tout ce que le CRM détient sur cette personne », pour répondre à une
 *  demande d'accès ou de portabilité (articles 15 et 20) dans le mois légal.
 *  Trois genres : un CANDIDAT (un consultant est un candidat devenu
 *  consultant : même fiche), un CONTACT, un COLLABORATEUR.
 *
 *  CE QUI DÉCIDE :
 *    - la permission `EXPORTER_DONNEES_PERSONNE` (donnée au départ aux
 *      habilitations qui portent `GERER_RGPD`) — par `exigerPermission`, donc
 *      refusée en « voir comme » : l'export écrit une ligne au journal ;
 *    - le PÉRIMÈTRE, comme la fiche : une personne qu'on ne voit pas à
 *      l'écran ne s'exporte pas (règles 17 et 32) ;
 *    - la RÉMUNÉRATION suit la règle 19 (`visibiliteFinanciere`) : si celui
 *      qui exporte ne voit pas ce salaire, il n'est pas dans l'archive, et
 *      l'archive LE DIT (« non inclus ») — une archive incomplète qui se tait
 *      ferait croire à une réponse complète.
 *
 *  CE QUI N'Y EST PAS : les données d'un TIERS (l'interlocuteur cité dans une
 *  expérience, les autres candidats d'un besoin), et les chiffres de Vectio
 *  qui ne sont pas des données de la personne (TJM vendu, marge).
 *
 *  LA TRACE PART AVANT LE FICHIER : une ligne `EXPORT` sur la fiche
 *  (Administration › Traces d'accès). Le service ne rend que des DONNÉES ; la
 *  mise en archive (HTML lisible + JSON + pièces) est pure, dans
 *  `src/lib/export-personne.ts`.
 * =============================================================================
 */

import { libelleDeSource, lireSourcesCandidat } from "@/lib/services/sources-candidat";
import { z } from "zod";
import { db } from "@/lib/db";
import { decrireChamp, formaterValeurJournal } from "@/lib/journal";
import { filtreContacts } from "@/lib/perimetre";
import {
  ACTIONS_JOURNAL,
  DELAIS_DISPONIBILITE,
  NATIONALITES,
  OBJETS_JOURNALISES,
  STATUTS_CONTACT,
  STATUTS_MISSION,
  STATUTS_TACHE,
  TYPES_ACTIVITE,
  TYPES_DOCUMENT,
  libelle,
} from "@/lib/referentiels";
import { euros } from "@/lib/baremes";
import { nomComplet } from "@/lib/utils";
import { stockageDocuments } from "@/lib/documents/stockage";
import {
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { estChampSensible, exigerLecture, exigerPermission } from "@/lib/services/droits";
import { journaliserExport } from "@/lib/services/journal";
import { perimetreDe } from "@/lib/services/perimetre";
import {
  ficheFinanciereDe,
  MISSIONS_QUI_OCCUPENT,
  refusSurPersonne,
  visibiliteFinanciere,
  remunerationRecrutementVisible,
} from "@/lib/services/visibilite";

export const GENRES_EXPORT = ["CANDIDAT", "CONTACT", "UTILISATEUR"] as const;
export type GenreExport = (typeof GENRES_EXPORT)[number];

const schemaExport = z.object({
  genre: z.enum(GENRES_EXPORT),
  id: z.string().trim().min(1),
});

export type ValeurExport = string | number | boolean | null;
export type LigneExport = Record<string, ValeurExport>;
export type SectionExport = { cle: string; titre: string; lignes: LigneExport[] };
export type FichierExport = { chemin: string; contenu: Uint8Array };

export type ExportPersonne = {
  genre: GenreExport;
  /** Le nom de la personne, tel que la fiche le porte. */
  personne: string;
  produitLe: Date;
  produitPar: string;
  sections: SectionExport[];
  fichiers: FichierExport[];
  /** Ce qui manque, et pourquoi : l'archive le dit plutôt que de se taire. */
  nonInclus: string[];
};

// -----------------------------------------------------------------------------
//  Mise en forme des valeurs : lisibles par la personne, pas par un développeur
// -----------------------------------------------------------------------------

/** Une date : « AAAA-MM-JJ » (ou avec l'heure), lisible ET triable. */
function date(valeur: Date | null | undefined, avecHeure = false): string | null {
  if (!valeur) return null;
  const iso = valeur.toISOString();
  return avecHeure ? `${iso.slice(0, 10)} ${valeur.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : iso.slice(0, 10);
}

function montant(centimes: number | null | undefined): string | null {
  return centimes === null || centimes === undefined ? null : euros(centimes);
}

function personneDe(utilisateur: { prenom: string; nom: string } | null | undefined): string | null {
  return utilisateur ? nomComplet(utilisateur.prenom, utilisateur.nom) : null;
}

const NOM = { select: { prenom: true, nom: true } } as const;

// -----------------------------------------------------------------------------
//  Le journal : chaque modification des fiches de la personne
// -----------------------------------------------------------------------------

async function sectionJournal(
  references: { objet: string; ids: string[] }[],
  salaireVisible: boolean,
): Promise<SectionExport> {
  const clauses = references.filter((r) => r.ids.length > 0).map((r) => ({ objet: r.objet, objetId: { in: r.ids } }));
  const lignes =
    clauses.length === 0
      ? []
      : await db.journalModification.findMany({
          where: { OR: clauses },
          orderBy: { creeLe: "asc" },
          include: { auteur: NOM },
        });
  return {
    cle: "journal",
    titre: "Historique des modifications",
    lignes: lignes.map((ligne) => {
      const description = ligne.champ ? decrireChamp(ligne.objet, ligne.champ) : null;
      const masquer = !salaireVisible && estChampSensible(ligne.champ);
      const valeur = (brute: string | null) =>
        masquer ? "réservé" : description ? formaterValeurJournal(description, brute, new Map()) : brute;
      return {
        Date: date(ligne.creeLe, true),
        Fiche: libelle(OBJETS_JOURNALISES, ligne.objet),
        Action: libelle(ACTIONS_JOURNAL, ligne.action),
        Champ: description?.libelle ?? null,
        "Ancienne valeur": valeur(ligne.ancienneValeur),
        "Nouvelle valeur": valeur(ligne.nouvelleValeur),
        Auteur: personneDe(ligne.auteur) ?? "Système",
      };
    }),
  };
}

// -----------------------------------------------------------------------------
//  Les échanges et les tâches, communs aux candidats et aux contacts
// -----------------------------------------------------------------------------

type Echange = {
  type: string;
  sens: string | null;
  sujet: string;
  compteRendu: string | null;
  /** Ce que la personne a dit lors d'un appel Flunter (15/12/2026) : son droit d'accès le couvre. */
  transcriptFlunter: string | null;
  resumeTranscriptFlunter: string | null;
  dateActivite: Date;
  auteur: { prenom: string; nom: string } | null;
};

function sectionEchanges(echanges: Echange[]): SectionExport {
  return {
    cle: "echanges",
    titre: "Échanges",
    lignes: echanges.map((e) => ({
      Date: date(e.dateActivite, true),
      Type: libelle(TYPES_ACTIVITE, e.type),
      Sens: e.sens,
      Sujet: e.sujet,
      "Compte rendu": e.compteRendu,
      "Transcription Flunter": e.transcriptFlunter,
      "Résumé de la transcription": e.resumeTranscriptFlunter,
      "Saisi par": personneDe(e.auteur),
    })),
  };
}

type TacheLue = { titre: string; description: string | null; echeanceLe: Date; statut: string; assigneA: { prenom: string; nom: string } | null };

function sectionTaches(taches: TacheLue[]): SectionExport {
  return {
    cle: "taches",
    titre: "Tâches et relances",
    lignes: taches.map((t) => ({
      Échéance: date(t.echeanceLe),
      Titre: t.titre,
      Description: t.description,
      Statut: libelle(STATUTS_TACHE, t.statut),
      "Confiée à": personneDe(t.assigneA),
    })),
  };
}

// -----------------------------------------------------------------------------
//  Un candidat, ou un consultant
// -----------------------------------------------------------------------------

async function exporterCandidat(id: string, contexte: Contexte): Promise<ResultatService<Omit<ExportPersonne, "produitLe" | "produitPar">>> {
  const perimetre = await perimetreDe(contexte);
  const candidat = await db.candidat.findUnique({
    where: { id },
    include: {
      missions: MISSIONS_QUI_OCCUPENT,
      proprietaire: NOM,
      manager: NOM,
      sourcePar: NOM,
      coopteParUtilisateur: NOM,
      coopteParCandidat: { select: { prenom: true, nom: true } },
    },
  });
  if (!candidat) return echecIntrouvable("Cette personne n'existe pas.");
  const refus = refusSurPersonne(contexte, perimetre, candidat);
  if (refus) return refus;

  const visibilite = visibiliteFinanciere(contexte, perimetre);
  const ficheFinanciere = await ficheFinanciereDe(candidat);
  const salaireVisible = visibilite.pour(ficheFinanciere);
  // Lot 15 : prétention et Propal suivent leur case, ici comme sur la fiche.
  const recrutementVisible = remunerationRecrutementVisible(contexte, visibilite, candidat, ficheFinanciere);
  const nonInclus: string[] = [];
  if (!salaireVisible && (candidat.salaireAnnuelCentimes !== null || candidat.consultantDepuisLe)) {
    nonInclus.push(
      "La rémunération et son historique : votre habilitation ne voit pas ce salaire (règle 19). Faites produire l'export par une personne qui le voit, ou ajoutez-la à la main.",
    );
  }

  const [activites, taches, entretiens, positionnements, missions, documents, experiences, pointsSuivi, evaluations, bilans, entretiensParcours, formations, cra, references, recrutementsClients] =
    await Promise.all([
      db.activite.findMany({ where: { candidatId: id }, orderBy: { dateActivite: "asc" }, include: { auteur: NOM } }),
      db.tache.findMany({ where: { candidatId: id }, orderBy: { echeanceLe: "asc" }, include: { assigneA: NOM } }),
      db.entretien.findMany({ where: { candidatId: id }, orderBy: { dateEntretien: "asc" }, include: { intervieweur: NOM } }),
      db.positionnement.findMany({
        where: { candidatId: id },
        orderBy: { creeLe: "asc" },
        include: { besoin: { select: { titre: true, compte: { select: { nom: true } } } } },
      }),
      db.mission.findMany({
        where: { candidatId: id },
        orderBy: { demarragePrevuLe: "asc" },
        include: { compte: { select: { nom: true } }, proprietaire: NOM },
      }),
      db.document.findMany({
        where: { candidatId: id },
        orderBy: { creeLe: "asc" },
        include: { mission: { select: { id: true, proprietaireId: true, entite: true, compteId: true } } },
      }),
      db.experienceCandidat.findMany({ where: { candidatId: id }, orderBy: { creeLe: "asc" } }),
      db.pointSuivi.findMany({ where: { candidatId: id }, orderBy: { faitLe: "asc" }, include: { menePar: NOM } }),
      db.evaluationPrestataire.findMany({ where: { candidatId: id }, orderBy: { evalueeLe: "asc" } }),
      db.bilanAnnuel.findMany({ where: { candidatId: id }, orderBy: { annee: "asc" }, include: { reponses: { select: { texte: true } } } }),
      db.entretienParcours.findMany({ where: { candidatId: id }, orderBy: { tenuLe: "asc" } }),
      db.formation.findMany({ where: { candidatId: id }, orderBy: { debutLe: "asc" } }),
      db.craMensuel.findMany({ where: { candidatId: id }, orderBy: { mois: "asc" } }),
      // 21/12/2026 : les références qu'il a données.
      db.referenceCandidat.findMany({ where: { candidatId: id, supprimeLe: null }, orderBy: { creeLe: "asc" } }),
      // 23/12/2026 : ses recrutements chez un client (chasse de tête).
      db.recrutementClient.findMany({
        where: { candidatId: id },
        orderBy: { creeLe: "asc" },
        select: { poste: true, statut: true, recruteLe: true, salaireRecruteCentimes: true, compte: { select: { nom: true } } },
      }),
    ]);

  // Lot I : ce que Claude a écrit sur cette personne — ses dossiers rédigés
  // et ses places dans les recherches de profils.
  const [dossiersIa, lignesRechercheIa] = await Promise.all([
    db.dossierCompetencesIa.findMany({
      where: { candidatId: id },
      orderBy: { creeLe: "asc" },
      select: { creeLe: true, contenu: true, besoin: { select: { titre: true } } },
    }),
    db.rechercheProfilsIaLigne.findMany({
      where: { candidatId: id },
      orderBy: { recherche: { faiteLe: "asc" } },
      select: { rang: true, raison: true, manque: true, recherche: { select: { faiteLe: true, besoin: { select: { titre: true } } } } },
    }),
  ]);

  const fiche: LigneExport = {
    Prénom: candidat.prenom,
    Nom: candidat.nom,
    Email: candidat.email,
    Téléphone: candidat.telephone,
    LinkedIn: candidat.linkedinUrl,
    Titre: candidat.titre,
    Compétences: candidat.competences,
    Séniorité: candidat.seniorite,
    "Années d'expérience": candidat.anneesExperience,
    Localisation: candidat.localisation,
    Nationalité: candidat.nationaliteCategorie ? libelle(NATIONALITES, candidat.nationaliteCategorie) : null,
    "Nationalité (texte d'origine)": candidat.nationalite,
    Mobilité: candidat.mobilite,
    "Précision sur la mobilité": candidat.mobiliteDetail,
    Télétravail: candidat.teletravail,
    "Délai de disponibilité": candidat.delaiDisponibilite
      ? libelle(DELAIS_DISPONIBILITE, candidat.delaiDisponibilite)
      : null,
    "Disponible le": date(candidat.disponibleLe),
    "Autorisation de travail": candidat.autorisationTravail,
    "Titre de séjour jusqu'au": date(candidat.titreSejourJusquau),
    "Type de contrat souhaité": candidat.typeContrat,
    "Prétention salariale (brut annuel)": recrutementVisible ? montant(candidat.pretentionSalaireCentimes) : null,
    "Prétention (TJM, €/jour)": recrutementVisible ? candidat.pretentionTjm : null,
    "Leviers (commentaire)": candidat.levierCommentaire,
    Étape: candidat.etape,
    Statut: candidat.statut,
    "Proposition : contrat": candidat.propositionContrat,
    "Proposition : salaire (brut annuel)": recrutementVisible ? montant(candidat.propositionSalaireCentimes) : null,
    "Proposition : TJM (€/jour)": recrutementVisible ? candidat.propositionTjm : null,
    "Proposition faite le": date(candidat.propositionLe),
    "Consultant depuis le": date(candidat.consultantDepuisLe),
    "Entré le": date(candidat.entreeLe),
    Manager: personneDe(candidat.manager),
    "Rémunération (brut annuel)": salaireVisible ? montant(candidat.salaireAnnuelCentimes) : null,
    // Lot 11b : les données d'un contrat (jamais la naissance ni la sécurité sociale, D3).
    "Cadre / non cadre": candidat.statutCadre,
    "Contrat de travail": candidat.contratTravail,
    "Fin du CDD": date(candidat.cddFinLe),
    "Motif du CDD": candidat.cddMotif,
    "Période d'essai (mois)": candidat.essaiDureeMois,
    "Fin de la période d'essai": date(candidat.essaiFinLe),
    "Période d'essai renouvelée jusqu'au": date(candidat.essaiRenouvelleJusquAu),
    "Adresse postale": candidat.adressePostale,
    "Société de portage": candidat.portageRaisonSociale,
    "SIREN de la société de portage": candidat.portageSiren,
    "Adresse de la société de portage": candidat.portageAdresse,
    "Position Syntec": candidat.syntecPosition,
    "Coefficient Syntec": candidat.syntecCoefficient,
    Notes: candidat.notes,
    "Suivi par": personneDe(candidat.proprietaire),
    "Source de la donnée": libelleDeSource(candidat.source, await lireSourcesCandidat()),
    "Sourcé par": personneDe(candidat.sourcePar),
    "Coopté par":
      personneDe(candidat.coopteParUtilisateur) ??
      (candidat.coopteParCandidat ? `${candidat.coopteParCandidat.prenom} ${candidat.coopteParCandidat.nom}`.trim() : null) ??
      candidat.coopteParNom,
    "Collectée le": date(candidat.dateCollecte),
    "Opposition": candidat.optOut,
    "Opposition le": date(candidat.optOutLe),
    "Information RGPD envoyée le": date(candidat.informationRgpdEnvoyeeLe),
    "Information RGPD envoyée à": candidat.informationRgpdEnvoyeeA,
    "Consentement le": date(candidat.consentementLe),
    "Consentement (moyen)": candidat.consentementMoyen,
    "Conservation jusqu'au": date(candidat.conservationJusquau),
    "Créée le": date(candidat.creeLe, true),
    "Anonymisée le": date(candidat.anonymiseLe),
  };

  // Les pièces : seulement celles qu'on voit (une pièce de mission suit la
  // mission), et seulement celles dont le fichier existe encore.
  const stockage = stockageDocuments();
  const fichiers: FichierExport[] = [];
  const lignesDocuments: LigneExport[] = [];
  for (const document of documents) {
    const refusMission = document.missionId ? exigerLecture(contexte, "MISSION", document.mission ?? undefined, perimetre) : null;
    let inclus = "non";
    if (refusMission) {
      nonInclus.push(`Le fichier « ${document.nomFichier} » : pièce d'une mission hors de votre périmètre.`);
    } else if (document.fichierEffaceLe) {
      inclus = "fichier effacé";
    } else {
      try {
        const chemin = `documents/${String(lignesDocuments.length + 1).padStart(2, "0")}-${nomDeFichierSur(document.nomFichier)}`;
        fichiers.push({ chemin, contenu: await stockage.lire(document.cleStockage) });
        inclus = chemin;
      } catch {
        nonInclus.push(`Le fichier « ${document.nomFichier} » : le stockage ne l'a pas rendu. Réessayez plus tard.`);
      }
    }
    lignesDocuments.push({
      "Déposé le": date(document.creeLe, true),
      Type: libelle(TYPES_DOCUMENT, document.type),
      Fichier: document.nomFichier,
      "Dans l'archive": inclus,
      "Archivé le": date(document.archiveLe),
    });
  }

  const journal = await sectionJournal(
    [
      { objet: "CANDIDAT", ids: [id] },
      { objet: "ACTIVITE", ids: activites.map((l) => l.id) },
      { objet: "TACHE", ids: taches.map((l) => l.id) },
      { objet: "ENTRETIEN", ids: entretiens.map((l) => l.id) },
      { objet: "POSITIONNEMENT", ids: positionnements.map((l) => l.id) },
      { objet: "DOCUMENT", ids: documents.map((l) => l.id) },
      { objet: "POINT_SUIVI", ids: pointsSuivi.map((l) => l.id) },
      { objet: "EVALUATION_PRESTATAIRE", ids: evaluations.map((l) => l.id) },
      { objet: "EXPERIENCE", ids: experiences.map((l) => l.id) },
      { objet: "REFERENCE_CANDIDAT", ids: references.map((l) => l.id) },
      { objet: "DIPLOME", ids: formations.filter((f) => f.nature === "DIPLOME").map((l) => l.id) },
    ],
    salaireVisible,
  );

  return reussite({
    genre: "CANDIDAT",
    personne: nomComplet(candidat.prenom, candidat.nom),
    nonInclus,
    fichiers,
    sections: [
      { cle: "fiche", titre: candidat.consultantDepuisLe ? "Fiche consultant" : "Fiche candidat", lignes: [fiche] },
      {
        cle: "parcours",
        titre: "Parcours professionnel",
        // L'interlocuteur cité est un TIERS : son nom et sa fonction restent dehors.
        lignes: experiences.map((e) => ({
          Entreprise: e.entreprise,
          Entité: e.entiteCitee,
          Direction: e.direction,
          Rôle: e.role,
          Début: e.debut,
          Fin: e.fin,
          "Accord pour une référence": e.accordReference,
        })),
      },
      {
        cle: "references",
        titre: "Références données",
        // Ce que la référence a dit de lui le concerne ; son nom et ses
        // coordonnées sont ceux d'un TIERS et restent dehors, comme pour le parcours.
        lignes: references.map((r) => ({
          Relation: r.relation,
          Statut: r.statut,
          "Accord pour être contacté": r.accordReference,
          "Prise le": date(r.prisLe),
          Note: r.note,
        })),
      },
      {
        cle: "recrutements-clients",
        titre: "Recrutements chez un client",
        // Le salaire d'embauche est le sien : il suit la règle de la rémunération.
        lignes: recrutementsClients.map((r) => ({
          Client: r.compte.nom,
          Poste: r.poste,
          Statut: r.statut,
          "Recruté le": date(r.recruteLe),
          "Salaire d'embauche": salaireVisible ? montant(r.salaireRecruteCentimes) : null,
        })),
      },
      {
        cle: "entretiens",
        titre: "Entretiens de recrutement",
        lignes: entretiens.map((e) => ({
          Date: date(e.dateEntretien),
          Niveau: `EC${e.niveau}`,
          "Mené par": personneDe(e.intervieweur),
          Avis: e.avis,
          "Motif d'un no go": e.motifNoGo,
          "Compte rendu": e.compteRendu,
        })),
      },
      {
        cle: "positionnements",
        titre: "Candidatures sur des besoins",
        lignes: positionnements.map((p) => ({
          Le: date(p.creeLe),
          Besoin: p.besoin.titre,
          Entreprise: p.besoin.compte?.nom ?? null,
          Étape: p.etape,
          "Refusé le": date(p.refuseLe),
          "Motif de refus": p.motifRefus,
          Commentaire: p.commentaireRefus,
          Notes: p.notes,
        })),
      },
      {
        cle: "missions",
        titre: "Missions",
        // Le TJM vendu et la marge sont des chiffres de Vectio, pas des
        // données de la personne.
        lignes: missions.map((m) => ({
          Entreprise: m.compte.nom,
          Lieu: m.lieu,
          Statut: libelle(STATUTS_MISSION, m.statut),
          "Démarrage prévu": date(m.demarragePrevuLe),
          "Démarrage réel": date(m.demarrageReelLe),
          "Fin prévue": date(m.finPrevueLe),
          "Fin réelle": date(m.finReelleLe),
          "Motif de fin": m.motifFin,
          "Suivie par": personneDe(m.proprietaire),
        })),
      },
      {
        cle: "suivi",
        titre: "Points de suivi de mission",
        lignes: pointsSuivi.map((p) => ({
          Le: date(p.faitLe),
          "Avec qui": p.avecQui,
          "Mené par": personneDe(p.menePar),
          Signal: p.signal,
          "Compte rendu (mission)": p.compteRenduMission,
          "Compte rendu (personne)": p.compteRenduPersonne,
        })),
      },
      {
        cle: "evaluations",
        titre: "Évaluations de prestataire",
        lignes: evaluations.map((e) => ({ Le: date(e.evalueeLe), Motif: e.motif, Conclusion: e.conclusion, Commentaire: e.commentaire })),
      },
      {
        cle: "bilans",
        titre: "Bilans annuels",
        lignes: bilans.map((b) => ({ Année: b.annee, Statut: b.statut, Réponses: b.reponses.map((r) => r.texte).join("\n\n") })),
      },
      {
        cle: "entretiens-parcours",
        titre: "Entretiens de parcours professionnel",
        lignes: entretiensParcours.map((e) => ({ Le: date(e.tenuLe), Type: e.type, "Compte rendu remis le": date(e.compteRenduRemisLe) })),
      },
      {
        cle: "formations",
        titre: "Formations",
        lignes: formations
          .filter((f) => f.nature !== "DIPLOME")
          .map((f) => ({ Intitulé: f.intitule, Organisme: f.organisme, Début: date(f.debutLe), Fin: date(f.finLe), Heures: f.dureeHeures })),
      },
      {
        // 22/12/2026 : les diplômes saisis au sourcing, à part des formations RH.
        cle: "diplomes",
        titre: "Diplômes",
        lignes: formations
          .filter((f) => f.nature === "DIPLOME")
          .map((f) => ({ Diplôme: f.intitule, École: f.organisme, Année: f.annee, Retiré: f.archiveLe ? "oui" : "non" })),
      },
      {
        cle: "visites-medicales",
        titre: "Visites médicales",
        lignes: (await db.visiteMedicale.findMany({ where: { candidatId: id }, orderBy: { faiteLe: "asc" } })).map((v) => ({
          "Visite le": date(v.faiteLe),
          "Prochaine le": date(v.prochaineLe),
        })),
      },
      {
        cle: "cra",
        titre: "Comptes rendus d'activité (reçus de la paie)",
        lignes: cra.map((c) => ({ Mois: c.mois, Quantité: c.quantiteCentiemes / 100, Unité: c.unite, Statut: c.statut })),
      },
      {
        cle: "dossiers-claude",
        titre: "Dossiers de compétences rédigés par Claude",
        lignes: dossiersIa.map((d) => ({ Le: date(d.creeLe), Besoin: d.besoin?.titre ?? "Aucun (dossier neutre)", Contenu: d.contenu })),
      },
      {
        cle: "recherches-claude",
        titre: "Recherches de profils par Claude",
        lignes: lignesRechercheIa.map((l) => ({
          Le: date(l.recherche.faiteLe),
          Besoin: l.recherche.besoin.titre,
          Rang: l.rang,
          Raison: l.raison,
          "Ce qui manque": l.manque,
        })),
      },
      sectionEchanges(activites),
      sectionTaches(taches),
      { cle: "documents", titre: "Documents", lignes: lignesDocuments },
      journal,
    ],
  });
}

// -----------------------------------------------------------------------------
//  Un contact
// -----------------------------------------------------------------------------

async function exporterContact(id: string, contexte: Contexte): Promise<ResultatService<Omit<ExportPersonne, "produitLe" | "produitPar">>> {
  const perimetre = await perimetreDe(contexte);
  // Un contact hors du périmètre est « introuvable », comme partout (règle 10).
  const contact = await db.contact.findFirst({
    where: { id, ...filtreContacts(perimetre) },
    include: {
      compte: { select: { nom: true } },
      proprietaire: NOM,
      listes: { include: { liste: { select: { nom: true } } } },
      tags: { include: { tag: { select: { nom: true } } } },
    },
  });
  if (!contact) return echecIntrouvable("Ce contact n'existe pas, ou n'est pas dans votre périmètre.");

  const [activites, taches] = await Promise.all([
    db.activite.findMany({ where: { contactId: id }, orderBy: { dateActivite: "asc" }, include: { auteur: NOM } }),
    db.tache.findMany({ where: { contactId: id }, orderBy: { echeanceLe: "asc" }, include: { assigneA: NOM } }),
  ]);

  const fiche: LigneExport = {
    Prénom: contact.prenom,
    Nom: contact.nom,
    "Email professionnel": contact.email,
    "Email personnel": contact.emailPerso,
    Téléphone: contact.telephone,
    Mobile: contact.mobile,
    "Mobile personnel": contact.mobilePerso,
    LinkedIn: contact.linkedinUrl,
    Entreprise: contact.compte?.nom ?? null,
    Poste: contact.intitulePoste,
    Département: contact.departement,
    Séniorité: contact.seniorite,
    Localisation: contact.localisation,
    "Code postal": contact.codePostal,
    Statut: libelle(STATUTS_CONTACT, contact.statut),
    Notes: contact.notes,
    "Suivi par": personneDe(contact.proprietaire),
    "Source de la donnée": contact.source,
    "Collectée le": date(contact.dateCollecte),
    "Opposition au démarchage": contact.optOut,
    "Opposition le": date(contact.optOutLe),
    "Dernier échange le": date(contact.dernierContactLe),
    "Conservation jusqu'au": date(contact.conservationJusquau),
    "Créée le": date(contact.creeLe, true),
    "Anonymisée le": date(contact.anonymiseLe),
  };

  return reussite({
    genre: "CONTACT",
    personne: nomComplet(contact.prenom, contact.nom),
    nonInclus: [],
    fichiers: [],
    sections: [
      { cle: "fiche", titre: "Fiche contact", lignes: [fiche] },
      {
        cle: "listes",
        titre: "Listes de prospection et étiquettes",
        lignes: [
          ...contact.listes.map((l) => ({ Genre: "Liste", Nom: l.liste.nom, "Depuis le": date(l.ajouteLe) })),
          ...contact.tags.map((t) => ({ Genre: "Étiquette", Nom: t.tag.nom, "Depuis le": null })),
        ],
      },
      sectionEchanges(activites),
      sectionTaches(taches),
      await sectionJournal(
        [
          { objet: "CONTACT", ids: [id] },
          { objet: "ACTIVITE", ids: activites.map((l) => l.id) },
          { objet: "TACHE", ids: taches.map((l) => l.id) },
        ],
        true,
      ),
    ],
  });
}

// -----------------------------------------------------------------------------
//  Un collaborateur
// -----------------------------------------------------------------------------

async function exporterUtilisateur(id: string): Promise<ResultatService<Omit<ExportPersonne, "produitLe" | "produitPar">>> {
  const utilisateur = await db.utilisateur.findUnique({
    where: { id },
    include: {
      habilitation: { select: { nom: true } },
      responsable: NOM,
      agence: { select: { nom: true } },
      societes: { select: { societeCode: true } },
    },
  });
  if (!utilisateur) return echecIntrouvable("Ce collaborateur n'existe pas.");

  const [postes, points, lignesVariable, documents] = await Promise.all([
    db.posteUtilisateur.findMany({ where: { utilisateurId: id }, orderBy: { du: "asc" }, include: { poste: { select: { libelle: true } } } }),
    db.pointHebdo.findMany({ where: { utilisateurId: id }, orderBy: { semaine: "asc" } }),
    db.ligneVariableValidee.findMany({
      where: { utilisateurId: id },
      include: { validation: { select: { mois: true } } },
      orderBy: { validation: { mois: "asc" } },
    }),
    // Lot 11b : les documents du collaborateur (annexe variable, matériel).
    db.document.findMany({ where: { utilisateurId: id }, orderBy: { creeLe: "asc" } }),
  ]);

  const stockage = stockageDocuments();
  const fichiers: FichierExport[] = [];
  const lignesDocuments: LigneExport[] = [];
  for (const document of documents) {
    let inclus = "fichier effacé";
    if (!document.fichierEffaceLe) {
      try {
        const chemin = `documents/${String(lignesDocuments.length + 1).padStart(2, "0")}-${nomDeFichierSur(document.nomFichier)}`;
        fichiers.push({ chemin, contenu: await stockage.lire(document.cleStockage) });
        inclus = chemin;
      } catch {
        inclus = "fichier illisible dans le stockage";
      }
    }
    lignesDocuments.push({ Type: document.type, Fichier: document.nomFichier, "Déposé le": date(document.creeLe, true), Statut: document.statut, "Dans l'archive": inclus });
  }

  const fiche: LigneExport = {
    Prénom: utilisateur.prenom,
    Nom: utilisateur.nom,
    Email: utilisateur.email,
    "Intitulé de poste": utilisateur.intitulePoste,
    "Téléphone professionnel": utilisateur.telephone,
    "Entré le": date(utilisateur.entreeLe),
    Habilitation: utilisateur.habilitation?.nom ?? null,
    Responsable: personneDe(utilisateur.responsable),
    Agence: utilisateur.agence?.nom ?? null,
    Sociétés: utilisateur.societes.map((s) => s.societeCode).join(", "),
    Actif: utilisateur.actif,
    "Dernière connexion": date(utilisateur.derniereConnexionLe, true),
    Thème: utilisateur.theme,
    "Taille du texte": utilisateur.tailleTexte,
    "Créée le": date(utilisateur.creeLe, true),
    "Anonymisée le": date(utilisateur.anonymiseLe),
  };

  return reussite({
    genre: "UTILISATEUR",
    personne: nomComplet(utilisateur.prenom, utilisateur.nom),
    nonInclus: [
      "Les gestes faits dans le CRM au titre de son travail (fiches créées, échanges saisis) : ce sont des données de l'entreprise, et chacun porte son nom comme auteur. Ils se consultent fiche par fiche.",
    ],
    fichiers,
    sections: [
      { cle: "fiche", titre: "Fiche collaborateur", lignes: [fiche] },
      { cle: "documents", titre: "Documents", lignes: lignesDocuments },
      {
        cle: "visites-medicales",
        titre: "Visites médicales",
        lignes: (await db.visiteMedicale.findMany({ where: { utilisateurId: id }, orderBy: { faiteLe: "asc" } })).map((v) => ({
          "Visite le": date(v.faiteLe),
          "Prochaine le": date(v.prochaineLe),
        })),
      },
      {
        cle: "postes",
        titre: "Postes occupés (variable)",
        lignes: postes.map((p) => ({ "Depuis le": p.du, Poste: p.poste?.libelle ?? null })),
      },
      {
        cle: "variable",
        titre: "Variable payé",
        lignes: lignesVariable.map((l) => ({
          Mois: l.validation.mois,
          Ligne: l.libelle,
          Montant: montant(l.montantCentimes),
          Régularisation: l.regularisation,
          Motif: l.motif,
        })),
      },
      {
        cle: "points-hebdo",
        titre: "Points hebdo",
        lignes: points.map((p) => ({
          Semaine: p.semaine,
          Statut: p.statut,
          Réussites: p.reussites,
          Blocages: p.blocages,
          Priorités: p.priorites,
          "Commentaire reçu": p.commentaire,
        })),
      },
      await sectionJournal([{ objet: "UTILISATEUR", ids: [id] }], true),
    ],
  });
}

/** Un nom de fichier sans chemin ni caractère qui gênerait une archive. */
function nomDeFichierSur(nom: string): string {
  return nom.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").slice(-120) || "fichier";
}

// -----------------------------------------------------------------------------
//  Le point d'entrée
// -----------------------------------------------------------------------------

/**
 * Tout ce que le CRM détient sur une personne. La ligne `EXPORT` est écrite
 * AVANT de rendre les données : un fichier qui sort laisse toujours sa trace.
 */
export async function exporterDonneesPersonne(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ExportPersonne>> {
  const analyse = schemaExport.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "EXPORTER_DONNEES_PERSONNE");
  if (refus) return refus;

  const { genre, id } = analyse.data;
  const resultat =
    genre === "CANDIDAT"
      ? await exporterCandidat(id, contexte)
      : genre === "CONTACT"
        ? await exporterContact(id, contexte)
        : await exporterUtilisateur(id);
  if (!resultat.succes) return resultat;

  const auteur = contexte.utilisateurId
    ? await db.utilisateur.findUnique({ where: { id: contexte.utilisateurId }, select: { prenom: true, nom: true } })
    : null;
  await journaliserExport(db, genre, id, contexte);

  return reussite({ ...resultat.donnees, produitLe: maintenant, produitPar: personneDe(auteur) ?? "—" });
}
