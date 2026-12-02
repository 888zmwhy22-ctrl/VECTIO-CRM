/**
 * =============================================================================
 *  Service — Compléter un compte depuis l'Annuaire des entreprises
 * =============================================================================
 *  Corrections terrain V1, point 10, validé par Louis le 27/11/2026.
 *
 *    1. `consulterAnnuaire` lit l'Annuaire avec le SIRET (sinon le SIREN) du
 *       compte — RIEN D'AUTRE NE PART — et rend une PROPOSITION : raison
 *       sociale, adresse de l'établissement, et deux alertes si la société ou
 *       l'établissement est indiqué fermé. Elle n'écrit rien.
 *    2. `appliquerAnnuaire` écrit ce qu'une personne a coché, et SEULEMENT dans
 *       les champs encore vides (règle 5 : jamais d'écrasement d'une saisie),
 *       journalisé, avec une ligne qui dit d'où vient la correction.
 *
 *  Interrupteur `ANNUAIRE_ENTREPRISES` (règle 40) : éteint, les deux refusent.
 *  Le droit est celui de MODIFIER le compte (règle 15).
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { chercherDansLAnnuaire, lireSurLeReseau, type FicheAnnuaire, type LecteurAnnuaire } from "@/lib/annuaire/recherche-entreprises";
import { echec, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserDecision, journaliserModification } from "@/lib/services/journal";
import type { Compte } from "@/generated/prisma/client";

/** Les champs que l'Annuaire peut remplir — vides seulement. */
const CHAMPS_ANNUAIRE = ["adresse", "codePostal", "ville", "siren", "codeNaf"] as const;
type ChampAnnuaire = (typeof CHAMPS_ANNUAIRE)[number];

export type PropositionAnnuaire = {
  fiche: FicheAnnuaire;
  /** Pour chaque champ : la valeur proposée, et s'il est vide sur la fiche (seuls ceux-là s'écriront). */
  champs: { champ: ChampAnnuaire; propose: string | null; actuel: string | null; remplissable: boolean }[];
};

async function lireCompteModifiable(compteId: string, contexte: Contexte): Promise<ResultatService<Compte>> {
  const compte = await db.compte.findUnique({ where: { id: compteId } });
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");
  if (compte.archiveLe) return echecFicheArchivee("Ce compte est archivé");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", compte);
  return refus ?? reussite(compte);
}

export async function consulterAnnuaire(
  compteId: string,
  contexte: Contexte,
  lire: LecteurAnnuaire = lireSurLeReseau,
): Promise<ResultatService<PropositionAnnuaire>> {
  const eteinte = refusFonctionEteinte("ANNUAIRE_ENTREPRISES");
  if (eteinte) return eteinte;

  const lu = await lireCompteModifiable(compteId, contexte);
  if (!lu.succes) return lu;
  const compte = lu.donnees;

  const identifiant = compte.siret ?? compte.siren?.replace(/\s/g, "") ?? null;
  if (!identifiant) return echec("Renseignez d'abord le SIRET (ou le SIREN) : c'est lui, et lui seul, qu'on envoie à l'Annuaire.");

  let fiche: FicheAnnuaire | null;
  try {
    fiche = await chercherDansLAnnuaire(identifiant, lire);
  } catch (erreur) {
    return echec(
      `L'Annuaire des entreprises n'a pas pu être consulté (${erreur instanceof Error ? erreur.message : "erreur inconnue"}). Réessayez plus tard.`,
    );
  }
  if (!fiche) return echec(`L'Annuaire des entreprises ne connaît pas ${identifiant}.`);

  const propose: Record<ChampAnnuaire, string | null> = {
    adresse: fiche.etablissement.adresse,
    codePostal: fiche.etablissement.codePostal,
    ville: fiche.etablissement.ville,
    siren: fiche.siren,
    codeNaf: fiche.codeNaf,
  };
  return reussite({
    fiche,
    champs: CHAMPS_ANNUAIRE.map((champ) => ({
      champ,
      propose: propose[champ],
      actuel: compte[champ],
      remplissable: !compte[champ] && Boolean(propose[champ]),
    })),
  });
}

const schemaApplication = z.object({
  adresse: z.string().trim().max(300).optional(),
  codePostal: z.string().trim().max(20).optional(),
  ville: z.string().trim().max(120).optional(),
  siren: z
    .string()
    .trim()
    .regex(/^\d{9}$/, "Le SIREN doit comporter 9 chiffres.")
    .optional(),
  codeNaf: z
    .string()
    .trim()
    .regex(/^\d{2}\.?\d{2}[A-Z]$/, "Le code NAF s'écrit « 62.02A ».")
    .optional(),
});

/** Écrit les valeurs cochées, dans les seuls champs encore vides. */
export async function appliquerAnnuaire(
  compteId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const eteinte = refusFonctionEteinte("ANNUAIRE_ENTREPRISES");
  if (eteinte) return eteinte;

  const analyse = schemaApplication.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const lu = await lireCompteModifiable(compteId, contexte);
  if (!lu.succes) return lu;
  const actuel = lu.donnees;

  // RÈGLE 5 : on ne remplit que ce qui est vide, jamais par-dessus une saisie.
  const donnees: Partial<Record<ChampAnnuaire, string>> = {};
  for (const champ of CHAMPS_ANNUAIRE) {
    const valeur = analyse.data[champ];
    if (valeur && !actuel[champ]) donnees[champ] = valeur;
  }
  // Un SIREN qui contredirait le SIRET de la fiche ne s'écrit pas.
  if (donnees.siren && actuel.siret && !actuel.siret.startsWith(donnees.siren)) {
    return echec("Ce SIREN ne correspond pas au SIRET de la fiche.");
  }
  if (Object.keys(donnees).length === 0) return echec("Rien à compléter : les champs cochés sont déjà renseignés.");

  const compte = await db.$transaction(async (transaction) => {
    const modifie = await transaction.compte.update({ where: { id: compteId }, data: donnees });
    await journaliserModification(transaction, "COMPTE", compteId, actuel, modifie, contexte);
    await journaliserDecision(
      transaction,
      "COMPTE",
      compteId,
      "annuaire",
      `Complété depuis l'Annuaire des entreprises : ${Object.keys(donnees).join(", ")}`,
      contexte,
    );
    return modifie;
  });
  return reussite(compte);
}
