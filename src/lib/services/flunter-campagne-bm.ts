/**
 * =============================================================================
 *  Service — La campagne Flunter d'une liste appartient à son BM
 * =============================================================================
 *  Lot « Listes par BM », lot 2 (décisions de Louis du 16/12/2026). Une liste
 *  a UNE campagne Flunter, dont le propriétaire est le BM de la liste, quelle
 *  que soit la personne qui envoie. Interrupteur `LISTES_PAR_BM` ÉTEINT : ce
 *  fichier n'est jamais appelé — la campagne reste celle de qui envoie.
 *
 *  QUAND UNE LISTE A DÉJÀ PLUSIEURS CAMPAGNES (envoyée par deux personnes
 *  avant l'allumage), CHOIX PRIS :
 *    · on GARDE celle du BM s'il en a une ; sinon la plus récemment envoyée,
 *      qui lui est confiée (dans le CRM, puis chez Flunter) ;
 *    · les AUTRES sont marquées « remplacées » (`remplaceeLe`) : le CRM n'y
 *      envoie plus rien et EN RETIRE les contacts de la liste (un retrait de
 *      contact, pas une suppression) — sinon deux personnes les appelleraient.
 *      La campagne elle-même reste chez Flunter : RIEN N'Y EST SUPPRIMÉ.
 *
 *  LE PROPRIÉTAIRE CHEZ FLUNTER : on le change (`PUT`), puis on RELIT — Flunter
 *  ignore le changement, sans erreur, si la clé n'est pas celle d'un manager.
 *  Pas confirmé : l'écran donne la consigne « Dans Flunter, campagne X →
 *  Propriétaire : Y », et l'on réessaie au prochain envoi.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { lireCampagneFlunter, utilisateurFlunter, type LecteurFlunter } from "@/lib/flunter/appels";
import { changerProprietaireCampagne, PAUSE_ENTRE_ECRITURES } from "@/lib/flunter/ecriture";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import { bmDe, listesParBmActives } from "@/lib/services/listes-actives";
import { nomComplet } from "@/lib/utils";

export type EtatCampagneDuBm = {
  /** Le BM de la liste, qui doit être propriétaire de la campagne. */
  bm: string;
  /** La campagne gardée (`null` tant que la liste n'a jamais été envoyée). */
  campagneId: string | null;
  /** Vide quand Flunter a confirmé ; sinon la consigne à suivre à la main. */
  consigne: string | null;
  /** Combien de campagnes de la liste viennent d'être marquées « remplacées ». */
  remplacees: number;
};

type Options = { lire?: LecteurFlunter; maintenant?: Date; pause?: number };

const attendre = (ms: number) => (ms > 0 ? new Promise<void>((fin) => setTimeout(fin, ms)) : Promise.resolve());

export const consigneProprietaire = (nomCampagne: string, bm: string) =>
  `Dans Flunter, campagne « ${nomCampagne} » → Propriétaire : ${bm}.`;

/**
 * Range les campagnes de la liste autour de celle du BM, et la lui confie chez
 * Flunter. Rend `null` interrupteur éteint, sans clé, ou sans BM. Ne crée
 * aucune campagne : c'est l'envoi qui le fait.
 */
