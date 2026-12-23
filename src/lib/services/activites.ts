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

import { signalerActivite } from "@/lib/signaux-activite";
import { db } from "@/lib/db";
import { exigerAccesAuCompte } from "@/lib/services/societes";
import { filtreArchives } from "@/lib/archivage";
import { etiquetteBesoin, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import {
  compteEstClient,
  etapeBusinessDe,
  etatInitialRendezVous,
  echeanceParDefaut,
  estUnRendezVous,
  exigeCompteRenduEtAction,
  PROCHAINE_ACTION_PAR_DEFAUT,
  natureDuCompte,
  statutApresRendezVousRealise,
} from "@/lib/business";
import {
  ETATS_RENDEZ_VOUS,
  ISSUES_APPEL,
  libelle,
  PRIORITE_PAR_DEFAUT,
  SOURCES_ECHANGE,
  STATUT_TACHE_PAR_DEFAUT,
  type SourceEchange,
  type VueArchives,
} from "@/lib/referentiels";
import {
  schemaActivite,
  schemaCorrectionActivite,
  schemaIssueRendezVous,
  schemaReattributionActivite,
} from "@/lib/validations";
import {
  echec,
  echecEtat,
  echecIntrouvable,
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
import {
  journaliserCreation,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";
import { aLaPermission, exigerDroit, exigerPermission } from "@/lib/services/droits";
import { rangerDansDejaRencontre, sortirDeDejaRencontre } from "@/lib/services/listes";
import { bornesPage, liste } from "@/lib/services/liste";
import {
  exigerDroitSurFiche,
  fichesModifiables,
  gardeSonEquipe,
  perimetreDe,
  refusHorsEquipe,
} from "@/lib/services/perimetre";
import { retirerDeFlunterApresSortie } from "@/lib/services/flunter-sorties";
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
  // Le RDV n'est plus une étape STOCKÉE (lot 10a) : c'est un P+ réalisé.
  if (filtres.etapeBusiness === "RDV") {
    clause.etapeBusiness = "P_PLUS";
    clause.etatRendezVous = "REALISE";
  } else if (filtres.etapeBusiness) {
    clause.etapeBusiness = filtres.etapeBusiness;
  }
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
 * Le compte concerné par un échange, et s'il est CLIENT au sens de
 * `compteEstClient` : au moins un D+, ou déclaré client avant le CRM.
 *
 * L'échange peut ne porter que sur un contact ou un besoin : on remonte
 * jusqu'à l'entreprise, parce que c'est elle qui est prospect ou cliente. Un
 * échange rattaché à rien de tout cela n'a pas de compte, et sera traité
 * comme une prospection.
 */
async function lireClienteleDuCompte(donnees: {
  compteId: string | null;
  contactId: string | null;
  besoinId: string | null;
}): Promise<{ ouvert: boolean; dejaClientAvantCrm: boolean } | null> {
  let compteId = donnees.compteId;

  if (!compteId && donnees.contactId) {
    const contact = await db.contact.findUnique({
      where: { id: donnees.contactId },
      select: { compteId: true },
    });
    compteId = contact?.compteId ?? null;
  }
  if (!compteId && donnees.besoinId) {
    const besoin = await db.besoin.findUnique({
      where: { id: donnees.besoinId },
      select: { compteId: true },
    });
    compteId = besoin?.compteId ?? null;
  }
  if (!compteId) return null;

  const compte = await db.compte.findUnique({
    where: { id: compteId },
    select: { dejaClientAvantCrm: true, ouverture: { select: { id: true } } },
  });
  return compte ? { ouvert: Boolean(compte.ouverture), dejaClientAvantCrm: compte.dejaClientAvantCrm } : null;
}

/**
 * LA PROCHAINE ACTION D'UN RDV RÉALISÉ, complétée par défaut (lot S3) :
 * « Relancer » dans sept jours ouvrés. Ce qui est saisi l'emporte toujours.
 */
function actionParDefaut(
  titre: string | null | undefined,
  echeanceLe: Date | null | undefined,
  maintenant: Date,
): { titre: string; echeanceLe: Date } {
  return {
    titre: titre?.trim() ? titre : PROCHAINE_ACTION_PAR_DEFAUT,
    echeanceLe: echeanceLe ?? echeanceParDefaut(maintenant),
  };
}

/** La prochaine action d'un échange, créée dans SA transaction. */
async function creerProchaineAction(
  transaction: ClientTransaction,
  action: { titre: string; echeanceLe: Date },
  rattachements: Rattachements,
  assigneAId: string | null,
  contexte: Contexte,
): Promise<void> {
  const tache = await transaction.tache.create({
    data: {
      titre: action.titre.trim(),
      echeanceLe: action.echeanceLe,
      // Les mêmes valeurs que l'API et les formulaires : une tâche
      // n'est pas « à faire » parce que ce service le dit, mais parce que
      // le métier le dit (règle 14).
      statut: STATUT_TACHE_PAR_DEFAUT,
      priorite: PRIORITE_PAR_DEFAUT,
      contactId: rattachements.contactId,
      compteId: rattachements.compteId,
      besoinId: rattachements.besoinId,
      candidatId: rattachements.candidatId,
      assigneAId,
    },
  });
  await journaliserCreation(transaction, "TACHE", tache.id, contexte);
}

/**
 * D'où vient un échange remonté, posé par le code qui le sait. Depuis le
 * 15/12/2026, un appel Flunter y joint sa transcription et son résumé
 * (règle 25) : comme la provenance, ils ne passent JAMAIS par le schéma Zod —
 * un appelant d'API ne doit pas pouvoir écrire une « transcription Flunter ».
 */
export type Provenance = {
  source: SourceEchange;
  sourceId: string;
  transcription?: string | null;
  resumeTranscription?: string | null;
};

/**
 * Options posées par le CODE qui appelle, jamais par le schéma (comme la
 * provenance). `sansRelanceParDefaut` (22/12/2026) : un rendez-vous RÉALISÉ
 * reçoit d'office « Relancer » à J+7 ouvrés (règle 63) — juste quand une
 * personne vient de le conclure, faux quand un import de panel CONSIGNE des
 * rendez-vous passés en masse : il poserait des dizaines de relances que
 * personne n'a décidées. Une prochaine action SAISIE reste créée.
 */
export type OptionsCreationActivite = { sansRelanceParDefaut?: boolean };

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
  provenance?: Provenance,
  /**
   * L'heure de l'appelant, quand il en a une (pièges connus : l'heure se
   * transmet). Absente, celle de `preparerCreationActivite`.
   */
  maintenant?: Date,
  options: OptionsCreationActivite = {},
): Promise<ResultatService<Activite>> {
  const preparation = await preparerCreationActivite(entree, contexte, provenance, maintenant, options);
  if (!preparation.succes) return preparation;
  const activite = await db.$transaction(preparation.donnees);
  signalerActivite();
  // RÈGLE 94 (21/12/2026) : un P+ range le contact dans « Déjà rencontré » ;
  // il quitte TOUT DE SUITE ses campagnes Flunter FROIDES, pour que Flunter ne
  // le rappelle pas à froid. Une panne laisse le retrait « à faire », rattrapé
  // au prochain envoi ou à la prochaine relecture (`flunter-sorties.ts`).
  if (activite.etapeBusiness === "P_PLUS" && activite.contactId) await retirerDeFlunterApresSortie([activite.contactId]);
  return reussite(activite);
}

/**
 * Tout ce que `creerActivite` vérifie, SANS RIEN ÉCRIRE ; rend l'écriture à
 * faire, à lancer dans une transaction.
 *
 * POURQUOI CE DÉCOUPAGE (lot 10c) : le mode appel écrit en une fois l'appel,
 * le rendez-vous qu'il a obtenu, le besoin qu'il a détecté ou la relance
 * qu'il a promise. Deux transactions laisseraient, à la première panne, un
 * appel « RDV pris » sans rendez-vous. Les règles de l'entonnoir restent ici,
 * à un seul endroit : le mode appel ne les recopie pas, il les appelle.
 */
export async function preparerCreationActivite(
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
  provenance?: Provenance,
  /**
   * L'heure qui décide si un rendez-vous est déjà passé (donc « réalisé »).
   * Celle de l'APPELANT quand il en a une : le résultat d'un appel juge le
   * rendez-vous à venir avec SA propre heure, et les deux doivent concorder.
   */
  maintenant = new Date(),
  options: OptionsCreationActivite = {},
): Promise<ResultatService<(transaction: ClientTransaction) => Promise<Activite>>> {
  const analyse = schemaActivite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "ACTIVITE");
  if (refusDroit) return refusDroit;

  const { prochaineActionTitre: titreSaisi, prochaineActionEcheanceLe: echeanceSaisie, ...donnees } = analyse.data;
  let prochaineActionTitre = titreSaisi;
  let prochaineActionEcheanceLe = echeanceSaisie;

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
  const { etatRendezVous: etatDemande, ...champs } = donnees;
  const clientele = await lireClienteleDuCompte(champs);
  const etapeBusiness = etapeBusinessDe({
    type: champs.type,
    sens: champs.sens,
    compteClient: compteEstClient(clientele),
    surUnCandidat: Boolean(champs.candidatId),
  });

  // LOT 10a : un rendez-vous business a un ÉTAT et une ÉTIQUETTE, posés ici
  // et nulle part ailleurs. L'étiquette est figée maintenant : si le compte
  // devient client demain, ce rendez-vous reste celui d'un prospect.
  const estRendezVous = etapeBusiness === "P_PLUS";
  const etatRendezVous = estRendezVous
    ? etatInitialRendezVous(champs.dateActivite, etatDemande, maintenant)
    : null;

  if (exigeCompteRenduEtAction(etatRendezVous) && !options.sansRelanceParDefaut) {
    // Lot S3 : un RDV réalisé passe en un clic — la relance par défaut part
    // quand même, le compte rendu revient dans « À compléter ».
    const defaut = actionParDefaut(prochaineActionTitre, prochaineActionEcheanceLe, maintenant);
    prochaineActionTitre = defaut.titre;
    prochaineActionEcheanceLe = defaut.echeanceLe;
  }

  // Les écritures vont ensemble : un appel consigné sur un contact resté
  // « à contacter » laisserait une fiche qui se contredit.
  return reussite(async (transaction: ClientTransaction) => {
    // L'auteur d'un échange est, à défaut de précision, celui qui le consigne.
    const creee = await transaction.activite.create({
      data: {
        ...champs,
        etapeBusiness,
        etatRendezVous,
        // Le P+ se compte à sa date de prise. Un rendez-vous saisi après coup
        // a été pris au plus tard le jour où il a eu lieu.
        rendezVousPrisLe: estRendezVous
          ? champs.dateActivite < maintenant
            ? champs.dateActivite
            : maintenant
          : null,
        natureCompte: estRendezVous ? natureDuCompte(clientele) : null,
        auteurId: champs.auteurId ?? contexte.utilisateurId,
        sourceExterne: provenance?.source ?? null,
        sourceExterneId: provenance?.sourceId ?? null,
        transcriptFlunter: provenance?.transcription ?? null,
        resumeTranscriptFlunter: provenance?.resumeTranscription ?? null,
      },
    });
    await journaliserCreation(transaction, "ACTIVITE", creee.id, contexte);

    // Un rendez-vous pris range le contact dans « Déjà rencontré » de son
    // auteur — dans CETTE transaction —, sans le sortir de ses autres listes
    // (18/12/2026).
    if (estRendezVous && champs.contactId) {
      await rangerDansDejaRencontre(transaction, champs.contactId, champs.auteurId ?? contexte.utilisateurId, contexte);
    }

    // LA PROCHAINE ACTION EST CRÉÉE ICI, dans la MÊME transaction que
    // l'échange. Jusqu'au lot 5, l'écran la créait après coup, par un second
    // appel : une panne entre les deux laissait un RDV sans sa prochaine
    // action, c'est-à-dire exactement ce que la règle interdit.
    if (prochaineActionTitre?.trim() && prochaineActionEcheanceLe) {
      await creerProchaineAction(
        transaction,
        { titre: prochaineActionTitre, echeanceLe: prochaineActionEcheanceLe },
        champs,
        champs.auteurId ?? contexte.utilisateurId,
        contexte,
      );
    }

    // Ce qu'un échange change sur le CONTACT : son statut d'avancement, et la
    // date de son dernier échange. Une simple NOTE n'est pas un échange avec
    // la personne, et ne touche donc ni l'un ni l'autre.
    if (champs.contactId && champs.type !== "NOTE") {
      const contact = await transaction.contact.findUnique({
        where: { id: champs.contactId },
      });

      // LA DATE DU DERNIER ÉCHANGE, pour le tri « à relancer d'abord » de la
      // vue de prospection (lot 9b). Même règle que sur le candidat : une
      // date ANTÉRIEURE ne fait pas reculer une date plus récente — un appel
      // de la semaine dernière consigné aujourd'hui ne doit pas faire croire
      // que la piste a refroidi.
      const reculerait =
        contact?.dernierContactLe != null &&
        contact.dernierContactLe >= champs.dateActivite;

      // Si l'activité concerne un contact encore « à contacter », son statut
      // n'est plus vrai : on le fait avancer automatiquement. Consigner un
      // appel et devoir ensuite changer le statut à la main serait une corvée.
      // 16/12/2026 : un rendez-vous saisi d'emblée RÉALISÉ fait « Rencontré »
      // (`statutApresRendezVousRealise`) ; un rendez-vous PRIS, jamais.
      const statutVise = !contact
        ? null
        : etatRendezVous === "REALISE"
          ? statutApresRendezVousRealise(contact.statut)
          : contact.statut === "A_CONTACTER"
            ? "CONTACTE"
            : null;
      const aFaireAvancer = statutVise !== null;

      if (contact && (aFaireAvancer || !reculerait)) {
        const avance = await transaction.contact.update({
          where: { id: contact.id },
          data: {
            ...(statutVise ? { statut: statutVise } : {}),
            ...(reculerait ? {} : { dernierContactLe: champs.dateActivite }),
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
    if (champs.candidatId && champs.type !== "NOTE") {
      const candidat = await transaction.candidat.findUnique({
        where: { id: champs.candidatId },
        select: { dernierContactLe: true },
      });
      if (candidat && (!candidat.dernierContactLe || candidat.dernierContactLe < champs.dateActivite)) {
        await transaction.candidat.update({
          where: { id: champs.candidatId },
          data: { dernierContactLe: champs.dateActivite },
        });
      }
    }

    return creee;
  });
}

// -----------------------------------------------------------------------------
//  Lot 10a — un rendez-vous pris a-t-il eu lieu ?
// -----------------------------------------------------------------------------

/**
 * L'issue d'un rendez-vous : RÉALISÉ, ANNULÉ ou NON HONORÉ.
 *
 * C'est le geste de la relance du lendemain (« Ton RDV avec X a-t-il eu
 * lieu ? »), et le seul chemin qui fasse d'un P+ un RDV. Réalisé, il exige ce
 * qu'exige tout rendez-vous tenu : un compte rendu et une prochaine action
 * datée, créée dans la même transaction.
 *
 * ON PEUT SE RAVISER : un « annulé » cliqué par erreur se corrige en
 * « réalisé ». Le journal garde les deux gestes. Un rendez-vous à venir, lui,
 * ne peut pas avoir été réalisé.
 *
 * L'ÉTIQUETTE ET LA DATE DE PRISE NE BOUGENT PAS : elles disent ce qui était
 * vrai quand le rendez-vous a été obtenu.
 */
export async function conclureRendezVous(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<Activite>> {
  const analyse = schemaIssueRendezVous.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche COMPLÈTE : c'est elle que le journal compare.
  const actuelle = await db.activite.findUnique({ where: { id } });
  if (!actuelle) return echecIntrouvable("Ce rendez-vous n'existe plus.");
  if (actuelle.archiveLe) return echecEtat("Ce rendez-vous est archivé : il est en lecture seule.");
  if (actuelle.etapeBusiness !== "P_PLUS" || !actuelle.etatRendezVous) {
    return echecEtat("Cet échange n'est pas un rendez-vous business : il n'a pas d'issue à donner.");
  }

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "ACTIVITE", actuelle);
  if (refusDroit) return refusDroit;

  const { issue, compteRendu } = analyse.data;
  let { prochaineActionTitre, prochaineActionEcheanceLe } = analyse.data;
  const dateRendezVous = analyse.data.dateActivite ?? actuelle.dateActivite;

  if (issue === actuelle.etatRendezVous) {
    return echecEtat(`Ce rendez-vous est déjà « ${libelle(ETATS_RENDEZ_VOUS, issue)} ».`);
  }
  if (issue === "REALISE" && dateRendezVous > maintenant) {
    return echec(
      "Ce rendez-vous est à venir : il ne peut pas encore avoir eu lieu. Corrigez sa date s'il a été avancé.",
      { dateActivite: ["Date à venir."] },
    );
  }

  const compteRenduRetenu = compteRendu?.trim() ? compteRendu : actuelle.compteRendu;
  if (issue === "REALISE") {
    // Lot S3 : « Réalisé » en un clic (voir `preparerCreationActivite`).
    const defaut = actionParDefaut(prochaineActionTitre, prochaineActionEcheanceLe, maintenant);
    prochaineActionTitre = defaut.titre;
    prochaineActionEcheanceLe = defaut.echeanceLe;
  }

  const activite = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.activite.update({
      where: { id },
      data: {
        etatRendezVous: issue,
        compteRendu: compteRenduRetenu,
        dateActivite: dateRendezVous,
      },
    });
    await journaliserModification(transaction, "ACTIVITE", id, actuelle, modifiee, contexte);

    if (issue === "REALISE" && prochaineActionTitre?.trim() && prochaineActionEcheanceLe) {
      await creerProchaineAction(
        transaction,
        { titre: prochaineActionTitre, echeanceLe: prochaineActionEcheanceLe },
        actuelle,
        actuelle.auteurId ?? contexte.utilisateurId,
        contexte,
      );
    }

    // 16/12/2026 (décision de Louis) : c'est ICI, à la confirmation, que le
    // contact devient « Rencontré » — jamais à la prise du rendez-vous. Non
    // honoré ou annulé ne change rien ; le statut ne fait que monter. La fiche
    // est relue DANS la transaction : c'est elle que le journal compare.
    if (issue === "REALISE" && actuelle.contactId) {
      const contact = await transaction.contact.findUnique({ where: { id: actuelle.contactId } });
      const statut = contact && !contact.archiveLe ? statutApresRendezVousRealise(contact.statut) : null;
      if (contact && statut) {
        const rencontre = await transaction.contact.update({ where: { id: contact.id }, data: { statut } });
        await journaliserModification(transaction, "CONTACT", contact.id, contact, rencontre, contexte);
      }
    }
    return modifiee;
  });

  signalerActivite();
  return reussite(activite);
}

/**
 * LES ÉCHANGES QU'UN HISTORIQUE PEUT PROPOSER DE CORRIGER : saisis à la main,
 * actifs, et que `modifierActivite` accepterait (`fichesModifiables`, donc
 * rien en « voir comme »). L'écran ne montre « Modifier » que sur eux ; le
 * service revérifie à l'écriture (règle 15).
 */
export async function echangesCorrigeables(
  contexte: Contexte,
  activites: readonly Activite[],
): Promise<string[]> {
  // Les échanges REMONTÉS y sont aussi (22/12/2026) : l'écran ne leur offre
  // que leur compte rendu, le seul champ que `modifierActivite` leur accepte.
  const actives = activites.filter((a) => !a.archiveLe && !a.supprimeLe);
  return [...(await fichesModifiables(contexte, "ACTIVITE", actives))];
}

/**
 * Les issues d'un appel qui se CORRIGENT l'une en l'autre : celles qui n'ont
 * rien créé d'autre. « RDV pris » et « Besoin détecté » ont fait naître un
 * rendez-vous ou un besoin dans la même transaction (`enregistrerResultatAppel`) :
 * les défaire ici laisserait ce rendez-vous ou ce besoin sans son appel, et
 * en poser une ferait croire à un rendez-vous qui n'existe pas.
 */
/**
 * Un champ AUTRE que le compte rendu que la demande changerait. Un écran
 * renvoie souvent la valeur actuelle : seule une valeur DIFFÉRENTE compte (la
 * date à la minute près, comme plus bas).
 */
function champsHorsCompteRendu(
  demande: Omit<ReturnType<typeof schemaCorrectionActivite.parse>, "compteRendu">,
  actuelle: Activite,
): string | null {
  if (demande.type !== undefined && demande.type !== actuelle.type) return "type";
  if (demande.sens !== undefined && demande.sens !== actuelle.sens) return "sens";
  if (demande.issueAppel !== undefined && demande.issueAppel !== actuelle.issueAppel) return "issueAppel";
  if (demande.sujet !== undefined && demande.sujet !== actuelle.sujet) return "sujet";
  if (demande.lieu !== undefined && demande.lieu !== actuelle.lieu) return "lieu";
  if (
    demande.dateActivite !== undefined &&
    Math.floor(demande.dateActivite.getTime() / 60_000) !== Math.floor(actuelle.dateActivite.getTime() / 60_000)
  ) {
    return "dateActivite";
  }
  return null;
}

const ISSUES_CORRIGEABLES: readonly string[] = ["REPONDEUR", "NRP", "PAS_INTERESSE", "RAPPELER"];

/**
 * CORRIGER UN ÉCHANGE SAISI À LA MAIN (décision de Louis du 14/12/2026) :
 * une faute dans le compte rendu, une mauvaise date, un mauvais résultat.
 *
 * CE QUI SE CORRIGE : l'objet, le compte rendu, la date, le lieu, et la
 * nature — type, sens, issue d'un appel — DANS LE MÊME REGISTRE, c'est-à-dire
 * sans changer la marche de l'entonnoir que l'échange compte : un appel ne
 * devient pas un rendez-vous (ni l'inverse), un cold call reste un cold call,
 * une issue qui a créé un rendez-vous ou un besoin ne se défait pas. Un
 * rendez-vous se prend par `creerActivite` et se conclut par
 * `conclureRendezVous` : ici on corrige ce qui a été écrit, on ne change pas
 * la vie du rendez-vous. Ni l'auteur, ni les rattachements.
 *
 * UN ÉCHANGE REMONTÉ RESTE EN LECTURE SEULE (Flunter, Outlook, Teams) : c'est
 * une copie, l'outil d'origine fait foi (règles 25 et 26) — et la relecture
 * suivante réécrirait la correction.
 *
 * RIEN À RECALCULER : la réservation d'un contact (règle 54) et les
 * indicateurs se calculent à la lecture ; `signalerActivite()` rafraîchit les
 * tableaux de bord ouverts (règle 30). Le statut du CONTACT, posé quand
 * l'appel a été consigné, ne bouge pas : il se corrige sur sa fiche.
 */
export async function modifierActivite(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<Activite>> {
  const analyse = schemaCorrectionActivite.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche COMPLÈTE : c'est elle que le journal compare (règle 9).
  const actuelle = await db.activite.findUnique({ where: { id } });
  if (!actuelle || actuelle.supprimeLe) return echecIntrouvable("Cet échange n'existe plus.");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "ACTIVITE", actuelle);
  if (refusDroit) return refusDroit;

  if (actuelle.archiveLe) return echecEtat("Cet échange est archivé : il est en lecture seule.");
  const demande = analyse.data;
  // UN ÉCHANGE REMONTÉ : SEUL SON COMPTE RENDU SE CORRIGE (22/12/2026). Aucun
  // outil ne l'écrit — l'import Flunter, la remontée des emails et le RDV
  // Outlook confirmé le laissent vide ou y mettent la note tapée DANS le CRM
  // —, et aucune relecture ne le réécrit. Le reste (date, objet, nature,
  // résultat) est la copie de l'outil, qui fait foi.
  if (actuelle.sourceExterne) {
    const autreChamp = champsHorsCompteRendu(demande, actuelle);
    if (autreChamp) {
      return echecEtat(
        `Cet échange est remonté (${libelle(SOURCES_ECHANGE, actuelle.sourceExterne)}) : seul son compte rendu se corrige ici. ` +
          "Le reste se corrige dans l'outil d'origine.",
      );
    }
    const compteRendu = demande.compteRendu === undefined ? actuelle.compteRendu : demande.compteRendu;
    if (compteRendu === actuelle.compteRendu) return reussite(actuelle);
    const activite = await db.$transaction(async (transaction) => {
      const modifiee = await transaction.activite.update({ where: { id }, data: { compteRendu } });
      await journaliserModification(transaction, "ACTIVITE", id, actuelle, modifiee, contexte);
      return modifiee;
    });
    return reussite(activite);
  }

  const type = demande.type ?? actuelle.type;
  const sens = demande.sens === undefined ? actuelle.sens : demande.sens;
  const issueAppel = demande.issueAppel === undefined ? actuelle.issueAppel : demande.issueAppel;
  // Un écran saisit une date à la MINUTE, un échange du Mode appel est daté à
  // la seconde : la même minute renvoyée n'est pas une correction de date —
  // sans quoi corriger un compte rendu journaliserait un faux changement.
  const memeMinute =
    demande.dateActivite !== undefined &&
    Math.floor(demande.dateActivite.getTime() / 60_000) === Math.floor(actuelle.dateActivite.getTime() / 60_000);
  const dateActivite = memeMinute ? actuelle.dateActivite : (demande.dateActivite ?? actuelle.dateActivite);

  // --- Le même registre : la marche de l'entonnoir ne change pas -------------
  // Avec un CANDIDAT, un rendez-vous n'est pas un P+ (`etapeBusinessDe`) : il
  // se corrige comme un autre échange.
  if (!actuelle.candidatId && estUnRendezVous(type) !== estUnRendezVous(actuelle.type)) {
    return echec(
      estUnRendezVous(actuelle.type)
        ? "Un rendez-vous ne devient pas un autre échange par une correction : annulez-le (« Ce rendez-vous a-t-il eu lieu ? ») puis consignez l'échange."
        : "Un échange ne devient pas un rendez-vous par une correction : consignez le rendez-vous, il comptera comme un P+.",
      { type: ["Autre registre."] },
    );
  }
  if (type !== actuelle.type || sens !== actuelle.sens) {
    // Ce qu'était le compte QUAND l'échange a eu lieu, si la fiche le dit :
    // un cold call a été passé à un prospect, un appel sortant sans marche
    // (hors candidat) à un client. Sinon, ce qu'il est aujourd'hui.
    const surUnCandidat = Boolean(actuelle.candidatId);
    const appelSortant = actuelle.type === "APPEL" && actuelle.sens === "SORTANT" && !surUnCandidat;
    const compteClient =
      actuelle.etapeBusiness === "COLD_CALL"
        ? false
        : appelSortant && !actuelle.etapeBusiness
          ? true
          : compteEstClient(await lireClienteleDuCompte(actuelle));
    const etape = etapeBusinessDe({ type, sens, compteClient, surUnCandidat });
    if (etape !== actuelle.etapeBusiness) {
      return echec(
        "Cette correction changerait ce que l'échange compte dans l'entonnoir (cold call) : les chiffres passés bougeraient. Archivez-le et consignez le bon échange.",
        { type: ["Autre registre."] },
      );
    }
  }
  if (issueAppel !== actuelle.issueAppel) {
    if (actuelle.issueAppel && !ISSUES_CORRIGEABLES.includes(actuelle.issueAppel)) {
      return echec(
        `Cet appel a donné « ${libelle(ISSUES_APPEL, actuelle.issueAppel)} » : ce qu'il a créé existe à part et ne se défait pas ici.`,
        { issueAppel: ["Issue non modifiable."] },
      );
    }
    if (issueAppel && !ISSUES_CORRIGEABLES.includes(issueAppel)) {
      return echec(
        `« ${libelle(ISSUES_APPEL, issueAppel)} » ne se pose pas par une correction : consignez le rendez-vous ou le besoin.`,
        { issueAppel: ["Issue non modifiable."] },
      );
    }
  }
  if (issueAppel && type !== "APPEL") {
    return echec("Seul un appel a un résultat d'appel.", { issueAppel: ["Réservé aux appels."] });
  }
  // Un rendez-vous RÉALISÉ a eu lieu : sa date ne passe pas dans le futur.
  if (actuelle.etatRendezVous === "REALISE" && dateActivite > maintenant) {
    return echec("Ce rendez-vous a eu lieu : sa date ne peut pas être à venir.", { dateActivite: ["Date à venir."] });
  }

  const data = {
    type,
    sens,
    issueAppel,
    dateActivite,
    sujet: demande.sujet ?? actuelle.sujet,
    compteRendu: demande.compteRendu === undefined ? actuelle.compteRendu : demande.compteRendu,
    lieu: demande.lieu === undefined ? actuelle.lieu : demande.lieu,
  };
  const inchange =
    data.type === actuelle.type &&
    data.sens === actuelle.sens &&
    data.issueAppel === actuelle.issueAppel &&
    data.dateActivite.getTime() === actuelle.dateActivite.getTime() &&
    data.sujet === actuelle.sujet &&
    data.compteRendu === actuelle.compteRendu &&
    data.lieu === actuelle.lieu;
  // Rien de changé : rien d'écrit, rien au journal.
  if (inchange) return reussite(actuelle);

  const activite = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.activite.update({ where: { id }, data });
    await journaliserModification(transaction, "ACTIVITE", id, actuelle, modifiee, contexte);
    return modifiee;
  });

  signalerActivite();
  return reussite(activite);
}

// -----------------------------------------------------------------------------
//  Changer l'auteur d'un échange (23/12/2026)
// -----------------------------------------------------------------------------

export type ReattributionActivite = {
  activite: Activite;
  /** Le contact est entré dans « Déjà rencontré » du nouvel auteur, sorti de celle de l'ancien. */
  dejaRencontre: { entre: boolean; sorti: boolean };
  /** Le contact, sans porteur, a reçu le nouvel auteur. */
  porteurAttribue: boolean;
};

/**
 * RECRÉDITER UN ÉCHANGE À LA BONNE PERSONNE (décision de Louis du 23/12/2026) :
 * un rendez-vous consigné par qui a importé un panel au lieu du vrai BM, un
 * appel saisi depuis le poste d'un collègue. C'est le SEUL chemin qui change
 * l'auteur d'un échange — `modifierActivite` le refuse —, et il est réservé :
 * permission `REATTRIBUER_ACTIVITES` (règle 61, les Founders), jamais en
 * « voir comme » (`exigerPermission` → `exigerEcriture`), hors du catalogue
 * d'API (règle 22 : un recrédit déplace des chiffres, il se fait à l'écran).
 *
 * CE QUI SUIT L'AUTEUR, DANS LA MÊME TRANSACTION, JOURNALISÉ :
 * - pour un rendez-vous (P+), la liste « Déjà rencontré » : le contact entre
 *   dans celle du nouvel auteur (`rangerDansDejaRencontre`, règle 79) et sort
 *   de celle de l'ancien, sauf si l'ancien garde un autre rendez-vous avec
 *   lui (`sortirDeDejaRencontre`) ;
 * - le contact SANS porteur reçoit le nouvel auteur (règle 29) ; un porteur
 *   existant ne change jamais ici — il se réattribue depuis la fiche.
 *
 * Les indicateurs se recalculent seuls à la lecture (règle 21) : le P+ compte
 * désormais pour le nouvel auteur. La réservation du contact (règle 54) suit
 * de même, puisqu'elle lit l'auteur du dernier vrai échange.
 */
export async function reassignerAuteurActivite(
  activiteId: string,
  nouvelAuteurId: unknown,
  contexte: Contexte,
): Promise<ResultatService<ReattributionActivite>> {
  // La permission d'abord : sans elle, rien n'est lu (et « voir comme » s'arrête ici).
  const refusPermission = exigerPermission(contexte, "REATTRIBUER_ACTIVITES");
  if (refusPermission) return refusPermission;

  const analyse = schemaReattributionActivite.safeParse({ auteurId: nouvelAuteurId });
  if (!analyse.success) return echecValidation(analyse.error);
  const auteurId = analyse.data.auteurId;

  // La fiche COMPLÈTE : c'est elle que le journal compare (règle 9).
  const actuelle = await db.activite.findUnique({ where: { id: activiteId } });
  if (!actuelle || actuelle.supprimeLe) return echecIntrouvable("Cet échange n'existe plus.");
  if (actuelle.archiveLe) return echecEtat("Cet échange est archivé : il est en lecture seule.");

  // Le droit porte sur le CONTACT de l'échange — c'est lui qui change de liste
  // et, peut-être, de porteur. Un échange sans contact (candidat, besoin) se
  // juge sur lui-même.
  const contact = actuelle.contactId
    ? await db.contact.findUnique({ where: { id: actuelle.contactId }, include: SOCIETES_DU_CONTACT })
    : null;
  const refusDroit = contact
    ? await exigerDroitSurFiche(contexte, "modifier", "CONTACT", contact)
    : await exigerDroitSurFiche(contexte, "modifier", "ACTIVITE", actuelle);
  if (refusDroit) return refusDroit;
  if (contact?.archiveLe || contact?.supprimeLe) {
    return echecEtat("Le contact de cet échange est archivé : il est en lecture seule.");
  }

  // Une personne ACTIVE, de son équipe (la cascade de la règle 29).
  const auteur = await db.utilisateur.findUnique({ where: { id: auteurId }, select: { id: true, actif: true } });
  if (!auteur || !auteur.actif) {
    return echec("Cette personne n'est pas un utilisateur actif.", { auteurId: ["Utilisateur inactif ou inconnu."] });
  }
  const refusEquipe = await refusHorsEquipe(contexte, [auteurId]);
  if (refusEquipe) return echec(refusEquipe.message, { auteurId: [refusEquipe.message] });

  if (actuelle.auteurId === auteurId) {
    return reussite({ activite: actuelle, dejaRencontre: { entre: false, sorti: false }, porteurAttribue: false });
  }

  const estRendezVous = actuelle.etapeBusiness === "P_PLUS";
  const resultat = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.activite.update({ where: { id: activiteId }, data: { auteurId } });
    await journaliserModification(transaction, "ACTIVITE", activiteId, actuelle, modifiee, contexte);

    let entre = false;
    let sorti = false;
    if (estRendezVous && contact) {
      const avant = await transaction.contactDansListe.count({ where: { contactId: contact.id } });
      await rangerDansDejaRencontre(transaction, contact.id, auteurId, contexte);
      entre = (await transaction.contactDansListe.count({ where: { contactId: contact.id } })) > avant;
      if (actuelle.auteurId) {
        sorti = await sortirDeDejaRencontre(transaction, contact.id, actuelle.auteurId, activiteId, contexte);
      }
    }

    let porteurAttribue = false;
    if (contact && !contact.proprietaireId) {
      await transaction.contact.update({ where: { id: contact.id }, data: { proprietaireId: auteurId } });
      await journaliserModification(
        transaction,
        "CONTACT",
        contact.id,
        { proprietaireId: null },
        { proprietaireId: auteurId },
        contexte,
      );
      porteurAttribue = true;
    }

    return { activite: modifiee, dejaRencontre: { entre, sorti }, porteurAttribue };
  });

  // Sorti d'une liste : il quitte aussi sa campagne Flunter, après le commit.
  if (resultat.dejaRencontre.sorti && contact) await retirerDeFlunterApresSortie([contact.id]);
  signalerActivite();
  return reussite(resultat);
}

