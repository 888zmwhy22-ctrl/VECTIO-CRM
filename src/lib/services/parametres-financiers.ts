/**
 * =============================================================================
 *  Service — Les paramètres financiers (corrections terrain V1, point 4)
 * =============================================================================
 *  Ce qui transforme un salaire en coût journalier : charges patronales,
 *  frais de structure, jours ouvrés et de congés, frais par jour. Réglés par
 *  un Founder (`GERER_PARAMETRES_FINANCIERS`), jamais sur une fiche.
 *
 *  VERSIONNÉS PAR DATE D'EFFET, comme les barèmes du variable :
 *    · une version ne prend jamais effet AVANT le jour de la saisie — le passé
 *      ne se réécrit pas ;
 *    · une version déjà en vigueur ou à venir se corrige à sa propre date,
 *      tant que cette date n'est pas passée ; journalisé champ par champ.
 *
 *  LE CALCUL N'EST PAS ICI : il est pur, dans `src/lib/cout-employeur.ts`.
 *  Ce service ne fait que lire et écrire les versions.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { cleJour } from "@/lib/periodes";
import { parametresEnVigueur, type FraisPeriodique, type ParametresCout } from "@/lib/cout-employeur";
import { euros } from "@/lib/baremes";
import { PERIODICITES_FRAIS, libelle, type PeriodiciteFrais } from "@/lib/referentiels";
import { schemaParametresFinanciers } from "@/lib/validations";
import {
  echec,
  echecDroit,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import type { ParametresFinanciers } from "@/generated/prisma/client";

const CHAMPS_COUT = {
  dateEffet: true,
  tauxChargesCentiemes: true,
  tauxStructureCentiemes: true,
  joursFacturablesParAn: true,
  ticketsRestaurantCentimesParJour: true,
  transportCentimesParJour: true,
  mutuelleCentimesParJour: true,
  transportCentimesParMois: true,
} as const;

/**
 * Lot F : les frais AJOUTÉS d'une version, sans ceux qu'on a retirés, dans
 * l'ordre de la saisie. Lus avec chaque version : le calcul unique du coût
 * (`cout-employeur.ts`) les compte partout — fiche mission, tableaux de bord,
 * variable, moulinette.
 */
export const SELECTION_FRAIS_AJOUTES = {
  where: { retireLe: null },
  orderBy: [{ ordre: "asc" as const }, { creeLe: "asc" as const }],
  select: { libelle: true, montantCentimes: true, periodicite: true },
};

/** Une ligne de la base → un frais du calcul. */
export function versFraisAjoutes(
  lignes: readonly { libelle: string; montantCentimes: number; periodicite: string }[],
): FraisPeriodique[] {
  return lignes.map((ligne) => ({
    libelle: ligne.libelle,
    centimes: ligne.montantCentimes,
    periodicite: ligne.periodicite as PeriodiciteFrais,
  }));
}

/** La liste, telle que le journal la garde : « Logiciel : 27,00 € par mois ; … », vide → null. */
export function decrireFraisAjoutes(frais: readonly FraisPeriodique[]): string | null {
  if (frais.length === 0) return null;
  return frais.map((f) => `${f.libelle} : ${euros(f.centimes)} ${libelle(PERIODICITES_FRAIS, f.periodicite)}`).join(" ; ");
}

/**
 * Toutes les versions, pour un calcul. SANS CONTEXTE, et c'est voulu : le coût
 * d'un consultant s'affiche à qui a le droit de voir les salaires (règle 19),
 * c'est l'APPELANT qui en décide. Ces taux ne sont pas une donnée personnelle.
 */
export async function lireVersionsParametresFinanciers(): Promise<ParametresCout[]> {
  const versions = await db.parametresFinanciers.findMany({
    select: { ...CHAMPS_COUT, frais: SELECTION_FRAIS_AJOUTES },
    orderBy: { dateEffet: "asc" },
  });
  return versions.map(({ frais, ...version }) => ({ ...version, fraisAjoutes: versFraisAjoutes(frais) }));
}

/** La version en vigueur à une date (par défaut aujourd'hui), ou `null`. */
export async function parametresFinanciersAu(date: Date): Promise<ParametresCout | null> {
  return parametresEnVigueur(await lireVersionsParametresFinanciers(), cleJour(date));
}

type VersionAvecFrais = ParametresFinanciers & { fraisAjoutes: FraisPeriodique[] };

export type VueParametresFinanciers = {
  aujourdhui: string;
  enVigueur: VersionAvecFrais | null;
  versions: (VersionAvecFrais & { modifiePar: { prenom: string; nom: string } | null })[];
};

