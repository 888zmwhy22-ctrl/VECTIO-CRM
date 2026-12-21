/**
 * =============================================================================
 *  Références de candidats : la prise de référence (21/12/2026)
 * =============================================================================
 *  Un candidat donne des références (un ancien manager, un client) ; son
 *  PORTEUR les appelle. Une référence est une FICHE LÉGÈRE, au niveau du
 *  candidat, jamais d'un besoin.
 *
 *  DROITS : ceux de la fiche du candidat — la lire pour voir ses références
 *  (règle du vivier, `refusSurPersonne`), la MODIFIER pour en ajouter, en
 *  changer le statut, la convertir en contact (`exigerDroitSurFiche`, donc
 *  jamais en « voir comme », règle 15).
 *
 *  RGPD — DONNÉES D'UN TIERS (règles 4, 16 et 43) :
 *    - aucun appel ne se consigne sans l'ACCORD du candidat (`OUI`) ;
 *    - jamais vers une personne OPPOSÉE au démarchage : la liste
 *      d'empreintes (illisible = refus) et les contacts opposés en base, par
 *      adresse ou par numéro ;
 *    - vidée à l'anonymisation du candidat, rendue par son export.
 *
 *  CE N'EST PAS DE LA PROSPECTION (règle 54) : rien ici ne crée d'échange,
 *  donc rien ne réserve un contact ni ne compte en cold call. « Consigner
 *  l'appel » écrit le statut et une note datée sur la référence, au journal.
 *
 *  CONVERTIBLE, JAMAIS D'OFFICE : à la prise, l'écran SUGGÈRE « Créer un
 *  contact » ou « Lier à un contact existant » ; la création passe par
 *  `preparerCreationContact` (dédoublonnage, opposition), la liaison n'écrit
 *  rien sur le contact.
 *
 *  RIEN NE SE RÉVEILLE (règle 20) : « Références à prendre » de Ma journée se
 *  calcule à l'affichage, et disparaît dès qu'une référence est « Prise » ou
 *  « Pas de réponse ».
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { cleEmail, cleTelephone } from "@/lib/dedoublonnage";
import { contactVisible, filtreContacts, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { libelle, STATUTS_REFERENCE, STATUTS_REFERENCE_EN_ATTENTE } from "@/lib/referentiels";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { echecFicheAnonymisee } from "@/lib/services/candidats";
import { preparerCreationContact } from "@/lib/services/contacts";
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
import { journaliserArchivage, journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { chargerListeOpposition, MESSAGE_PERSONNE_OPPOSEE } from "@/lib/services/oppositions";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne } from "@/lib/services/visibilite";
import { clausesRechercheMots, contientTexte, formaterDate, nomComplet } from "@/lib/utils";
import { schemaReferenceCandidat, schemaStatutReference } from "@/lib/validations";
import type { ReferenceCandidat } from "@/generated/prisma/client";

/** Le nombre de lignes montrées dans Ma journée ; le reste se dit. */
export const LIGNES_REFERENCES_MAX = 8;

const NOM = { select: { prenom: true, nom: true } } as const;

const LECTURE = {
  prisPar: NOM,
  contact: { select: { id: true, prenom: true, nom: true } },
} as const;

export type ReferenceAffichee = {
  id: string;
  candidatId: string;
  nom: string;
  relation: string | null;
  telephone: string | null;
  email: string | null;
  statut: string;
  note: string | null;
  accordReference: string;
  prisPar: string | null;
  prisLe: Date | null;
  contact: { id: string; nom: string } | null;
};

function afficher(
  reference: ReferenceCandidat & {
    prisPar: { prenom: string; nom: string } | null;
    contact: { id: string; prenom: string; nom: string } | null;
  },
): ReferenceAffichee {
  return {
    id: reference.id,
    candidatId: reference.candidatId,
    nom: reference.nom,
    relation: reference.relation,
    telephone: reference.telephone,
    email: reference.email,
    statut: reference.statut,
    note: reference.note,
    accordReference: reference.accordReference,
    prisPar: reference.prisPar ? nomComplet(reference.prisPar.prenom, reference.prisPar.nom) : null,
    prisLe: reference.prisLe,
    contact: reference.contact ? { id: reference.contact.id, nom: nomComplet(reference.contact.prenom, reference.contact.nom) } : null,
  };
}

// -----------------------------------------------------------------------------
//  Le candidat, et le droit sur lui
// -----------------------------------------------------------------------------

async function candidatLu(candidatId: string) {
  return db.candidat.findUnique({ where: { id: candidatId }, include: { missions: MISSIONS_QUI_OCCUPENT } });
}

