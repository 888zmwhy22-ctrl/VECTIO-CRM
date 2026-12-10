"use server";

/**
 * =============================================================================
 *  Actions serveur — Missions
 * =============================================================================
 *  Comme partout : lire le formulaire, appeler le service, rafraîchir l'écran.
 *  Aucune règle ici — le D+ exige l'ordre de mission et le RH+ (vérifiés par
 *  `demarrage.ts`), l'annulation exige un motif (`missions.ts`, règle 15).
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
  archiverRenouvellement,
  changerTauxOccupation as changerTauxOccupationService,
  confirmerAccueilClient as confirmerAccueilClientService,
  enregistrerHnoDuMois as enregistrerHnoDuMoisService,
  modifierChampMission,
  modifierMission,
  modifierRenouvellement,
  restaurerMission,
  restaurerRenouvellement,
  terminerMission,
} from "@/lib/services/missions";
import { deposerDocument as deposerDocumentService } from "@/lib/services/documents";
import {
  demanderAccordDemarrage,
  deciderAccordDemarrage,
  demarrer as demarrerService,
  lireDemarrage,
  type EtatDemarrage,
  type FichiersDemarrage,
} from "@/lib/services/demarrage";
import type { ResultatService } from "@/lib/services/contexte";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

/** Écrans touchés par une écriture sur une mission. */
function rafraichirMission(id: string): void {
  revalidatePath(`/missions/${id}`);
  revalidatePath("/missions");
}

/**
 * Un avenant ne touche pas que la mission : signé, il repousse l'échéance, et
 * le service redate les trois alertes de fin. « À faire » afficherait sinon
 * des relances sur une date que la fiche n'annonce plus.
 */
function rafraichirApresAvenant(missionId: string): void {
  rafraichirMission(missionId);
  revalidatePath("/taches");
  revalidatePath("/");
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
  const entree = lireFormulaire(donnees);
  // Les cases « FRAIS » étaient à l'écran : une case absente est décochée.
  // Sans ce repère, le service garderait la valeur (un champ absent d'une
  // demande ne change pas), et décocher une case n'aurait aucun effet.
  if (entree.fraisAffiches === "oui") {
    for (const cle of ["fraisTransportsEnCommun", "fraisForfaitSite", "fraisTicketRestaurant"]) entree[cle] ??= "false";
  }
  delete entree.fraisAffiches;
  const resultat = await appelerService(
    async () => modifierMission(id, entree, await contexteCourant()),
    "Cette mission n'a pas pu être modifiée.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirMission(id);
  return { succes: true, id: resultat.donnees.id };
}

// -----------------------------------------------------------------------------
//  Le démarrage R+ → (Propal) → RH+ → D+ (lot 11b)
// -----------------------------------------------------------------------------

/** L'état du démarrage, lu à l'ouverture du panneau. Rien n'est écrit. */
export async function lireEtatDemarrage(missionId: string): Promise<ResultatService<EtatDemarrage>> {
  return appelerService(
    async () => lireDemarrage(missionId, await contexteCourant()),
    "L'état du démarrage n'a pas pu être lu.",
  );
}

/** Un champ fichier vide n'est pas une pièce : le navigateur l'envoie quand même. */
async function lirePiece(donnees: FormData, nom: string) {
  const fichier = donnees.get(nom);
  if (!(fichier instanceof File) || fichier.size === 0) return null;
  return { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() };
}

/** Le démarrage complet, depuis le panneau : pièces, Propal, RH+ et D+. */
export async function demarrerAvecPieces(missionId: string, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(async () => {
    const fichiers: FichiersDemarrage = {
      contrat: await lirePiece(donnees, "contrat"),
      ordreDeMission: await lirePiece(donnees, "ordreDeMission"),
      titreSejour: await lirePiece(donnees, "titreSejour"),
      ptc: await lirePiece(donnees, "ptc"),
    };
    return demarrerService(missionId, lireFormulaire(donnees), fichiers, await contexteCourant());
  }, "Le démarrage n'a pas pu être enregistré.");

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirApresDPlus(missionId);
  revalidatePath(`/candidats/${resultat.donnees.candidatId}`);
  // Aucune célébration au D+ (décision de Louis du 08/12/2026) : l'ouverture
  // de compte se célèbre au premier R+ du client.
  return { succes: true, id: resultat.donnees.id };
}

export async function demanderAccord(missionId: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => demanderAccordDemarrage(missionId, await contexteCourant()),
    "La demande d'accord n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  rafraichirMission(missionId);
  revalidatePath("/");
  return { succes: true, id: resultat.donnees.id };
}

export async function deciderAccord(accordId: string, decision: "ACCORDE" | "REFUSE", motif: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => deciderAccordDemarrage(accordId, { decision, motif }, await contexteCourant()),
    "La décision n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/");
  revalidatePath("/candidats", "layout");
  revalidatePath(`/missions/${resultat.donnees.missionId}`);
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

  rafraichirApresAvenant(id);
  return { succes: true, id: resultat.donnees.id };
}

