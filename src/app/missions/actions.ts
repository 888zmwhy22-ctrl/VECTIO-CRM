"use server";

/**
 * =============================================================================
 *  Actions serveur — Missions
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir l'écran.
 *  Aucune règle ici — le D+ exige l'ordre de mission et le RH+, l'annulation
 *  exige un motif, et tout cela est vérifié dans `missions.ts` (règle 15).
 *
 *  POURQUOI LE D+ RAFRAÎCHIT PRESQUE TOUT : il change quatre fiches d'un coup
 *  — la mission, le besoin, le candidat et le compte. Ne rafraîchir que la
 *  fiche de la mission laisserait le pipeline des besoins et la fiche du
 *  compte afficher un état périmé.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import {
  ajouterRenouvellement,
  annulerMission,
  archiverMission,
  demarrerMission,
  modifierMission,
  restaurerMission,
  terminerMission,
} from "@/lib/services/missions";
import { deposerDocument as deposerDocumentService } from "@/lib/services/documents";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

/** Écrans touchés par une écriture sur une mission. */
function rafraichirMission(id: string): void {
  revalidatePath(`/missions/${id}`);
  revalidatePath("/missions");
}

/** Le D+ touche aussi le besoin, le candidat et le compte. */
function rafraichirApresDPlus(id: string): void {
  rafraichirMission(id);
  revalidatePath("/besoins", "layout");
  revalidatePath("/candidats", "layout");
  revalidatePath("/comptes", "layout");
  revalidatePath("/");
}

export async function enregistrerMission(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => modifierMission(id, lireFormulaire(donnees), await contexteCourant()),
    "Cette mission n'a pas pu être modifiée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirMission(id);
  return { succes: true, id: resultat.donnees.id };
}

/** Le D+ : le consultant démarre pour de bon. */
export async function demarrer(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => demarrerMission(id, lireFormulaire(donnees), await contexteCourant()),
    "Le démarrage n'a pas pu être enregistré.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirApresDPlus(id);
  return { succes: true, id: resultat.donnees.id };
}

export async function annuler(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => annulerMission(id, lireFormulaire(donnees), await contexteCourant()),
    "L'annulation n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  // L'annulation rouvre le besoin : le pipeline doit le remontrer.
  rafraichirMission(id);
  revalidatePath("/besoins", "layout");
  return { succes: true, id: resultat.donnees.id };
}

export async function terminer(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => terminerMission(id, lireFormulaire(donnees), await contexteCourant()),
    "La fin de mission n'a pas pu être enregistrée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirMission(id);
  return { succes: true, id: resultat.donnees.id };
}

export async function renouveler(id: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => ajouterRenouvellement(id, lireFormulaire(donnees), await contexteCourant()),
    "Le renouvellement n'a pas pu être enregistré.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirMission(id);
  return { succes: true, id: resultat.donnees.id };
}

export async function archiver(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => archiverMission(id, await contexteCourant()),
    "Cette mission n'a pas pu être archivée.",
  );

  if (!resultat.succes) return resultat;

  rafraichirMission(id);
  return { succes: true, id: resultat.donnees.id };
}

export async function restaurer(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => restaurerMission(id, await contexteCourant()),
    "Cette mission n'a pas pu être restaurée.",
  );

  if (!resultat.succes) return resultat;

  rafraichirMission(id);
  return { succes: true, id: resultat.donnees.id };
}

/**
 * Joindre une pièce À LA MISSION, et non seulement au dossier du consultant.
 *
 * POURQUOI CETTE ACTION EXISTE. `manquesPourLeDPlus` cherche un ORDRE_MISSION
 * portant le `missionId` ; le service `deposerDocument` sait poser ce lien, et
 * aucun écran ne le lui demandait. Le formulaire de la fiche candidat n'envoie
 * qu'un `candidatId` — si bien que la fiche mission renvoyait l'utilisateur
 * « déposer l'ordre de mission depuis la fiche du consultant », où le dépôt ne
 * pouvait PAS satisfaire le contrôle. Le D+ était donc inatteignable, et avec
 * lui tout le cycle de vie : « en cours », les alertes de fin, la clôture.
 *
 * Le dépôt se fait désormais là où l'on est bloqué. Le consultant n'est pas un
 * champ du formulaire : il est celui de la mission, et le service refuse de
 * toute façon une mission qui concerne quelqu'un d'autre.
 */
export async function deposerPieceDeMission(
  missionId: string,
  candidatId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) {
    return { succes: false, message: "Aucun fichier sélectionné." };
  }

  const resultat = await appelerService(
    async () =>
      deposerDocumentService(
        { candidatId, missionId, type: donnees.get("type") },
        { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
        await contexteCourant(),
      ),
    "Cette pièce n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;

  // La fiche du consultant aussi : le document vit dans SON dossier, et c'est
  // de là que le RGPD l'effacera le jour venu.
  rafraichirMission(missionId);
  revalidatePath(`/candidats/${candidatId}`);
  return { succes: true, id: resultat.donnees.id };
}
