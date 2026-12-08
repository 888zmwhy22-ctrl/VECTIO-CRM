"use server";

/**
 * =============================================================================
 *  Actions serveur — Postes et variables (lot « Variable »)
 * =============================================================================
 *  Transport uniquement : les règles vivent dans `src/lib/services/postes.ts`
 *  et `src/lib/services/baremes.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as servicePostes from "@/lib/services/postes";
import * as serviceBaremes from "@/lib/services/baremes";
import * as servicePaie from "@/lib/services/paie-variable";
import { TYPES_COMPOSANTE_VARIABLE } from "@/lib/referentiels";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { ResultatAction } from "@/lib/validations";

/** Le nombre de lignes de paliers proposées par l'éditeur. */
const PALIERS_PROPOSES = 6;

function rafraichir() {
  revalidatePath("/administration/variables");
  revalidatePath("/tableau-de-bord");
}

export async function creerPoste(donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePostes.creerPoste(lireFormulaire(donnees), await contexteCourant()),
    "Le poste n'a pas pu être créé.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierPoste(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePostes.modifierPoste(id, lireFormulaire(donnees), await contexteCourant()),
    "Le poste n'a pas pu être modifié.",
  );
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id };
}

export async function changerArchivagePoste(id: string, archiver: boolean): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePostes.changerArchivagePoste(id, archiver, await contexteCourant()),
    "Le poste n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id };
}

export async function fixerPoste(utilisateurId: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePostes.fixerPosteUtilisateur(utilisateurId, lireFormulaire(donnees), await contexteCourant()),
    "Le poste n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id: utilisateurId, message: "Poste enregistré." };
}

export async function fixerLettre(utilisateurId: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceBaremes.fixerLettreObjectifs(utilisateurId, lireFormulaire(donnees), await contexteCourant()),
    "La date de la lettre n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id: utilisateurId, message: "Date enregistrée." };
}

/**
 * L'éditeur envoie des champs à plat — `PRIME_DEMARRAGE.montant`,
 * `BONUS_TRIMESTRIEL.p0.seuil` — que l'on remet dans la forme que le service
 * attend. Le service revalide tout (règle 3).
 */
export async function enregistrerBareme(posteId: string, donnees: FormData): Promise<ResultatAction> {
  const lire = (nom: string) => {
    const valeur = donnees.get(nom);
    return typeof valeur === "string" ? valeur : undefined;
  };
  const entree = {
    dateEffet: lire("dateEffet"),
    composantes: TYPES_COMPOSANTE_VARIABLE.map(({ valeur: type }) => ({
      type,
      active: lire(`${type}.active`) === "on",
      montant: lire(`${type}.montant`),
      taux: lire(`${type}.taux`),
      seuil: lire(`${type}.seuil`),
      joursAcquisition: lire(`${type}.joursAcquisition`),
      delaiMois: lire(`${type}.delaiMois`),
      seuilJours: lire(`${type}.seuilJours`),
      paliers: Array.from({ length: PALIERS_PROPOSES }, (_, n) => ({
        seuil: lire(`${type}.p${n}.seuil`) ?? "",
        montant: lire(`${type}.p${n}.montant`),
        taux: lire(`${type}.p${n}.taux`),
      })),
    })),
  };
  const resultat = await appelerService(
    async () => serviceBaremes.enregistrerBareme(posteId, entree, await contexteCourant()),
    "Le barème n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id, message: "Barème enregistré." };
}

/**
 * Valider un mois de variable pour la paie. Ne se défait pas : le service
 * refuse un mois déjà validé ou non terminé.
 */
export async function validerMois(mois: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePaie.validerVariablesDuMois({ mois }, await contexteCourant()),
    "Le mois n'a pas pu être validé.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/administration/variables/validation");
  revalidatePath("/tableau-de-bord");
  return { succes: true, id: resultat.donnees.id, message: `Mois validé : ${resultat.donnees.lignes} ligne(s).` };
}

/** Reprendre, ou non, une prime payée devenue non due (motif facultatif). */
export async function deciderPrimeNonDue(entree: {
  utilisateurId: string;
  cle: string;
  decision: string;
  motif: string;
}): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePaie.deciderPrimeNonDue(entree, await contexteCourant()),
    "La décision n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/administration/variables/validation");
  revalidatePath("/tableau-de-bord");
  return { succes: true, id: resultat.donnees.id, message: "Décision enregistrée." };
}

/** Corriger les jours retenus pour le variable d'une mission, un mois (vide = revenir au calcul). */
export async function corrigerJoursVariable(entree: { missionId: string; mois: string; jours: string }): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePaie.corrigerJoursVariable(entree, await contexteCourant()),
    "Les jours n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/administration/variables/validation");
  revalidatePath("/tableau-de-bord");
  return { succes: true, id: entree.missionId, message: "Jours enregistrés." };
}