export async function alignerCampagneSurLeBm(listeId: string, options: Options = {}): Promise<EtatCampagneDuBm | null> {
  if (!listesParBmActives() || refusFonctionEteinte("ENVOI_FLUNTER")) return null;
  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  if (!cle) return null;
  const lire = options.lire ?? (fetch as unknown as LecteurFlunter);
  const maintenant = options.maintenant ?? new Date();
  const pause = options.pause ?? PAUSE_ENTRE_ECRITURES;

  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { nom: true, proprietaireId: true, creeParId: true } });
  const bmId = liste ? bmDe(liste) : null;
  if (!liste || !bmId) return null;
  const bm = await db.utilisateur.findUnique({ where: { id: bmId }, select: { prenom: true, nom: true, email: true } });
  if (!bm) return null;
  const libelleBm = nomComplet(bm.prenom, bm.nom);

  const select = { id: true, utilisateurId: true, campagneUuid: true, proprietaireAligneLe: true, remplaceeLe: true } as const;
  const campagnes = await db.campagneFlunter.findMany({
    where: { listeId, remplaceeLe: null },
    orderBy: [{ dernierEnvoiLe: "desc" }, { creeLe: "desc" }],
    select,
  });
  // Celle du BM s'il en a une — même remplacée un jour (une seule par BM et
  // par liste, contrainte de la base) —, sinon la plus récemment envoyée,
  // qui lui est confiée.
  const duBm = await db.campagneFlunter.findUnique({ where: { listeId_utilisateurId: { listeId, utilisateurId: bmId } }, select });
  if (!duBm && campagnes.length === 0) return { bm: libelleBm, campagneId: null, consigne: null, remplacees: 0 };
  let gardee = duBm ?? campagnes[0];
  if (gardee.remplaceeLe) {
    gardee = await db.campagneFlunter.update({ where: { id: gardee.id }, data: { remplaceeLe: null }, select });
  }
  const autres = campagnes.filter((c) => c.id !== gardee.id);
  let remplacees = 0;
  if (autres.length > 0) {
    remplacees = (await db.campagneFlunter.updateMany({ where: { id: { in: autres.map((c) => c.id) }, remplaceeLe: null }, data: { remplaceeLe: maintenant } })).count;
  }
  if (gardee.utilisateurId !== bmId) {
    gardee = await db.campagneFlunter.update({
      where: { id: gardee.id },
      data: { utilisateurId: bmId, proprietaireAligneLe: null },
      select,
    });
  }
  if (gardee.proprietaireAligneLe) return { bm: libelleBm, campagneId: gardee.id, consigne: null, remplacees };

  // Chez Flunter : relire, changer si besoin, relire encore.
  const nomParDefaut = `CRM · ${liste.nom}`;
  const appelant = bm.email ? await utilisateurFlunter(lire, cle, bm.email) : null;
  if (!appelant?.succes || !appelant.donnees) {
    return { bm: libelleBm, campagneId: gardee.id, consigne: `${consigneProprietaire(nomParDefaut, libelleBm)} (${libelleBm} n'a pas de compte Flunter à son adresse.)`, remplacees };
  }
  const avant = await lireCampagneFlunter(lire, cle, gardee.campagneUuid);
  await attendre(pause);
  const nomCampagne = (avant.succes && avant.donnees?.nom) || nomParDefaut;
  let confirme = avant.succes && avant.donnees?.proprietaireUuid === appelant.donnees;
  if (!confirme) {
    const change = await changerProprietaireCampagne(lire, cle, gardee.campagneUuid, nomCampagne, appelant.donnees);
    await attendre(pause);
    if (change.succes) {
      const apres = await lireCampagneFlunter(lire, cle, gardee.campagneUuid);
      await attendre(pause);
      confirme = apres.succes && apres.donnees?.proprietaireUuid === appelant.donnees;
    }
  }
  if (confirme) {
    await db.campagneFlunter.update({ where: { id: gardee.id }, data: { proprietaireAligneLe: maintenant } });
    return { bm: libelleBm, campagneId: gardee.id, consigne: null, remplacees };
  }
  return { bm: libelleBm, campagneId: gardee.id, consigne: consigneProprietaire(nomCampagne, libelleBm), remplacees };
}

/** Ce que la page d'une liste montre de sa campagne (interrupteur allumé seulement). */
export async function lireCampagneDuBm(listeId: string): Promise<{ bm: string; aligne: boolean; nom: string } | null> {
  if (!listesParBmActives()) return null;
  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { nom: true, proprietaireId: true, creeParId: true } });
  const bmId = liste ? bmDe(liste) : null;
  if (!liste || !bmId) return null;
  const campagne = await db.campagneFlunter.findFirst({ where: { listeId, utilisateurId: bmId, remplaceeLe: null }, select: { proprietaireAligneLe: true } });
  if (!campagne) return null;
  const bm = await db.utilisateur.findUnique({ where: { id: bmId }, select: { prenom: true, nom: true } });
  return { bm: bm ? nomComplet(bm.prenom, bm.nom) : "le BM", aligne: campagne.proprietaireAligneLe !== null, nom: `CRM · ${liste.nom}` };
}
