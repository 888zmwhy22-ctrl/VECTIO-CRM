/**
 * =============================================================================
 *  Service — Vues partagées de l'onglet Contacts (décision de Louis du 14/12/2026)
 * =============================================================================
 *  UNE VUE = UN NOM ET DES FILTRES (recherche, statut, séniorité, source,
 *  société), que TOUT LE MONDE voit et ouvre d'un clic, pour cibler en équipe.
 *
 *  UNE VUE PARTAGE DES CRITÈRES, JAMAIS DES CONTACTS : l'ouvrir ne fait que
 *  remplir l'adresse de l'onglet Contacts, que `listerContacts` lit avec le
 *  périmètre et les sociétés de qui regarde (règles 17, 32). Personne n'y voit
 *  plus que ce qu'il voyait déjà — c'est ce qui permet de la partager à tous.
 *
 *  GÉRÉE PAR `GERER_VUES_CONTACTS` (les Founders au départ) : créer, renommer,
 *  archiver, restaurer — rien en « voir comme » (`exigerPermission`), tout au
 *  journal (objet `VUE_CONTACTS`), rien ne se supprime (règle 8). Elle vit
 *  dans la table des filtres du Mode appel (`ecran: "CONTACTS"`), dont elle
 *  reprend le principe ; un filtre du Mode appel, lui, reste une préférence
 *  privée de son auteur.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { brutDeLaRequete, filtresContactsDeLAdresse, parametresDeVue } from "@/lib/filtres-contacts";
import { schemaRenommageVue, schemaVueContacts } from "@/lib/validations";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserArchivage, journaliserCreation, journaliserModification } from "@/lib/services/journal";

const ECRAN = "CONTACTS";

/** Les vues actives, lues par tous ceux qui ouvrent l'onglet Contacts. */
export async function listerVuesContacts(contexte: Contexte) {
  if (!contexte.utilisateurId) return [];
  return db.filtreProspection.findMany({
    where: { ecran: ECRAN, archiveLe: null },
    orderBy: [{ nom: "asc" }, { id: "asc" }],
    select: { id: true, nom: true, parametres: true },
  });
}

export type VueContacts = Awaited<ReturnType<typeof listerVuesContacts>>[number];

/** Le bouton « Enregistrer comme vue » et les gestes de gestion : la même décision que le service. */
export function peutGererLesVues(contexte: Contexte): boolean {
  return !contexte.observateur && aLaPermission(contexte, "GERER_VUES_CONTACTS");
}

async function nomDejaPris(nom: string, saufId: string | null): Promise<boolean> {
  const vues = await db.filtreProspection.findMany({ where: { ecran: ECRAN, archiveLe: null }, select: { id: true, nom: true } });
  const cle = nom.trim().toLocaleLowerCase("fr-FR");
  return vues.some((v) => v.id !== saufId && v.nom.trim().toLocaleLowerCase("fr-FR") === cle);
}

export async function creerVueContacts(entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaVueContacts.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_VUES_CONTACTS");
  if (refus) return refus;
  if (!contexte.utilisateurId) return echec("Identifiez-vous pour créer une vue.");

  const parametres = parametresDeVue(filtresContactsDeLAdresse(brutDeLaRequete(analyse.data.parametres)));
  if (!parametres) return echec("Choisissez au moins un filtre : une vue sans filtre montrerait tout.", { parametres: ["Aucun filtre."] });
  if (await nomDejaPris(analyse.data.nom, null)) return echec("Une vue porte déjà ce nom.", { nom: ["Nom déjà pris."] });

  const auteurId = contexte.utilisateurId;
  const cree = await db.$transaction(async (transaction) => {
    const vue = await transaction.filtreProspection.create({
      data: { nom: analyse.data.nom, parametres, partage: "SOCIETES", ecran: ECRAN, auteurId },
      select: { id: true },
    });
    await journaliserCreation(transaction, "VUE_CONTACTS", vue.id, contexte);
    return vue;
  });
  return reussite(cree);
}

async function lireVue(id: string) {
  const vue = await db.filtreProspection.findUnique({ where: { id } });
  return vue && vue.ecran === ECRAN ? vue : null;
}

export async function renommerVueContacts(id: string, entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaRenommageVue.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_VUES_CONTACTS");
  if (refus) return refus;

  // La fiche COMPLÈTE : c'est elle que le journal compare (règle 9).
  const actuelle = await lireVue(id);
  if (!actuelle) return echecIntrouvable("Cette vue n'existe plus.");
  if (actuelle.archiveLe) return echecEtat("Cette vue est archivée : restaurez-la pour la renommer.");
  if (actuelle.nom === analyse.data.nom) return reussite({ id });
  if (await nomDejaPris(analyse.data.nom, id)) return echec("Une vue porte déjà ce nom.", { nom: ["Nom déjà pris."] });

  await db.$transaction(async (transaction) => {
    const modifiee = await transaction.filtreProspection.update({ where: { id }, data: { nom: analyse.data.nom } });
    await journaliserModification(transaction, "VUE_CONTACTS", id, actuelle, modifiee, contexte);
  });
  return reussite({ id });
}

async function changerArchivageVue(
  id: string,
  action: "ARCHIVAGE" | "RESTAURATION",
  contexte: Contexte,
  maintenant: Date,
): Promise<ResultatService<{ id: string }>> {
  const refus = exigerPermission(contexte, "GERER_VUES_CONTACTS");
  if (refus) return refus;
  const vue = await lireVue(id);
  if (!vue) return echecIntrouvable("Cette vue n'existe plus.");
  if (action === "ARCHIVAGE" && vue.archiveLe) return echecEtat("Cette vue est déjà archivée.");
  if (action === "RESTAURATION") {
    if (!vue.archiveLe) return echecEtat("Cette vue n'est pas archivée.");
    if (await nomDejaPris(vue.nom, id)) return echec("Une vue active porte déjà ce nom : renommez-la d'abord.");
  }
  await db.$transaction(async (transaction) => {
    await transaction.filtreProspection.update({
      where: { id },
      data: { archiveLe: action === "ARCHIVAGE" ? maintenant : null },
    });
    await journaliserArchivage(transaction, "VUE_CONTACTS", id, action, contexte);
  });
  return reussite({ id });
}

export async function archiverVueContacts(id: string, contexte: Contexte, maintenant = new Date()) {
  return changerArchivageVue(id, "ARCHIVAGE", contexte, maintenant);
}

export async function restaurerVueContacts(id: string, contexte: Contexte, maintenant = new Date()) {
  return changerArchivageVue(id, "RESTAURATION", contexte, maintenant);
}

/** Les vues archivées, pour qui les gère (les restaurer). */
export async function listerVuesArchivees(contexte: Contexte) {
  if (!peutGererLesVues(contexte)) return [];
  return db.filtreProspection.findMany({
    where: { ecran: ECRAN, archiveLe: { not: null } },
    orderBy: [{ nom: "asc" }],
    select: { id: true, nom: true },
  });
}
