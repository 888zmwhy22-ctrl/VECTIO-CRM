/**
 * =============================================================================
 *  Service — Tâches (ce qui reste à faire)
 * =============================================================================
 *  Une tâche ne se supprime jamais : elle s'archive (voir `archivage.ts`).
 *  Une tâche sans objet a son propre statut, « Annulée » ; l'archivage sert à
 *  retirer des vues une tâche saisie par erreur.
 *
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { echeanceParDefaut } from "@/lib/business";
import { nomComplet } from "@/lib/utils";
import { exigerAccesAuCompte } from "@/lib/services/societes";
import { filtreArchives } from "@/lib/archivage";
import { filtreTachesParPortee, type Portee } from "@/lib/entite";
import { etiquetteBesoin, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import type { VueArchives } from "@/lib/referentiels";
import {
  schemaBasculeTache,
  schemaCorrectionTache,
  schemaTache,
  schemaTacheACreer,
} from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  echecFicheArchivee,
  referencesDUnSuivi,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import {
  journaliserCreation,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";
import { exigerDroit } from "@/lib/services/droits";
import { bornesPage, liste } from "@/lib/services/liste";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import type { Rattachements } from "@/lib/services/activites";
import type { Prisma, Tache } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Lectures
// -----------------------------------------------------------------------------

/** Ce que porte une tâche à l'écran : son rattachement et son assigné. */
const RATTACHEMENTS = {
  contact: { select: { id: true, prenom: true, nom: true } },
  compte: { select: { id: true, nom: true } },
  besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true, compteId: true } },
  assigneA: { select: { prenom: true, nom: true } },
} as const;

export type FiltresTaches = {
  portee: Portee;
  vue?: VueArchives;
  statut?: string | null;
  priorite?: string | null;
  assigneAId?: string | null;
  contactId?: string | null;
  compteId?: string | null;
  besoinId?: string | null;
  candidatId?: string | null;
  /** Échéance au plus tard à cette date : « ce qui est dû avant le … ». */
  echeanceAvant?: Date | null;
  page?: number | null;
  parPage?: number | null;
};

function clauseTaches(filtres: FiltresTaches): Prisma.TacheWhereInput {
  const clause: Prisma.TacheWhereInput = {
    ...filtreArchives(filtres.vue ?? "actifs"),
    ...filtreTachesParPortee(filtres.portee),
  };

  if (filtres.statut) clause.statut = filtres.statut;
  if (filtres.priorite) clause.priorite = filtres.priorite;
  if (filtres.assigneAId) clause.assigneAId = filtres.assigneAId;
  if (filtres.contactId) clause.contactId = filtres.contactId;
  if (filtres.compteId) clause.compteId = filtres.compteId;
  if (filtres.besoinId) clause.besoinId = filtres.besoinId;
  if (filtres.candidatId) clause.candidatId = filtres.candidatId;
  if (filtres.echeanceAvant) clause.echeanceLe = { lte: filtres.echeanceAvant };

  return clause;
}

/**
 * La liste des tâches, paginée. Les tâches ne sont pas cloisonnées par
 * périmètre — « À faire » montre le travail de l'équipe, et une tâche
 * d'affaire suit l'entité de son besoin, ce dont `filtreTachesParPortee`
 * s'occupe. Seule l'ÉTIQUETTE du besoin rattaché est filtrée : elle ferait
 * sinon voyager le titre d'une affaire hors de son périmètre.
 */
export async function listerTaches(filtres: FiltresTaches, contexte: Contexte) {
  const bornes = bornesPage(filtres);
  const clause = clauseTaches(filtres);

  const [total, taches, perimetre] = await Promise.all([
    db.tache.count({ where: clause }),
    db.tache.findMany({
      where: clause,
      orderBy: [{ statut: "asc" }, { echeanceLe: "asc" }],
      skip: bornes.skip,
      take: bornes.take,
      include: RATTACHEMENTS,
    }),
    perimetreDe(contexte),
  ]);

  return liste(
    taches.map((tache) => ({ ...tache, besoin: etiquetteBesoin(perimetre, tache.besoin) })),
    total,
    bornes,
  );
}

