/**
 * =============================================================================
 *  Service — Le compte créateur du CRM (09/12/2026)
 * =============================================================================
 *  DÉCISION DE LOUIS (docs/PASSATION.md, section 5.4.1). Un seul compte porte
 *  la marque `createurDuCrm` — un index unique partiel le garantit — et
 *  AUCUN ÉCRAN NE LA POSE : seule la commande `creer-fondateur
 *  --marquer-createur`, lancée avec l'accès à la base, le fait.
 *
 *  Tant que la marque est là, PERSONNE D'AUTRE QUE CE COMPTE ne le modifie :
 *  ni un autre COSMIC FOUNDER, ni un Admin CRM, ni l'API (règle 22). Une seule
 *  fonction le refuse, `refusSurLeCreateur`, appelée par toutes les portes qui
 *  touchent une fiche d'utilisateur, au même endroit que
 *  `refusDernierFondateur`. Les deux garde-fous sont DISTINCTS : le premier
 *  protège une personne, le second protège le CRM (il reste toujours quelqu'un
 *  qui détient toutes les clés).
 *
 *  Ce fichier ne fait que LIRE. Lever ou remettre la protection, ce sont des
 *  écritures : elles vivent dans `utilisateurs.ts`, sous `exigerEcriture`.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import { avecManques, echecDroit, type Contexte, type EchecService } from "@/lib/services/contexte";

export const MESSAGE_COMPTE_CREATEUR = "Ce compte est celui du créateur du CRM : lui seul peut le modifier.";

/** Vrai si cette personne est le compte créateur, ACTIF. */
export async function estCreateurDuCrm(utilisateurId: string | null | undefined): Promise<boolean> {
  if (!utilisateurId) return false;
  const fiche = await db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { createurDuCrm: true, actif: true },
  });
  return fiche?.createurDuCrm === true && fiche.actif;
}

/** Vrai si cette fiche porte la marque du créateur (active ou non). */
export async function estCompteCreateur(utilisateurId: string): Promise<boolean> {
  const fiche = await db.utilisateur.findUnique({ where: { id: utilisateurId }, select: { createurDuCrm: true } });
  return fiche?.createurDuCrm === true;
}

/**
 * Refuse tout geste sur le compte créateur fait par QUELQU'UN D'AUTRE que lui :
 * changer ou retirer son habilitation, le désactiver, organiser son départ,
 * l'anonymiser, le supprimer, changer ses sociétés, son responsable, son
 * agence, corriger son adresse e-mail (elle décide à qui la fiche s'ouvre),
 * transférer son portefeuille d'office, « voir comme » lui.
 *
 * Sur SA PROPRE fiche, le créateur reste soumis aux règles de tous : il ne
 * change pas sa propre habilitation, ne se désactive pas (`utilisateurs.ts`).
 * Ce refus-ci ne joue simplement pas.
 */
export async function refusSurLeCreateur(id: string, contexte: Contexte): Promise<EchecService | null> {
  if (id === contexte.utilisateurId) return null;
  if (!(await estCompteCreateur(id))) return null;
  return avecManques(
    echecDroit(MESSAGE_COMPTE_CREATEUR),
    await resoudreManques([manque("COMPTE_CREATEUR", "le compte du créateur du CRM", { ficheId: id })], contexte),
  );
}
