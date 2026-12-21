"use server";

/**
 * =============================================================================
 *  Actions serveur — Positionnements
 * =============================================================================
 *  Transport uniquement : unicité, motif de refus, horodatages et droits
 *  vivent dans `src/lib/services/positionnements.ts`.
 * =============================================================================
 */

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import * as servicePositionnements from "@/lib/services/positionnements";
import { contexteCourant } from "@/lib/utilisateur-courant";
import { appelerService } from "@/lib/actions-serveur";
import { reclasserProfilsParIa, type ProfilReclasse } from "@/lib/services/ia";
import type { ResultatService } from "@/lib/services/contexte";
import { contientTexte, nomComplet, rechercheMultiMots } from "@/lib/utils";
import type { ResultatAction } from "@/lib/validations";
import type { AnnonceRPlus } from "@/lib/annonce-rplus";
import { lireAnnonceRPlus } from "@/lib/services/annonces-rplus";

/** Un positionnement s'affiche sur le besoin, sur le candidat, et dans les listes. */
function rafraichir(liens: { besoinId: string; candidatId: string }) {
  revalidatePath(`/besoins/${liens.besoinId}`);
  revalidatePath(`/candidats/${liens.candidatId}`);
  revalidatePath("/besoins");
  revalidatePath("/tableau-de-bord");
  revalidatePath("/candidats");
}

export async function positionnerCandidat(
  besoinId: string,
  candidatId: string,
  /** Lot 10a : « SHOOTE » envoie seulement le CV ; « RT » présente. */
  etape: "SHOOTE" | "RT" = "RT",
): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () =>
      servicePositionnements.positionnerCandidat(
        { besoinId, candidatId, etape },
        await contexteCourant(),
      ),
    "Le candidat n'a pas pu être positionné.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(resultat.donnees);
  return { succes: true, id: resultat.donnees.id };
}

/** Réponse du client : R+ (avec TJM vendu et démarrage) ou refus (avec motif). */
export async function changerEtapePositionnement(
  id: string,
  etape: string,
  details: {
    tjmVendu?: string;
    demarragePrevuLe?: string;
    motifRefus?: string;
    commentaireRefus?: string;
  } = {},
): Promise<ResultatAction & { annonceRPlus?: AnnonceRPlus | null }> {
  const contexte = await contexteCourant().catch(() => null);
  const resultat = await appelerService(
    async () =>
      servicePositionnements.changerEtapePositionnement(
        id,
        { etape, ...details },
        contexte ?? (await contexteCourant()),
      ),
    "L'étape n'a pas pu être modifiée.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(resultat.donnees);
  // Lot K : l'AUTEUR reçoit son annonce dans la réponse de son geste, sans
  // dépendre du flux (comme l'ouverture de compte, règle 30). L'écran ne la
  // montre qu'une fois, qu'elle arrive par ici ou par le flux.
  const annonce = etape === "R_PLUS" && contexte ? await lireAnnonceRPlus(id, contexte) : null;
  return { succes: true, id, annonceRPlus: annonce?.succes ? annonce.donnees : null };
}

export async function archiverPositionnement(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePositionnements.archiverPositionnement(id, await contexteCourant()),
    "Le positionnement n'a pas pu être archivé.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(resultat.donnees);
  return { succes: true, id };
}

/** Lot « Débloquer en un clic » : restaurer plutôt que présenter une seconde fois. */
export async function restaurerPositionnement(id: string): Promise<ResultatAction> {
  const resultat = await appelerService(
    async () => servicePositionnements.restaurerPositionnement(id, await contexteCourant()),
    "Le positionnement n'a pas pu être restauré.",
  );
  if (!resultat.succes) return resultat;

  rafraichir(resultat.donnees);
  return { succes: true, id };
}

export type CandidatTrouve = { id: string; libelle: string; detail: string | null };

/**
 * Recherche d'un candidat à positionner, pendant la frappe. Seuls ceux qu'il
 * est permis de positionner sont proposés : actifs, non opposés, pas déjà sur
 * ce besoin — le service refuserait les autres de toute façon.
 */
export async function rechercherCandidatsPositionnables(
  besoinId: string,
  recherche: string,
): Promise<CandidatTrouve[]> {
  const texte = recherche.trim();
  if (texte.length < 2) return [];

  // Lecture seule : elle exige seulement d'être connecté, comme toute page.
  await contexteCourant();

  const candidats = await db.candidat.findMany({
    where: {
      ...ACTIF,
      anonymiseLe: null,
      optOut: false,
      positionnements: { none: { besoinId } },
      // Par mots (21/12/2026) : « Prénom Nom » trouve le candidat à positionner.
      ...rechercheMultiMots(texte, (mot) => [
        { prenom: contientTexte(mot) },
        { nom: contientTexte(mot) },
        { titre: contientTexte(mot) },
        { competences: contientTexte(mot) },
      ]),
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    take: 10,
    select: { id: true, prenom: true, nom: true, titre: true },
  });

  return candidats.map((candidat) => ({
    id: candidat.id,
    libelle: nomComplet(candidat.prenom, candidat.nom),
    detail: candidat.titre,
  }));
}

/**
 * Lot 20 : Claude ordonne la présélection d'un besoin. RIEN N'EST ÉCRIT :
 * l'ordre revient à la carte, qui le montre tant qu'elle est ouverte.
 */
export async function reclasserAvecClaude(
  besoinId: string,
): Promise<ResultatService<{ profils: ProfilReclasse[]; cout: string | null }>> {
  return appelerService(
    async () => reclasserProfilsParIa(besoinId, await contexteCourant()),
    "Claude n'a pas pu reclasser les profils.",
  );
}
