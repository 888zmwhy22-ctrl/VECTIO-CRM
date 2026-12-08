/**
 * =============================================================================
 *  Claude reclasse les profils d'un besoin (lot 20) — consigne et schéma
 * =============================================================================
 *  LE MINIMUM PART : le besoin sans le nom du client, et pour chaque profil un
 *  NUMÉRO, son titre, sa séniorité, ses compétences, son ancienneté, sa
 *  disponibilité et les raisons du calcul du lot 19. Depuis le lot
 *  « Recherche de profils par l'IA », pour un candidat en process ou un
 *  consultant en intercontrat, aussi un EXTRAIT de son CV et de ses
 *  commentaires, préparés par `src/lib/recherche-profils.ts` : sans nom,
 *  coordonnées ni montant, les personnes et entreprises connues remplacées.
 *  Jamais un nom, un email, une rémunération, une fiche. Le type
 *  `ProfilAReclasser` n'a pas de champ pour eux, et `tests/architecture.test.ts`
 *  vérifie que ce fichier ne lit aucune table.
 *
 *  CLAUDE NE CHOISIT PAS QUI ENTRE : il reçoit les quarante profils que le
 *  calcul a présélectionnés et ne fait que les ORDONNER. Les consultants en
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
  /** Un extrait du CV, pseudonymisé ; `null` sans CV lu ou hors process. */
  cv?: string | null;
  /** Les commentaires, pseudonymisés ; `null` sans commentaire ou hors process. */
  commentaires?: string | null;
};

export type DemandeReclassement = { besoin: string; profils: ProfilAReclasser[] };

export const schemaReclassement = z.object({
  ordre: z
    .array(
      z.object({
        profil: z.number().int().describe("Le numéro du profil."),
        raison: z.string().describe("Une seule phrase courte, factuelle : ce qui fait sa place pour CE besoin."),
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
- Un profil peut porter un extrait de CV et des commentaires de l'équipe (entretiens, échanges, notes). Lis-les : ils disent ce que la fiche ne dit pas — une expérience précise, un avis d'entretien, une contrainte. Un commentaire défavorable compte.
- Les noms y sont remplacés par [personne], [entreprise] ou un code, les montants par [montant] : n'en tire aucune conclusion et ne les cite pas.
- La correspondance des compétences et de la séniorité au besoin compte d'abord ; la disponibilité départage des profils proches. Les consultants en intercontrat seront de toute façon présentés en premier : classe-les aussi entre eux.
- Rends chaque profil reçu une fois, et seulement eux.
- Pour chacun, une raison d'UNE phrase courte, en français, factuelle, sans adjectif inutile, sans nom ni montant.`;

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
      p.cv ? `### Extrait du CV\n${p.cv}` : null,
      p.commentaires ? `### Commentaires de l'équipe\n${p.commentaires}` : null,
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
export function ordreSur(numeros: readonly number[], reclassement: Reclassement): { numero: number; raison: string | null }[] {
  const connus = new Set(numeros);
  const vus = new Set<number>();
  const ordre: { numero: number; raison: string | null }[] = [];
  for (const { profil, raison } of reclassement.ordre) {
    if (!connus.has(profil) || vus.has(profil)) continue;
    vus.add(profil);
    ordre.push({ numero: profil, raison: raison.trim() || null });
  }
  for (const numero of numeros) if (!vus.has(numero)) ordre.push({ numero, raison: null });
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
