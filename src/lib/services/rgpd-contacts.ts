/**
 * =============================================================================
 *  Service — Conservation des données des CONTACTS (RGPD, lot I6), À LA MAIN
 * =============================================================================
 *  Même décision que pour les candidats (règle 16) : AUCUNE anonymisation ni
 *  suppression automatique. L'outil calcule l'échéance
 *  (`src/lib/conservation-contacts.ts`) et la montre ; un administrateur —
 *  permission GERER_RGPD — décide, contact par contact ou par sélection :
 *
 *    - PROLONGER AVEC UN MOTIF : on garde, et l'on écrit pourquoi ;
 *    - ANONYMISER : à l'échéance, ou à la demande de la personne (droit à
 *      l'effacement), depuis sa fiche. Irréversible.
 *  Pas de « consentement » : la prospection B2B repose sur l'intérêt légitime.
 *
 *  ANONYMISER, CE N'EST PAS SUPPRIMER (règle 8) : la ligne reste, avec son
 *  compte, sa société, son statut, sa source, ses dates et les étapes de
 *  l'entonnoir portées par ses échanges — les chiffres restent justes.
 *  L'identité, les coordonnées, le poste, les notes et les textes libres qui
 *  la concernent disparaissent, journal compris.
 *
 *  L'OPPOSITION SURVIT (règle 4) : celle d'un contact opposé — ou que
 *  l'administrateur déclare en anonymisant — est gardée en empreintes HMAC
 *  (`services/oppositions.ts`), pour qu'aucun import ne fasse renaître la
 *  personne. Si la clé des empreintes fait défaut, RIEN n'est anonymisé.
 *
 *  C'est, avec `rgpd-candidats.ts` et `rgpd-utilisateurs.ts`, l'un des trois
 *  seuls fichiers qui anonymisent (`tests/architecture.test.ts`).
 * =============================================================================
 */

import { addDays } from "date-fns";
import { db } from "@/lib/db";
import {
  clauseEchangeEmane,
  departConservationContact,
  DUREE_CONSERVATION_CONTACT_MOIS,
  filtreEcheanceContactAvant,
  finDeConservationContact,
  etatConservationContact,
  PREAVIS_CONSERVATION_JOURS,
  type DepartConservationContact,
  type EtatConservationContact,
} from "@/lib/conservation-contacts";
import {
  schemaAnonymisationContact,
  schemaParametresRgpd,
  schemaProlongation,
  schemaProlongationSelection,
  schemaSelectionContacts,
} from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit, exigerPermission } from "@/lib/services/droits";
import {
  journaliserAnonymisation,
  journaliserArchivage,
  journaliserModification,
} from "@/lib/services/journal";
import { preparerEmpreintes } from "@/lib/services/oppositions";
import type { Contact, ParametresRgpd } from "@/generated/prisma/client";

/** Ce qui remplace l'identité d'un contact anonymisé. */
export const PRENOM_ANONYME = "Contact";
export const NOM_ANONYME = "anonymisé";

const ID_GENERAL = "GENERAL";

/** Au-delà, l'écran le dit plutôt que de tout afficher (ou de couper en silence). */
export const LIGNES_MAX_CONSERVATION = 500;

/** Ce que l'anonymisation efface, en mots : la fenêtre de confirmation l'énumère. */
export const CE_QUI_EST_EFFACE_CONTACT = [
  "le prénom, le nom, les emails, les téléphones et le profil LinkedIn",
  "le poste, le département, la localisation, le code postal et les notes",
  "le sujet et le compte rendu de ses échanges, de ses tâches et de ses réunions Teams",
  "son nom et sa fonction sur les expériences de candidats qui le citent",
  "les anciennes valeurs qui le concernent dans le journal des modifications",
  "sa présence dans les listes de prospection",
] as const;

/** Ce qui reste, pour que les chiffres restent justes. */
export const CE_QUI_RESTE_CONTACT = [
  "le compte, la société, le statut, la source et les dates",
  "les étapes de l'entonnoir portées par ses échanges (cold call, P+, RDV)",
  "l'opposition au démarchage, en empreintes illisibles, pour qu'aucun import ne le recrée",
  "une ligne « Anonymisation » au journal : qui, quand",
] as const;

// -----------------------------------------------------------------------------
//  Le réglage : la durée
// -----------------------------------------------------------------------------

/** La durée en vigueur, en mois. Lecture technique, sans droit : elle ne dit rien de personne. */
export async function dureeConservationContacts(): Promise<number> {
  const reglage = await db.parametresRgpd.findUnique({ where: { id: ID_GENERAL } });
  return reglage?.dureeConservationContactsMois ?? DUREE_CONSERVATION_CONTACT_MOIS;
}

