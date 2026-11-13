"use server";

/**
 * =============================================================================
 *  Actions serveur — Sourcing éclair (lot 10e)
 * =============================================================================
 *  Transport uniquement : lire le formulaire, appeler le service, rafraîchir.
 *  Le dédoublonnage, les règles de passage, le refus d'opposition et la
 *  lecture du CV vivent dans `src/lib/services/sourcing.ts`.
 *
 *  « Pas de réponse : ne rien garder » N'A PAS D'ACTION, et c'est voulu : il
 *  n'y a rien à défaire, puisque `lireCv` n'a rien écrit.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import * as serviceSourcing from "@/lib/services/sourcing";
import * as serviceInformation from "@/lib/services/information-rgpd";
import { contexteCourant, contexteLecture } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import type { ResultatService } from "@/lib/services/contexte";

function rafraichir(candidatId?: string) {
  revalidatePath("/candidats");
  revalidatePath("/candidats/sourcing");
  revalidatePath("/recrutement");
  revalidatePath("/ma-journee");
  if (candidatId) revalidatePath(`/candidats/${candidatId}`);
}

/** Le fichier du formulaire, tel que les services l'attendent. */
async function fichierDe(donnees: FormData) {
  const fichier = donnees.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return null;
  return { nom: fichier.name, tailleOctets: fichier.size, contenu: await fichier.arrayBuffer() };
}

/** Une LECTURE : rien n'est écrit, la cadence d'écriture ne s'applique pas. */
export async function rechercherSourcing(saisie: string) {
  try {
    return await serviceSourcing.rechercherDansLeVivier({ saisie }, await contexteLecture());
  } catch (erreur) {
    console.error("Recherche du sourcing impossible", erreur);
    return { succes: false as const, message: "La recherche n'a pas abouti. Réessayez." };
  }
}

/** Lit un CV en mémoire. N'écrit rien, nulle part. */
export async function lireCvSourcing(donnees: FormData): Promise<ResultatService<serviceSourcing.LectureCv>> {
  const fichier = await fichierDe(donnees);
  if (!fichier) return { succes: false, message: "Aucun fichier reçu." };
  try {
    return await serviceSourcing.lireCvPourSourcing(fichier, await contexteCourant());
  } catch (erreur) {
    console.error("Lecture du CV impossible", erreur);
    return { succes: false, message: "Le CV n'a pas pu être lu : saisissez les champs à la main." };
  }
}

/**
 * Enregistre le candidat sourcé. Le formulaire envoie la décision en JSON
 * (`donnees`) et le CV à part (`fichier`) : le service revalide tout.
 */
export async function sourcerCandidat(donnees: FormData) {
  let entree: unknown;
  try {
    entree = JSON.parse(String(donnees.get("donnees") ?? "{}"));
  } catch {
    return { succes: false as const, message: "Saisie illisible : rechargez la page." };
  }
  const fichier = await fichierDe(donnees);
  const resultat = await appelerService(
    async () => serviceSourcing.sourcerCandidat(entree, fichier, await contexteCourant()),
    "Le candidat n'a pas pu être enregistré. Réessayez.",
  );
  if (resultat.succes) rafraichir(resultat.donnees.candidatId);
  return resultat;
}

export async function noterEchangeSourcing(candidatId: string, typeEchange: string, note: string) {
  const resultat = await appelerService(
    async () => serviceSourcing.noterEchangeSourcing(candidatId, { typeEchange, note }, await contexteCourant()),
    "L'échange n'a pas pu être noté.",
  );
  if (resultat.succes) rafraichir(candidatId);
  return resultat.succes ? { succes: true as const } : resultat;
}

export async function planifierEntretienSourcing(candidatId: string, echeanceLe: string, assigneAId: string) {
  const resultat = await appelerService(
    async () =>
      serviceSourcing.planifierEntretienSourcing(candidatId, { echeanceLe, assigneAId }, await contexteCourant()),
    "L'entretien n'a pas pu être planifié.",
  );
  if (resultat.succes) rafraichir(candidatId);
  return resultat.succes ? { succes: true as const, titre: resultat.donnees.titre } : resultat;
}

/** Un CV glissé pour un candidat connu : il rejoint son dossier. */
export async function joindreCvSourcing(candidatId: string, donnees: FormData) {
  const fichier = await fichierDe(donnees);
  if (!fichier) return { succes: false as const, message: "Aucun fichier reçu." };
  const competences = donnees.getAll("competences").map(String);
  const resultat = await appelerService(
    async () => serviceSourcing.joindreCvSourcing(candidatId, fichier, competences, await contexteCourant()),
    "Le CV n'a pas pu être joint.",
  );
  if (resultat.succes) rafraichir(candidatId);
  return resultat;
}

// -----------------------------------------------------------------------------
//  L'email d'information RGPD : un aperçu, puis un clic
// -----------------------------------------------------------------------------

export async function lireApercuInformation(candidatId: string) {
  try {
    return await serviceInformation.lireApercuInformation(candidatId, await contexteLecture());
  } catch (erreur) {
    console.error("Aperçu de l'information RGPD impossible", erreur);
    return { succes: false as const, message: "L'aperçu n'a pas pu être préparé." };
  }
}

export async function envoyerInformationRgpd(candidatId: string, destinataire: string) {
  const resultat = await appelerService(
    async () => serviceInformation.envoyerInformationRgpd(candidatId, { destinataire }, await contexteCourant()),
    "L'email n'a pas pu être envoyé. Rien n'a été enregistré.",
  );
  if (resultat.succes) rafraichir(candidatId);
  return resultat;
}
