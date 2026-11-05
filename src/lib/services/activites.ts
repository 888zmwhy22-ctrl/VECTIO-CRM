/**
 * =============================================================================
 *  Service — Activités (ce qui a eu lieu)
 * =============================================================================
 *  Une activité ne se supprime jamais : elle s'archive (voir `archivage.ts`).
 *  Un compte rendu d'échange est une pièce d'historique ; le faire disparaître
 *  sans trace serait réécrire le passé.
 *
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { exigerAccesAuCompte } from "@/lib/services/societes";
import { filtreArchives } from "@/lib/archivage";
import { etiquetteBesoin } from "@/lib/perimetre";
import { etapeBusinessDe, exigeCompteRenduEtAction } from "@/lib/business";
import {
  ETAPES_BUSINESS,
  libelle,
  PRIORITE_PAR_DEFAUT,
  STATUT_TACHE_PAR_DEFAUT,
  type SourceEchange,
  type VueArchives,
} from "@/lib/referentiels";
import { schemaActivite } from "@/lib/validations";
import {
  echec,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  referencesDUnSuivi,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroit } from "@/lib/services/droits";
import { bornesPage, liste } from "@/lib/services/liste";
import { perimetreDe } from "@/lib/services/perimetre";
import type { Activite, Prisma } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Lectures
// -----------------------------------------------------------------------------

export type FiltresActivites = {
  vue?: VueArchives;
  type?: string | null;
  sens?: string | null;
  etapeBusiness?: string | null;
  contactId?: string | null;
  compteId?: string | null;
  besoinId?: string | null;
  candidatId?: string | null;
  auteurId?: string | null;
  /** Échanges survenus à partir de cette date, et jusqu'à celle-là. */
  depuis?: Date | null;
  jusquA?: Date | null;
  page?: number | null;
  parPage?: number | null;
};

function clauseActivites(filtres: FiltresActivites): Prisma.ActiviteWhereInput {
  const clause: Prisma.ActiviteWhereInput = { ...filtreArchives(filtres.vue ?? "actifs") };

  if (filtres.type) clause.type = filtres.type;
  if (filtres.sens) clause.sens = filtres.sens;
  if (filtres.etapeBusiness) clause.etapeBusiness = filtres.etapeBusiness;
  if (filtres.contactId) clause.contactId = filtres.contactId;
  if (filtres.compteId) clause.compteId = filtres.compteId;
  if (filtres.besoinId) clause.besoinId = filtres.besoinId;
  if (filtres.candidatId) clause.candidatId = filtres.candidatId;
  if (filtres.auteurId) clause.auteurId = filtres.auteurId;
  if (filtres.depuis || filtres.jusquA) {
    clause.dateActivite = {
      ...(filtres.depuis ? { gte: filtres.depuis } : {}),
      ...(filtres.jusquA ? { lte: filtres.jusquA } : {}),
    };
  }

  return clause;
}

/**
 * La liste des échanges consignés, paginée.
 *
 * Triée par DATE DE L'ÉCHANGE, pas par date de saisie : un appel d'hier
 * consigné ce matin appartient à hier. C'est aussi ce qui permettra à la
 * remontée Outlook du lot 6 de s'insérer au bon endroit de l'historique.
 *
 * Les échanges sont partagés ; seule l'étiquette du besoin rattaché est
 * filtrée par périmètre (voir `etiquetteBesoin`).
 */
export async function listerActivites(filtres: FiltresActivites, contexte: Contexte) {
  const bornes = bornesPage(filtres);
  const clause = clauseActivites(filtres);

  const [total, activites, perimetre] = await Promise.all([
    db.activite.count({ where: clause }),
    db.activite.findMany({
      where: clause,
      orderBy: { dateActivite: "desc" },
      skip: bornes.skip,
      take: bornes.take,
      include: {
        auteur: { select: { prenom: true, nom: true } },
        contact: { select: { id: true, prenom: true, nom: true } },
        compte: { select: { id: true, nom: true } },
        candidat: { select: { id: true, prenom: true, nom: true } },
        besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true, compteId: true } },
      },
    }),
    perimetreDe(contexte),
  ]);

  return liste(
    activites.map((activite) => ({
      ...activite,
      besoin: etiquetteBesoin(perimetre, activite.besoin),
    })),
    total,
    bornes,
  );
}

export type ActiviteListee = Awaited<ReturnType<typeof listerActivites>>["lignes"][number];

/** Fiches sur lesquelles un élément apparaît, à rafraîchir après écriture. */
export type Rattachements = {
  contactId: string | null;
  compteId: string | null;
  besoinId: string | null;
  candidatId: string | null;
};

