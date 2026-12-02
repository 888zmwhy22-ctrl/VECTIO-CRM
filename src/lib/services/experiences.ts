/**
 * =============================================================================
 *  Service — le parcours passé des candidats (lot « Intelligence de compte »,
 *  sous-lot IC2)
 * =============================================================================
 *  Un candidat qui a passé trois ans à la DSI d'un prospect sait qui y décide.
 *  Ce service tient ses EXPÉRIENCES, structurées : entreprise, entité,
 *  direction, période, rôle, interlocuteur cité, et l'accord du candidat pour
 *  qu'on contacte cet interlocuteur en référence.
 *
 *  TROIS RÈGLES, et le reste en découle :
 *
 *  - LE RAPPROCHEMENT EST AUTOMATIQUE, LA CRÉATION JAMAIS. Une entreprise
 *    citée se rattache D'OFFICE au compte de même nom à l'orthographe près
 *    (`rattachementCertain`, la clé de la création des comptes) ; un nom
 *    voisin n'est qu'une PROPOSITION ; et sans compte, l'écran propose
 *    « Créer le compte prospect », qui passe par la création ordinaire des
 *    comptes — dédoublonnage, droits et journal compris.
 *
 *  - L'INTERLOCUTEUR CITÉ EST UN TIERS. Il ne nous a rien donné lui-même :
 *    on n'en garde que le nom et la fonction, et il ne devient un CONTACT que
 *    si une personne le décide — source « cité par un candidat », date de la
 *    citation. Ces champs disparaissent à l'anonymisation du candidat.
 *
 *  - PAS DE RÉFÉRENCE SANS ACCORD. La prise de référence est refusée tant que
 *    le candidat n'a pas dit « oui », et l'accord est daté sur l'expérience.
 *
 *  Tout se lit comme le CANDIDAT (règle du vivier) et s'écrit avec son droit ;
 *  la fonction est derrière l'interrupteur `INTELLIGENCE_COMPTE` (règle 40).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { comptesRessemblants, motifCertain, rattachementCertain } from "@/lib/entreprises";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { compteVisible, ficheVisible, filtreContacts } from "@/lib/perimetre";
import { nomComplet } from "@/lib/utils";
import {
  schemaAccordReference,
  schemaCreationCompteDepuisExperience,
  schemaCreationContactCite,
  schemaExperience,
  schemaPriseDeReference,
  schemaRattachementCompte,
  schemaRattachementInterlocuteur,
} from "@/lib/validations";
import {
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { changerArchivage, echecFicheArchivee } from "@/lib/services/archivage";
import { echecFicheAnonymisee } from "@/lib/services/candidats";
import { preparerCreationCompte } from "@/lib/services/comptes";
import { preparerCreationContact } from "@/lib/services/contacts";
import { preparerCreationActivite } from "@/lib/services/activites";
import { journaliserCreation, journaliserModification, type ClientTransaction } from "@/lib/services/journal";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne } from "@/lib/services/visibilite";
import type { ExperienceCandidat } from "@/generated/prisma/client";

/** Ce qu'il faut relire d'un candidat pour décider qui le voit et qui l'écrit. */
const CANDIDAT_A_JUGER = {
  select: {
    id: true,
    prenom: true,
    nom: true,
    statut: true,
    proprietaireId: true,
    anonymiseLe: true,
    archiveLe: true,
    missions: MISSIONS_QUI_OCCUPENT,
  },
} as const;

/**
 * Le candidat, s'il peut recevoir une écriture de cette personne : visible
 * (règle du vivier), ni anonymisé ni archivé, et dans son droit d'écriture.
 */
async function candidatAEcrire(candidatId: string, contexte: Contexte) {
  const candidat = await db.candidat.findUnique({ where: { id: candidatId }, ...CANDIDAT_A_JUGER });
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");
  const refusVue = refusSurPersonne(contexte, await perimetreDe(contexte), candidat);
  if (refusVue) return refusVue;
  if (candidat.anonymiseLe) return echecFicheAnonymisee();
  if (candidat.archiveLe) return echecFicheArchivee("Ce candidat est archivé");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
  if (refusDroit) return refusDroit;
  return reussite(candidat);
}