export type TacheListee = Awaited<ReturnType<typeof listerTaches>>["lignes"][number];

/**
 * Les tâches de l'écran « À faire », groupées par URGENCE et non triées par
 * date : c'est la frontière « en retard / pas en retard » qui dicte l'ordre de
 * traitement, pas l'écart de quelques heures.
 */
export async function listerTachesDuJour(
  { portee }: { portee: Portee },
  contexte: Contexte,
  maintenant: Date = new Date(),
) {
  const ceSoir = new Date(maintenant);
  ceSoir.setHours(23, 59, 59, 999);

  const aFaire = { ...filtreArchives("actifs"), ...filtreTachesParPortee(portee) };
  const commande = { orderBy: { echeanceLe: "asc" }, include: RATTACHEMENTS } as const;

  const [enRetard, aujourdhui, aVenir, faitesRecemment, perimetre] = await Promise.all([
    db.tache.findMany({
      where: { ...aFaire, statut: "A_FAIRE", echeanceLe: { lt: maintenant } },
      ...commande,
    }),
    db.tache.findMany({
      where: { ...aFaire, statut: "A_FAIRE", echeanceLe: { gte: maintenant, lte: ceSoir } },
      ...commande,
    }),
    db.tache.findMany({
      where: { ...aFaire, statut: "A_FAIRE", echeanceLe: { gt: ceSoir } },
      ...commande,
      take: 50,
    }),
    db.tache.findMany({
      where: { ...aFaire, statut: "FAITE" },
      orderBy: { termineeLe: "desc" },
      take: 10,
      include: RATTACHEMENTS,
    }),
    perimetreDe(contexte),
  ]);

  const sansTitreHorsPerimetre = (taches: typeof enRetard) =>
    taches.map((tache) => ({ ...tache, besoin: etiquetteBesoin(perimetre, tache.besoin) }));

  return {
    enRetard: sansTitreHorsPerimetre(enRetard),
    aujourdhui: sansTitreHorsPerimetre(aujourdhui),
    aVenir: sansTitreHorsPerimetre(aVenir),
    faitesRecemment: sansTitreHorsPerimetre(faitesRecemment),
  };
}

export type TachesDuJour = Awaited<ReturnType<typeof listerTachesDuJour>>;

/**
 * La date de réalisation suit le statut : elle se pose quand la tâche passe à
 * « faite » et s'efface si on la rouvre. Une tâche DÉJÀ faite garde sa date
 * d'origine quand on la réenregistre : corriger une faute dans son titre ne
 * doit pas faire croire qu'elle a été terminée aujourd'hui.
 */
export function calculerDateTerminee(
  statutDemande: string,
  statutActuel: string | null,
  dateActuelle: Date | null,
  maintenant = new Date(),
): Date | null {
  if (statutDemande !== "FAITE") return null;
  if (statutActuel === "FAITE" && dateActuelle) return dateActuelle;
  return maintenant;
}

export async function creerTache(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  const preparation = await preparerCreationTache(entree, contexte);
  if (!preparation.succes) return preparation;
  return reussite(await db.$transaction(preparation.donnees));
}

/**
 * Les vérifications de `creerTache`, sans rien écrire : rend l'écriture à
 * lancer dans une transaction (le « Rappeler le… » du mode appel, lot 10c).
 */
