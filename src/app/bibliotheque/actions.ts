"use server";

/**
 * Actions serveur — La bibliothèque de modèles (lot 11a). Lire le formulaire,
 * appeler le service, rafraîchir : la permission et le contrôle du fichier
 * sont dans `services/bibliotheque.ts`.
 */

import { revalidatePath } from "next/cache";
import {
  changerRetraitModele,
  changerStatutDocument,
  creerModeleBibliotheque,
  deposerVersionBibliotheque,
  modifierFicheModele,
} from "@/lib/services/bibliotheque";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import { contexteCourant } from "@/lib/utilisateur-courant";
import type { ResultatAction } from "@/lib/validations";

function fichierDe(donnees: FormData) {
  const fichier = donnees.get("fichier");
  return fichier instanceof File && fichier.size > 0 ? fichier : null;
}

function rafraichir() {
  revalidatePath("/bibliotheque");
  revalidatePath("/administration/modeles-documents");
}

export async function creerModeleAction(_etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const fichier = fichierDe(donnees);
  if (!fichier) return { succes: false, message: "Aucun fichier sélectionné." };
  const resultat = await appelerService(
    async () =>
      creerModeleBibliotheque(
        lireFormulaire(donnees),
        { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
        await contexteCourant(),
      ),
    "Le modèle n'a pas pu être ajouté.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id, message: `${resultat.donnees.code} ajouté à la bibliothèque.` };
}

export async function deposerVersionAction(modeleId: string, _etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const fichier = fichierDe(donnees);
  if (!fichier) return { succes: false, message: "Aucun fichier sélectionné." };
  const resultat = await appelerService(
    async () =>
      deposerVersionBibliotheque(
        modeleId,
        lireFormulaire(donnees),
        { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
        await contexteCourant(),
      ),
    "La version n'a pas pu être déposée.",
  );
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id: resultat.donnees.id, message: `Version ${resultat.donnees.enVigueur?.numero ?? ""} déposée.` };
}

export async function modifierFicheAction(modeleId: string, _etat: ResultatAction | null, donnees: FormData): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => modifierFicheModele(modeleId, lireFormulaire(donnees), await contexteCourant()),
    "La fiche du modèle n'a pas pu être enregistrée.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);
  rafraichir();
  return { succes: true, id: resultat.donnees.id, message: "Fiche enregistrée." };
}

export async function changerRetraitAction(modeleId: string, retirer: boolean): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => changerRetraitModele(modeleId, retirer, await contexteCourant()),
    "Le modèle n'a pas pu être mis à jour.",
  );
  if (!resultat.succes) return resultat;
  rafraichir();
  return { succes: true, id: resultat.donnees.id, message: retirer ? "Modèle retiré." : "Modèle rétabli." };
}

export async function changerStatutDocumentAction(documentId: string, statut: "BROUILLON" | "ENVOYE"): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => changerStatutDocument(documentId, statut, await contexteCourant()),
    "Le statut du document n'a pas pu être changé.",
  );
  if (!resultat.succes) return resultat;
  revalidatePath("/bibliotheque");
  return { succes: true, id: resultat.donnees.id, message: statut === "ENVOYE" ? "Document marqué envoyé." : "Document revenu au brouillon." };
}
