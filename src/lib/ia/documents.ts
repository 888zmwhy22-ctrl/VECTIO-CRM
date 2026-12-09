/**
 * =============================================================================
 *  Claude rédige les passages libres d'une PTF et d'un ordre de mission
 * =============================================================================
 *  Décision de Louis du 09/12/2026. LA CONSIGNE EST `docs/GUIDE_DOCUMENTS.md`,
 *  recopiée ici : changer l'une, c'est changer l'autre.
 *
 *  CE QUI PART : le besoin SANS le nom du client — intitulé, description,
 *  compétences, séniorité, durée, lieu. Jamais un nom de personne, un contact,
 *  un montant ni un TJM. Ce fichier ne lit aucune table.
 *
 *  CE QUI REVIENT est revalidé (règle 3), puis le SERVICE refuse toute
 *  formulation interdite (`src/lib/marchandage.ts`) avant de rien garder.
 * =============================================================================
 */

import { z } from "zod";
import type { ConsommationIa } from "@/lib/ia/dossier";

export const CONSIGNE_DOCUMENTS = `Tu rédiges, en français, les passages libres de deux documents d'une société de conseil en ingénierie (VECTIO) : une proposition technique et financière (PTF) et un ordre de mission. Tu reçois la fiche d'un besoin du client, sans le nom du client.

Tu rédiges SEULEMENT :
- contexte : la problématique du client, ses enjeux, ses attentes, en un ou deux paragraphes courts ;
- objectifs : les résultats visés et les bénéfices attendus, trois à cinq lignes, une par ligne ;
- methodologie : un complément FACULTATIF à une démarche déjà écrite (analyse préliminaire, mise en œuvre, validation) — seulement si le besoin le justifie, sinon null ;
- objetMission : ce que la prestation doit produire, trois à six lignes, une par ligne.

LANGAGE D'UNE PRESTATION DE SERVICE : objectifs, livrables, jalons, résultats attendus. VECTIO organise et supervise la prestation et reste seul responsable de son personnel.

INTERDIT (délit de marchandage, prêt de main-d'œuvre illicite) — n'écris jamais : « mise à disposition », « renfort », « sous la direction », « sous l'autorité », « sous la responsabilité du client », « intégré à l'équipe » ou « au sein des équipes » du client, des horaires ou des congés fixés par le client, un manager du client qui donnerait des ordres ou des instructions, « rend compte au client », « régie », « subordination », « prêt de personnel ».

N'écris JAMAIS : un montant, un tarif, une date, une durée chiffrée, un nom de personne ou d'entreprise, une clause contractuelle. N'invente rien : ce que le besoin ne dit pas, tu ne le dis pas. Ton professionnel, phrases courtes, sans superlatif.`;

export type DemandeDocumentsIa = {
  /** Le besoin, nom du client remplacé par « le client » (`besoinSansClient`). */
  besoin: string;
};

export const schemaDocumentsIa = z.object({
  contexte: z.string().describe("1.1 Contexte de la PTF : un ou deux paragraphes courts."),
  objectifs: z.string().describe("1.2 Objectifs de la PTF : trois à cinq lignes, séparées par des retours à la ligne."),
  methodologie: z.string().nullable().describe("Complément facultatif à la démarche ; null si inutile."),
  objetMission: z.string().describe("Objet de l'ordre de mission : trois à six lignes, séparées par des retours à la ligne."),
});

export type DocumentsIa = z.infer<typeof schemaDocumentsIa>;

export type ResultatDocumentsIa =
  | ({ succes: true; documents: DocumentsIa } & ConsommationIa)
  | { succes: false; message: string; consommation?: ConsommationIa };

export function messageDocuments(demande: DemandeDocumentsIa): string {
  return `Voici la fiche du besoin :\n\n${demande.besoin}\n\nRédige les quatre passages.`;
}

/** Les longueurs gardées : au-delà, le texte est coupé et l'écran le dit. */
export const LIMITES_REDACTION = { contexte: 3_000, objectifs: 2_000, methodologie: 2_000, objetMission: 2_000 } as const;