/** Une expérience ACTIVE, et son candidat jugé pour l'écriture. */
async function experienceAEcrire(id: string, contexte: Contexte) {
  const experience = await db.experienceCandidat.findUnique({ where: { id } });
  if (!experience) return echecIntrouvable("Cette expérience n'existe plus.");
  if (experience.archiveLe) return echecFicheArchivee("Cette expérience est archivée");
  const candidat = await candidatAEcrire(experience.candidatId, contexte);
  if (!candidat.succes) return candidat;
  return reussite({ experience, candidat: candidat.donnees });
}

/** Tous les comptes actifs, réduits à ce que la comparaison des noms lit. */
function comptesComparables() {
  return db.compte.findMany({
    where: ACTIF,
    select: { id: true, nom: true, siren: true, compteParentId: true, entite: true, proprietaireId: true },
  });
}

/**
 * Le compte auquel l'entreprise citée se rattache D'OFFICE, ou rien. LE
 * PÉRIMÈTRE N'Y ENTRE PAS : comme le dédoublonnage (règle 17), la question
 * « est-ce la même entreprise ? » se pose sur toute la base. Ce qu'on en
 * MONTRE suit, lui, le périmètre (`listerExperiences`).
 */
async function compteCertain(entreprise: string, entite: string | null): Promise<string | null> {
  const ressemblances = comptesRessemblants({ nom: entreprise, entite }, await comptesComparables());
  return rattachementCertain(ressemblances)?.id ?? null;
}

/** La date de l'accord : posée quand il change, effacée quand il redevient « à demander ». */
function dateAccord(accord: string, actuel: { accordReference: string; accordReferenceLe: Date | null } | null, maintenant: Date) {
  if (accord === "A_DEMANDER") return null;
  if (actuel && actuel.accordReference === accord) return actuel.accordReferenceLe;
  return maintenant;
}

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

