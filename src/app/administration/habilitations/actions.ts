"use server";

/**
 * =============================================================================
 *  Actions serveur — Habilitations
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir les
 *  écrans. Aucun contrôle de droit ici — il est dans le service (règle 15),
 *  parce qu'une action serveur est une simple requête POST, atteignable sans
 *  passer par l'écran.
 *
 *  POURQUOI `revalidatePath("/", "layout")` APRÈS CHAQUE ÉCRITURE : cocher une
 *  case ici change ce que voient tous les porteurs de l'habilitation, jusqu'à
 *  la navigation — un onglet qui n'apparaissait pas doit apparaître. Ne
 *  rafraîchir que cette page laisserait le reste du CRM sur d'anciens droits.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import {
  changerArchivageHabilitation,
  creerHabilitation,
  dupliquerHabilitation,
  modifierHabilitation,
} from "@/lib/services/habilitations";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

function rafraichirPartout(): void {
  revalidatePath("/administration/habilitations");
  revalidatePath("/administration/utilisateurs");
  revalidatePath("/", "layout");
}

export async function enregistrerHabilitation(
  id: string | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const entree = {
    ...lireFormulaire(donnees),
    // `lireFormulaire` ne garde qu'une valeur par nom : les cases cochées en
    // portent toutes le même, et sans ce `getAll` une habilitation
    // n'enregistrerait qu'une seule permission — la dernière.
    permissions: donnees.getAll("permissions"),
  };

  const resultat = await appelerService(
    async () =>
      id
        ? modifierHabilitation(id, entree, await contexteCourant())
        : creerHabilitation(entree, await contexteCourant()),
    "Cette habilitation n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirPartout();
  return { succes: true, id: resultat.donnees.id };
}

export async function dupliquer(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => dupliquerHabilitation(id, await contexteCourant()),
    "Cette habilitation n'a pas pu être dupliquée.",
  );

  if (!resultat.succes) return resultat;

  rafraichirPartout();
  return { succes: true, id: resultat.donnees.id };
}

export async function changerArchivage(
  id: string,
  operation: "archiver" | "restaurer",
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => changerArchivageHabilitation(id, operation, await contexteCourant()),
    "Cette habilitation n'a pas pu être archivée.",
  );

  if (!resultat.succes) return resultat;

  rafraichirPartout();
  return { succes: true, id: resultat.donnees.id };
}
