/**
 * =============================================================================
 *  Les listes actives d'un contact — les types (lot « Listes par BM »)
 * =============================================================================
 *  Une liste ACTIVE est une liste ordinaire (pas « Déjà rencontré ») non
 *  terminée. DEPUIS LE 18/12/2026 (décision de Louis), un contact peut être
 *  dans PLUSIEURS listes à la fois : plus aucun refus « une seule liste
 *  active » ni « un compte chez un seul BM » à l'entrée d'une liste (seule
 *  l'opposition refuse, `services/porte-des-listes.ts`). La situation d'un
 *  contact (ses listes, celles de son compte) ne sert plus qu'à PLANIFIER une
 *  répartition (`services/repartition.ts`) et à montrer les chevauchements.
 * =============================================================================
 */

/** Une liste active où un contact se trouve déjà, avec son BM. */
export type ListeOccupee = {
  listeId: string;
  nom: string;
  bmId: string | null;
  /** « Mathys Dupont (VECTIO CONSULTING) » : qui, et pour quelle société. */
  bmLibelle: string;
};

/** Ce qu'il faut savoir d'un contact pour juger son entrée. */
export type SituationContact = {
  /** Ses listes actives AUTRES que la liste visée (et que celle qu'il quitte). */
  listes: readonly ListeOccupee[];
  compte: {
    nom: string;
    /** Le porteur ACTIF du compte ; `null` pour un compte non attribué. */
    porteurId: string | null;
    porteurLibelle: string | null;
    /** Les listes actives où se trouvent les AUTRES contacts du compte. */
    listesDesAutres: readonly ListeOccupee[];
  } | null;
  /** La liste dont la campagne Flunter le garde encore, s'il y en a une. */
  campagneFlunterEnAttente: string | null;
};

/** La liste visée : son BM (celui de qui crée, pour une liste à créer). */
export type ListeVisee = { bmId: string | null };

/** Le libellé d'un BM : son nom, et ses sociétés (sauf le Groupe). */
export function libelleBm(nom: string, societes: readonly string[]): string {
  const lues = societes.filter((s) => s.length > 0);
  return lues.length > 0 ? `${nom} (${lues.join(", ")})` : nom;
}