/** Le droit d'ÉCRIRE : modifier la fiche du candidat, ni archivée ni anonymisée. */
async function refusEcriture(candidatId: string, contexte: Contexte): Promise<EchecService | null> {
  const candidat = await candidatLu(candidatId);
  if (!candidat || candidat.supprimeLe) return echecIntrouvable("Ce candidat n'existe plus.");
  if (candidat.anonymiseLe) return echecFicheAnonymisee();
  if (candidat.archiveLe) return echecFicheArchivee("Ce candidat est archivé");
  return exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
}

async function referenceEcrivable(id: string, contexte: Contexte): Promise<ResultatService<ReferenceCandidat>> {
  const reference = await db.referenceCandidat.findUnique({ where: { id } });
  if (!reference || reference.supprimeLe) return echecIntrouvable("Cette référence n'existe plus.");
  if (reference.archiveLe) return echecFicheArchivee("Cette référence est archivée");
  const refus = await refusEcriture(reference.candidatId, contexte);
  if (refus) return refus;
  return reussite(reference);
}

// -----------------------------------------------------------------------------
//  L'opposition au démarchage (règle 4)
// -----------------------------------------------------------------------------

/**
 * JAMAIS VERS UN OPPOSÉ : la liste d'empreintes (une liste illisible fait
 * REFUSER, jamais passer) et les contacts encore en base qui se sont opposés,
 * par adresse ou par numéro — toute la base, périmètre non compris (règle 17).
 */
export async function refusSiReferenceOpposee(coordonnees: { email: string | null; telephone: string | null }): Promise<EchecService | null> {
  const email = cleEmail(coordonnees.email);
  const numero = cleTelephone(coordonnees.telephone);
  if (!email && !numero) return null;

  const liste = await chargerListeOpposition();
  if (!liste.succes) return liste;
  if (liste.donnees.correspondances({ email, telephone: coordonnees.telephone }).length > 0) return echec(MESSAGE_PERSONNE_OPPOSEE);

  const opposes = await db.contact.findMany({
    where: {
      optOut: true,
      OR: [
        ...(email ? [{ email }, { emailPerso: email }] : []),
        ...(numero ? [{ telephone: { not: null } }, { mobile: { not: null } }, { mobilePerso: { not: null } }] : []),
      ],
    },
    select: { email: true, emailPerso: true, telephone: true, mobile: true, mobilePerso: true },
  });
  const memePersonne = opposes.some(
    (contact) =>
      (email && (cleEmail(contact.email) === email || cleEmail(contact.emailPerso) === email)) ||
      (numero && [contact.telephone, contact.mobile, contact.mobilePerso].some((n) => cleTelephone(n) === numero)),
  );
  return memePersonne
    ? echec("Cette personne s'est opposée au démarchage : on ne l'appelle pas, même pour une référence.")
    : null;
}

// -----------------------------------------------------------------------------
//  Lire
// -----------------------------------------------------------------------------

/** Les références d'un candidat, pour qui voit sa fiche (règle du vivier). */
export async function listerReferencesDuCandidat(
  candidatId: string,
  contexte: Contexte,
): Promise<ResultatService<ReferenceAffichee[]>> {
  const candidat = await candidatLu(candidatId);
  if (!candidat || candidat.supprimeLe) return echecIntrouvable("Ce candidat n'existe plus.");
  if (refusSurPersonne(contexte, await perimetreDe(contexte), candidat)) return echecIntrouvable("Ce candidat n'existe plus.");
  const references = await db.referenceCandidat.findMany({
    where: { candidatId, ...ACTIF, supprimeLe: null },
    orderBy: { creeLe: "asc" },
    include: LECTURE,
  });
  return reussite(references.map(afficher));
}

export type ReferenceAPrendre = ReferenceAffichee & { candidat: string };

/**
 * « RÉFÉRENCES À PRENDRE » : celles qui attendent un appel (`A_PRENDRE`,
 * `A_RELANCER`), des candidats dont JE suis le porteur. Calculé à
 * l'affichage (règle 20). Rien en « voir comme » ne s'écrit d'ici ; la
 * lecture, elle, suit la personne regardée comme le reste de Ma journée.
 */
export async function lireReferencesAPrendre(contexte: Contexte): Promise<{ lignes: ReferenceAPrendre[]; total: number }> {
  if (!contexte.utilisateurId) return { lignes: [], total: 0 };
  const references = await db.referenceCandidat.findMany({
    where: {
      ...ACTIF,
      supprimeLe: null,
      statut: { in: [...STATUTS_REFERENCE_EN_ATTENTE] },
      candidat: { is: { ...ACTIF, supprimeLe: null, anonymiseLe: null, proprietaireId: contexte.utilisateurId } },
    },
    orderBy: [{ statut: "asc" }, { creeLe: "asc" }],
    include: { ...LECTURE, candidat: { select: { prenom: true, nom: true } } },
  });
  const lignes = references.map((reference) => ({ ...afficher(reference), candidat: nomComplet(reference.candidat.prenom, reference.candidat.nom) }));
  return { lignes, total: lignes.length };
}

