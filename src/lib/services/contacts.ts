/**
 * =============================================================================
 *  Service — Contacts (personnes)
 * =============================================================================
 *  ⚠️ RGPD — Ce service manipule des données personnelles. L'opposition au
 *  démarchage (`optOut`) et sa date ont une valeur probatoire : elles ne sont
 *  écrites qu'ici, selon les règles ci-dessous.
 *
 *  Un contact ne se supprime jamais : il s'archive (voir `archivage.ts`). C'est
 *  aussi ce qui conserve la PREUVE d'une opposition : supprimer la fiche d'une
 *  personne opposée permettrait à un futur import de la réintroduire.
 *
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction — y compris la pose et la levée d'une opposition, avec leur date.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaContact, schemaStatutContact } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  echecFicheArchivee,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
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
 *
 * Le cas d'un email porté par un contact ARCHIVÉ a son propre message : la
 * fiche existe, mais l'utilisateur ne la voit plus dans les listes. Lui dire
 * « déjà utilisé » sans préciser où le laisserait chercher en vain.
 */
async function verifierEmailLibre(
  email: string | null,
  idExclu?: string,
): Promise<EchecService | null> {
  if (!email) return null;

  const existant = await db.contact.findUnique({
    where: { email },
    select: { id: true, prenom: true, nom: true, archiveLe: true },
  });
  if (!existant || existant.id === idExclu) return null;

  if (existant.archiveLe) {
    return echec(
      `Cet email appartient à ${existant.prenom} ${existant.nom}, dont la fiche est archivée : restaurez-la plutôt que d'en créer une nouvelle.`,
      { email: ["Adresse d'un contact archivé."] },
    );
  }

  return echec(`Cet email est déjà utilisé par ${existant.prenom} ${existant.nom}.`, {
    email: ["Adresse déjà présente dans la base."],
  });
}

export async function creerContact(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const analyse = schemaContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "CONTACT");
  if (refusDroit) return refusDroit;

  const { optOut, ...reste } = analyse.data;

  const conflit = await verifierEmailLibre(reste.email);
  if (conflit) return conflit;

  const refus = await verifierReferencesActives({
    compteId: reste.compteId,
    managerId: reste.managerId,
  });
  if (refus) return refus;

  const contact = await db.$transaction(async (transaction) => {
    // Toute création a un propriétaire : à défaut de choix explicite, c'est la
    // personne qui saisit. Une fiche orpheline n'apparaît dans aucun portefeuille.
    const cree = await transaction.contact.create({
      data: {
        ...reste,
        proprietaireId: reste.proprietaireId ?? contexte.utilisateurId,
        optOut,
        optOutLe: optOut ? new Date() : null,
      },
    });
    await journaliserCreation(transaction, "CONTACT", cree.id, contexte);
    return cree;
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
  contexte: Contexte,
): Promise<ResultatService<{ contact: Contact; compteIdPrecedent: string | null }>> {
  const analyse = schemaContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  if (analyse.data.managerId === id) {
    return echec("Un contact ne peut pas être son propre manager.", {
      managerId: ["Choisissez une autre personne."],
    });
  }

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.contact.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce contact est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
  if (refusDroit) return refusDroit;

  const { optOut, ...reste } = analyse.data;

  const conflit = await verifierEmailLibre(reste.email, id);
  if (conflit) return conflit;

  const refus = await verifierReferencesActives(
    { compteId: reste.compteId, managerId: reste.managerId },
    { compteId: actuel.compteId, managerId: actuel.managerId },
  );
  if (refus) return refus;

  const contact = await db.$transaction(async (transaction) => {
    const modifie = await transaction.contact.update({
      where: { id },
      data: {
        ...reste,
        optOut,
        optOutLe: calculerDateOptOut(optOut, actuel.optOut, actuel.optOutLe),
      },
    });
    await journaliserModification(transaction, "CONTACT", id, actuel, modifie, contexte);
    return modifie;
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
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const analyse = schemaStatutContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.contact.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce contact est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
  if (refusDroit) return refusDroit;

  const contact = await db.$transaction(async (transaction) => {
    const modifie = await transaction.contact.update({
      where: { id },
      data: { statut: analyse.data.statut },
    });
    await journaliserModification(transaction, "CONTACT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(contact);
}

/**
 * Archive un contact. Ses appartenances aux listes sont CONSERVÉES mais
 * neutralisées : un contact archivé n'apparaît dans aucune liste ni campagne.
 * Les conserver permet de le retrouver dans ses listes s'il est restauré.
 */
export async function archiverContact(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  return changerArchivage(
    "archiver",
    "CONTACT",
    {
      lire: () => db.contact.findUnique({ where: { id } }),
      ecrire: (client, data) => client.contact.update({ where: { id }, data }),
    },
    contexte,
    "Ce contact n'existe plus.",
  );
}

/**
 * Restaure un contact. Son opposition éventuelle au démarchage est conservée
 * telle quelle : restaurer une fiche ne vaut jamais levée d'opposition.
 */
export async function restaurerContact(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  return changerArchivage(
    "restaurer",
    "CONTACT",
    {
      lire: () => db.contact.findUnique({ where: { id } }),
      ecrire: (client, data) => client.contact.update({ where: { id }, data }),
    },
    contexte,
    "Ce contact n'existe plus.",
  );
}
