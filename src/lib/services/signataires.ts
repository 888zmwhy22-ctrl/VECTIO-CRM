/**
 * =============================================================================
 *  Service — qui signe les documents générés (décision de Louis du 09/12/2026)
 * =============================================================================
 *  Les règles sont pures (`src/lib/signataires.ts`) ; ce service LIT ce
 *  qu'elles jugent — la pyramide, les délégations, le représentant légal de
 *  chaque société — et ÉCRIT la seule donnée nouvelle : à qui une personne
 *  délègue sa signature.
 *
 *  RIEN N'EST STOCKÉ SUR LE DOCUMENT À L'AVANCE : le signataire se recalcule à
 *  chaque génération. Un document déjà généré garde le nom imprimé — c'est un
 *  fichier, il ne change plus.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { echec, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import {
  nomDeSignature,
  qualiteDansUnePhrase,
  signataireDuBm,
  signataireDuConsultant,
  type PersonneSignature,
  type Signataire,
} from "@/lib/signataires";

/** Toute la pyramide, désactivés compris : un n+1 parti cède au suivant actif. */
export async function lirePyramideSignature(): Promise<Map<string, PersonneSignature>> {
  const personnes = await db.utilisateur.findMany({
    orderBy: { id: "asc" },
    select: { id: true, prenom: true, nom: true, responsableId: true, actif: true, delegationSignatureAId: true },
  });
  return new Map(personnes.map((p) => [p.id, p]));
}

/** PTF et ordre de mission : le manager du BM en charge, ou son délégataire. */
export async function signataireDuBmEnCharge(bmId: string | null): Promise<Signataire | null> {
  return signataireDuBm(bmId, await lirePyramideSignature());
}

/** Entretiens : le manager du consultant, ou son délégataire. */
export async function signataireDuManagerDuConsultant(managerId: string | null): Promise<Signataire | null> {
  return signataireDuConsultant(managerId, await lirePyramideSignature());
}

export type RepresentantLegal = {
  /** Tel que saisi dans Administration › Organigramme (« Sophie CARISEY »). */
  nom: string | null;
  /** Telle que saisie (« Présidente »). */
  qualite: string | null;
  /** Pour une phrase : « en tant que présidente ». */
  qualiteDansUnePhrase: string | null;
};

/** Le représentant légal d'une société, réglé dans ses coordonnées légales (règle 51). */
export async function representantLegal(entite: string): Promise<RepresentantLegal> {
  const societe = await db.societe.findUnique({ where: { code: entite }, select: { representantNom: true, representantQualite: true } });
  return {
    nom: societe?.representantNom?.trim() || null,
    qualite: societe?.representantQualite?.trim() || null,
    qualiteDansUnePhrase: qualiteDansUnePhrase(societe?.representantQualite ?? null),
  };
}

/**
 * JAMAIS UN DOCUMENT SANS SIGNATAIRE (décision de Louis du 09/12/2026) : le
 * manager (ou son délégataire), sinon le REPRÉSENTANT LÉGAL de la société
 * qui porte le document. `null` seulement si ni l'un ni l'autre n'est connu :
 * la génération est alors refusée, avec où le régler.
 */
export async function signataireDuDocument(
  signataire: Signataire | null,
  entite: string,
): Promise<{ nom: string; phrase: string } | null> {
  if (signataire) return { nom: signataire.nom, phrase: phraseDeSignature(signataire, signataire.nom) };
  const representant = await representantLegal(entite);
  if (!representant.nom) return null;
  return { nom: representant.nom, phrase: `${representant.nom}, représentant légal (aucun manager dans l'organigramme)` };
}

export const SANS_SIGNATAIRE =
  "Aucun signataire : ni manager dans l'organigramme, ni représentant légal de la société. Renseignez le représentant légal dans Administration › Organigramme (coordonnées de la société).";

/** Ce que l'écran dit avant de générer : « Signé par X (délégation de Y) ». */
export function phraseDeSignature(signataire: Signataire | null, aDefaut: string): string {
  if (!signataire) return aDefaut;
  return signataire.parDelegationDe
    ? `${signataire.nom}, par délégation de ${signataire.parDelegationDe.nom}`
    : signataire.nom;
}

// -----------------------------------------------------------------------------
//  Déléguer sa signature
// -----------------------------------------------------------------------------

const schemaDelegation = z.object({
  delegataireId: z
    .string()
    .trim()
    .max(64)
    .transform((v) => v || null)
    .nullable(),
});

/**
 * Pose (ou retire, avec un vide) la délégation de signature d'une personne.
 * Réservé à qui organise les équipes (« gérer l'organigramme », comme le
 * rattachement) : signer engage la société. Le délégataire doit être ACTIF et
 * un N-1 DIRECT — c'est ce que Louis a décidé, et ce qui garde la signature
 * dans la ligne hiérarchique.
 */
export async function deleguerSignature(
  utilisateurId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ delegataire: string | null }>> {
  const analyse = schemaDelegation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerDroit(contexte, "gerer", "AGENCE");
  if (refus) return refus;

  const actuel = await db.utilisateur.findUnique({ where: { id: utilisateurId } });
  if (!actuel) return echecIntrouvable("Ce collaborateur n'existe plus.");
  const delegataireId = analyse.data.delegataireId;
  let delegataire: { prenom: string; nom: string } | null = null;
  if (delegataireId) {
    if (delegataireId === utilisateurId) {
      return echec("On ne se délègue pas sa propre signature : laissez vide pour signer soi-même.", { delegataireId: ["Choisissez un N-1."] });
    }
    const fiche = await db.utilisateur.findUnique({ where: { id: delegataireId }, select: { prenom: true, nom: true, actif: true, responsableId: true } });
    if (!fiche || !fiche.actif) return echec("Ce collaborateur n'est pas actif.", { delegataireId: ["Choisissez une personne active."] });
    if (fiche.responsableId !== utilisateurId) {
      return echec(`${nomDeSignature(fiche)} n'est pas un N-1 direct de ${nomDeSignature(actuel)} : la signature ne se délègue qu'à un N-1 direct.`, {
        delegataireId: ["Choisissez un N-1 direct."],
      });
    }
    delegataire = fiche;
  }

  if (actuel.delegationSignatureAId !== delegataireId) {
    await db.$transaction(async (transaction) => {
      const modifie = await transaction.utilisateur.update({ where: { id: utilisateurId }, data: { delegationSignatureAId: delegataireId } });
      await journaliserModification(transaction, "UTILISATEUR", utilisateurId, actuel, modifie, contexte);
    });
  }
  return reussite({ delegataire: delegataire ? nomDeSignature(delegataire) : null });
}
