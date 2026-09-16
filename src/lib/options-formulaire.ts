/**
 * =============================================================================
 *  Alimentation des listes déroulantes
 * =============================================================================
 *  Ces requêtes sont factorisées ici parce qu'elles servent aux écrans de
 *  création ET de modification, pour les contacts comme pour les comptes.
 *
 *  Elles ne remontent que `id` + libellé : inutile de charger des fiches
 *  entières pour remplir un `<select>`.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { nomComplet } from "@/lib/utils";

export type OptionSimple = { id: string; libelle: string };

/** Toutes les entreprises, par ordre alphabétique. */
export async function listerOptionsComptes(): Promise<OptionSimple[]> {
  const comptes = await db.compte.findMany({
    orderBy: { nom: "asc" },
    select: { id: true, nom: true },
  });
  return comptes.map((compte) => ({ id: compte.id, libelle: compte.nom }));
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

/**
 * Personnes pouvant être désignées comme manager.
 *
 * `exclureId` retire le contact en cours d'édition de sa propre liste : sans ça,
 * on pourrait se désigner soi-même comme son propre manager et créer un cycle
 * dans l'organigramme.
 */
export async function listerOptionsManagers(
  exclureId?: string,
): Promise<OptionSimple[]> {
  const contacts = await db.contact.findMany({
    where: exclureId ? { id: { not: exclureId } } : undefined,
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      compte: { select: { nom: true } },
    },
  });

  return contacts.map((contact) => ({
    id: contact.id,
    // On suffixe par l'entreprise : dans une base de plusieurs milliers de
    // lignes, « Marc Lefèvre » tout seul ne permet pas de choisir.
    libelle: contact.compte
      ? `${nomComplet(contact.prenom, contact.nom)} — ${contact.compte.nom}`
      : nomComplet(contact.prenom, contact.nom),
  }));
}

/**
 * Contacts proposables comme demandeur d'un besoin.
 * `compteId` restreint la liste aux interlocuteurs de l'entreprise concernée,
 * ce qui évite de désigner par erreur quelqu'un d'une autre société.
 */
export async function listerOptionsContacts(
  compteId?: string | null,
): Promise<OptionSimple[]> {
  const contacts = await db.contact.findMany({
    where: compteId ? { compteId } : undefined,
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      compte: { select: { nom: true } },
    },
  });

  return contacts.map((contact) => ({
    id: contact.id,
    libelle: contact.compte
      ? `${nomComplet(contact.prenom, contact.nom)} — ${contact.compte.nom}`
      : nomComplet(contact.prenom, contact.nom),
  }));
}

/** Entreprises pouvant être désignées comme maison-mère. */
export async function listerOptionsComptesParents(
  exclureId?: string,
): Promise<OptionSimple[]> {
  const comptes = await db.compte.findMany({
    where: exclureId ? { id: { not: exclureId } } : undefined,
    orderBy: { nom: "asc" },
    select: { id: true, nom: true },
  });
  return comptes.map((compte) => ({ id: compte.id, libelle: compte.nom }));
}
