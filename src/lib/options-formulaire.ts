/**
 * =============================================================================
 *  Alimentation des listes déroulantes
 * =============================================================================
 *  Ces requêtes sont factorisées ici parce qu'elles servent aux écrans de
 *  création ET de modification, pour les contacts comme pour les comptes.
 *
 *  Elles ne remontent que `id` + libellé : inutile de charger des fiches
 *  entières pour remplir un `<select>`.
 *
 *  FICHES ARCHIVÉES : elles ne sont jamais proposées… sauf celle déjà
 *  sélectionnée sur la fiche en cours de modification (paramètre `conserver`).
 *  Sans cette exception, un contact dont l'entreprise a été archivée verrait
 *  son menu « Entreprise » revenir à vide, et la simple correction d'une
 *  faute de frappe le détacherait silencieusement de sa société.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { nomComplet } from "@/lib/utils";
import { filtreComptes, filtreContacts, filtreVivier, type Perimetre } from "@/lib/perimetre";

export type OptionSimple = { id: string; libelle: string };

type Identifiant = string | null | undefined;

/** Fiches actives, plus celles explicitement conservées. */
function activesOuConservees(conserver: Identifiant[]) {
  const ids = conserver.filter((id): id is string => Boolean(id));
  return {
    OR: [{ archiveLe: null }, ...(ids.length > 0 ? [{ id: { in: ids } }] : [])],
  };
}

/** Suffixe signalant une option archivée conservée dans un menu. */
function libelleArchive(libelle: string, archiveLe: Date | null): string {
  return archiveLe ? `${libelle} (archivé)` : libelle;
}

/**
 * LE PÉRIMÈTRE DE QUI REMPLIT LE FORMULAIRE, en premier paramètre et
 * obligatoire (lot 9d) : un menu déroulant montre des NOMS, et les noms des
 * contacts d'une autre société sont précisément ce que la règle 32 cache. Ces
 * listes lisaient toute la base ; c'était déjà vrai des contacts depuis le
 * lot 8, que le cloisonnement des fiches n'avait pas atteint ici.
 */

/** Les entreprises visibles, par ordre alphabétique. */
export async function listerOptionsComptes(
  perimetre: Perimetre,
  conserver: Identifiant[] = [],
): Promise<OptionSimple[]> {
  const comptes = await db.compte.findMany({
    where: { AND: [activesOuConservees(conserver), filtreComptes(perimetre)] },
    orderBy: { nom: "asc" },
    select: { id: true, nom: true, archiveLe: true },
  });
  return comptes.map((compte) => ({
    id: compte.id,
    libelle: libelleArchive(compte.nom, compte.archiveLe),
  }));
}

/** Tous les collaborateurs actifs, pour l'attribution d'un portefeuille. */
export async function listerOptionsUtilisateurs(): Promise<OptionSimple[]> {
  const utilisateurs = await db.utilisateur.findMany({
    where: { actif: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: { id: true, prenom: true, nom: true },
  });
  return utilisateurs.map((utilisateur) => ({
    id: utilisateur.id,
    libelle: nomComplet(utilisateur.prenom, utilisateur.nom),
  }));
}

/** Libellé d'un contact suffixé de son entreprise. */
function libelleContact(contact: {
  prenom: string;
  nom: string;
  archiveLe: Date | null;
  compte: { nom: string } | null;
}): string {
  // On suffixe par l'entreprise : dans une base de plusieurs milliers de
  // lignes, « Marc Lefèvre » tout seul ne permet pas de choisir.
  const libelle = contact.compte
    ? `${nomComplet(contact.prenom, contact.nom)} — ${contact.compte.nom}`
    : nomComplet(contact.prenom, contact.nom);
  return libelleArchive(libelle, contact.archiveLe);
}

const CHAMPS_CONTACT = {
  id: true,
  prenom: true,
  nom: true,
  archiveLe: true,
  compte: { select: { nom: true } },
} as const;

/**
 * Personnes pouvant être désignées comme manager.
 *
 * `exclureId` retire le contact en cours d'édition de sa propre liste : sans ça,
 * on pourrait se désigner soi-même comme son propre manager et créer un cycle
 * dans l'organigramme.
 */
export async function listerOptionsManagers(
  perimetre: Perimetre,
  exclureId?: string,
  conserver: Identifiant[] = [],
): Promise<OptionSimple[]> {
  const contacts = await db.contact.findMany({
    where: {
      AND: [
        activesOuConservees(conserver),
        exclureId ? { id: { not: exclureId } } : {},
        filtreContacts(perimetre),
      ],
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: CHAMPS_CONTACT,
  });
  return contacts.map((contact) => ({ id: contact.id, libelle: libelleContact(contact) }));
}

/**
 * Contacts proposables comme demandeur d'un besoin.
 * `compteId` restreint la liste aux interlocuteurs de l'entreprise concernée,
 * ce qui évite de désigner par erreur quelqu'un d'une autre société.
 */
export async function listerOptionsContacts(
  perimetre: Perimetre,
  compteId?: string | null,
  conserver: Identifiant[] = [],
): Promise<OptionSimple[]> {
  const contacts = await db.contact.findMany({
    where: {
      AND: [activesOuConservees(conserver), compteId ? { compteId } : {}, filtreContacts(perimetre)],
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: CHAMPS_CONTACT,
  });
  return contacts.map((contact) => ({ id: contact.id, libelle: libelleContact(contact) }));
}

/** Entreprises pouvant être désignées comme maison-mère. */
export async function listerOptionsComptesParents(
  perimetre: Perimetre,
  exclureId?: string,
  conserver: Identifiant[] = [],
): Promise<OptionSimple[]> {
  const comptes = await db.compte.findMany({
    where: {
      AND: [
        activesOuConservees(conserver),
        exclureId ? { id: { not: exclureId } } : {},
        filtreComptes(perimetre),
      ],
    },
    orderBy: { nom: "asc" },
    select: { id: true, nom: true, archiveLe: true },
  });
  return comptes.map((compte) => ({
    id: compte.id,
    libelle: libelleArchive(compte.nom, compte.archiveLe),
  }));
}

/**
 * Les consultants qu'on peut désigner comme coopteurs (09/12/2026) : ceux que
 * l'on voit (règle du vivier, `filtreVivier`), plus celui déjà choisi.
 */
export async function listerOptionsConsultants(perimetre: Perimetre, conserver: Identifiant = null): Promise<OptionSimple[]> {
  const consultants = await db.candidat.findMany({
    where: {
      OR: [
        { statut: "CONSULTANT", archiveLe: null, anonymiseLe: null, supprimeLe: null, ...filtreVivier(perimetre) },
        ...(conserver ? [{ id: conserver }] : []),
      ],
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: { id: true, prenom: true, nom: true },
  });
  return consultants.map((consultant) => ({ id: consultant.id, libelle: nomComplet(consultant.prenom, consultant.nom) }));
}
