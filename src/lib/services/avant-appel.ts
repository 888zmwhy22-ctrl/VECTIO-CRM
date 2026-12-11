/**
 * =============================================================================
 *  Service — « Avant d'appeler » (carte du contact dans le mode appel)
 * =============================================================================
 *  Décision de Louis du 08/12/2026 : tout savoir avant de composer. LECTURE
 *  SEULE, sans IA ni réseau, calculé à l'affichage (règle 20) :
 *    - les TENTATIVES : les appels déjà consignés sur le contact ;
 *    - les TROIS DERNIERS ÉCHANGES avec lui : date, qui, résultat, première
 *      ligne de la note, et un lien vers l'historique complet ;
 *    - le DERNIER ÉCHANGE AVEC SON COMPTE, avec un AUTRE contact, par
 *      n'importe quel collègue.
 *
 *  QUI VOIT QUOI : le contact se lit comme sa fiche (`lireFicheContact` :
 *  périmètre, ou contact libre d'un compte libre, règle 17). Sur le compte,
 *  l'AUTEUR d'un échange est toujours nommé — savoir qu'un collègue y est
 *  passé est ce qui évite le double appel (règle 54) —, l'interlocuteur ne
 *  l'est que si sa fiche se lit de même ; sinon « un autre interlocuteur ».
 *  Une note (type NOTE) n'est pas un échange, et rien de futur n'est compté.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { compterTentatives, resumerEchange, type EchangeResume } from "@/lib/avant-appel";
import { contactVisible, estConnecte, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { estContactLibre } from "@/lib/services/contacts";
import { perimetreDe } from "@/lib/services/perimetre";
import { nomComplet } from "@/lib/utils";

/** Combien d'échanges du contact la carte montre. */
export const ECHANGES_AVANT_APPEL = 3;

export type AvantAppel = {
  tentatives: { nombre: number; derniereLe: Date | null };
  echanges: EchangeResume[];
  /** Plus d'échanges que ceux montrés : la carte offre « tout voir ». */
  autresEchanges: number;
  compte: {
    nom: string;
    /** Nom de l'interlocuteur, ou `null` s'il n'est pas lisible par qui appelle. */
    interlocuteur: string | null;
    /** Le prénom du collègue qui a mené l'échange (« avec Paul »). */
    par: string | null;
    echange: EchangeResume;
  } | null;
};

const CHAMPS_ECHANGE = {
  id: true,
  type: true,
  dateActivite: true,
  issueAppel: true,
  etapeBusiness: true,
  etatRendezVous: true,
  compteRendu: true,
  auteur: { select: { prenom: true, nom: true } },
} as const;

export async function lireAvantAppel(
  contactId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<AvantAppel>> {
  const [contact, perimetre] = await Promise.all([
    db.contact.findUnique({
      where: { id: contactId, supprimeLe: null },
      select: {
        id: true,
        proprietaireId: true,
        ...SOCIETES_DU_CONTACT,
        compteId: true,
        compte: { select: { id: true, nom: true } },
      },
    }),
    perimetreDe(contexte),
  ]);
  if (!contact) return echecIntrouvable("Ce contact n'existe plus.");
  // Même règle que la fiche du contact (règle 17) ; un refus est un « introuvable » (règle 10).
  if (!contactVisible(perimetre, contact) && !(estConnecte(perimetre) && (await estContactLibre(contact)))) {
    return echecIntrouvable("Ce contact n'existe plus.");
  }

  const echangesPasses = { ...ACTIF, type: { not: "NOTE" }, dateActivite: { lte: maintenant } };
  const [appels, derniers, total, surLeCompte] = await Promise.all([
    db.activite.findMany({ where: { ...echangesPasses, contactId, type: "APPEL" }, select: { type: true, dateActivite: true } }),
    db.activite.findMany({
      where: { ...echangesPasses, contactId },
      orderBy: [{ dateActivite: "desc" }, { id: "desc" }],
      take: ECHANGES_AVANT_APPEL,
      select: CHAMPS_ECHANGE,
    }),
    db.activite.count({ where: { ...echangesPasses, contactId } }),
    contact.compteId
      ? db.activite.findFirst({
          // Un AUTRE contact du même compte : ce qui vient d'être dit à
          // celui-ci est déjà dans ses trois derniers échanges.
          where: { ...echangesPasses, contact: { is: { compteId: contact.compteId, ...ACTIF } }, NOT: { contactId } },
          orderBy: [{ dateActivite: "desc" }, { id: "desc" }],
          select: {
            ...CHAMPS_ECHANGE,
            contact: { select: { id: true, prenom: true, nom: true, proprietaireId: true, compteId: true, ...SOCIETES_DU_CONTACT } },
          },
        })
      : Promise.resolve(null),
  ]);

  let compte: AvantAppel["compte"] = null;
  if (surLeCompte && contact.compte) {
    const autre = surLeCompte.contact;
    const lisible =
      !!autre && (contactVisible(perimetre, autre) || (estConnecte(perimetre) && (await estContactLibre(autre))));
    compte = {
      nom: contact.compte.nom,
      interlocuteur: autre && lisible ? nomComplet(autre.prenom, autre.nom) : null,
      par: surLeCompte.auteur?.prenom ?? null,
      echange: resumerEchange(surLeCompte),
    };
  }

  return reussite({
    tentatives: compterTentatives(appels),
    echanges: derniers.map(resumerEchange),
    autresEchanges: Math.max(0, total - derniers.length),
    compte,
  });
}
