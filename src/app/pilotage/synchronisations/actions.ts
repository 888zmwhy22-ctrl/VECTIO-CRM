"use server";

/**
 * =============================================================================
 *  Actions serveur — Synchronisations financières
 * =============================================================================
 *  Transport uniquement : le droit, la trace créée en échec puis confirmée, la
 *  comparaison avant écriture et l'application des rapprochements déjà
 *  confirmés vivent tous dans `src/lib/services/finance-synchro.ts`.
 *
 *  POURQUOI CET ÉCRAN A ÉTÉ AJOUTÉ APRÈS COUP. `synchroniserFinance` accepte
 *  depuis le lot 7 un troisième argument — un export en OCTETS — que personne
 *  ne lui passait : les lecteurs de `src/lib/finance/fichier-*.ts` n'étaient
 *  atteignables que depuis les tests, et le jeu de démonstration écrivait les
 *  miroirs en direct. Le mode « fichier » n'est pourtant pas un pis-aller,
 *  c'est le SEUL chemin pour la paie — Payfit n'accepte plus de nouvelles
 *  demandes d'intégration par API.
 *
 *  LE FICHIER ARRIVE EN OCTETS, JAMAIS EN CHEMIN (règle 26) : c'est le service
 *  qui reconstruit le nom depuis l'identifiant de la synchronisation, de sorte
 *  qu'un « ../ » glissé dans un nom de fichier reste sans effet.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { synchroniserFinance, type BilanSynchro } from "@/lib/services/finance-synchro";
import { SOURCES_FINANCIERES, type SourceFinanciere } from "@/lib/referentiels";
import { appelerService, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";

export type ResultatDepot =
  | ({ succes: true } & BilanSynchro)
  | { succes: false; message: string; erreurs?: Record<string, string[]> };

/**
 * L'outil est DÉCLARÉ par qui dépose, jamais deviné d'après les colonnes : un
 * export Pennylane rangé sous Qonto fabriquerait une seconde série de lignes
 * au lieu de mettre à jour la première (règle 26).
 *
 * Le contrôle est ici, et non dans le service, parce que `ExportFinancier` est
 * un type TypeScript : un type ne survit pas à l'exécution, et la chaîne
 * qu'un formulaire bricolé enverrait finirait telle quelle dans
 * `sourceExterne`. Le schéma Zod du service, lui, ne voit pas le fichier.
 */
function outilDeclare(brut: unknown): SourceFinanciere | null {
  return SOURCES_FINANCIERES.find((source) => source.valeur === brut)?.valeur ?? null;
}

export async function deposerExport(
  _etatPrecedent: ResultatDepot | null,
  donnees: FormData,
): Promise<ResultatDepot> {
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) {
    return { succes: false, message: "Aucun fichier sélectionné." };
  }

  const outil = outilDeclare(donnees.get("outil"));
  if (!outil) {
    return { succes: false, message: "Indiquez de quel outil provient cet export." };
  }

  // `objet`, `mois`, `du` et `au` partent tels quels : c'est le schéma Zod du
  // service qui les valide, et lui seul (règle 3). Un champ absent — le mois
  // quand on dépose des factures — y est accepté comme un champ vide.
  const demande = lireFormulaire(donnees);
  delete demande.fichier;
  delete demande.outil;

  const resultat = await appelerService(
    async () =>
      synchroniserFinance(demande, await contexteCourant("IMPORT"), {
        outil,
        nom: fichier.name,
        tailleOctets: fichier.size,
        contenu: await fichier.arrayBuffer(),
      }),
    "L'export n'a pas pu être lu.",
  );

  if (!resultat.succes) {
    return { succes: false, message: resultat.message, erreurs: resultat.erreurs };
  }

  // Une synchronisation réécrit les miroirs dont TOUS les écrans financiers
  // dépendent. Ne rafraîchir que celui-ci laisserait les tableaux de bord
  // afficher les chiffres d'avant le dépôt, et le bandeau « périmé » avec.
  revalidatePath("/pilotage/synchronisations");
  revalidatePath("/pilotage/finance");
  revalidatePath("/pilotage/rapprochement");
  revalidatePath("/pilotage/explorateur");
  revalidatePath("/pilotage");

  return { succes: true, ...resultat.donnees };
}
