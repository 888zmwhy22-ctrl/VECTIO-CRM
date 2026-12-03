"use server";

/**
 * Actions serveur — lot 11b : contrats générés, version signée, vigilance
 * d'un sous-traitant, contrat client, données d'un contrat. Tout se décide
 * dans `services/contrats.ts` ; une action lit le formulaire, appelle le
 * service et rafraîchit les écrans (règle 7).
 */

import { revalidatePath } from "next/cache";
import {
  deposerContratClient,
  deposerPieceVigilance,
  deposerVersionSignee,
  genererContrat,
  renseignerDonneesContrat,
} from "@/lib/services/contrats";
import { appelerService, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";
import type { ResultatService } from "@/lib/services/contexte";
import type { Document } from "@/generated/prisma/client";

/** Les fiches qu'un document touche : on les rafraîchit toutes. */
function rafraichirDocument(document: Pick<Document, "candidatId" | "missionId" | "compteId" | "utilisateurId">): void {
  if (document.candidatId) revalidatePath(`/candidats/${document.candidatId}`);
  if (document.missionId) revalidatePath(`/missions/${document.missionId}`);
  if (document.compteId) revalidatePath(`/comptes/${document.compteId}`);
  if (document.utilisateurId) revalidatePath(`/rh/collaborateurs/${document.utilisateurId}`);
  revalidatePath("/bibliotheque");
  revalidatePath("/");
}

function fichierDe(donnees: FormData): File | null {
  const fichier = donnees.get("fichier");
  return fichier instanceof File && fichier.size > 0 ? fichier : null;
}

export async function genererContratAction(demande: {
  source: string;
  id: string;
  etape: string;
  modeleId?: string | null;
}): Promise<ResultatService<{ id: string; nomFichier: string; aCompleter: string[] }>> {
  const resultat = await appelerService(async () => genererContrat(demande, await contexteCourant()), "Le document n'a pas pu être généré.");
  if (!resultat.succes) return resultat;
  rafraichirDocument(resultat.donnees.document);
  return {
    succes: true,
    donnees: { id: resultat.donnees.document.id, nomFichier: resultat.donnees.document.nomFichier, aCompleter: resultat.donnees.aCompleter },
  };
}

export async function deposerVersionSigneeAction(brouillonId: string, _precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const fichier = fichierDe(donnees);
  if (!fichier) return { succes: false, message: "Aucun fichier sélectionné." };
  const resultat = await appelerService(
    async () => deposerVersionSignee(brouillonId, { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() }, await contexteCourant()),
    "La version signée n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  rafraichirDocument(resultat.donnees);
  return { succes: true, id: resultat.donnees.id };
}

export async function deposerPieceVigilanceAction(missionId: string, _precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const fichier = fichierDe(donnees);
  if (!fichier) return { succes: false, message: "Aucun fichier sélectionné." };
  const resultat = await appelerService(
    async () =>
      deposerPieceVigilance(
        missionId,
        { type: donnees.get("type"), datePiece: donnees.get("datePiece") || undefined },
        { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
        await contexteCourant(),
      ),
    "La pièce n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return resultat;
  rafraichirDocument(resultat.donnees);
  return { succes: true, id: resultat.donnees.id };
}

export async function deposerContratClientAction(compteId: string, _precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const fichier = fichierDe(donnees);
  if (!fichier) return { succes: false, message: "Aucun fichier sélectionné." };
  const resultat = await appelerService(
    async () =>
      deposerContratClient(
        compteId,
        { echeanceLe: donnees.get("echeanceLe") },
        { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
        await contexteCourant(),
      ),
    "Le contrat n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;
  rafraichirDocument(resultat.donnees);
  return { succes: true, id: resultat.donnees.id };
}

export async function renseignerDonneesContratAction(candidatId: string, _precedent: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => renseignerDonneesContrat(candidatId, lireFormulaire(donnees), await contexteCourant()),
    "Les données du contrat n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath(`/candidats/${candidatId}`);
  return { succes: true, id: candidatId };
}
