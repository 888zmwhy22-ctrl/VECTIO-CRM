/**
 * =============================================================================
 *  Service — Comptes (entreprises)
 * =============================================================================
 *  Un compte ne se supprime jamais : il s'archive (voir `archivage.ts`).
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import { etiquetteBesoin, filtrePerimetre } from "@/lib/perimetre";
import type { VueArchives } from "@/lib/referentiels";
import { contientTexte } from "@/lib/utils";
import { schemaCompte, schemaCompteACreer } from "@/lib/validations";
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
  verifierReferencesActives,
} from "@/lib/services/archivage";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroit } from "@/lib/services/droits";
import { bornesPage, liste } from "@/lib/services/liste";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import type { Compte, Prisma } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Lectures
// -----------------------------------------------------------------------------

export type FiltresComptes = {
  vue?: VueArchives;
  recherche?: string | null;
  statut?: string | null;
  typeCompte?: string | null;
  page?: number | null;
  parPage?: number | null;
};

function clauseComptes(filtres: FiltresComptes): Prisma.CompteWhereInput {
  const clause: Prisma.CompteWhereInput = { ...filtreArchives(filtres.vue ?? "actifs") };

  if (filtres.recherche) {
    clause.OR = [
      { nom: contientTexte(filtres.recherche) },
      { secteur: contientTexte(filtres.recherche) },
      { ville: contientTexte(filtres.recherche) },
      { siren: contientTexte(filtres.recherche) },
    ];
  }
  if (filtres.statut) clause.statut = filtres.statut;
  if (filtres.typeCompte) clause.typeCompte = filtres.typeCompte;

  return clause;
}

/**
 * La liste des entreprises.
 *
 * AUCUN CLOISONNEMENT PAR PÉRIMÈTRE, et c'est voulu (règle 17) : les comptes
 * sont partagés en lecture par tous. Les cloisonner fabriquerait des doublons
 * et des appels en double chez le client. Chaque fiche affiche qui la suit.
 *
 * Le contexte est reçu quand même : c'est le contrat de la couche de services,
 * et l'API comme l'assistant IA appellent cette fonction avec le leur.
 */
export async function listerComptes(filtres: FiltresComptes, _contexte: Contexte) {
  const bornes = bornesPage(filtres);
  const clause = clauseComptes(filtres);

  const [total, comptes] = await Promise.all([
    db.compte.count({ where: clause }),
    db.compte.findMany({
      where: clause,
      orderBy: [{ modifieLe: "desc" }],
      skip: bornes.skip,
      take: bornes.take,
      include: {
        // Les compteurs ne comptent que l'actif : une entreprise dont tous les
        // contacts sont archivés ne doit pas afficher « 12 contacts ».
        _count: { select: { contacts: { where: ACTIF }, filiales: { where: ACTIF } } },
        compteParent: { select: { id: true, nom: true } },
      },
    }),
  ]);

  return liste(comptes, total, bornes);
}

export type CompteListe = Awaited<ReturnType<typeof listerComptes>>["lignes"][number];

/**
 * La fiche complète d'une entreprise : sa structure de groupe, ses contacts,
 * ses besoins, ses échanges et ses tâches.
 *
 * LE COMPTE EST PARTAGÉ, SES BESOINS NE LE SONT PAS. C'est le point délicat de
 * cette lecture : tout le monde peut ouvrir la fiche d'une entreprise, mais ses
 * besoins sont cloisonnés par périmètre (règle 17). Les lire par la relation
 * `compte.besoins` les remontait TOUS — un ingénieur d'affaires voyait les
 * affaires d'une autre équipe en ouvrant un compte partagé. Ils sont donc lus
 * à part, avec le filtre de périmètre, et ceux qu'on ne montre pas sont
 * ANNONCÉS en nombre : un trou inexpliqué est pire qu'une ligne « 2 besoins
 * hors de votre périmètre ».
 */
