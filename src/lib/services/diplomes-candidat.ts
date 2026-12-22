/**
 * =============================================================================
 *  Le diplôme d'un candidat (22/12/2026)
 * =============================================================================
 *  « BTS électrotechnique — Lycée Jean-Jaurès — 2019 » : une information de
 *  SOURCING, saisie sur la fiche candidat. Elle réutilise la table
 *  `formations` (aucun modèle nouveau), avec `nature = "DIPLOME"`, et reste
 *  SÉPARÉE du dossier RH (Q3b, règle 42) :
 *
 *  - LECTURE comme la fiche du candidat (règle du vivier, `refusSurPersonne`,
 *    règle 17) — jamais par `peutVoirLeRh`, qui n'en voit rien.
 *  - ÉCRITURE avec le droit de MODIFIER la fiche (`exigerDroitSurFiche`, donc
 *    jamais en « voir comme »), sur une fiche ni archivée ni anonymisée.
 *  - Chaque lecture filtre sa nature : le dossier RH ne lit que les
 *    « FORMATION », ce service que les « DIPLOME ». Une formation RH n'est
 *    jamais un diplôme, et réciproquement.
 *  - Journalisé sous son objet à lui (`DIPLOME`), lu comme le candidat.
 *  - Rien ne se supprime : un diplôme saisi par erreur s'archive (règle 8).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { echecFicheAnonymisee } from "@/lib/services/candidats";
import {
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { journaliserArchivage, journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { MISSIONS_QUI_OCCUPENT, refusSurPersonne } from "@/lib/services/visibilite";
import { schemaDiplome } from "@/lib/validations";

/** La nature qui fait d'une ligne de `formations` un diplôme. */
const DIPLOME = "DIPLOME" as const;

export type DiplomeAffiche = { id: string; intitule: string; organisme: string | null; annee: number | null };

const AFFICHE = { id: true, intitule: true, organisme: true, annee: true } as const;

async function candidatLu(candidatId: string) {
  return db.candidat.findUnique({ where: { id: candidatId }, include: { missions: MISSIONS_QUI_OCCUPENT } });
}

/** Le droit d'ÉCRIRE : modifier la fiche du candidat, ni archivée ni anonymisée. */
async function refusEcriture(candidatId: string, contexte: Contexte): Promise<EchecService | null> {
  const candidat = await candidatLu(candidatId);
  if (!candidat || candidat.supprimeLe) return echecIntrouvable("Ce candidat n'existe plus.");
  if (candidat.anonymiseLe) return echecFicheAnonymisee();
  if (candidat.archiveLe) return echecFicheArchivee("Ce candidat est archivé");
  return exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", candidat);
}

/** Un diplôme existant, actif, et le droit de l'écrire. Une formation RH est « introuvable » ici. */
async function diplomeEcrivable(id: string, contexte: Contexte) {
  const diplome = await db.formation.findFirst({ where: { id, nature: DIPLOME } });
  if (!diplome || !diplome.candidatId) return echecIntrouvable("Ce diplôme n'existe plus.");
  if (diplome.archiveLe) return echecFicheArchivee("Ce diplôme est retiré");
  const refus = await refusEcriture(diplome.candidatId, contexte);
  if (refus) return refus;
  return reussite(diplome);
}

/**
 * La date d'un diplôme pour la colonne obligatoire `debutLe` : le 1er janvier
 * de son année, à midi (jamais la veille en UTC), sinon le jour de la saisie.
 */
function dateDuDiplome(annee: number | null, maintenant: Date) {
  return annee === null ? maintenant : new Date(annee, 0, 1, 12);
}

/** Les diplômes d'un candidat, lus comme sa fiche (règle du vivier). */
export async function listerDiplomesDuCandidat(candidatId: string, contexte: Contexte): Promise<ResultatService<DiplomeAffiche[]>> {
  const candidat = await candidatLu(candidatId);
  if (!candidat || candidat.supprimeLe) return echecIntrouvable("Ce candidat n'existe plus.");
  if (refusSurPersonne(contexte, await perimetreDe(contexte), candidat)) return echecIntrouvable("Ce candidat n'existe plus.");
  const diplomes = await db.formation.findMany({
    where: { candidatId, nature: DIPLOME, ...ACTIF },
    // Le plus récent d'abord ; sans année, à la fin.
    orderBy: [{ annee: { sort: "desc", nulls: "last" } }, { creeLe: "asc" }],
    select: AFFICHE,
  });
  return reussite(diplomes);
}

/** Ajouter un diplôme : intitulé, école, année. */
export async function ajouterDiplome(
  candidatId: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<DiplomeAffiche>> {
  const analyse = schemaDiplome.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = await refusEcriture(candidatId, contexte);
  if (refus) return refus;

  const { intitule, organisme, annee } = analyse.data;
  const cree = await db.$transaction(async (transaction) => {
    const diplome = await transaction.formation.create({
      data: {
        candidatId,
        nature: DIPLOME,
        intitule,
        organisme,
        annee,
        debutLe: dateDuDiplome(annee, maintenant),
        saisieParId: contexte.utilisateurId,
      },
      select: AFFICHE,
    });
    await journaliserCreation(transaction, "DIPLOME", diplome.id, contexte);
    return diplome;
  });
  return reussite(cree);
}

/** Corriger un diplôme : un champ ABSENT garde sa valeur. */
export async function modifierDiplome(
  id: string,
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<DiplomeAffiche>> {
  const analyse = schemaDiplome.partial().safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const lu = await diplomeEcrivable(id, contexte);
  if (!lu.succes) return lu;
  const avant = lu.donnees;

  const donnees: { intitule?: string; organisme?: string | null; annee?: number | null; debutLe?: Date } = {};
  if (analyse.data.intitule !== undefined) donnees.intitule = analyse.data.intitule;
  if (analyse.data.organisme !== undefined) donnees.organisme = analyse.data.organisme;
  if (analyse.data.annee !== undefined) {
    donnees.annee = analyse.data.annee;
    donnees.debutLe = dateDuDiplome(analyse.data.annee, maintenant);
  }
  const apres = await db.$transaction(async (transaction) => {
    const ecrit = await transaction.formation.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "DIPLOME", id, avant, ecrit, contexte);
    return ecrit;
  });
  return reussite({ id: apres.id, intitule: apres.intitule, organisme: apres.organisme, annee: apres.annee });
}

/** Retirer un diplôme saisi par erreur : il s'archive, rien ne se supprime (règle 8). */
export async function archiverDiplome(id: string, contexte: Contexte, maintenant = new Date()): Promise<ResultatService<{ id: string }>> {
  const lu = await diplomeEcrivable(id, contexte);
  if (!lu.succes) return lu;
  await db.$transaction(async (transaction) => {
    await transaction.formation.update({ where: { id }, data: { archiveLe: maintenant, archiveParId: contexte.utilisateurId } });
    await journaliserArchivage(transaction, "DIPLOME", id, "ARCHIVAGE", contexte);
  });
  return reussite({ id });
}
