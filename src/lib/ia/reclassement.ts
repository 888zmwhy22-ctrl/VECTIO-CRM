/**
 * =============================================================================
 *  Claude reclasse les profils d'un besoin (lot 20) — consigne et schéma
 * =============================================================================
 *  LE MINIMUM PART : le besoin sans le nom du client, et pour chaque profil un
 *  NUMÉRO, son titre, sa séniorité, ses compétences, son ancienneté, sa
 *  disponibilité et les raisons du calcul du lot 19. Jamais un nom, un email,
 *  une rémunération, une fiche. Le type `ProfilAReclasser` n'a pas de champ
 *  pour eux, et `tests/architecture.test.ts` vérifie que ce fichier ne lit
 *  aucune table.
 *
 *  CLAUDE NE CHOISIT PAS QUI ENTRE : il reçoit les vingt profils que le calcul
 *  du lot 19 a présélectionnés et ne fait que les ORDONNER. Un numéro qu'il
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
};

export type DemandeReclassement = { besoin: string; profils: ProfilAReclasser[] };

export const schemaReclassement = z.object({
  ordre: z
    .array(
      z.object({
        profil: z.number().int().describe("Le numéro du profil."),
        raison: z.string().describe("Une phrase courte, factuelle : ce qui fait sa place pour CE besoin."),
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
- La correspondance des compétences et de la séniorité au besoin compte d'abord ; la disponibilité départage des profils proches. Un consultant en intercontrat est disponible tout de suite : à pertinence proche, place-le devant.
- Rends chaque profil reçu une fois, et seulement eux.
- Pour chacun, une raison d'une phrase courte, en français, factuelle, sans adjectif inutile.`;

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