export async function lireFicheCompte(
  id: string,
  { archives = false }: { archives?: boolean },
  contexte: Contexte,
) {
  // Échanges et tâches archivés : masqués, sauf demande explicite. Contacts,
  // besoins et filiales archivés restent masqués : on les retrouve dans leurs
  // listes respectives, filtre « Archives ».
  const historique = archives ? {} : ACTIF;
  const ARCHIVES = { archiveLe: { not: null } } as const;

  const [compte, perimetre] = await Promise.all([
    db.compte.findUnique({
      where: { id },
      include: {
        archivePar: { select: { prenom: true, nom: true } },
        _count: { select: { activites: { where: ARCHIVES }, taches: { where: ARCHIVES } } },
        activites: {
          where: historique,
          orderBy: { dateActivite: "desc" },
          take: 30,
          include: {
            auteur: { select: { prenom: true, nom: true } },
            contact: { select: { id: true, prenom: true, nom: true } },
            besoin: { select: { id: true, titre: true, proprietaireId: true } },
          },
        },
        taches: {
          where: historique,
          orderBy: [{ statut: "asc" }, { echeanceLe: "asc" }],
          include: {
            contact: { select: { id: true, prenom: true, nom: true } },
            compte: { select: { id: true, nom: true } },
            besoin: { select: { id: true, titre: true, proprietaireId: true } },
            assigneA: { select: { prenom: true, nom: true } },
          },
        },
        compteParent: { select: { id: true, nom: true, statut: true } },
        filiales: {
          where: ACTIF,
          orderBy: { nom: "asc" },
          select: {
            id: true,
            nom: true,
            statut: true,
            ville: true,
            _count: { select: { contacts: { where: ACTIF } } },
          },
        },
        proprietaire: { select: { prenom: true, nom: true } },
        tags: { include: { tag: true } },
        contacts: {
          where: ACTIF,
          orderBy: [{ seniorite: "asc" }, { nom: "asc" }],
          select: {
            id: true,
            prenom: true,
            nom: true,
            intitulePoste: true,
            seniorite: true,
            statut: true,
            email: true,
            optOut: true,
            managerId: true,
          },
        },
      },
    }),
    perimetreDe(contexte),
  ]);

  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");

  // Le nombre caché se DÉDUIT du total, il ne se compte pas par une négation :
  // `NOT (proprietaireId IN …)` vaut NULL sur un besoin sans porteur, qui
  // manquerait alors aux deux comptages à la fois (règle 17).
  const [besoins, besoinsDuCompte] = await Promise.all([
    db.besoin.findMany({
      where: { compteId: id, ...ACTIF, ...filtrePerimetre(perimetre) },
      orderBy: [{ statut: "asc" }, { modifieLe: "desc" }],
      select: {
        id: true,
        titre: true,
        statut: true,
        priorite: true,
        tjmMin: true,
        tjmMax: true,
        entite: true,
      },
    }),
    db.besoin.count({ where: { compteId: id, ...ACTIF } }),
  ]);

  return reussite({
    ...compte,
    // Le titre d'un besoin voyage aussi par les échanges et les tâches, qui
    // sont partagés : `etiquetteBesoin` l'arrête (voir `src/lib/perimetre.ts`).
    activites: compte.activites.map((activite) => ({
      ...activite,
      besoin: etiquetteBesoin(perimetre, activite.besoin),
    })),
    taches: compte.taches.map((tache) => ({
      ...tache,
      besoin: etiquetteBesoin(perimetre, tache.besoin),
    })),
    besoins,
    besoinsHorsPerimetre: besoinsDuCompte - besoins.length,
  });
}

export type FicheCompte = Extract<
  Awaited<ReturnType<typeof lireFicheCompte>>,
  { succes: true }
>["donnees"];

/**
 * Le compte tel que son formulaire de modification en a besoin, avec les
 * compteurs qui alimentent la fenêtre d'archivage (« ses 12 contacts restent
 * actifs »). Comptes partagés : aucun refus de périmètre à opposer ici, seul
 * le droit d'écrire sera vérifié, par le service, au moment d'enregistrer.
 */
export async function lireCompteAModifier(id: string, _contexte: Contexte) {
  const compte = await db.compte.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          contacts: { where: ACTIF },
          filiales: { where: ACTIF },
          besoins: { where: ACTIF },
        },
      },
    },
  });
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");

  return reussite(compte);
}

export async function creerCompte(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaCompteACreer.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "COMPTE");
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives({
    compteParentId: analyse.data.compteParentId,
  });
  if (refus) return refus;

  const compte = await db.$transaction(async (transaction) => {
    // Toute création a un propriétaire : à défaut de choix explicite, c'est la
    // personne qui saisit. Une fiche orpheline n'apparaît dans aucun portefeuille.
    const cree = await transaction.compte.create({
      data: {
        ...analyse.data,
        proprietaireId: analyse.data.proprietaireId ?? contexte.utilisateurId,
      },
    });
    await journaliserCreation(transaction, "COMPTE", cree.id, contexte);
    return cree;
  });
  return reussite(compte);
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierCompte(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaCompte.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // Garde-fou : un compte ne peut pas être sa propre maison-mère. Sans ce test,
  // on créerait un cycle qui ferait boucler l'affichage de l'organigramme.
  if (analyse.data.compteParentId === id) {
    return echec("Un compte ne peut pas être sa propre maison-mère.", {
      compteParentId: ["Choisissez une autre entreprise."],
    });
  }

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.compte.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce compte n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce compte est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", actuel);
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives(
    { compteParentId: analyse.data.compteParentId },
    { compteParentId: actuel.compteParentId },
  );
  if (refus) return refus;

  const compte = await db.$transaction(async (transaction) => {
    const modifie = await transaction.compte.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "COMPTE", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(compte);
}

/**
 * Archive un compte. Ses contacts, besoins, échanges et tâches ne sont PAS
 * archivés avec lui : chacun garde sa vie propre (un contact peut changer
 * d'entreprise, un besoin perdu reste une donnée d'analyse).
 */
export async function archiverCompte(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  return changerArchivage(
    "archiver",
    "COMPTE",
    {
      lire: () => db.compte.findUnique({ where: { id } }),
      ecrire: (client, data) => client.compte.update({ where: { id }, data }),
    },
    contexte,
    "Ce compte n'existe plus.",
  );
}

export async function restaurerCompte(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  return changerArchivage(
    "restaurer",
    "COMPTE",
    {
      lire: () => db.compte.findUnique({ where: { id } }),
      ecrire: (client, data) => client.compte.update({ where: { id }, data }),
    },
    contexte,
    "Ce compte n'existe plus.",
  );
}
