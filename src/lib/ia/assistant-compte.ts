/**
 * =============================================================================
 *  L'assistant de compte : CE QUI PEUT PARTIR (lot « Intelligence de compte »,
 *  sous-lot IC5)
 * =============================================================================
 *  L'interface est prête, ELLE N'EST BRANCHÉE SUR RIEN : l'interrupteur
 *  `ASSISTANT_COMPTE` est éteint en recette comme en production, aucun
 *  adaptateur ne sait encore y répondre, et Louis n'a pas choisi le service
 *  d'IA (point I2 de l'audit). Tout le lot fonctionne SANS elle : saisie
 *  structurée, rapprochements et score par règles.
 *
 *  CE FICHIER DÉCIDE DE CE QUI SORTIRAIT, et il le décide PAR LE TYPE : la
 *  demande ne porte AUCUN champ de candidat ni de consultant, aucun nom de
 *  personne — ni candidat, ni consultant, ni contact. Le nom de l'entreprise,
 *  son secteur, et la carte réduite à des familles, des rôles, des niveaux et
 *  des nombres : le minimum (règle 23). `tests/architecture.test.ts` vérifie
 *  que ce fichier ne lit ni candidat, ni expérience, ni mission.
 * =============================================================================
 */

import type { ScoreCompte } from "@/lib/score-compte";

/** Ce qu'on demande à l'assistant. */
export const QUESTIONS_ASSISTANT = ["RESUME", "QUESTION", "SUGGESTIONS"] as const;
export type QuestionAssistant = (typeof QUESTIONS_ASSISTANT)[number];

/** UNE PERSONNE DE LA CARTE, SANS SON NOM : sa place, rien de plus. */
export type PlaceDansLaCarte = {
  familleDirection: string | null;
  roleInfluence: string | null;
  niveau: string;
};

/** Tout ce qui partirait vers le service d'IA. Rien d'autre n'existe. */
export type DemandeAssistant = {
  question: QuestionAssistant;
  /** La question posée en clair, pour « QUESTION » seulement. */
  texte: string | null;
  compte: { nom: string; secteur: string | null; statut: string };
  places: PlaceDansLaCarte[];
  trous: { famille: string | null; nature: string }[];
  /** Les raisons du score : des nombres et des niveaux, jamais un nom. */
  score: { total: number; lignes: { critere: string; points: number; max: number; raison: string }[] };
};

export type ResultatAssistant =
  | { succes: true; texte: string; jetonsEntree: number; jetonsSortie: number }
  | { succes: false; message: string };

/**
 * Construit la demande. Les entrées sont déjà réduites par l'appelant, et la
 * fonction ne recopie QUE les champs du type : un champ ajouté plus tard à
 * l'une des entrées ne partirait pas pour autant.
 */
export function preparerDemandeAssistant(entree: {
  question: QuestionAssistant;
  texte: string | null;
  compte: { nom: string; secteur: string | null; statut: string };
  places: readonly PlaceDansLaCarte[];
  trous: readonly { famille: string | null; nature: string }[];
  score: ScoreCompte;
}): DemandeAssistant {
  return {
    question: entree.question,
    texte: entree.question === "QUESTION" ? (entree.texte?.trim() || null) : null,
    compte: { nom: entree.compte.nom, secteur: entree.compte.secteur, statut: entree.compte.statut },
    places: entree.places.map((p) => ({ familleDirection: p.familleDirection, roleInfluence: p.roleInfluence, niveau: p.niveau })),
    trous: entree.trous.map((t) => ({ famille: t.famille, nature: t.nature })),
    score: {
      total: entree.score.total,
      lignes: entree.score.lignes.map((l) => ({ critere: l.critere, points: l.points, max: l.max, raison: l.raison })),
    },
  };
}
