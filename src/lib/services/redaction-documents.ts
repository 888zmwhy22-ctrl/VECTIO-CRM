/**
 * =============================================================================
 *  Service — les passages rédigés d'une PTF et d'un ordre de mission
 * =============================================================================
 *  Décision de Louis du 09/12/2026, même mécanisme que le dossier de
 *  compétences : une case dans Administration › IA, UNE rédaction par besoin
 *  (`redactions_documents_ia`), gardée, puis modifiable.
 *
 *    · CLAUDE N'ÉCRIT QUE DES PASSAGES LIBRES : contexte, objectifs,
 *      méthodologie (facultative) de la PTF, objet de l'ordre de mission.
 *      L'appel lui-même vit dans `services/ia.ts` (règle 23) ; ce fichier
 *      garde, lit et modifie.
 *    · AUCUNE FORMULATION INTERDITE NE S'ENREGISTRE (`src/lib/marchandage.ts`) :
 *      ni de Claude, ni d'une correction à la main.
 *    · SE LIT COMME LE BESOIN, SE MODIFIE AVEC LE DROIT DE LE MODIFIER
 *      (règle 15), journalisée (objet `REDACTION_DOCUMENTS`).
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { formulationsInterditesDans } from "@/lib/marchandage";
import { LIMITES_REDACTION } from "@/lib/ia/documents";
import type { RedactionDuBesoin } from "@/lib/documents-mission";
import { echec, echecEtat, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroitSurFiche, exigerLectureDansPerimetre } from "@/lib/services/perimetre";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { etatActivationClaude } from "@/lib/services/activation-claude";

const LIBELLES = { contexte: "1.1 Contexte", objectifs: "1.2 Objectifs", methodologie: "Méthodologie", objetMission: "Objet de la mission" } as const;

/**
 * Les formulations interdites d'une rédaction, champ par champ, en phrases.
 * Vide = elle peut s'enregistrer.
 */
export function marchandageDansRedaction(redaction: RedactionDuBesoin): string[] {
  return (Object.keys(LIBELLES) as (keyof typeof LIBELLES)[]).flatMap((cle) =>
    formulationsInterditesDans(redaction[cle]).map((t) => `${LIBELLES[cle]} : « ${t.expression} » (${t.pourquoi})`),
  );
}

/** Pour la génération : la rédaction gardée d'un besoin, ou `null`. Sans droit : la génération l'a vérifié. */
export async function lireRedactionDuBesoin(besoinId: string): Promise<RedactionDuBesoin | null> {
  const ligne = await db.redactionDocumentsIa.findUnique({
    where: { besoinId },
    select: { contexte: true, objectifs: true, methodologie: true, objetMission: true },
  });
  return ligne;
}

export type RedactionPourEcran = {
  redaction: (RedactionDuBesoin & { telQueRedige: boolean; creeLe: Date; modifieLe: Date }) | null;
  /** Claude est activé pour les documents (case ET clé) : le bouton se montre. */
  claudeDisponible: boolean;
  peutModifier: boolean;
};

async function lireBesoinProtege(besoinId: string) {
  return db.besoin.findUnique({
    where: { id: besoinId },
    select: { id: true, proprietaireId: true, entite: true, compteId: true, archiveLe: true, supprimeLe: true },
  });
}

/** Ce que la fiche besoin montre : la rédaction, et ce qu'on peut en faire. */
export async function lireRedactionPourEcran(besoinId: string, contexte: Contexte): Promise<ResultatService<RedactionPourEcran>> {
  const besoin = await lireBesoinProtege(besoinId);
  if (!besoin || besoin.supprimeLe) return echecIntrouvable("Ce besoin n'existe plus.");
  const refus = await exigerLectureDansPerimetre(contexte, "BESOIN", besoin);
  if (refus) return echecIntrouvable("Ce besoin n'existe plus.");
  const [ligne, activation, ecrire] = await Promise.all([
    db.redactionDocumentsIa.findUnique({
      where: { besoinId },
      select: { contexte: true, objectifs: true, methodologie: true, objetMission: true, telQueRedige: true, creeLe: true, modifieLe: true },
    }),
    etatActivationClaude(),
    exigerDroitSurFiche(contexte, "modifier", "BESOIN", besoin),
  ]);
  return reussite({ redaction: ligne, claudeDisponible: activation.documents, peutModifier: !ecrire && !besoin.archiveLe });
}

