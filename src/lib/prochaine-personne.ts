/**
 * =============================================================================
 *  La prochaine personne à approcher sur un compte (lot « Intelligence de
 *  compte », sous-lot IC4)
 * =============================================================================
 *  PRIORISER LA CHAÎNE D'INFLUENCE POUR NE PAS SE DISPERSER. Le CRM PROPOSE
 *  une personne et dit POURQUOI ; l'ingénieur d'affaires choisit. Rien n'est
 *  écrit, rien n'est planifié (règle 20).
 *
 *  L'ORDRE DES RÈGLES, du plus utile au moins utile :
 *    1. un DÉCIDEUR identifié mais jamais contacté ;
 *    2. faute de décideur connu, un SPONSOR ou un PRESCRIPTEUR déjà contacté,
 *       qui peut dire qui décide et nous présenter ;
 *    3. un ancien manager CITÉ par un de nos candidats, qui ACCEPTE qu'on le
 *       contacte en référence — jamais sans cet accord ;
 *    4. un décideur contacté mais jamais rencontré : obtenir le rendez-vous ;
 *    5. sinon, le premier TROU de la carte : quelqu'un à identifier, sans nom.
 *  À règle égale, celui qu'on n'a pas vu depuis le plus longtemps (jamais
 *  d'abord), puis par nom — le résultat est reproductible.
 *
 *  JAMAIS proposés : un contact OPPOSÉ au démarchage (règle 4), un BLOQUEUR.
 *  Fonction PURE, sur les contacts que la personne VOIT : on ne lui propose
 *  pas d'appeler quelqu'un dont elle ne peut pas ouvrir la fiche.
 * =============================================================================
 */

import { libelle, FAMILLES_DIRECTION, type NiveauRelation } from "@/lib/referentiels";
import { rangRelation } from "@/lib/relation";

export type PersonneAApprocher = {
  id: string;
  nom: string;
  roleInfluence: string | null;
  familleDirection: string | null;
  niveau: NiveauRelation;
  derniereInteraction: Date | null;
  optOut: boolean;
  /** Cité par un candidat qui accepte qu'on le contacte en référence. */
  referenceAvecAccord: boolean;
};

export type Trou = { famille: string | null; nature: "PERSONNE" | "DECIDEUR"; couverteAilleurs: boolean };

export type ProchainePersonne = {
  /** Vide pour un trou : il faut d'abord trouver quelqu'un. */
  contactId: string | null;
  nom: string | null;
  raison: string;
  /**
   * Lot 14 (décision 8 de Louis) : la suggestion reste, avec ce qui la
   * tempère — « Suivi par X jusqu'au JJ/MM ». Posé par le service, qui
   * connaît les échanges ; absent ici, où l'on ne lit pas la base.
   */
  suiviPar?: string | null;
};

function direction(famille: string | null): string {
  return famille ? ` (${libelle(FAMILLES_DIRECTION, famille)})` : "";
}

/** Jamais vu d'abord, puis le moins récemment ; à égalité, par nom. */
function parAnciennete(a: PersonneAApprocher, b: PersonneAApprocher): number {
  const ta = a.derniereInteraction?.getTime() ?? -Infinity;
  const tb = b.derniereInteraction?.getTime() ?? -Infinity;
  return ta - tb || a.nom.localeCompare(b.nom, "fr");
}

function premier(candidats: PersonneAApprocher[]): PersonneAApprocher | null {
  return [...candidats].sort(parAnciennete)[0] ?? null;
}

export function prochainePersonne(
  personnes: readonly PersonneAApprocher[],
  trous: readonly Trou[],
): ProchainePersonne | null {
  const approchables = personnes.filter((p) => !p.optOut && p.roleInfluence !== "BLOQUEUR");
  const decideurs = approchables.filter((p) => p.roleInfluence === "DECIDEUR");
  const contacte = rangRelation("CONTACTE");
  const rencontre = rangRelation("RENCONTRE");

  // 1. Un décideur qu'on n'a jamais contacté.
  const decideurNeuf = premier(decideurs.filter((p) => rangRelation(p.niveau) < contacte));
  if (decideurNeuf) {
    return {
      contactId: decideurNeuf.id,
      nom: decideurNeuf.nom,
      raison: `Décideur${direction(decideurNeuf.familleDirection)} identifié, jamais contacté`,
    };
  }

  // 2. Aucun décideur connu : qui, déjà contacté, peut nous y mener.
  const aucunDecideur = !personnes.some((p) => p.roleInfluence === "DECIDEUR");
  if (aucunDecideur) {
    const relais = premier(
      approchables.filter(
        (p) => (p.roleInfluence === "SPONSOR" || p.roleInfluence === "PRESCRIPTEUR") && rangRelation(p.niveau) >= contacte,
      ),
    );
    if (relais) {
      return {
        contactId: relais.id,
        nom: relais.nom,
        raison: `${relais.roleInfluence === "SPONSOR" ? "Sponsor" : "Prescripteur"} déjà en contact : demandez-lui qui décide, et qu'il vous présente`,
      };
    }
  }

  // 3. Un ancien manager cité par un de nos candidats, qui accepte d'être contacté.
  const reference = premier(approchables.filter((p) => p.referenceAvecAccord && rangRelation(p.niveau) < rencontre));
  if (reference) {
    return {
      contactId: reference.id,
      nom: reference.nom,
      raison: "Cité par un de nos candidats, qui accepte qu'on le contacte : une porte d'entrée par la référence",
    };
  }

  // 4. Un décideur contacté, jamais rencontré.
  const decideurARencontrer = premier(decideurs.filter((p) => rangRelation(p.niveau) < rencontre));
  if (decideurARencontrer) {
    return {
      contactId: decideurARencontrer.id,
      nom: decideurARencontrer.nom,
      raison: `Décideur${direction(decideurARencontrer.familleDirection)} contacté, jamais rencontré : obtenir le rendez-vous`,
    };
  }

  // 5. Le premier trou de la carte (pas celui qu'une autre équipe couvre).
  const trou = trous.find((t) => !t.couverteAilleurs);
  if (trou) {
    return {
      contactId: null,
      nom: null,
      raison:
        trou.famille === null
          ? "Aucun décideur identifié : trouvez qui décide"
          : trou.nature === "PERSONNE"
            ? `Personne de connu à la direction ${libelle(FAMILLES_DIRECTION, trou.famille)} : à identifier`
            : `Décideur de la direction ${libelle(FAMILLES_DIRECTION, trou.famille)} à identifier`,
    };
  }
  return null;
}