// -----------------------------------------------------------------------------
//  Écrire
// -----------------------------------------------------------------------------

/** Ajouter une référence : une fiche légère, « À prendre ». */
export async function ajouterReference(
  candidatId: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ReferenceCandidat>> {
  const analyse = schemaReferenceCandidat.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = await refusEcriture(candidatId, contexte);
  if (refus) return refus;
  const opposee = await refusSiReferenceOpposee(analyse.data);
  if (opposee) return opposee;

  const { accordReference, ...champs } = analyse.data;
  const reference = await db.$transaction(async (transaction) => {
    const creee = await transaction.referenceCandidat.create({
      data: {
        ...champs,
        candidatId,
        creeParId: contexte.utilisateurId,
        ...(accordReference ? { accordReference, accordReferenceLe: accordReference === "OUI" ? maintenant : null } : {}),
      },
    });
    await journaliserCreation(transaction, "REFERENCE_CANDIDAT", creee.id, contexte);
    return creee;
  });
  return reussite(reference);
}

/** Corriger une référence : nom, relation, coordonnées, note, accord. Jamais le statut ici. */
export async function modifierReference(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<ReferenceCandidat>> {
  const analyse = schemaReferenceCandidat.partial({ nom: true }).safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const lue = await referenceEcrivable(id, contexte);
  if (!lue.succes) return lue;
  const actuelle = lue.donnees;

  const { accordReference, ...champs } = analyse.data;
  const donnees: Partial<ReferenceCandidat> = {};
  for (const [cle, valeur] of Object.entries(champs) as [keyof typeof champs, string | null | undefined][]) {
    if (valeur !== undefined) (donnees as Record<string, unknown>)[cle] = valeur;
  }
  if (accordReference && accordReference !== actuelle.accordReference) {
    donnees.accordReference = accordReference;
    donnees.accordReferenceLe = accordReference === "OUI" ? maintenant : null;
  }
  if (donnees.email !== undefined || donnees.telephone !== undefined) {
    const opposee = await refusSiReferenceOpposee({
      email: donnees.email !== undefined ? donnees.email : actuelle.email,
      telephone: donnees.telephone !== undefined ? donnees.telephone : actuelle.telephone,
    });
    if (opposee) return opposee;
  }
  if (Object.keys(donnees).length === 0) return reussite(actuelle);

  const reference = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.referenceCandidat.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "REFERENCE_CANDIDAT", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(reference);
}

export type StatutChange = {
  reference: ReferenceCandidat;
  /** Vrai à la PRISE d'une référence qui n'a pas encore de contact : l'écran propose la conversion. */
  suggererContact: boolean;
};

/**
 * CHANGER LE STATUT — c'est aussi CONSIGNER L'APPEL : « Prise », « Pas de
 * réponse », « À relancer » disent ce qu'a donné un appel, et la note
 * facultative s'ajoute, datée, à celle de la référence. Tout statut qui
 * suppose un appel exige l'ACCORD du candidat et une personne NON opposée.
 * Aucun échange n'est créé : rien ne réserve, rien ne compte (règle 54).
 */
export async function changerStatutReference(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<StatutChange>> {
  const analyse = schemaStatutReference.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const lue = await referenceEcrivable(id, contexte);
  if (!lue.succes) return lue;
  const actuelle = lue.donnees;
  const { statut, note } = analyse.data;

  if (statut !== "A_PRENDRE") {
    if (actuelle.accordReference !== "OUI") {
      return echecEtat("Le candidat n'a pas donné son accord pour qu'on contacte cette référence : recueillez-le d'abord.");
    }
    const opposee = await refusSiReferenceOpposee(actuelle);
    if (opposee) return opposee;
  }

  const donnees: Partial<ReferenceCandidat> = { statut };
  if (note) {
    const ligne = `${formaterDate(maintenant)} — ${libelle(STATUTS_REFERENCE, statut)} : ${note}`;
    donnees.note = actuelle.note ? `${actuelle.note}\n${ligne}` : ligne;
  }
  if (statut === "PRISE" && actuelle.statut !== "PRISE") {
    donnees.prisLe = maintenant;
    donnees.prisParId = contexte.utilisateurId;
  }
  if (statut === actuelle.statut && !donnees.note) return reussite({ reference: actuelle, suggererContact: false });

  const reference = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.referenceCandidat.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "REFERENCE_CANDIDAT", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite({ reference, suggererContact: reference.statut === "PRISE" && !reference.contactId });
}

/** Archiver une référence saisie par erreur (règle 8 : rien ne se supprime). */
export async function archiverReference(id: string, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<ReferenceCandidat>> {
  const lue = await referenceEcrivable(id, contexte);
  if (!lue.succes) return lue;
  const reference = await db.$transaction(async (transaction) => {
    const archivee = await transaction.referenceCandidat.update({
      where: { id },
      data: { archiveLe: maintenant, archiveParId: contexte.utilisateurId },
    });
    await journaliserArchivage(transaction, "REFERENCE_CANDIDAT", id, "ARCHIVAGE", contexte);
    return archivee;
  });
  return reussite(reference);
}

/** Le prénom et le nom d'une référence saisie d'un bloc (« Marie Durand »). */
function prenomEtNom(nom: string): { prenom: string; nom: string } {
  const mots = nom.trim().split(/\s+/);
  return mots.length > 1 ? { prenom: mots[0], nom: mots.slice(1).join(" ") } : { prenom: "", nom: mots[0] ?? "" };
}

/**
 * « CRÉER UN CONTACT » : la référence devient un contact par le chemin
 * ordinaire (`preparerCreationContact` : droit de créer, dédoublonnage par
 * adresse et numéro, opposition), sans compte, puis s'y rattache — dans UNE
 * transaction. Jamais d'office : c'est un geste.
 */
export async function creerContactDepuisReference(id: string, contexte: Contexte): Promise<ResultatService<ReferenceCandidat>> {
  const lue = await referenceEcrivable(id, contexte);
  if (!lue.succes) return lue;
  const actuelle = lue.donnees;
  if (actuelle.contactId) return echecEtat("Cette référence est déjà rattachée à un contact.");
  const opposee = await refusSiReferenceOpposee(actuelle);
  if (opposee) return opposee;

  const preparation = await preparerCreationContact(
    {
      ...prenomEtNom(actuelle.nom),
      email: actuelle.email ?? "",
      telephone: actuelle.telephone ?? "",
      intitulePoste: actuelle.relation ?? "",
    },
    contexte,
  );
  if (!preparation.succes) return preparation;

  const reference = await db.$transaction(async (transaction) => {
    const contact = await preparation.donnees(transaction);
    const modifiee = await transaction.referenceCandidat.update({ where: { id }, data: { contactId: contact.id } });
    await journaliserModification(transaction, "REFERENCE_CANDIDAT", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(reference);
}

/**
 * « LIER À UN CONTACT EXISTANT » : un contact que l'on VOIT, non opposé.
 * Rien ne s'écrit sur le contact (ni échange, ni statut, ni réservation).
 */
export async function lierReferenceAContact(
  id: string,
  contactId: string,
  contexte: Contexte,
): Promise<ResultatService<ReferenceCandidat>> {
  const lue = await referenceEcrivable(id, contexte);
  if (!lue.succes) return lue;
  const actuelle = lue.donnees;
  const contact = await db.contact.findUnique({ where: { id: contactId }, include: SOCIETES_DU_CONTACT });
  if (!contact || contact.archiveLe || contact.supprimeLe || !contactVisible(await perimetreDe(contexte), contact)) {
    return echecIntrouvable("Ce contact n'existe plus.");
  }
  if (contact.optOut) return echec("Ce contact s'est opposé au démarchage : une référence ne s'y rattache pas.");
  if (actuelle.contactId === contactId) return reussite(actuelle);

  const reference = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.referenceCandidat.update({ where: { id }, data: { contactId } });
    await journaliserModification(transaction, "REFERENCE_CANDIDAT", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(reference);
}

/**
 * Les contacts à proposer pour une liaison : ceux que l'on VOIT, non opposés,
 * cherchés PAR MOTS (règle 2). Huit au plus.
 */
export async function chercherContactsPourReference(
  recherche: string,
  contexte: Contexte,
): Promise<{ id: string; nom: string; compte: string | null }[]> {
  const mots = recherche.trim();
  if (mots.length < 2) return [];
  const contacts = await db.contact.findMany({
    where: {
      AND: [
        { ...ACTIF, supprimeLe: null, optOut: false },
        filtreContacts(await perimetreDe(contexte)),
        ...clausesRechercheMots(mots, (mot) => [
          { prenom: contientTexte(mot) },
          { nom: contientTexte(mot) },
          { email: contientTexte(mot) },
        ]),
      ],
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    take: 8,
    select: { id: true, prenom: true, nom: true, compte: { select: { nom: true } } },
  });
  return contacts.map((contact) => ({ id: contact.id, nom: nomComplet(contact.prenom, contact.nom), compte: contact.compte?.nom ?? null }));
}
