"use server";

/**
 * =============================================================================
 *  Actions serveur — Candidats
 * =============================================================================
 *  Transport uniquement : le dédoublonnage, l'opposition RGPD et les droits
 *  vivent dans `src/lib/services/candidats.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceCandidats from "@/lib/services/candidats";
import * as serviceRecrutement from "@/lib/services/recrutement";
import * as serviceDocuments from "@/lib/services/documents";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService, echecFormulaire, lireFormulaire } from "@/lib/actions-serveur";
import type { CorrespondanceCandidat } from "@/lib/dedoublonnage";
import type { ResultatAction } from "@/lib/validations";

/**
 * Deux particularités du formulaire HTML, qui restent ici et pas dans le
 * service :
 *   - une case non cochée n'est pas envoyée : sans traduction, décocher
 *     l'opposition au démarchage n'aurait aucun effet ;
 *   - plusieurs cases de même nom (les leviers) envoient plusieurs valeurs,
 *     que la lecture simple du formulaire réduirait à la dernière.
 */
function lireFormulaireCandidat(donnees: FormData): Record<string, unknown> {
  const objet = lireFormulaire(donnees);
  objet.optOut = donnees.get("optOut") === "on" ? "true" : "false";
  objet.leviers = donnees.getAll("leviers").map(String);
  return objet;
}

function rafraichir(id?: string) {
  revalidatePath("/candidats");
  revalidatePath("/tableau-de-bord");
  if (id) revalidatePath(`/candidats/${id}`);
}

/** Le CV joint à la création : un champ vide n'est pas un fichier. */
async function lireCvJoint(donnees: FormData) {
  const fichier = donnees.get("cv");
  if (!(fichier instanceof File) || fichier.size === 0) return null;
  return { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() };
}

export async function creerCandidat(
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceCandidats.creerCandidat(lireFormulaireCandidat(donnees), await contexteCourant(), await lireCvJoint(donnees)),
    "Le candidat n'a pas pu être enregistré. Réessayez.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(resultat.donnees.id);
  return { succes: true, id: resultat.donnees.id };
}

export async function modifierCandidat(
  id: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceCandidats.modifierCandidat(
        id,
        lireFormulaireCandidat(donnees),
        await contexteCourant(),
      ),
    "Les modifications n'ont pas pu être enregistrées.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(id);
  return { succes: true, id };
}

export async function changerStatutCandidat(id: string, statut: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.changerStatutCandidat(id, { statut }, await contexteCourant()),
    "Le statut n'a pas pu être modifié.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

/**
 * Lot « Débloquer en un clic » : un champ complété depuis la fenêtre d'un
 * blocage. Le service n'écrit que ce qui arrive rempli.
 */
export async function completerCandidat(id: string, champs: Record<string, unknown>): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.completerCandidat(id, champs, await contexteCourant()),
    "La fiche n'a pas pu être complétée.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

/** Lot « Débloquer en un clic » : « Remettre en process », confirmé à l'écran. */
export async function remettreEnProcess(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceRecrutement.remettreEnProcess(id, await contexteCourant()),
    "Le candidat n'a pas pu être remis en process.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

export async function archiverCandidat(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.archiverCandidat(id, await contexteCourant()),
    "Le candidat n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

export async function restaurerCandidat(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceCandidats.restaurerCandidat(id, await contexteCourant()),
    "Le candidat n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  return { succes: true, id };
}

/**
 * Passage à une étape du processus. Les règles (CV, autorisation de travail,
 * avis go…) sont vérifiées par le service, qui dit ce qui manque.
 */
export async function changerEtapeCandidat(
  id: string,
  etape: string,
  proposition?: { propositionContrat?: string; propositionSalaireCentimes?: string; propositionTjm?: string },
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceRecrutement.changerEtapeCandidat(
        id,
        { etape, ...proposition },
        await contexteCourant(),
      ),
    "L'étape n'a pas pu être modifiée.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(id);
  revalidatePath("/candidats");
  return { succes: true, id };
}

export async function enregistrerEntretien(
  candidatId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      serviceRecrutement.enregistrerEntretien(
        candidatId,
        lireFormulaire(donnees),
        await contexteCourant(),
      ),
    "L'entretien n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return echecFormulaire(resultat, donnees);

  rafraichir(candidatId);
  revalidatePath("/candidats");
  return { succes: true, id: resultat.donnees.id };
}

export async function archiverEntretien(candidatId: string, id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceRecrutement.archiverEntretien(id, await contexteCourant()),
    "L'entretien n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(candidatId);
  return { succes: true, id };
}

export async function deposerDocument(
  candidatId: string,
  _etatPrecedent: ResultatAction | null,
  donnees: FormData,
): Promise<ResultatAction> {
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File)) return { succes: false, message: "Aucun fichier sélectionné." };

  const resultat = await appelerService(
    async () =>
      serviceDocuments.deposerDocument(
        { candidatId, type: donnees.get("type") },
        { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() },
        await contexteCourant(),
      ),
    "Le document n'a pas pu être enregistré.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(candidatId);
  return { succes: true, id: resultat.donnees.id };
}

export async function archiverDocument(candidatId: string, id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => serviceDocuments.archiverDocument(id, await contexteCourant()),
    "Le document n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(candidatId);
  return { succes: true, id };
}

/**
 * Appelée par le formulaire pendant la saisie. Rien n'est écrit : on renvoie
 * les fiches qui ressemblent, pour que l'alerte s'affiche AVANT
 * l'enregistrement, pas après.
 */
export async function verifierDoublonsCandidat(criteres: {
  email?: string;
  telephone?: string;
  linkedinUrl?: string;
  prenom?: string;
  nom?: string;
  idExclu?: string;
}): Promise<CorrespondanceCandidat[]> {
  const resultat = await appelerService(
    async () => serviceCandidats.chercherDoublonsCandidat(criteres, await contexteCourant()),
    "La vérification des doublons a échoué.",
  );
  // Une vérification en échec ne doit pas bloquer la saisie : le service
  // refusera de toute façon un vrai doublon à l'enregistrement.
  return resultat.succes ? resultat.donnees : [];
}
