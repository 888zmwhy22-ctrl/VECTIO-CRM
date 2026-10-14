/**
 * =============================================================================
 *  Service — Contacts (personnes)
 * =============================================================================
 *  ⚠️ RGPD — Ce service manipule des données personnelles. L'opposition au
 *  démarchage (`optOut`) et sa date ont une valeur probatoire : elles ne sont
 *  écrites qu'ici, selon les règles ci-dessous.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaContact, schemaStatutContact } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import type { Contact } from "@/generated/prisma/client";

/**
 * Enregistre la date d'opposition quand la case vient d'être cochée, et
 * l'efface quand l'opposition est levée. Ce champ a une valeur probatoire :
 * il faut pouvoir prouver DEPUIS QUAND une personne s'est opposée — une
 * nouvelle sauvegarde de la fiche ne doit donc jamais rajeunir la date.
 */
export function calculerDateOptOut(
  optOutDemande: boolean,
  optOutActuel: boolean,
  dateActuelle: Date | null,
): Date | null {
  if (!optOutDemande) return null;
  if (optOutActuel && dateActuelle) return dateActuelle;
  return new Date();
}

/**
 * Contrôle d'unicité explicite AVANT l'écriture, pour rendre un message
 * compréhensible. Sans lui, l'utilisateur recevrait une erreur SQL brute.
 */
async function verifierEmailLibre(
  email: string | null,
  idExclu?: string,
): Promise<EchecService | null> {
  if (!email) return null;

  const existant = await db.contact.findUnique({
    where: { email },
    select: { id: true, prenom: true, nom: true },
  });
  if (!existant || existant.id === idExclu) return null;

  return echec(`Cet email est déjà utilisé par ${existant.prenom} ${existant.nom}.`, {
    email: ["Adresse déjà présente dans la base."],
  });
}

export async function creerContact(
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const analyse = schemaContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { optOut, ...reste } = analyse.data;

  const conflit = await verifierEmailLibre(reste.email);
  if (conflit) return conflit;

  const contact = await db.contact.create({
    data: { ...reste, optOut, optOutLe: optOut ? new Date() : null },
  });
  return reussite(contact);
}

/**
 * Remplace la fiche complète, comme le fait le formulaire de modification.
 * Renvoie aussi l'entreprise de rattachement AVANT modification : si le
 * contact change de société, les deux fiches entreprise sont à rafraîchir.
 */
export async function modifierContact(
  id: string,
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<{ contact: Contact; compteIdPrecedent: string | null }>> {
  const analyse = schemaContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  if (analyse.data.managerId === id) {
    return echec("Un contact ne peut pas être son propre manager.", {
      managerId: ["Choisissez une autre personne."],
    });
  }

  const actuel = await db.contact.findUnique({
    where: { id },
    select: { optOut: true, optOutLe: true, compteId: true },
  });
  if (!actuel) return echec("Ce contact n'existe plus.");

  const { optOut, ...reste } = analyse.data;

  const conflit = await verifierEmailLibre(reste.email, id);
  if (conflit) return conflit;

  const contact = await db.contact.update({
    where: { id },
    data: {
      ...reste,
      optOut,
      optOutLe: calculerDateOptOut(optOut, actuel.optOut, actuel.optOutLe),
    },
  });
  return reussite({ contact, compteIdPrecedent: actuel.compteId });
}

/**
 * Change uniquement le statut. Utilisé par le menu rapide de la fiche contact :
 * envoyer tout le formulaire pour un simple changement de statut serait inutile
 * et risquerait d'écraser des champs modifiés ailleurs entre-temps.
 */
export async function changerStatutContact(
  id: string,
  entree: unknown,
  _contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const analyse = schemaStatutContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.contact.findUnique({ where: { id }, select: { id: true } });
  if (!actuel) return echec("Ce contact n'existe plus.");

  const contact = await db.contact.update({
    where: { id },
    data: { statut: analyse.data.statut },
  });
  return reussite(contact);
}

export async function supprimerContact(
  id: string,
  _contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const actuel = await db.contact.findUnique({ where: { id }, select: { id: true } });
  if (!actuel) return echec("Ce contact n'existe plus.");

  await db.contact.delete({ where: { id } });
  return reussite({ id });
}