const texte = (max: number, libelle: string) =>
  z
    .string({ message: `${libelle} est obligatoire.` })
    .trim()
    .min(1, `${libelle} est obligatoire.`)
    .max(max, `${libelle} : ${max} caractères au plus.`);

export const schemaRedaction = z.object({
  contexte: texte(LIMITES_REDACTION.contexte, "Le contexte"),
  objectifs: texte(LIMITES_REDACTION.objectifs, "Les objectifs"),
  methodologie: z
    .string()
    .trim()
    .max(LIMITES_REDACTION.methodologie, `La méthodologie : ${LIMITES_REDACTION.methodologie} caractères au plus.`)
    .nullish()
    .transform((v) => v || null),
  objetMission: texte(LIMITES_REDACTION.objetMission, "L'objet de la mission"),
});

/**
 * GARDE la rédaction de Claude (appelée par `services/ia.ts`, après la
 * vérification). Une seule par besoin : l'index unique le garantit, et une
 * course entre deux clics n'en écrit qu'une.
 */
export async function garderRedactionDeClaude(besoinId: string, redaction: RedactionDuBesoin, contexte: Contexte): Promise<void> {
  await db.$transaction(async (transaction) => {
    const deja = await transaction.redactionDocumentsIa.findUnique({ where: { besoinId }, select: { id: true } });
    if (deja) return;
    const creee = await transaction.redactionDocumentsIa.create({
      data: { besoinId, ...redaction, creeParId: contexte.utilisateurId, modifieParId: contexte.utilisateurId },
    });
    await journaliserCreation(transaction, "REDACTION_DOCUMENTS", creee.id, contexte);
  });
}

/**
 * MODIFIE (ou écrit à la main, sans Claude) les passages d'un besoin. Droit
 * de modifier le besoin ; une formulation interdite est refusée, nommée.
 */
export async function modifierRedaction(besoinId: string, entree: unknown, contexte: Contexte): Promise<ResultatService<RedactionDuBesoin>> {
  const analyse = schemaRedaction.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const besoin = await lireBesoinProtege(besoinId);
  if (!besoin || besoin.supprimeLe) return echecIntrouvable("Ce besoin n'existe plus.");
  const refus = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", besoin);
  if (refus) return refus;
  if (besoin.archiveLe) return echecEtat("Ce besoin est archivé : restaurez-le d'abord.");

  const interdites = marchandageDansRedaction(analyse.data);
  if (interdites.length > 0) {
    return echec(`Formulation interdite (délit de marchandage, docs/GUIDE_DOCUMENTS.md) — ${interdites.join(" ; ")}.`);
  }

  await db.$transaction(async (transaction) => {
    const actuel = await transaction.redactionDocumentsIa.findUnique({ where: { besoinId } });
    if (!actuel) {
      const creee = await transaction.redactionDocumentsIa.create({
        data: { besoinId, ...analyse.data, telQueRedige: false, creeParId: contexte.utilisateurId, modifieParId: contexte.utilisateurId },
      });
      await journaliserCreation(transaction, "REDACTION_DOCUMENTS", creee.id, contexte);
      return;
    }
    const modifie = await transaction.redactionDocumentsIa.update({
      where: { besoinId },
      data: { ...analyse.data, telQueRedige: false, modifieParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "REDACTION_DOCUMENTS", actuel.id, actuel, modifie, contexte);
  });
  return reussite(analyse.data);
}
