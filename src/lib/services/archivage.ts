/**
 * =============================================================================
 *  Archivage — règles communes à tous les services
 * =============================================================================
 *  Trois règles, appliquées de la même façon aux comptes, contacts, besoins,
 *  activités et tâches :
 *
 *    1. ARCHIVER N'EFFACE RIEN. La fiche reçoit une date et un auteur
 *       d'archivage ; elle disparaît des vues courantes et peut être restaurée.
 *       Archiver deux fois (double clic) ne change ni la date ni l'auteur.
 *       Chaque archivage et chaque restauration est consigné au journal, dans
 *       la même transaction que l'écriture.
 *
 *    2. UNE FICHE ARCHIVÉE EST EN LECTURE SEULE. Pour la corriger, on la
 *       restaure d'abord. Sans cette règle, on pourrait modifier une fiche que
 *       personne ne voit plus, et l'historique deviendrait incompréhensible.
 *
 *    3. ON NE RATTACHE RIEN DE NOUVEAU À UNE FICHE ARCHIVÉE. Un besoin ne se
 *       crée pas chez une entreprise archivée, un échange ne se consigne pas
 *       sur un contact archivé. Un rattachement EXISTANT, lui, est conservé
 *       tel quel : on doit pouvoir corriger un contact dont l'entreprise a été
 *       archivée après coup sans être obligé d'en changer.
 * =============================================================================
 */