/** L'écran d'administration : réservé à qui règle les paramètres. */
export async function listerParametresFinanciers(
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<VueParametresFinanciers>> {
  if (!aLaPermission(contexte, "GERER_PARAMETRES_FINANCIERS")) {
    return echecDroit("Les paramètres financiers sont réservés aux Founders.");
  }
  const lues = await db.parametresFinanciers.findMany({
    orderBy: { dateEffet: "desc" },
    include: { modifiePar: { select: { prenom: true, nom: true } }, frais: SELECTION_FRAIS_AJOUTES },
  });
  const versions = lues.map(({ frais, ...version }) => ({ ...version, fraisAjoutes: versFraisAjoutes(frais) }));
  const aujourdhui = cleJour(maintenant);
  return reussite({ aujourdhui, enVigueur: parametresEnVigueur(versions, aujourdhui), versions });
}

/**
 * Enregistre une version : la crée, ou corrige celle qui porte la même date
 * d'effet si elle n'est pas passée. Refuse une date d'effet antérieure à
 * aujourd'hui : une version ne change jamais le passé.
 */
export async function enregistrerParametresFinanciers(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ParametresFinanciers>> {
  const analyse = schemaParametresFinanciers.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "GERER_PARAMETRES_FINANCIERS");
  if (refus) return refus;

  const donnees = analyse.data;
  const aujourdhui = cleJour(maintenant);
  if (donnees.dateEffet < aujourdhui) {
    return echec("Une version ne change jamais le passé : sa date d'effet est aujourd'hui ou plus tard.", {
      dateEffet: ["Choisissez aujourd'hui ou une date à venir."],
    });
  }

  const valeurs = {
    dateEffet: donnees.dateEffet,
    tauxChargesCentiemes: donnees.tauxCharges,
    tauxStructureCentiemes: donnees.tauxStructure,
    joursFacturablesParAn: donnees.joursFacturablesParAn,
    ticketsRestaurantCentimesParJour: donnees.ticketsRestaurant,
    transportCentimesParJour: donnees.transport,
    mutuelleCentimesParJour: donnees.mutuelle,
    transportCentimesParMois: donnees.transportMois,
    moisDeSalaireCentiemes: donnees.moisDeSalaire,
    objectifMargeSalarieCentiemes: donnees.objectifMargeSalarie,
    objectifMargeFreelanceCentiemes: donnees.objectifMargeFreelance,
    heuresParJourCentiemes: donnees.heuresParJour,
    modifieParId: contexte.utilisateurId,
  };

  // Lot F : la liste des frais ajoutés, telle que saisie (vide = aucun).
  const fraisSaisis: FraisPeriodique[] = donnees.frais.map((f) => ({ libelle: f.libelle, centimes: f.montant, periodicite: f.periodicite }));
  const apresFrais = decrireFraisAjoutes(fraisSaisis);

  const version = await db.$transaction(async (transaction) => {
    // La fiche complète est relue : le journal compare chaque champ (règle 9).
    const existante = await transaction.parametresFinanciers.findUnique({
      where: { dateEffet: donnees.dateEffet },
      include: { frais: SELECTION_FRAIS_AJOUTES },
    });
    if (existante) {
      const { frais: fraisAvant, ...avant } = existante;
      const avantFrais = decrireFraisAjoutes(versFraisAjoutes(fraisAvant));
      const modifiee = await transaction.parametresFinanciers.update({ where: { id: existante.id }, data: valeurs });
      // Rien ne se supprime (règle 8) : une liste changée RETIRE les lignes
      // d'avant (`retireLe`) et pose les nouvelles. Inchangée, on n'écrit rien.
      if (avantFrais !== apresFrais) {
        await transaction.fraisParametresFinanciers.updateMany({
          where: { parametresId: existante.id, retireLe: null },
          data: { retireLe: maintenant },
        });
        await creerFrais(transaction, existante.id, fraisSaisis);
      }
      await journaliserModification(
        transaction,
        "PARAMETRES_FINANCIERS",
        existante.id,
        { ...avant, fraisAjoutes: avantFrais },
        { ...modifiee, fraisAjoutes: apresFrais },
        contexte,
      );
      return modifiee;
    }
    const creee = await transaction.parametresFinanciers.create({ data: valeurs });
    await creerFrais(transaction, creee.id, fraisSaisis);
    await journaliserCreation(transaction, "PARAMETRES_FINANCIERS", creee.id, contexte);
    await journaliserModification(transaction, "PARAMETRES_FINANCIERS", creee.id, {}, { ...creee, fraisAjoutes: apresFrais }, contexte);
    return creee;
  });
  return reussite(version);
}

type Transaction = Parameters<Parameters<typeof db.$transaction>[0]>[0];

async function creerFrais(transaction: Transaction, parametresId: string, frais: readonly FraisPeriodique[]) {
  if (frais.length === 0) return;
  await transaction.fraisParametresFinanciers.createMany({
    data: frais.map((f, ordre) => ({ parametresId, libelle: f.libelle, montantCentimes: f.centimes, periodicite: f.periodicite, ordre })),
  });
}
