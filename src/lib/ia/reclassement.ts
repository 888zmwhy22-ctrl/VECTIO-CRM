/**
 * =============================================================================
 *  Claude reclasse les profils d'un besoin (lot 20) — consigne et schéma
 * =============================================================================
 *  LE MINIMUM PART : le besoin sans le nom du client, et pour chaque profil un
 *  NUMÉRO, son titre, sa séniorité, ses compétences, son ancienneté, sa
 *  disponibilité et les raisons du calcul du lot 19. Depuis le lot
 *  « Recherche de profils par l'IA », pour un candidat en process ou un
 *  consultant en intercontrat, aussi un EXTRAIT de son CV, préparé par
 *  `cvPourIa` : sans nom, coordonnées ni montant. JAMAIS ses commentaires
 *  (notes, comptes rendus, échanges — décision de Louis du 08/12/2026) :
 *  ils restent lus par les règles du CRM.
 *  Jamais un nom, un email, une rémunération, une fiche. Le type
 *  `ProfilAReclasser` n'a pas de champ pour eux, et `tests/architecture.test.ts`
 *  vérifie que ce fichier ne lit aucune table.
 *
 *  CLAUDE NE CHOISIT PAS QUI ENTRE (décisions de Louis du 08/12/2026) : les
 *  règles du CRM présélectionnent dans TOUTE la base — en process, en
 *  veille, intercontrat — en lisant le texte complet des CV ; Claude reçoit
 *  le CV COMPLET (nettoyé) des VINGT meilleurs, les ORDONNE et dit pour
 *  chacun, en une phrase, ce qui le place et ce qui lui manque. Les consultants en
 *  intercontrat restent en tête, quoi qu'il réponde (`intercontratsDabord`). Un numéro qu'il
 *  oublie est remis à la suite, dans l'ordre du calcul ; un numéro qu'il
 *  invente est ignoré (`ordreSur`).
 * =============================================================================
 */

import { z } from "zod";
import type { ConsommationIa } from "@/lib/ia/dossier";

export type ProfilAReclasser = {
  numero: number;
  titre: string | null;
  seniorite: string | null;
  competences: string | null;
  anneesExperience: number | null;
  disponibilite: string;
  intercontrat: boolean;
  /** Les raisons du calcul du lot 19 : « 4 compétences sur 5 ». */
  raisons: string[];
  /** Le CV complet, pseudonymisé et sans montant (`cvPourIa`) ; `null` sans CV lu. */
  cv?: string | null;
};

export type DemandeReclassement = { besoin: string; profils: ProfilAReclasser[] };

export const schemaReclassement = z.object({
  ordre: z
    .array(
      z.object({
        profil: z.number().int().describe("Le numéro du profil."),
        raison: z.string().describe("Une seule phrase courte, factuelle : ce qui fait sa place pour CE besoin."),
        manque: z
          .string()
          .describe("Ce qui lui manque pour CE besoin, en une phrase courte et factuelle ; « Rien d'essentiel. » si rien ne manque."),
      }),
    )
    .describe("Tous les profils reçus, du plus pertinent au moins pertinent, chacun une fois."),
});

export type Reclassement = z.infer<typeof schemaReclassement>;

export type ResultatReclassement =
  | ({ succes: true; reclassement: Reclassement } & ConsommationIa)
  | { succes: false; message: string; consommation?: ConsommationIa };

export const CONSIGNE_RECLASSEMENT = `Tu aides un business manager de Vectio, société de conseil en informatique, à choisir qui proposer à un client. On te donne un besoin client et une présélection de profils, numérotés et anonymes. Classe-les du plus pertinent au moins pertinent pour CE besoin.

Règles :
- Juge sur ce que disent les profils, sans rien supposer : une compétence absente d'un profil n'est pas acquise.
- Un profil porte souvent son CV complet. Lis-le en entier : il dit ce que la fiche ne dit pas — une expérience précise, un contexte, une technologie, une durée.
- Le nom y est remplacé par un code, les montants par [montant] : n'en tire aucune conclusion et ne les cite pas.
- La correspondance des compétences et de la séniorité au besoin compte d'abord ; la disponibilité départage des profils proches. Les consultants en intercontrat seront de toute façon présentés en premier : classe-les aussi entre eux.
- Rends chaque profil reçu une fois, et seulement eux.
- Pour chacun, une raison d'UNE phrase courte, en français, factuelle, sans adjectif inutile, sans nom ni montant.
- Pour chacun aussi, ce qui MANQUE pour ce besoin (une compétence demandée absente du CV, une séniorité insuffisante, une disponibilité tardive…), en une phrase courte ; « Rien d'essentiel. » s'il ne manque rien. Ne suppose rien : ce que le CV ne dit pas manque.`;

export function messageReclassement(demande: DemandeReclassement): string {
  const profils = demande.profils.map((p) =>
    [
      `## Profil ${p.numero}`,
      `Titre : ${p.titre ?? "non renseigné"}`,
      `Séniorité : ${p.seniorite ?? "non renseignée"}`,
      `Compétences : ${p.competences ?? "non renseignées"}`,
      `Expérience : ${p.anneesExperience === null ? "non renseignée" : `${p.anneesExperience} an(s)`}`,
      `Disponibilité : ${p.disponibilite}${p.intercontrat ? " (consultant en intercontrat)" : ""}`,
      p.raisons.length > 0 ? `Calcul du CRM : ${p.raisons.join(" ; ")}` : null,
      p.cv ? `### CV\n${p.cv}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return [`# Besoin client\n\n${demande.besoin}`, "", "# Profils présélectionnés", "", ...profils].join("\n");
}

/**
 * L'ordre rendu, rendu SÛR : chaque numéro connu une fois, dans l'ordre de
 * Claude ; les oubliés à la suite dans l'ordre d'origine ; les inconnus et
 * doublons ignorés.
 */
export type PlaceDonnee = { numero: number; raison: string | null; manque: string | null };

export function ordreSur(numeros: readonly number[], reclassement: Reclassement): PlaceDonnee[] {
  const connus = new Set(numeros);
  const vus = new Set<number>();
  const ordre: PlaceDonnee[] = [];
  for (const { profil, raison, manque } of reclassement.ordre) {
    if (!connus.has(profil) || vus.has(profil)) continue;
    vus.add(profil);
    ordre.push({ numero: profil, raison: raison.trim() || null, manque: manque.trim() || null });
  }
  for (const numero of numeros) if (!vus.has(numero)) ordre.push({ numero, raison: null, manque: null });
  return ordre;
}

/**
 * Les consultants en intercontrat d'abord, quel que soit l'ordre de Claude
 * (décision de Louis du 08/12/2026) ; l'ordre de Claude est gardé dans chaque
 * groupe.
 */
export function intercontratsDabord<T extends { numero: number }>(
  ordre: readonly T[],
  enIntercontrat: (numero: number) => boolean,
): T[] {
  return [...ordre.filter((o) => enIntercontrat(o.numero)), ...ordre.filter((o) => !enIntercontrat(o.numero))];
}