export async function modifierDureeConservationContacts(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ParametresRgpd>> {
  const analyse = schemaParametresRgpd.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerDroit(contexte, "gerer", "CONTACT");
  if (refus) return refus;

  const reglage = await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.parametresRgpd.findUnique({ where: { id: ID_GENERAL } })) ??
      (await transaction.parametresRgpd.create({ data: { id: ID_GENERAL } }));
    const modifie = await transaction.parametresRgpd.update({
      where: { id: ID_GENERAL },
      data: { ...analyse.data, modifieParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "PARAMETRES_RGPD", ID_GENERAL, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(reglage);
}

// -----------------------------------------------------------------------------
//  Lecture — l'écran de conservation et la fiche
// -----------------------------------------------------------------------------

const CHAMPS_MISSION = {
  statut: true,
  finReelleLe: true,
  finPrevueLe: true,
  annuleeLe: true,
  modifieLe: true,
  archiveLe: true,
} as const;

const CHAMPS_LISTE = {
  id: true,
  prenom: true,
  nom: true,
  intitulePoste: true,
  statut: true,
  source: true,
  optOut: true,
  archiveLe: true,
  dateCollecte: true,
  conservationJusquau: true,
  conservationMotif: true,
  anonymiseLe: true,
  compte: { select: { nom: true } },
  proprietaire: { select: { prenom: true, nom: true } },
  missionsSuivies: { select: CHAMPS_MISSION },
} as const;

/** Le plus récent échange VENU de chacun de ces contacts. */
async function derniersEchangesEmanes(ids: string[], maintenant: Date): Promise<Map<string, Date>> {
  if (ids.length === 0) return new Map();
  const groupes = await db.activite.groupBy({
    by: ["contactId"],
    where: { contactId: { in: ids }, ...clauseEchangeEmane(maintenant) },
    _max: { dateActivite: true },
  });
  const derniers = new Map<string, Date>();
  for (const groupe of groupes) {
    if (groupe.contactId && groupe._max.dateActivite) derniers.set(groupe.contactId, groupe._max.dateActivite);
  }
  return derniers;
}

export type LigneConservationContact = Omit<
  Awaited<ReturnType<typeof chargerLignes>>[number],
  "missionsSuivies"
> & {
  depart: DepartConservationContact | null;
  finConservation: Date | null;
};

async function chargerLignes(ids: string[]) {
  return db.contact.findMany({ where: { id: { in: ids } }, select: CHAMPS_LISTE });
}

async function lignesAvecEcheance(
  ids: string[],
  maintenant: Date,
  dureeMois: number,
): Promise<LigneConservationContact[]> {
  const [lignes, echanges] = await Promise.all([chargerLignes(ids), derniersEchangesEmanes(ids, maintenant)]);
  return lignes
    .map(({ missionsSuivies, ...ligne }) => {
      const donnees = {
        ...ligne,
        dernierEchangeEmaneLe: echanges.get(ligne.id) ?? null,
        missions: missionsSuivies,
      };
      return {
        ...ligne,
        depart: departConservationContact(donnees),
        finConservation: finDeConservationContact(donnees, dureeMois),
      };
    })
    .sort((a, b) => (a.finConservation?.getTime() ?? 0) - (b.finConservation?.getTime() ?? 0));
}

/** Les identifiants dont l'échéance tombe au plus tard le `date`, plus anciens d'abord. */
async function idsEchusAvant(date: Date, maintenant: Date, dureeMois: number) {
  const where = filtreEcheanceContactAvant(date, maintenant, dureeMois);
  const [total, lignes] = await Promise.all([
    db.contact.count({ where }),
    db.contact.findMany({
      where,
      select: { id: true },
      orderBy: [{ dateCollecte: "asc" }, { id: "asc" }],
      take: LIGNES_MAX_CONSERVATION,
    }),
  ]);
  return { total, ids: lignes.map((ligne) => ligne.id) };
}

/**
 * Les trois listes de l'écran : échus, sous préavis, anonymisés. Réservé à
 * GERER_RGPD — ces listes servent à décider d'une anonymisation. Hors
 * périmètre comme pour les candidats : une échéance RGPD ne se cloisonne pas,
 * elle se décide pour toute la base.
 */
export async function listerConservationContacts(contexte: Contexte, maintenant: Date = new Date()) {
  const refus = exigerDroit(contexte, "gerer", "CONTACT");
  if (refus) return refus;

  const dureeMois = await dureeConservationContacts();
  const [echus, sousPreavis, anonymises] = await Promise.all([
    idsEchusAvant(maintenant, maintenant, dureeMois),
    idsEchusAvant(addDays(maintenant, PREAVIS_CONSERVATION_JOURS), maintenant, dureeMois),
    db.contact.findMany({
      where: { anonymiseLe: { not: null } },
      orderBy: { anonymiseLe: "desc" },
      take: 50,
      select: {
        id: true,
        statut: true,
        anonymiseLe: true,
        compte: { select: { nom: true } },
        anonymisePar: { select: { prenom: true, nom: true } },
      },
    }),
  ]);

  // « Bientôt » = échu d'ici le préavis, moins ce qui l'est déjà — calculé en
  // mémoire plutôt que par un NOT en SQL (piège connu des dates vides).
  const idsEchus = new Set(echus.ids);
  const idsBientot = sousPreavis.ids.filter((id) => !idsEchus.has(id));

  return reussite({
    dureeMois,
    echus: await lignesAvecEcheance(echus.ids, maintenant, dureeMois),
    totalEchus: echus.total,
    bientot: await lignesAvecEcheance(idsBientot, maintenant, dureeMois),
    totalBientot: sousPreavis.total - echus.total,
    anonymises,
  });
}

export type ConservationDuContact = {
  etat: EtatConservationContact;
  depart: DepartConservationContact | null;
  fin: Date | null;
  dureeMois: number;
  prolongation: { jusquau: Date; motif: string | null } | null;
  anonymiseLe: Date | null;
  /** Vrai s'il suit une mission en cours ou à démarrer : pas d'échéance. */
  missionOuverte: boolean;
};

/** Ce que la fiche d'un contact montre à qui décide des anonymisations. */
export async function lireConservationDuContact(
  id: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ConservationDuContact>> {
  const refus = exigerDroit(contexte, "gerer", "CONTACT");
  if (refus) return refus;

  const [contact, echanges, dureeMois] = await Promise.all([
    db.contact.findUnique({
      where: { id },
      select: {
        dateCollecte: true,
        conservationJusquau: true,
        conservationMotif: true,
        anonymiseLe: true,
        missionsSuivies: { select: CHAMPS_MISSION },
      },
    }),
    derniersEchangesEmanes([id], maintenant),
    dureeConservationContacts(),
  ]);
  if (!contact) return echecIntrouvable("Ce contact n'existe plus.");

  const donnees = { ...contact, dernierEchangeEmaneLe: echanges.get(id) ?? null, missions: contact.missionsSuivies };
  const depart = departConservationContact(donnees);
  return reussite({
    etat: etatConservationContact(donnees, maintenant, dureeMois),
    depart,
    fin: finDeConservationContact(donnees, dureeMois),
    dureeMois,
    prolongation: contact.conservationJusquau
      ? { jusquau: contact.conservationJusquau, motif: contact.conservationMotif }
      : null,
    anonymiseLe: contact.anonymiseLe,
    missionOuverte: !contact.anonymiseLe && depart === null,
  });
}

// -----------------------------------------------------------------------------
//  Prolonger
// -----------------------------------------------------------------------------

export type BilanSelection = {
  traites: number;
  /** Déjà anonymisés : rien à refaire, ce n'est pas une erreur. */
  dejaAnonymises: number;
  refus: { id: string; motif: string }[];
};

/**
 * On garde au-delà de l'échéance, et l'on écrit pourquoi. Possible sur un
 * contact ARCHIVÉ — c'est le cas le plus courant d'une échéance passée, et la
 * décision porte sur la conservation, pas sur la fiche (même exception que
 * l'anonymisation d'un candidat archivé, règle 8).
 */
export async function prolongerConservationContact(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<Contact>> {
  const analyse = schemaProlongation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  return prolonger(id, analyse.data, contexte, maintenant);
}

/** Le corps de la prolongation, sur une entrée DÉJÀ validée. */
async function prolonger(
  id: string,
  prolongation: { conservationJusquau: Date; conservationMotif: string },
  contexte: Contexte,
  maintenant: Date,
): Promise<ResultatService<Contact>> {
  const refus = exigerDroit(contexte, "gerer", "CONTACT");
  if (refus) return refus;

  const actuel = await db.contact.findUnique({ where: { id }, include: { missionsSuivies: { select: CHAMPS_MISSION } } });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.anonymiseLe) return echec("Ce contact a été anonymisé : il n'y a plus rien à conserver.");

  // Une « prolongation » plus courte que l'échéance actuelle n'en est pas une.
  const [echanges, dureeMois] = await Promise.all([derniersEchangesEmanes([id], maintenant), dureeConservationContacts()]);
  const finActuelle = finDeConservationContact(
    {
      ...actuel,
      conservationJusquau: null,
      dernierEchangeEmaneLe: echanges.get(id) ?? null,
      missions: actuel.missionsSuivies,
    },
    dureeMois,
  );
  if (finActuelle && prolongation.conservationJusquau <= finActuelle) {
    return echec("Cette date est antérieure à l'échéance actuelle : il n'y a rien à prolonger.", {
      conservationJusquau: ["Choisissez une date après l'échéance actuelle."],
    });
  }

  const { missionsSuivies: _missions, ...avant } = actuel;
  const contact = await db.$transaction(async (transaction) => {
    const modifie = await transaction.contact.update({ where: { id }, data: prolongation });
    await journaliserModification(transaction, "CONTACT", id, avant, modifie, contexte);
    return modifie;
  });
  return reussite(contact);
}

/** Prolonge une sélection, avec un même motif. Un refus n'arrête pas les autres. */
export async function prolongerSelectionContacts(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<BilanSelection>> {
  const analyse = schemaProlongationSelection.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerDroit(contexte, "gerer", "CONTACT");
  if (refus) return refus;

  const { ids, ...prolongation } = analyse.data;
  const bilan: BilanSelection = { traites: 0, dejaAnonymises: 0, refus: [] };
  for (const id of new Set(ids)) {
    const resultat = await prolonger(id, prolongation, contexte, maintenant);
    if (resultat.succes) bilan.traites++;
    else bilan.refus.push({ id, motif: resultat.message });
  }
  return reussite(bilan);
}

// -----------------------------------------------------------------------------
//  Anonymiser
// -----------------------------------------------------------------------------

/**
 * Anonymise UN contact. Réservé à GERER_RGPD, idempotent. Refusé pendant une
 * mission dont il est l'interlocuteur client : la relation est
 * contractuelle. L'échéance n'est PAS exigée — une personne peut demander
 * l'effacement à tout moment.
 *
 * `opposition` : la personne demande à ne plus jamais être contactée. Un
 * contact déjà opposé garde son opposition dans tous les cas. Elle survit en
 * empreintes ; si la clé manque, RIEN n'est fait.
 *
 * La fiche est aussi ARCHIVÉE (si elle ne l'était pas) : en lecture seule,
 * rien ne s'y rattache plus (règle 8), et elle quitte listes et sélections.
 */
export async function anonymiserContact(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
  /** Lot J : la suppression définitive anonymise sous SA permission. */
  autorisation: "RGPD" | "SUPPRESSION" = "RGPD",
): Promise<ResultatService<{ id: string; dejaAnonymise: boolean }>> {
  const analyse = schemaAnonymisationContact.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);

  const refus =
    autorisation === "SUPPRESSION"
      ? exigerPermission(contexte, "SUPPRIMER_DEFINITIVEMENT")
      : exigerDroit(contexte, "gerer", "CONTACT");
  if (refus) return refus;

  const contact = await db.contact.findUnique({
    where: { id },
    include: {
      missionsSuivies: { select: CHAMPS_MISSION },
      activites: { select: { id: true } },
      taches: { select: { id: true } },
      reunionsTeams: { select: { id: true } },
      citations: { select: { id: true } },
    },
  });
  if (!contact) return echecIntrouvable("Ce contact n'existe plus.");
  if (contact.anonymiseLe) return reussite({ id, dejaAnonymise: true });
  if (contact.missionsSuivies.some((mission) => !mission.archiveLe && ["A_DEMARRER", "EN_COURS"].includes(mission.statut))) {
    return echec(
      "Ce contact est l'interlocuteur d'une mission en cours ou à démarrer : la relation est contractuelle. Changez d'interlocuteur sur la mission, ou attendez sa fin.",
    );
  }

  // 1. L'opposition, VÉRIFIÉE AVANT TOUTE ÉCRITURE : sans clé, rien n'est
  //    effacé — une personne opposée sans empreinte reviendrait au prochain
  //    import.
  const opposition = contact.optOut || analyse.data.opposition === true;
  let empreintes: Awaited<ReturnType<typeof preparerEmpreintes>> | null = null;
  if (opposition) {
    empreintes = await preparerEmpreintes(contact);
    if (!empreintes.succes) return empreintes;
  }

  const idsActivites = contact.activites.map((ligne) => ligne.id);
  const idsTaches = contact.taches.map((ligne) => ligne.id);
  const idsReunions = contact.reunionsTeams.map((ligne) => ligne.id);
  const idsCitations = contact.citations.map((ligne) => ligne.id);

  // 2. La base, en UNE transaction : tout ou rien.
  await db.$transaction(async (transaction) => {
    await transaction.contact.update({
      where: { id },
      data: {
        prenom: PRENOM_ANONYME,
        nom: NOM_ANONYME,
        email: null,
        emailPerso: null,
        telephone: null,
        mobile: null,
        mobilePerso: null,
        linkedinUrl: null,
        intitulePoste: null,
        departement: null,
        localisation: null,
        codePostal: null,
        notes: null,
        conservationMotif: null,
        ...(opposition && !contact.optOut ? { optOut: true, optOutLe: maintenant } : {}),
        ...(contact.archiveLe ? {} : { archiveLe: maintenant, archiveParId: contexte.utilisateurId }),
        anonymiseLe: maintenant,
        anonymiseParId: contexte.utilisateurId,
      },
    });

    await transaction.activite.updateMany({
      where: { id: { in: idsActivites } },
      // La transcription d'un appel Flunter et son résumé (15/12/2026) : les
      // paroles mêmes de la personne, vidées avec le reste.
      data: { sujet: "Échange anonymisé", compteRendu: null, lieu: null, transcriptFlunter: null, resumeTranscriptFlunter: null },
    });
    await transaction.tache.updateMany({
      where: { id: { in: idsTaches } },
      data: { titre: "Relance anonymisée", description: null },
    });
    await transaction.reunionTeams.updateMany({
      where: { id: { in: idsReunions } },
      data: { sujet: "Réunion anonymisée", resume: null },
    });
    // Les propositions d'une analyse de réunion recopiaient le nom, la
    // fonction, ce qui a été dit : leur contenu part, leur décision reste.
    await transaction.propositionIA.updateMany({
      where: { reunionId: { in: idsReunions } },
      data: { libelle: "Proposition anonymisée", donneesJson: "{}", motifRejet: null },
    });
    // Les expériences appartiennent aux CANDIDATS : seul ce qui nomme le
    // contact disparaît.
    await transaction.experienceCandidat.updateMany({
      where: { id: { in: idsCitations } },
      data: { interlocuteurNom: null, interlocuteurFonction: null },
    });
    // Comme au D+ (règle 29) : on quitte les listes de prospection.
    await transaction.contactDansListe.deleteMany({ where: { contactId: id } });

    if (empreintes?.succes && empreintes.donnees.lignes.length > 0) {
      await transaction.oppositionDemarchage.createMany({
        data: empreintes.donnees.lignes.map((ligne) => ({
          ...ligne,
          cleId: empreintes.donnees.cleId,
          contactId: id,
        })),
        // La même adresse peut déjà y être (deux fiches pour une personne) :
        // l'empreinte suffit une fois.
        skipDuplicates: true,
      });
    }

    // Le journal gardait les anciennes valeurs : elles sont effacées, les
    // lignes restent — qui a modifié quoi, quand, mais plus ce que c'était.
    await transaction.journalModification.updateMany({
      where: {
        OR: [
          { objet: "CONTACT", objetId: id },
          { objet: "ACTIVITE", objetId: { in: idsActivites } },
          { objet: "TACHE", objetId: { in: idsTaches } },
          {
            objet: "EXPERIENCE",
            objetId: { in: idsCitations },
            champ: { in: ["interlocuteurNom", "interlocuteurFonction"] },
          },
        ],
      },
      data: { ancienneValeur: null, nouvelleValeur: null },
    });

    if (!contact.archiveLe) await journaliserArchivage(transaction, "CONTACT", id, "ARCHIVAGE", contexte);
    await journaliserAnonymisation(transaction, "CONTACT", id, contexte);
  });

  return reussite({ id, dejaAnonymise: false });
}

/** Anonymise une sélection, contact par contact. Un refus n'arrête pas les autres. */
export async function anonymiserSelectionContacts(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<BilanSelection>> {
  const analyse = schemaSelectionContacts.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerDroit(contexte, "gerer", "CONTACT");
  if (refus) return refus;

  const bilan: BilanSelection = { traites: 0, dejaAnonymises: 0, refus: [] };
  for (const id of new Set(analyse.data.ids)) {
    const resultat = await anonymiserContact(id, { opposition: analyse.data.opposition }, contexte);
    if (!resultat.succes) bilan.refus.push({ id, motif: resultat.message });
    else if (resultat.donnees.dejaAnonymise) bilan.dejaAnonymises++;
    else bilan.traites++;
  }
  return reussite(bilan);
}