/**
 * Le menu « Changer l'auteur » : `null` sans la permission (l'écran n'offre
 * pas le bouton), sinon les personnes ACTIVES que le service accepterait — son
 * équipe, tout le monde pour un périmètre total (`gardeSonEquipe`). L'écran
 * propose ; `reassignerAuteurActivite` revérifie (règle 15).
 */
export async function auteursPossibles(contexte: Contexte): Promise<{ id: string; libelle: string }[] | null> {
  if (contexte.observateur || !aLaPermission(contexte, "REATTRIBUER_ACTIVITES")) return null;
  const actifs = await db.utilisateur.findMany({
    where: { actif: true },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }, { id: "asc" }],
    select: { id: true, prenom: true, nom: true },
  });
  const gardes = await gardeSonEquipe(contexte, actifs);
  return gardes.map((u) => ({ id: u.id, libelle: `${u.prenom} ${u.nom}`.trim() }));
}

/**
 * LA RELANCE DU LENDEMAIN : les rendez-vous encore « pris » de cette personne
 * dont le JOUR est passé.
 *
 * CALCULÉE À LA LECTURE, jamais posée comme une tâche (règles 16 et 20) :
 * aucun minuteur ne pourrait la créer le lendemain, et rien n'est à nettoyer
 * quand on y répond — elle disparaît d'elle-même dès que le rendez-vous a une
 * issue. Le jour même, un rendez-vous de 14 h n'est pas encore « en retard » :
 * on attend minuit, comme l'a demandé Louis.
 *
 * L'AUTEUR SEULEMENT : c'est lui qui sait s'il a eu lieu. Son responsable
 * verra l'effet dans les chiffres, pas la question.
 */
export async function listerRendezVousAConclure(contexte: Contexte, maintenant = new Date()) {
  if (!contexte.utilisateurId) return [];

  const ceMatin = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());

  return db.activite.findMany({
    where: {
      ...filtreArchives("actifs"),
      auteurId: contexte.utilisateurId,
      etapeBusiness: "P_PLUS",
      etatRendezVous: "PRIS",
      dateActivite: { lt: ceMatin },
    },
    orderBy: { dateActivite: "asc" },
    select: {
      id: true,
      sujet: true,
      dateActivite: true,
      natureCompte: true,
      contact: { select: { id: true, prenom: true, nom: true } },
      compte: { select: { id: true, nom: true } },
    },
  });
}

export type RendezVousAConclure = Awaited<ReturnType<typeof listerRendezVousAConclure>>[number];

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
