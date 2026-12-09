"use server";

/**
 * =============================================================================
 *  Actions serveur — Organigramme
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir l'écran.
 *  Aucun contrôle de droit ici — il est dans les services (règle 15), parce
 *  qu'une action serveur est une simple requête POST, atteignable sans passer
 *  par l'écran.
 *
 *  POURQUOI `revalidatePath("/", "layout")` APRÈS CHAQUE ÉCRITURE : déplacer
 *  quelqu'un dans la pyramide change le périmètre de toute une branche, donc
 *  le contenu de presque tous les écrans. Ne rafraîchir que cette page
 *  laisserait les listes de besoins afficher un périmètre périmé.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { creerAgence, modifierAgence, rattacherUtilisateur } from "@/lib/services/agences";
import { reattribuerPortefeuille } from "@/lib/services/perimetre";
import { deleguerSignature } from "@/lib/services/signataires";
import { definirReferents, enregistrerCoordonneesSociete, enregistrerSociete } from "@/lib/services/societes";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

/** Toute écriture d'organigramme change ce que chacun voit : on rafraîchit tout. */
function rafraichirPartout(): void {
  revalidatePath("/administration/organigramme");
  revalidatePath("/", "layout");
}

export async function enregistrerAgence(
  id: string | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const entree = {
    ...lireFormulaire(donnees),
    // Une case à cocher absente du FormData signifie « décochée ».
    actif: donnees.get("actif") === "on",
  };

  const resultat = await appelerService(
    async () =>
      id
        ? modifierAgence(id, entree, await contexteCourant())
        : creerAgence(entree, await contexteCourant()),
    "Cette agence n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirPartout();
  return { succes: true, id: resultat.donnees.id };
}

export async function enregistrerRattachement(
  id: string,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => rattacherUtilisateur(id, lireFormulaire(donnees), await contexteCourant()),
    "Ce rattachement n'a pas pu être enregistré.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirPartout();
  return { succes: true, id: resultat.donnees.id };
}

/** 09/12/2026 : à qui un manager délègue la signature de la PTF, de l'ordre de mission et des entretiens. */
export async function enregistrerDelegationSignature(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => deleguerSignature(id, { delegataireId: String(donnees.get("delegataireId") ?? "") }, await contexteCourant()),
    "Cette délégation n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/organigramme");
  return { succes: true, id };
}

export async function reattribuer(donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => reattribuerPortefeuille(lireFormulaire(donnees), await contexteCourant()),
    "Les fiches n'ont pas pu être réattribuées.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirPartout();
  // Le récapitulatif chiffré est utile à l'écran : « 12 comptes, 3 besoins
  // transférés » est la seule preuve visible qu'il s'est passé quelque chose.
  const total = Object.values(resultat.donnees).reduce((somme, nombre) => somme + nombre, 0);
  return { succes: true, id: String(total) };
}

// -----------------------------------------------------------------------------
//  Les sociétés du groupe (lot 9d, règle 32)
// -----------------------------------------------------------------------------

/** Ajoute une société, ou renomme celle qui porte ce code. */
export async function enregistrerUneSociete(donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerSociete(lireFormulaire(donnees), await contexteCourant()),
    "La société n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/", "layout");
  return { succes: true, id: resultat.donnees.code };
}

/** Les Founders référents d'une société : une case par personne retenue. */
export async function enregistrerReferents(code: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      definirReferents(
        code,
        { utilisateurIds: donnees.getAll("utilisateurIds").map(String) },
        await contexteCourant(),
      ),
    "Les référents n'ont pas pu être enregistrés.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/administration/organigramme");
  return { succes: true, id: code };
}

/** Lot 11b : les coordonnées légales d'une société, imprimées dans les contrats. */
export async function enregistrerCoordonnees(code: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerCoordonneesSociete(code, lireFormulaire(donnees), await contexteCourant()),
    "Les coordonnées n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  revalidatePath("/administration/organigramme");
  return { succes: true, id: code };
}