export async function preparerCreationTache(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<(transaction: ClientTransaction) => Promise<Tache>>> {
  const analyse = schemaTacheACreer.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "TACHE");
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives(referencesDUnSuivi(analyse.data));
  if (refus) return refus;

  // RÈGLE 32 : une tâche sur le compte d'une autre société demande un accès
  // en écriture.
  if (analyse.data.compteId) {
    const refusCompte = await exigerAccesAuCompte(analyse.data.compteId, contexte, { ecriture: true });
    if (refusCompte) return refusCompte;
  }

  // Une relance programmée vers un candidat opposé au démarchage serait la
  // première chose qu'un contrôle CNIL relèverait : on la refuse ici, pour
  // que ni l'interface, ni l'API, ni l'assistant IA ne puissent la créer.
  if (analyse.data.candidatId) {
    const candidat = await db.candidat.findUnique({
      where: { id: analyse.data.candidatId },
      select: { optOut: true },
    });
    if (candidat?.optOut) {
      return echec("Ce candidat s'est opposé au démarchage : aucune relance ne peut être programmée.");
    }
  }

  return reussite(async (transaction: ClientTransaction) => {
    const creee = await transaction.tache.create({
      data: {
        ...analyse.data,
        // Une relance programmée sans destinataire revient à celui qui la
        // programme : une tâche assignée à personne ne serait faite par personne.
        assigneAId: analyse.data.assigneAId ?? contexte.utilisateurId,
        termineeLe: calculerDateTerminee(analyse.data.statut, null, null, maintenant),
      },
    });
    await journaliserCreation(transaction, "TACHE", creee.id, contexte);
    return creee;
  });
}

/**
 * Remplace la fiche complète. Renvoie aussi les rattachements AVANT
 * modification : une tâche déplacée d'un contact à un autre doit disparaître
 * de l'ancienne fiche autant qu'apparaître sur la nouvelle.
 */
export async function modifierTache(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ tache: Tache; rattachementsPrecedents: Rattachements }>> {
  const analyse = schemaTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuelle = await db.tache.findUnique({ where: { id } });
  if (!actuelle) return echecIntrouvable("Cette tâche n'existe plus.");
  if (actuelle.archiveLe) return echecFicheArchivee("Cette tâche est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "TACHE", actuelle);
  if (refusDroit) return refusDroit;

  const { contactId, compteId, besoinId, candidatId } = actuelle;
  const refus = await verifierReferencesActives(referencesDUnSuivi(analyse.data), {
    contactId,
    compteId,
    besoinId,
    candidatId,
  });
  if (refus) return refus;

  const tache = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.tache.update({
      where: { id },
      data: {
        ...analyse.data,
        termineeLe: calculerDateTerminee(
          analyse.data.statut,
          actuelle.statut,
          actuelle.termineeLe,
        ),
      },
    });
    await journaliserModification(transaction, "TACHE", id, actuelle, modifiee, contexte);
    return modifiee;
  });

  return reussite({
    tache,
    rattachementsPrecedents: { contactId, compteId, besoinId, candidatId },
  });
}

/**
 * Corrige l'énoncé d'une tâche : son titre, sa précision, son échéance, sa
 * priorité. Rien d'autre.
 *
 * POURQUOI CETTE FONCTION EXISTE À CÔTÉ DE `modifierTache`. Celle-ci remplace
 * la fiche entière, ce qui convient à l'API : l'appelant envoie tout ce qu'il
 * connaît. Mais une tâche s'affiche dans sept écrans, nourris par des
 * requêtes différentes, dont aucune ne charge l'identifiant de la personne
 * assignée — un formulaire de correction posé dans la liste aurait renvoyé
 * une fiche incomplète, et réparer une faute de frappe aurait détaché la
 * tâche de son contact et de la personne qui doit la faire. Ici, ces champs
 * ne sont pas dans la charge : le code qui les effacerait n'existe pas.
 *
 * Le statut n'en est pas non plus : on coche une tâche (`basculerTache`), on
 * ne la corrige pas.
 *
 * Les quatre champs sont FACULTATIFS : ce qui n'est pas envoyé n'est pas
 * écrit (Prisma ignore `undefined`). Corriger une échéance ne redit donc pas
 * le titre, et n'efface pas la précision au passage.
 */
export async function corrigerTache(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  const analyse = schemaCorrectionTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : c'est elle que le journal compare (règle 9).
  const actuelle = await db.tache.findUnique({ where: { id } });
  if (!actuelle) return echecIntrouvable("Cette tâche n'existe plus.");
  if (actuelle.archiveLe) return echecFicheArchivee("Cette tâche est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "TACHE", actuelle);
  if (refusDroit) return refusDroit;

  const tache = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.tache.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "TACHE", id, actuelle, modifiee, contexte);
    return modifiee;
  });

  return reussite(tache);
}

