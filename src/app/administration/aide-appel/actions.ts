"use server";

/**
 * Aide à l'appel — les phrases d'accroche. Transport seulement : qui décide
 * (GERER_MODELES_ACCROCHE) et le journal vivent dans
 * `src/lib/services/aide-appel.ts`.
 */

import { revalidatePath } from "next/cache";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { modifierModelesAccroche as serviceModifier } from "@/lib/services/aide-appel";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

export async function modifierModelesAccroche(_etatPrecedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceModifier(lireFormulaire(donnees), await contexteCourant()),
    "Les phrases n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/aide-appel");
  return { succes: true, message: "Phrases enregistrées : le prochain contact appelé les verra." };
}

/**
 * Lot « Flunter » : la correspondance des issues d'appel. Le formulaire
 * envoie, par ligne, `valeur`, `cle` et `issue` (champs répétés, dans l'ordre).
 */
export async function enregistrerIssuesFlunter(_etatPrecedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const { enregistrerReglageIssuesFlunter } = await import("@/lib/services/flunter-issues");
  const valeurs = donnees.getAll("valeur");
  const cles = donnees.getAll("cle");
  const issues = donnees.getAll("issue");
  const lignes = valeurs.map((valeur, index) => ({ valeur, cle: cles[index], issue: issues[index] }));
  const resultat = await appelerService(
    async () => enregistrerReglageIssuesFlunter({ lignes }, await contexteCourant()),
    "La correspondance n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/administration/aide-appel");
  return {
    succes: true,
    message: resultat.donnees.modifiees > 0 ? `${resultat.donnees.modifiees} correspondance(s) enregistrée(s).` : "Rien n'a changé.",
  };
}

/**
 * 10/12/2026 : la correspondance des statuts de lead Flunter. Le formulaire
 * envoie, par ligne, `cle`, `libelle` et `statut` (champs répétés, dans l'ordre).
 */
export async function enregistrerStatutsFlunter(_etatPrecedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const { enregistrerReglageStatutsFlunter } = await import("@/lib/services/flunter-statuts");
  const cles = donnees.getAll("cle");
  const libelles = donnees.getAll("libelle");
  const statuts = donnees.getAll("statut");
  const lignes = cles.map((cle, index) => ({ cle, libelle: libelles[index], statut: statuts[index] }));
  const resultat = await appelerService(
    async () => enregistrerReglageStatutsFlunter({ lignes }, await contexteCourant()),
    "La correspondance n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/administration/aide-appel");
  return {
    succes: true,
    message: resultat.donnees.modifiees > 0 ? `${resultat.donnees.modifiees} correspondance(s) enregistrée(s).` : "Rien n'a changé.",
  };
}

/**
 * Lot « Listes par BM » 3 : la correspondance d'UN utilisateur Flunter avec un
 * utilisateur du CRM (l'auteur réel des appels relus pour l'équipe).
 */
export async function enregistrerCorrespondanceFlunter(_etatPrecedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const service = await import("@/lib/services/flunter-equipe");
  const texte = (cle: string) => {
    const valeur = donnees.get(cle);
    return typeof valeur === "string" && valeur.trim() ? valeur.trim() : null;
  };
  const resultat = await appelerService(
    async () =>
      service.enregistrerCorrespondanceFlunter(
        { flunterUuid: texte("flunterUuid") ?? "", utilisateurId: texte("utilisateurId"), email: texte("email"), nom: texte("nom") },
        await contexteCourant(),
      ),
    "La correspondance n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/administration/aide-appel");
  return { succes: true, message: "Enregistré." };
}

/**
 * 19/12/2026 (retours de Sophie) : les référents d'une région — une
 * information sur le prospect. Qui décide et le journal : le service.
 */
export async function fixerReferentsRegion(region: string, utilisateurIds: string[]): Promise<ResultatAction> {
  const { fixerReferentsRegion: serviceFixer } = await import("@/lib/services/referents-regions");
  const resultat = await appelerService(
    async () => serviceFixer({ region, utilisateurIds }, await contexteCourant()),
    "Les référents n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return { succes: false, message: resultat.message };
  revalidatePath("/administration/aide-appel");
  revalidatePath("/prospection/appel");
  return { succes: true, message: resultat.donnees.modifie ? "Référents enregistrés." : "Rien n'a changé." };
}
