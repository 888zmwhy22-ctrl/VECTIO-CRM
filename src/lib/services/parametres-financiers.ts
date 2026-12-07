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
import { parametresEnVigueur, type ParametresCout } from "@/lib/cout-employeur";
import { HEURES_PAR_JOUR_PAR_DEFAUT_CENTIEMES } from "@/lib/finance";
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
 * Toutes les versions, pour un calcul. SANS CONTEXTE, et c'est voulu : le coût
 * d'un consultant s'affiche à qui a le droit de voir les salaires (règle 19),
 * c'est l'APPELANT qui en décide. Ces taux ne sont pas une donnée personnelle.
 */
export async function lireVersionsParametresFinanciers(): Promise<ParametresCout[]> {
  return db.parametresFinanciers.findMany({ select: CHAMPS_COUT, orderBy: { dateEffet: "asc" } });
}

/**
 * Lot « Finance au jour et HNO » : les heures par jour de chaque mois, en
 * centièmes — celles de la version en vigueur le premier jour du mois, sinon
 * la première version, sinon 7 heures (décision de Louis du 07/12/2026). Sans
 * contexte : ce n'est pas une donnée personnelle.
 */
export async function lireHeuresParJour(): Promise<(mois: string) => number> {
  const versions = await db.parametresFinanciers.findMany({
    select: { dateEffet: true, heuresParJourCentiemes: true },
    orderBy: { dateEffet: "asc" },
  });
  return (mois: string) => {
    const premierJour = `${mois}-01`;
    const enVigueur = [...versions].reverse().find((v) => v.dateEffet <= premierJour) ?? versions[0];
    return enVigueur?.heuresParJourCentiemes ?? HEURES_PAR_JOUR_PAR_DEFAUT_CENTIEMES;
  };
}

/** La version en vigueur à une date (par défaut aujourd'hui), ou `null`. */
export async function parametresFinanciersAu(date: Date): Promise<ParametresCout | null> {
  return parametresEnVigueur(await lireVersionsParametresFinanciers(), cleJour(date));
}

export type VueParametresFinanciers = {
  aujourdhui: string;
  enVigueur: ParametresFinanciers | null;
  versions: (ParametresFinanciers & { modifiePar: { prenom: string; nom: string } | null })[];
};

/** L'écran d'administration : réservé à qui règle les paramètres. */
export async function listerParametresFinanciers(
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<VueParametresFinanciers>> {
  if (!aLaPermission(contexte, "GERER_PARAMETRES_FINANCIERS")) {
    return echecDroit("Les paramètres financiers sont réservés aux Founders.");
  }
  const versions = await db.parametresFinanciers.findMany({
    orderBy: { dateEffet: "desc" },
    include: { modifiePar: { select: { prenom: true, nom: true } } },
  });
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

  const version = await db.$transaction(async (transaction) => {
    // La fiche complète est relue : le journal compare chaque champ (règle 9).
    const existante = await transaction.parametresFinanciers.findUnique({ where: { dateEffet: donnees.dateEffet } });
    if (existante) {
      const modifiee = await transaction.parametresFinanciers.update({ where: { id: existante.id }, data: valeurs });
      await journaliserModification(transaction, "PARAMETRES_FINANCIERS", existante.id, existante, modifiee, contexte);
      return modifiee;
    }
    const creee = await transaction.parametresFinanciers.create({ data: valeurs });
    await journaliserCreation(transaction, "PARAMETRES_FINANCIERS", creee.id, contexte);
    await journaliserModification(transaction, "PARAMETRES_FINANCIERS", creee.id, {}, creee, contexte);
    return creee;
  });
  return reussite(version);
}