/**
 * Le statut du compte concerné, qui décide entre P+ et RDV.
 *
 * L'échange peut ne porter que sur un contact ou un besoin : on remonte
 * jusqu'à l'entreprise, parce que c'est elle qui est prospect ou cliente. Un
 * échange rattaché à rien de tout cela n'a pas de compte, et sera traité
 * comme une prospection.
 */
async function lireStatutDuCompte(donnees: {
  compteId: string | null;
  contactId: string | null;
  besoinId: string | null;
}): Promise<string | null> {
  if (donnees.compteId) {
    const compte = await db.compte.findUnique({
      where: { id: donnees.compteId },
      select: { statut: true },
    });
    return compte?.statut ?? null;
  }

  if (donnees.contactId) {
    const contact = await db.contact.findUnique({
      where: { id: donnees.contactId },
      select: { compte: { select: { statut: true } } },
    });
    return contact?.compte?.statut ?? null;
  }

  if (donnees.besoinId) {
    const besoin = await db.besoin.findUnique({
      where: { id: donnees.besoinId },
      select: { compte: { select: { statut: true } } },
    });
    return besoin?.compte.statut ?? null;
  }

  return null;
}

export async function creerActivite(
  entree: unknown,
  contexte: Contexte,
  /**
   * D'où vient l'échange, quand il n'a pas été saisi à la main.
   *
   * HORS DU SCHÉMA ZOD, VOLONTAIREMENT : la provenance est posée par le code
   * qui la connaît — la remontée Outlook —, jamais par l'appelant. Dans le
   * schéma, elle permettrait à qui a un jeton d'API de faire passer une saisie
   * pour un email remonté, et l'historique mentirait.
   */
  provenance?: { source: SourceEchange; sourceId: string },
): Promise<ResultatService<Activite>> {
  const analyse = schemaActivite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refusDroit) return refusDroit;

  const { prochaineActionTitre, prochaineActionEcheanceLe, ...donnees } = analyse.data;

  const refus = await verifierReferencesActives(referencesDUnSuivi(donnees));
  if (refus) return refus;

  // RÈGLE 32 : on ne consigne un échange sur le compte d'une autre société
  // qu'avec un accès en écriture. Un échange REMONTÉ (Outlook) est un fait,
  // pas une saisie : il a eu lieu, et il est consigné tel quel.
  if (donnees.compteId && !provenance) {
    const refusCompte = await exigerAccesAuCompte(donnees.compteId, contexte, { ecriture: true });
    if (refusCompte) return refusCompte;
  }

  // ---------------------------------------------------------------------------
  //  L'entonnoir business : quelle marche, et ce qu'elle exige
  // ---------------------------------------------------------------------------
  const statutCompte = await lireStatutDuCompte(donnees);
  const etapeBusiness = etapeBusinessDe({
    type: donnees.type,
    sens: donnees.sens,
    statutCompte,
    surUnCandidat: Boolean(donnees.candidatId),
  });

  if (exigeCompteRenduEtAction(etapeBusiness)) {
    const manques = [
      ...(donnees.compteRendu?.trim() ? [] : ["un compte rendu, même court"]),
      ...(prochaineActionTitre?.trim() ? [] : ["une prochaine action"]),
      ...(prochaineActionEcheanceLe ? [] : ["une date pour cette action"]),
    ];
    if (manques.length > 0) {
      // Le message dit QUELLE marche est en jeu : « il manque un compte
      // rendu » sans contexte donne l'impression d'une exigence arbitraire.
      return echec(
        `Pour un ${libelle(ETAPES_BUSINESS, etapeBusiness)}, il manque : ${manques.join(" ; ")}. C'est ce qui rend le pilotage possible.`,
        {
          ...(donnees.compteRendu?.trim() ? {} : { compteRendu: ["Obligatoire sur un rendez-vous."] }),
          ...(prochaineActionTitre?.trim()
            ? {}
            : { prochaineActionTitre: ["Qu'avez-vous prévu de faire ensuite ?"] }),
          ...(prochaineActionEcheanceLe
            ? {}
            : { prochaineActionEcheanceLe: ["Une action sans date ne remonte jamais."] }),
        },
      );
    }
  }

  // Les écritures vont ensemble : un appel consigné sur un contact resté
  // « à contacter » laisserait une fiche qui se contredit.
  const activite = await db.$transaction(async (transaction) => {
    // L'auteur d'un échange est, à défaut de précision, celui qui le consigne.
    const creee = await transaction.activite.create({
      data: {
        ...donnees,
        etapeBusiness,
        auteurId: donnees.auteurId ?? contexte.utilisateurId,
        sourceExterne: provenance?.source ?? null,
        sourceExterneId: provenance?.sourceId ?? null,
      },
    });
    await journaliserCreation(transaction, "ACTIVITE", creee.id, contexte);

    // LA PROCHAINE ACTION EST CRÉÉE ICI, dans la MÊME transaction que
    // l'échange. Jusqu'au lot 5, l'écran la créait après coup, par un second
    // appel : une panne entre les deux laissait un P+ sans sa prochaine
    // action, c'est-à-dire exactement ce que la règle interdit.
    if (prochaineActionTitre?.trim() && prochaineActionEcheanceLe) {
      const tache = await transaction.tache.create({
        data: {
          titre: prochaineActionTitre.trim(),
          echeanceLe: prochaineActionEcheanceLe,
          // Les mêmes valeurs que l'API et les formulaires : une tâche
          // n'est pas « à faire » parce que ce service le dit, mais parce que
          // le métier le dit (règle 14).
          statut: STATUT_TACHE_PAR_DEFAUT,
          priorite: PRIORITE_PAR_DEFAUT,
          contactId: donnees.contactId,
          compteId: donnees.compteId,
          besoinId: donnees.besoinId,
          candidatId: donnees.candidatId,
          assigneAId: donnees.auteurId ?? contexte.utilisateurId,
        },
      });
      await journaliserCreation(transaction, "TACHE", tache.id, contexte);
    }

    // Ce qu'un échange change sur le CONTACT : son statut d'avancement, et la
    // date de son dernier échange. Une simple NOTE n'est pas un échange avec
    // la personne, et ne touche donc ni l'un ni l'autre.
    if (donnees.contactId && donnees.type !== "NOTE") {
      const contact = await transaction.contact.findUnique({
        where: { id: donnees.contactId },
      });

      // LA DATE DU DERNIER ÉCHANGE, pour le tri « à relancer d'abord » de la
      // vue de prospection (lot 9b). Même règle que sur le candidat : une
      // date ANTÉRIEURE ne fait pas reculer une date plus récente — un appel
      // de la semaine dernière consigné aujourd'hui ne doit pas faire croire
      // que la piste a refroidi.
      const reculerait =
        contact?.dernierContactLe != null &&
        contact.dernierContactLe >= donnees.dateActivite;

      // Si l'activité concerne un contact encore « à contacter », son statut
      // n'est plus vrai : on le fait avancer automatiquement. Consigner un
      // appel et devoir ensuite changer le statut à la main serait une corvée.
      const aFaireAvancer = contact?.statut === "A_CONTACTER";

      if (contact && (aFaireAvancer || !reculerait)) {
        const avance = await transaction.contact.update({
          where: { id: contact.id },
          data: {
            ...(aFaireAvancer ? { statut: "CONTACTE" } : {}),
            ...(reculerait ? {} : { dernierContactLe: donnees.dateActivite }),
          },
        });
        // Ce changement de statut n'a pas été saisi à la main : il doit
        // d'autant plus figurer au journal du contact, sinon personne ne
        // comprendrait d'où il vient.
        await journaliserModification(
          transaction,
          "CONTACT",
          contact.id,
          contact,
          avance,
          contexte,
        );
      }
    }

    // Un échange avec un candidat repousse son échéance de conservation RGPD :
    // c'est la date du DERNIER contact qui compte, et l'oublier ferait signaler
    // à tort un candidat que l'on suit activement. Une note n'est pas un
    // échange avec la personne, et une date antérieure (un appel de la semaine
    // dernière noté aujourd'hui) ne doit pas faire reculer une date plus récente.
    if (donnees.candidatId && donnees.type !== "NOTE") {
      const candidat = await transaction.candidat.findUnique({
        where: { id: donnees.candidatId },
        select: { dernierContactLe: true },
      });
      if (candidat && (!candidat.dernierContactLe || candidat.dernierContactLe < donnees.dateActivite)) {
        await transaction.candidat.update({
          where: { id: donnees.candidatId },
          data: { dernierContactLe: donnees.dateActivite },
        });
      }
    }

    return creee;
  });

  return reussite(activite);
}

export async function archiverActivite(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Activite>> {
  return changerArchivage(
    "archiver",
    "ACTIVITE",
    {
      lire: () => db.activite.findUnique({ where: { id } }),
      ecrire: (client, data) => client.activite.update({ where: { id }, data }),
    },
    contexte,
    "Cette activité n'existe plus.",
  );
}

export async function restaurerActivite(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Activite>> {
  return changerArchivage(
    "restaurer",
    "ACTIVITE",
    {
      lire: () => db.activite.findUnique({ where: { id } }),
      ecrire: (client, data) => client.activite.update({ where: { id }, data }),
    },
    contexte,
    "Cette activité n'existe plus.",
  );
}