import { signalerActivite } from "@/lib/signaux-activite";
import { db } from "@/lib/db";
import {
  echecEtat,
  echecIntrouvable,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { journaliserArchivage, type ClientTransaction } from "@/lib/services/journal";
import { type FicheProtegee, type ObjetProtege } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import type { ObjetJournalise } from "@/lib/referentiels";

// -----------------------------------------------------------------------------
//  1. Archiver et restaurer
// -----------------------------------------------------------------------------

type ChampsArchivage = { archiveLe: Date | null; archiveParId: string | null };

/**
 * Archive ou restaure une fiche, et le consigne au journal. Les deux fonctions
 * reçues isolent ce mécanisme commun du modèle Prisma concerné ; `ecrire`
 * reçoit le client de la transaction, pour que la fiche et sa trace soient
 * écrites ensemble ou pas du tout.
 */
export async function changerArchivage<
  T extends { id: string; archiveLe: Date | null } & FicheProtegee,
>(
  operation: "archiver" | "restaurer",
  objet: ObjetJournalise,
  acces: {
    lire: () => Promise<T | null>;
    ecrire: (client: ClientTransaction, donnees: ChampsArchivage) => Promise<T>;
    /**
     * Ce qu'il faut recalculer DANS LA MÊME TRANSACTION que l'archivage.
     *
     * Archiver un avenant signé ramène la fin de mission en arrière : les
     * alertes de fin doivent suivre. Les recalculer après la transaction
     * laisserait une fenêtre où la fin affichée et les tâches se
     * contrediraient, et un échec les laisserait contradictoires pour de bon.
     */
    apres?: (client: ClientTransaction, fiche: T) => Promise<void>;
  },
  contexte: Contexte,
  messageIntrouvable: string,
): Promise<ResultatService<T>> {
  const actuelle = await acces.lire();
  if (!actuelle) return echecIntrouvable(messageIntrouvable);
  // Lot J : une fiche supprimée définitivement ne revient pas — la restaurer
  // la ferait réapparaître partout. Pour l'écran, elle n'existe plus.
  if ((actuelle as { supprimeLe?: Date | null }).supprimeLe) return echecIntrouvable(messageIntrouvable);

  // Archiver, c'est modifier : le contrôle des droits se fait ici, une fois
  // pour tous les objets archivables, plutôt que recopié dans vingt fonctions
  // de service. Le périmètre compte aussi (règle 17) : on n'archive pas
  // l'affaire d'une autre équipe.
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", objet as ObjetProtege, actuelle);
  if (refusDroit) return refusDroit;

  // Rien à faire, donc rien à journaliser : un double clic ne doit pas
  // laisser deux lignes « archivé » dans l'historique.
  const dejaDansLEtatVoulu =
    operation === "archiver" ? actuelle.archiveLe !== null : actuelle.archiveLe === null;
  if (dejaDansLEtatVoulu) return reussite(actuelle);

  const fiche = await db.$transaction(async (transaction) => {
    const ecrite = await acces.ecrire(
      transaction,
      operation === "archiver"
        ? { archiveLe: new Date(), archiveParId: contexte.utilisateurId }
        : { archiveLe: null, archiveParId: null },
    );
    await journaliserArchivage(
      transaction,
      objet,
      ecrite.id,
      operation === "archiver" ? "ARCHIVAGE" : "RESTAURATION",
      contexte,
    );
    await acces.apres?.(transaction, ecrite);
    return ecrite;
  });
  // Un archivage retire un fait des indicateurs (un RDV, un RT…) : les
  // tableaux de bord ouverts se recalculent. Un signal vide, après le commit.
  signalerActivite();
  return reussite(fiche);
}

// -----------------------------------------------------------------------------
//  2. Lecture seule
// -----------------------------------------------------------------------------

/** Refus d'écrire sur une fiche archivée, ex. « Ce compte est archivé ». */
export function echecFicheArchivee(constat: string): EchecService {
  return echecEtat(`${constat} : restaurez la fiche avant toute modification.`);
}

// -----------------------------------------------------------------------------
//  3. Rattachements
// -----------------------------------------------------------------------------

type ChampReference =
  | "compteId"
  | "compteParentId"
  | "contactId"
  | "managerId"
  | "besoinId"
  | "candidatId";

export type References = Partial<Record<ChampReference, string | null>>;

const MESSAGES_REFERENCE: Record<ChampReference, string> = {
  compteId: "Cette entreprise est archivée : restaurez-la ou choisissez-en une autre.",
  compteParentId: "Cette maison-mère est archivée : restaurez-la ou choisissez-en une autre.",
  contactId: "Ce contact est archivé : restaurez-le ou choisissez-en un autre.",
  managerId: "Ce manager est archivé : restaurez-le ou choisissez-en un autre.",
  besoinId: "Ce besoin est archivé : restaurez-le ou choisissez-en un autre.",
  candidatId: "Ce candidat est archivé : restaurez-le ou choisissez-en un autre.",
};

/**
 * Messages du cas « cette fiche n'existe pas ».
 *
 * POURQUOI CE CAS EXISTE. Tant que les rattachements venaient d'un menu
 * déroulant, un identifiant inconnu était impossible : l'écran ne proposait
 * que des fiches existantes. L'API et l'assistant IA du lot 6, eux, envoient
 * l'identifiant qu'on leur donne — et un `compteId` fautif allait jusqu'à la
 * contrainte de clé étrangère de PostgreSQL, qui le refusait par une EXCEPTION.
 * Le service rendait donc une panne (500, « incident enregistré ») là où il
 * aurait dû rendre un refus lisible. C'est la différence entre « réessayez
 * plus tard » et « cette entreprise n'existe pas ».
 */
const MESSAGES_ABSENCE: Record<ChampReference, string> = {
  compteId: "Cette entreprise n'existe pas.",
  compteParentId: "Cette maison-mère n'existe pas.",
  contactId: "Ce contact n'existe pas.",
  managerId: "Ce manager n'existe pas.",
  besoinId: "Ce besoin n'existe pas.",
  candidatId: "Ce candidat n'existe pas.",
};

type EtatReference = "absente" | "archivee" | "active";

async function etatDeLaReference(champ: ChampReference, id: string): Promise<EtatReference> {
  const requete = { where: { id }, select: { archiveLe: true } } as const;
  const fiche =
    champ === "compteId" || champ === "compteParentId"
      ? await db.compte.findUnique(requete)
      : champ === "besoinId"
        ? await db.besoin.findUnique(requete)
        : champ === "candidatId"
          ? await db.candidat.findUnique(requete)
          : await db.contact.findUnique(requete);

  if (!fiche) return "absente";
  return fiche.archiveLe ? "archivee" : "active";
}

/**
 * Rattachements à contrôler pour un échange ou une tâche.
 *
 * Consigné depuis la fiche d'un contact ou d'un besoin, un échange reçoit
 * aussi l'entreprise de ce contact ou de ce besoin, à titre de CONTEXTE. Si
 * cette entreprise a été archivée alors que le contact ou le besoin reste
 * actif — situation voulue, l'archivage d'un compte n'emporte rien avec
 * lui —, refuser l'échange bloquerait le suivi d'une affaire vivante.
 * L'entreprise n'est donc contrôlée que lorsqu'elle est le SEUL rattachement.
 */
export function referencesDUnSuivi(liens: {
  contactId: string | null;
  compteId: string | null;
  besoinId: string | null;
  candidatId?: string | null;
}): References {
  const { contactId, compteId, besoinId, candidatId = null } = liens;
  return contactId || besoinId || candidatId
    ? { contactId, besoinId, candidatId }
    : { compteId };
}

/**
 * Vérifie qu'aucun NOUVEAU rattachement ne pointe vers une fiche archivée.
 * `actuelles` contient les rattachements avant modification : ceux qui ne
 * changent pas sont acceptés, même s'ils désignent une fiche archivée.
 */
export async function verifierReferencesActives(
  nouvelles: References,
  actuelles: References = {},
): Promise<EchecService | null> {
  const erreurs: Record<string, string[]> = {};
  let uneAbsente = false;

  for (const [champ, id] of Object.entries(nouvelles) as [ChampReference, string | null][]) {
    if (!id || id === actuelles[champ]) continue;
    const etat = await etatDeLaReference(champ, id);
    if (etat === "absente") {
      erreurs[champ] = [MESSAGES_ABSENCE[champ]];
      uneAbsente = true;
    }
    if (etat === "archivee") erreurs[champ] = [MESSAGES_REFERENCE[champ]];
  }

  const messages = Object.values(erreurs).flat();
  if (messages.length === 0) return null;

  // Le message principal reprend le premier problème : certains de ces champs
  // sont cachés dans le formulaire (le contact d'un échange consigné depuis sa
  // fiche, par exemple), et une erreur rangée sous un champ invisible ne
  // serait jamais lue.
  // DEUX CAUSES, DEUX NATURES. Une fiche ABSENTE, c'est un identifiant faux :
  // INTROUVABLE, donc 404 côté API — l'appelant doit corriger sa valeur. Une
  // fiche ARCHIVÉE existe bel et bien, et c'est son état qui bloque : ETAT,
  // donc 409 — on la restaure, ou on en choisit une autre. Les confondre
  // enverrait chercher au mauvais endroit.
  return uneAbsente ? echecIntrouvable(messages[0], erreurs) : echecEtat(messages[0], erreurs);
}