/**
 * Corriger un avenant — et d'abord le SIGNER.
 *
 * POURQUOI CETTE ACTION EXISTE. `modifierRenouvellement` existait depuis le
 * lot 5 sans aucun appelant : un avenant saisi « non signé » le restait pour
 * toujours. Or seul un avenant signé repousse l'échéance (`finQuiFaitFoi`).
 * La signature arrivant presque toujours APRÈS la saisie, l'écran promettait
 * un renouvellement que la mission n'enregistrait jamais.
 *
 * L'identifiant de la mission n'est pas déduit de l'avenant : il sert à
 * rafraîchir l'écran, et le service, lui, relit la mission par l'avenant.
 */
export async function modifierAvenant(
  missionId: string,
  avenantId: string,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => modifierRenouvellement(avenantId, lireFormulaire(donnees), await contexteCourant()),
    "Cet avenant n'a pas pu être modifié.",
  );

  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichirApresAvenant(missionId);
  return { succes: true, id: resultat.donnees.id };
}

/** Un avenant saisi par erreur s'archive ; il ne se supprime pas (règle 8). */
export async function archiverAvenant(
  missionId: string,
  avenantId: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => archiverRenouvellement(avenantId, await contexteCourant()),
    "Cet avenant n'a pas pu être archivé.",
  );

  if (!resultat.succes) return resultat;

  rafraichirApresAvenant(missionId);
  return { succes: true, id: resultat.donnees.id };
}

export async function restaurerAvenant(
  missionId: string,
  avenantId: string,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => restaurerRenouvellement(avenantId, await contexteCourant()),
    "Cet avenant n'a pas pu être restauré.",
  );

  if (!resultat.succes) return resultat;

  rafraichirApresAvenant(missionId);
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
 * POURQUOI CETTE ACTION EXISTE. Le D+ (`demarrage.ts`) cherche un ORDRE_MISSION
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

/** Le taux d'occupation d'une mission à temps partiel (vide = plein temps). */
export async function changerTauxOccupation(id: string, taux: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => changerTauxOccupationService(id, { tauxOccupation: taux }, await contexteCourant()),
    "Le taux d'occupation n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  rafraichirMission(id);
  revalidatePath("/pilotage/objectifs");
  return { succes: true, id };
}

/** Lot A : les HNO d'un mois — facturé en plus, payé en plus, commentaire. */
export async function enregistrerHnoDuMois(id: string, entree: unknown): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => enregistrerHnoDuMoisService(id, entree, await contexteCourant()),
    "Les HNO n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return resultat;

  rafraichirMission(id);
  revalidatePath("/finance");
  revalidatePath("/direction");
  return { succes: true, id };
}

/**
 * LOT 10b — L'accueil du consultant chez le client, coché depuis la
 * checklist du D+ de « Ma journée ». Le service vérifie et journalise.
 */
export async function confirmerAccueilClient(id: string, confirme: boolean): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => confirmerAccueilClientService(id, { confirme }, await contexteCourant()),
    "L'accueil client n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  rafraichirMission(id);
  revalidatePath("/");
  revalidatePath("/tableau-de-bord");
  return { succes: true, id };
}

/**
 * Un champ de la mission corrigé sur place (audit « moins de clics », ligne
 * 12) : le service repasse par `modifierMission`, droits et journal compris.
 */
export async function modifierChampMissionSurPlace(id: string, champ: string, valeur: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => modifierChampMission(id, { champ, valeur }, await contexteCourant()),
    "La modification n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/missions");
  revalidatePath(`/missions/${id}`);
  return { succes: true, id };
}