export async function creerExperience(
  candidatId: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ExperienceCandidat>> {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaExperience.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const candidat = await candidatAEcrire(candidatId, contexte);
  if (!candidat.succes) return candidat;

  const compteId = await compteCertain(analyse.data.entreprise, analyse.data.entiteCitee);

  const experience = await db.$transaction(async (transaction) => {
    const creee = await transaction.experienceCandidat.create({
      data: {
        ...analyse.data,
        candidatId,
        compteId,
        accordReferenceLe: dateAccord(analyse.data.accordReference, null, maintenant),
      },
    });
    await journaliserCreation(transaction, "EXPERIENCE", creee.id, contexte);
    return creee;
  });
  return reussite(experience);
}

/** Au-delà, ce n'est plus un parcours lu dans un fichier : on refuse plutôt que de couper. */
export const EXPERIENCES_MAX_A_LA_CREATION = 30;

/**
 * Les expériences lues dans le fichier d'un candidat qu'on CRÉE (lot
 * « Pré-remplissage ») : vérifiées toutes SANS RIEN ÉCRIRE, puis écrites dans
 * la transaction de la création — candidat, CV et parcours, tout ou rien. Le
 * rattachement au compte se fait comme pour une saisie (`compteCertain`) :
 * d'office si c'est la même entreprise, jamais une création de compte.
 *
 * Le droit est celui de la création du candidat, que l'appelant a vérifié :
 * on n'écrit pas le parcours d'un autre.
 */
export async function preparerExperiencesDuNouveauCandidat(
  entrees: readonly unknown[],
): Promise<ResultatService<(transaction: ClientTransaction, candidatId: string, contexte: Contexte) => Promise<void>>> {
  if (entrees.length === 0) return reussite(async () => {});
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;
  if (entrees.length > EXPERIENCES_MAX_A_LA_CREATION) {
    return echecEtat(`Au plus ${EXPERIENCES_MAX_A_LA_CREATION} expériences à la création : retirez-en, ou ajoutez-les ensuite sur la fiche.`);
  }

  const lues = [];
  for (const [index, entree] of entrees.entries()) {
    const analyse = schemaExperience.safeParse(entree);
    if (!analyse.success) {
      const echecLigne = echecValidation(analyse.error);
      return { ...echecLigne, message: `Expérience n° ${index + 1} : ${echecLigne.message}` };
    }
    lues.push(analyse.data);
  }

  const comptes = await comptesComparables();
  const avecCompte = lues.map((donnees) => ({
    donnees,
    compteId: rattachementCertain(comptesRessemblants({ nom: donnees.entreprise, entite: donnees.entiteCitee }, comptes))?.id ?? null,
  }));

  return reussite(async (transaction: ClientTransaction, candidatId: string, contexte: Contexte) => {
    for (const { donnees, compteId } of avecCompte) {
      const creee = await transaction.experienceCandidat.create({
        data: { ...donnees, candidatId, compteId, accordReferenceLe: null, accordReference: "A_DEMANDER" },
      });
      await journaliserCreation(transaction, "EXPERIENCE", creee.id, contexte);
    }
  });
}

/**
 * Remplace l'expérience. Si l'entreprise ou l'entité citée change, le
 * rattachement se REFAIT (d'office si le nom est certain, sinon il se vide et
 * les propositions reviennent) ; sinon il reste ce qu'une personne a choisi.
 * L'interlocuteur rattaché reste rattaché tant que le compte ne change pas.
 */
export async function modifierExperience(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ExperienceCandidat>> {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaExperience.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lue = await experienceAEcrire(id, contexte);
  if (!lue.succes) return lue;
  const { experience: actuelle } = lue.donnees;

  const citeAutrement =
    analyse.data.entreprise !== actuelle.entreprise || analyse.data.entiteCitee !== actuelle.entiteCitee;
  const compteId = citeAutrement
    ? await compteCertain(analyse.data.entreprise, analyse.data.entiteCitee)
    : actuelle.compteId;

  const experience = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.experienceCandidat.update({
      where: { id },
      data: {
        ...analyse.data,
        compteId,
        interlocuteurContactId: compteId === actuelle.compteId ? actuelle.interlocuteurContactId : null,
        accordReferenceLe: dateAccord(analyse.data.accordReference, actuelle, maintenant),
      },
    });
    await journaliserModification(transaction, "EXPERIENCE", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(experience);
}

/**
 * L'accord du candidat pour une prise de référence, seul : c'est le geste le
 * plus fréquent après un entretien (« il est d'accord »), et il est daté.
 */
export async function changerAccordReference(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ExperienceCandidat>> {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaAccordReference.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lue = await experienceAEcrire(id, contexte);
  if (!lue.succes) return lue;
  const { experience: actuelle } = lue.donnees;

  const experience = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.experienceCandidat.update({
      where: { id },
      data: {
        accordReference: analyse.data.accordReference,
        accordReferenceMoyen: analyse.data.accordReferenceMoyen ?? actuelle.accordReferenceMoyen,
        accordReferenceLe: dateAccord(analyse.data.accordReference, actuelle, maintenant),
      },
    });
    await journaliserModification(transaction, "EXPERIENCE", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(experience);
}

/**
 * Rattache l'expérience à un compte que la personne VOIT — une proposition
 * acceptée, ou une correction. `compteId` vide détache.
 */
export async function rattacherExperienceAuCompte(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ExperienceCandidat>> {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaRattachementCompte.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lue = await experienceAEcrire(id, contexte);
  if (!lue.succes) return lue;
  const { experience: actuelle } = lue.donnees;

  if (analyse.data.compteId) {
    const compte = await db.compte.findUnique({
      where: { id: analyse.data.compteId },
      select: { id: true, entite: true, proprietaireId: true, archiveLe: true },
    });
    if (!compte || !compteVisible(await perimetreDe(contexte), compte)) {
      return echecIntrouvable("Ce compte n'existe pas, ou vous ne le voyez pas.");
    }
    if (compte.archiveLe) return echecFicheArchivee("Ce compte est archivé");
  }
  if (analyse.data.compteId === actuelle.compteId) return reussite(actuelle);

  const experience = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.experienceCandidat.update({
      where: { id },
      // L'interlocuteur était un contact de l'ANCIEN compte : il ne suit pas.
      data: { compteId: analyse.data.compteId, interlocuteurContactId: null },
    });
    await journaliserModification(transaction, "EXPERIENCE", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(experience);
}

/**
 * « Créer le compte prospect » : l'entreprise citée n'existe pas dans le CRM.
 * JAMAIS AUTOMATIQUE — c'est ce bouton, et lui seul. La création passe par
 * `preparerCreationCompte`, donc par le dédoublonnage ordinaire : un nom
 * voisin demande « filiale ou entité distincte », un nom identique propose
 * d'ouvrir la fiche existante. Compte et rattachement sont écrits dans la
 * MÊME transaction.
 */
export async function creerCompteDepuisExperience(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ExperienceCandidat>> {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaCreationCompteDepuisExperience.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lue = await experienceAEcrire(id, contexte);
  if (!lue.succes) return lue;
  const { experience: actuelle } = lue.donnees;
  if (actuelle.compteId) return echecEtat("Cette expérience est déjà rattachée à un compte.");

  const preparation = await preparerCreationCompte(
    {
      nom: actuelle.entreprise,
      statut: "PROSPECT",
      typeCompte: "CLIENT_FINAL",
      decisionRessemblance: analyse.data.decisionRessemblance,
    },
    contexte,
  );
  if (!preparation.succes) return preparation;

  const experience = await db.$transaction(async (transaction) => {
    const compte = await preparation.donnees(transaction);
    const modifiee = await transaction.experienceCandidat.update({
      where: { id },
      data: { compteId: compte.id },
    });
    await journaliserModification(transaction, "EXPERIENCE", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(experience);
}

/** L'interlocuteur cité EST un contact déjà connu du compte. */
export async function rattacherInterlocuteur(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ExperienceCandidat>> {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaRattachementInterlocuteur.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lue = await experienceAEcrire(id, contexte);
  if (!lue.succes) return lue;
  const { experience: actuelle } = lue.donnees;

  if (analyse.data.contactId) {
    const contact = await db.contact.findUnique({
      where: { id: analyse.data.contactId },
      select: { id: true, compteId: true, entite: true, proprietaireId: true, archiveLe: true },
    });
    if (!contact || !ficheVisible(await perimetreDe(contexte), contact)) {
      return echecIntrouvable("Ce contact n'existe pas, ou vous ne le voyez pas.");
    }
    if (contact.archiveLe) return echecFicheArchivee("Ce contact est archivé");
    if (!actuelle.compteId || contact.compteId !== actuelle.compteId) {
      return echecEtat("Choisissez un interlocuteur du compte où le candidat a travaillé.");
    }
  }
  if (analyse.data.contactId === actuelle.interlocuteurContactId) return reussite(actuelle);

  const experience = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.experienceCandidat.update({
      where: { id },
      data: { interlocuteurContactId: analyse.data.contactId },
    });
    await journaliserModification(transaction, "EXPERIENCE", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(experience);
}

/**
 * L'interlocuteur cité devient un CONTACT du compte. Une personne le décide :
 * jamais d'office. Source « cité par un candidat », date de collecte = ce
 * jour (la citation), fonction et direction reprises de l'expérience. Contact
 * et rattachement : une transaction. La création passe par
 * `preparerCreationContact` — droits, accès au compte, société, journal.
 */
export async function creerContactDepuisInterlocuteur(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ExperienceCandidat>> {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaCreationContactCite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lue = await experienceAEcrire(id, contexte);
  if (!lue.succes) return lue;
  const { experience: actuelle } = lue.donnees;
  if (!actuelle.compteId) return echecEtat("Rattachez d'abord l'expérience à un compte.");
  if (actuelle.interlocuteurContactId) return echecEtat("Cet interlocuteur est déjà rattaché à un contact.");

  const preparation = await preparerCreationContact(
    {
      prenom: analyse.data.prenom,
      nom: analyse.data.nom,
      compteId: actuelle.compteId,
      intitulePoste: actuelle.interlocuteurFonction,
      departement: actuelle.direction,
      source: "CITE_PAR_CANDIDAT",
    },
    contexte,
    { familleDirection: actuelle.familleDirection, dateCollecte: maintenant },
  );
  if (!preparation.succes) return preparation;

  const experience = await db.$transaction(async (transaction) => {
    const contact = await preparation.donnees(transaction);
    const modifiee = await transaction.experienceCandidat.update({
      where: { id },
      data: { interlocuteurContactId: contact.id },
    });
    await journaliserModification(transaction, "EXPERIENCE", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(experience);
}

/**
 * Une prise de référence auprès de l'interlocuteur cité.
 *
 * REFUSÉE SANS L'ACCORD DU CANDIDAT, et refusée si l'interlocuteur s'est
 * opposé au démarchage (règle 4) : une référence est un appel, et un appel à
 * quelqu'un qui l'a refusé reste un appel.
 *
 * DEUX ÉCHANGES, UNE TRANSACTION, et c'est voulu : la trace sur la fiche du
 * CANDIDAT nomme le contact ; celle sur la fiche du CONTACT ne nomme PAS le
 * candidat — elle est lue par l'équipe du compte, qui ne voit pas forcément
 * sa fiche (règle du vivier).
 */
export async function consignerPriseDeReference(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ExperienceCandidat>> {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;

  const analyse = schemaPriseDeReference.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lue = await experienceAEcrire(id, contexte);
  if (!lue.succes) return lue;
  const { experience, candidat } = lue.donnees;

  if (experience.accordReference !== "OUI") {
    return echecEtat("Le candidat n'a pas donné son accord pour qu'on contacte cette personne : aucune prise de référence.");
  }
  if (!experience.interlocuteurContactId) {
    return echecEtat("Rattachez d'abord l'interlocuteur cité à un contact du compte.");
  }
  const contact = await db.contact.findUnique({
    where: { id: experience.interlocuteurContactId },
    select: { id: true, prenom: true, nom: true, compteId: true, optOut: true, archiveLe: true },
  });
  if (!contact) return echecIntrouvable("Ce contact n'existe plus.");
  if (contact.archiveLe) return echecFicheArchivee("Ce contact est archivé");
  if (contact.optOut) {
    return echecEtat("Ce contact s'est opposé au démarchage : il ne peut pas être sollicité, même pour une référence.");
  }

  const compteRendu = analyse.data.compteRendu ?? null;
  const surLeCandidat = await preparerCreationActivite(
    {
      type: "NOTE",
      sujet: `Prise de référence auprès de ${nomComplet(contact.prenom, contact.nom)}`,
      compteRendu,
      candidatId: candidat.id,
      dateActivite: maintenant.toISOString(),
    },
    contexte,
    undefined,
    maintenant,
  );
  if (!surLeCandidat.succes) return surLeCandidat;
  const surLeContact = await preparerCreationActivite(
    {
      type: "NOTE",
      sujet: "Prise de référence sur un ancien collaborateur",
      contactId: contact.id,
      compteId: contact.compteId,
      dateActivite: maintenant.toISOString(),
    },
    contexte,
    undefined,
    maintenant,
  );
  if (!surLeContact.succes) return surLeContact;

  await db.$transaction(async (transaction) => {
    await surLeCandidat.donnees(transaction);
    await surLeContact.donnees(transaction);
  });
  return reussite(experience);
}

export async function archiverExperience(id: string, contexte: Contexte) {
  return changerArchivageExperience("archiver", id, contexte);
}

export async function restaurerExperience(id: string, contexte: Contexte) {
  return changerArchivageExperience("restaurer", id, contexte);
}

async function changerArchivageExperience(operation: "archiver" | "restaurer", id: string, contexte: Contexte) {
  const eteinte = refusFonctionEteinte("INTELLIGENCE_COMPTE");
  if (eteinte) return eteinte;
  const lue = await db.experienceCandidat.findUnique({ where: { id }, select: { candidatId: true } });
  if (!lue) return echecIntrouvable("Cette expérience n'existe plus.");
  // Le candidat doit pouvoir recevoir l'écriture (vivier, anonymisation,
  // archivage) ; le droit lui-même est revérifié par `changerArchivage`.
  const candidat = await candidatAEcrire(lue.candidatId, contexte);
  if (!candidat.succes) return candidat;
  return changerArchivage(
    operation,
    "EXPERIENCE",
    {
      lire: async () => {
        const experience = await db.experienceCandidat.findUnique({ where: { id } });
        return experience ? { ...experience, proprietaireId: candidat.donnees.proprietaireId } : null;
      },
      ecrire: async (client, data) => ({
        ...(await client.experienceCandidat.update({ where: { id }, data })),
        proprietaireId: candidat.donnees.proprietaireId,
      }),
    },
    contexte,
    "Cette expérience n'existe plus.",
  );
}

// -----------------------------------------------------------------------------
//  Lecture
// -----------------------------------------------------------------------------

/** Ce que la fiche candidat montre d'une expérience. */
export type ExperienceAffichee = Extract<
  Awaited<ReturnType<typeof listerExperiences>>,
  { succes: true }
>["donnees"][number];

/**
 * Les expériences d'un candidat, telles que SA FICHE les montre — donc à qui
 * voit le candidat (règle du vivier).
 *
 * CE QU'ON DIT D'UN COMPTE OU D'UN CONTACT QU'ON NE VOIT PAS : qu'il existe
 * ailleurs, rien d'autre (règle 32). Les propositions de rattachement ne
 * nomment que des comptes VISIBLES : on ne propose pas de rattacher à un
 * compte qu'on ne pourrait pas ouvrir.
 */
export async function listerExperiences(candidatId: string, contexte: Contexte) {
  const candidat = await db.candidat.findUnique({ where: { id: candidatId }, ...CANDIDAT_A_JUGER });
  if (!candidat) return echecIntrouvable("Ce candidat n'existe plus.");
  const perimetre = await perimetreDe(contexte);
  const refusVue = refusSurPersonne(contexte, perimetre, candidat);
  if (refusVue) return refusVue;

  const [experiences, comptes] = await Promise.all([
    db.experienceCandidat.findMany({
      where: { candidatId, ...ACTIF },
      orderBy: [{ debut: "desc" }, { creeLe: "desc" }],
      include: {
        compte: { select: { id: true, nom: true, entite: true, proprietaireId: true } },
        interlocuteurContact: {
          select: { id: true, prenom: true, nom: true, optOut: true, entite: true, proprietaireId: true, compteId: true },
        },
      },
    }),
    comptesComparables(),
  ]);

  // Les interlocuteurs que l'on peut CHOISIR, compte par compte : actifs,
  // visibles (règle 17). Une requête pour tous les comptes rattachés.
  const comptesRattaches = [...new Set(experiences.map((e) => e.compteId).filter((id): id is string => Boolean(id)))];
  const contactsDisponibles = comptesRattaches.length
    ? await db.contact.findMany({
        where: { compteId: { in: comptesRattaches }, ...ACTIF, ...filtreContacts(perimetre) },
        orderBy: [{ nom: "asc" }, { prenom: "asc" }],
        select: { id: true, prenom: true, nom: true, intitulePoste: true, compteId: true },
      })
    : [];

  return reussite(
    experiences.map((experience) => {
      const { compte, interlocuteurContact, ...champs } = experience;
      const compteVu = compte && compteVisible(perimetre, compte) ? { id: compte.id, nom: compte.nom } : null;
      const contactVu =
        interlocuteurContact && ficheVisible(perimetre, interlocuteurContact)
          ? {
              id: interlocuteurContact.id,
              nom: nomComplet(interlocuteurContact.prenom, interlocuteurContact.nom),
              optOut: interlocuteurContact.optOut,
            }
          : null;
      const propositions = experience.compteId
        ? []
        : comptesRessemblants({ nom: experience.entreprise, entite: experience.entiteCitee }, comptes)
            .filter((r) => compteVisible(perimetre, r.compte))
            .slice(0, 5)
            .map((r) => ({ id: r.compte.id, nom: r.compte.nom, certain: motifCertain(r.motif) }));
      return {
        ...champs,
        compte: compteVu,
        /** Rattaché à un compte que la personne ne voit pas (autre société). */
        compteAilleurs: Boolean(compte) && !compteVu,
        interlocuteurContact: contactVu,
        interlocuteurAilleurs: Boolean(interlocuteurContact) && !contactVu,
        propositions,
        contactsDisponibles: contactsDisponibles
          .filter((contact) => contact.compteId === experience.compteId)
          .map((contact) => ({
            id: contact.id,
            nom: nomComplet(contact.prenom, contact.nom),
            poste: contact.intitulePoste,
          })),
      };
    }),
  );
}
