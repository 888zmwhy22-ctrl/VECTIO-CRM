/**
 * =============================================================================
 *  Une seule liste active par contact — la règle pure (lot « Listes par BM »)
 * =============================================================================
 *  Décisions de Louis du 16/12/2026. Chaque liste de prospection a un BM ; à
 *  chaque AJOUT (case, ajout en masse, liste depuis une sélection, import,
 *  déplacement, répartition), trois règles, dans cet ordre :
 *
 *    1. un contact n'est que dans UNE liste ACTIVE à la fois — une seule
 *       société le prospecte à un instant donné (un contact peut être à
 *       MISTRAL et à CONSULTING : c'est voulu, et le refus le dit) ;
 *    2. un compte ATTRIBUÉ à A : ses contacts ne vont que dans des listes de A ;
 *    3. un compte NON attribué : tous ses contacts vont chez le même BM, celui
 *       qui en a déjà un dans une liste active.
 *
 *  Et une quatrième, pour Flunter : un contact encore dans la campagne Flunter
 *  d'une liste qu'il a quittée n'est redistribuable qu'une fois sorti de
 *  cette campagne (le lot 2 l'en retire).
 *
 *  Une liste ACTIVE est une liste ordinaire (pas « Déjà rencontré ») non
 *  terminée. Les chevauchements d'AVANT ne sont pas corrigés : la règle vaut
 *  pour les nouveaux ajouts. L'opposition au démarchage, l'archivage, le
 *  compte client et la réservation restent refusés par leur propre porte.
 *
 *  Ce fichier ne lit pas la base (`services/listes-actives.ts` assemble) :
 *  la répartition en relit les mêmes fonctions.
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

/** Le refus d'une entrée, ou `null` si le contact peut entrer. */
export function refusDeChevauchement(situation: SituationContact, visee: ListeVisee): string | null {
  const deja = situation.listes[0];
  if (deja) {
    return (
      `Déjà dans la liste « ${deja.nom} » de ${deja.bmLibelle}. Un contact n'est que dans une seule liste active ` +
      "à la fois : une seule société le prospecte à un instant donné."
    );
  }

  const compte = situation.compte;
  if (compte?.porteurId && compte.porteurId !== visee.bmId) {
    return `Le compte « ${compte.nom} » est attribué à ${compte.porteurLibelle ?? "un autre BM"} : ses contacts ne vont que dans ses listes.`;
  }
  if (compte && !compte.porteurId) {
    const ailleurs = compte.listesDesAutres.find((liste) => liste.bmId !== visee.bmId);
    if (ailleurs) {
      return (
        `Un autre contact du compte « ${compte.nom} » est déjà dans la liste « ${ailleurs.nom} » de ${ailleurs.bmLibelle} : ` +
        "tous les contacts d'un compte vont chez le même BM."
      );
    }
  }

  if (situation.campagneFlunterEnAttente) {
    return (
      `Encore dans la campagne Flunter de la liste « ${situation.campagneFlunterEnAttente} » : ` +
      "il pourra entrer dans une autre liste une fois sorti de cette campagne."
    );
  }
  return null;
}

/** Le libellé d'un BM : son nom, et ses sociétés (sauf le Groupe). */
export function libelleBm(nom: string, societes: readonly string[]): string {
  const lues = societes.filter((s) => s.length > 0);
  return lues.length > 0 ? `${nom} (${lues.join(", ")})` : nom;
}
