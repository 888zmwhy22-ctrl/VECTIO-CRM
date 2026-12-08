/**
 * =============================================================================
 *  Le poste suit l'habilitation (lot J, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Avec trois habilitations, le poste (comment on est payé) faisait doublon
 *  avec l'habilitation (ce qu'on peut faire), et un oubli privait un BM de
 *  son variable. Désormais : l'habilitation Business Manager (code `MANAGER`)
 *  donne le poste Business Manager ; toute autre, aucun poste — donc aucun
 *  variable.
 *
 *  LE PASSÉ NE BOUGE PAS : le poste reste une donnée DATÉE
 *  (`postes_utilisateurs`), et un changement d'habilitation pose une ligne
 *  À PARTIR D'AUJOURD'HUI. Les mois déjà écoulés gardent le poste qu'ils
 *  avaient ; une ligne déjà posée pour plus tard suit la nouvelle
 *  habilitation. Pas d'écran : `fixerPosteUtilisateur` ne sert plus qu'aux
 *  corrections d'administration et aux tests.
 *
 *  Appelée DANS la transaction qui change l'habilitation, et journalisée.
 * =============================================================================
 */

import { posteEnVigueur } from "@/lib/postes";
import { cleJour } from "@/lib/periodes";
import type { Contexte } from "@/lib/services/contexte";
import { journaliserCreation, journaliserModification, type ClientTransaction } from "@/lib/services/journal";

/** Le code de l'habilitation qui porte le variable, et celui de son poste. */
export const HABILITATION_AVEC_VARIABLE = "MANAGER";
export const POSTE_DU_VARIABLE = "BUSINESS_MANAGER";

/** Le poste qu'une habilitation donne : celui du BM, ou aucun. */
export async function posteDeLHabilitation(client: ClientTransaction, habilitationId: string | null): Promise<string | null> {
  if (!habilitationId) return null;
  const habilitation = await client.habilitation.findUnique({ where: { id: habilitationId }, select: { code: true } });
  if (habilitation?.code !== HABILITATION_AVEC_VARIABLE) return null;
  const poste = await client.poste.findUnique({ where: { code: POSTE_DU_VARIABLE }, select: { id: true } });
  return poste?.id ?? null;
}

export async function alignerPosteSurHabilitation(
  client: ClientTransaction,
  utilisateurId: string,
  habilitationId: string | null,
  contexte: Contexte,
  maintenant: Date,
): Promise<void> {
  const voulu = await posteDeLHabilitation(client, habilitationId);
  const aujourdhui = cleJour(maintenant);
  const lignes = await client.posteUtilisateur.findMany({ where: { utilisateurId } });

  // Plus tard : une ligne déjà posée suit la nouvelle habilitation.
  for (const ligne of lignes.filter((l) => l.du > aujourdhui && l.posteId !== voulu)) {
    const apres = await client.posteUtilisateur.update({ where: { id: ligne.id }, data: { posteId: voulu, fixeParId: contexte.utilisateurId } });
    await journaliserModification(client, "POSTE_UTILISATEUR", ligne.id, ligne, apres, contexte);
  }

  const duJour = posteEnVigueur(lignes, aujourdhui);
  // Sans aucune ligne, « aucun poste » est déjà vrai.
  if (duJour === voulu) return;

  const existante = lignes.find((l) => l.du === aujourdhui);
  if (existante) {
    const apres = await client.posteUtilisateur.update({ where: { id: existante.id }, data: { posteId: voulu, fixeParId: contexte.utilisateurId } });
    await journaliserModification(client, "POSTE_UTILISATEUR", existante.id, existante, apres, contexte);
    return;
  }
  const creee = await client.posteUtilisateur.create({
    data: { utilisateurId, posteId: voulu, du: aujourdhui, fixeParId: contexte.utilisateurId },
  });
  await journaliserCreation(client, "POSTE_UTILISATEUR", creee.id, contexte);
  await journaliserModification(client, "POSTE_UTILISATEUR", creee.id, {}, creee, contexte);
}