/** Coche ou décoche une tâche depuis une liste, sans ouvrir de formulaire. */
export async function basculerTache(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  const analyse = schemaBasculeTache.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuelle = await db.tache.findUnique({ where: { id } });
  if (!actuelle) return echecIntrouvable("Cette tâche n'existe plus.");
  if (actuelle.archiveLe) return echecFicheArchivee("Cette tâche est archivée");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "TACHE", actuelle);
  if (refusDroit) return refusDroit;

  const statut = analyse.data.faite ? "FAITE" : "A_FAIRE";
  const tache = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.tache.update({
      where: { id },
      data: {
        statut,
        termineeLe: calculerDateTerminee(statut, actuelle.statut, actuelle.termineeLe),
      },
    });
    await journaliserModification(transaction, "TACHE", id, actuelle, modifiee, contexte);
    return modifiee;
  });
  return reussite(tache);
}

export async function archiverTache(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  return changerArchivage(
    "archiver",
    "TACHE",
    {
      lire: () => db.tache.findUnique({ where: { id } }),
      ecrire: (client, data) => client.tache.update({ where: { id }, data }),
    },
    contexte,
    "Cette tâche n'existe plus.",
  );
}

export async function restaurerTache(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Tache>> {
  return changerArchivage(
    "restaurer",
    "TACHE",
    {
      lire: () => db.tache.findUnique({ where: { id } }),
      ecrire: (client, data) => client.tache.update({ where: { id }, data }),
    },
    contexte,
    "Cette tâche n'existe plus.",
  );
}

// -----------------------------------------------------------------------------
//  « Relancer » en un clic (audit « moins de clics », 10/12/2026)
// -----------------------------------------------------------------------------

/**
 * UN CLIC POSE LA RELANCE À J+7 OUVRÉS, 9 h (`echeanceParDefaut`, la même
 * valeur que la prochaine action d'un RDV conclu d'un clic, règle 63). Rien à
 * saisir : on corrige la date ensuite dans « À faire » si besoin.
 *
 * TROIS GARDE-FOUS : un contact opposé ne se relance pas (règle 4) ; il faut
 * pouvoir MODIFIER la fiche — la même porte que l'édition sur place, donc rien
 * en « voir comme » —, et une relance DÉJÀ OUVERTE de ma part sur ce contact
 * n'est pas doublée : on la rend, avec `dejaPrevue`, pour que l'écran dise sa
 * date plutôt que d'en empiler une seconde.
 */
export async function relancerContact(
  contactId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ tache: Tache; dejaPrevue: boolean }>> {
  const contact = await db.contact.findUnique({ where: { id: contactId }, include: SOCIETES_DU_CONTACT });
  if (!contact || contact.supprimeLe) return echecIntrouvable("Ce contact n'existe plus.");
  if (contact.archiveLe) return echecFicheArchivee("Ce contact est archivé");
  if (contact.optOut) {
    return echec("Ce contact s'est opposé au démarchage : il ne se relance pas.");
  }
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", contact);
  if (refusDroit) return refusDroit;

  const ouverte = await db.tache.findFirst({
    where: { contactId, statut: "A_FAIRE", archiveLe: null, assigneAId: contexte.utilisateurId },
    orderBy: { echeanceLe: "asc" },
  });
  if (ouverte) return reussite({ tache: ouverte, dejaPrevue: true });

  const echeance = echeanceParDefaut(maintenant);
  const pad = (n: number) => String(n).padStart(2, "0");
  const resultat = await creerTache(
    {
      titre: `Relancer ${nomComplet(contact.prenom, contact.nom)}`,
      echeanceLe: `${echeance.getFullYear()}-${pad(echeance.getMonth() + 1)}-${pad(echeance.getDate())}T09:00`,
      contactId,
      compteId: contact.compteId ?? undefined,
    },
    contexte,
  );
  if (!resultat.succes) return resultat;
  return reussite({ tache: resultat.donnees, dejaPrevue: false });
}
