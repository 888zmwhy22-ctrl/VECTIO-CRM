/**
 * =============================================================================
 *  Service — Le retour de Flunter sur les contacts du CRM (10/12/2026)
 * =============================================================================
 *  Décision de Louis : le CRM devient la VUE DE PILOTAGE qui reflète l'état
 *  Flunter d'un lead. Après chaque import d'appels (bouton ou relecture
 *  automatique), pour chaque contact qui vient de recevoir un appel :
 *
 *    · LE MIROIR (`contacts_flunter`) : issue du dernier appel, nombre
 *      d'appels Flunter, date du dernier, statut du lead lu chez Flunter.
 *      Une copie technique, comme les tables financières (règle 26) : ni
 *      archivée, ni journalisée, réécrite à chaque relecture.
 *
 *    · LE STATUT DU CONTACT dans le CRM : le statut du lead Flunter, par la
 *      correspondance RÉGLÉE (Administration › Aide à l'appel, sinon déduite
 *      du libellé, `statuts.ts`) ; à défaut, celui que pose l'issue du dernier
 *      appel — exactement comme un résultat saisi dans le Mode appel
 *      (`ISSUES_APPEL.statutContact`). Écrit au journal (règle 9), avec le
 *      droit de modifier la fiche (règle 15) ; refusé, rien ne change et le
 *      bilan le compte. Un contact OPPOSÉ ne bouge jamais (règle 4).
 *
 *  LE NOMBRE D'APPELS se COMPTE dans la base — les appels Flunter consignés
 *  sur la fiche, tous appelants — plutôt que de s'incrémenter : relire la
 *  même fenêtre ne peut pas le gonfler.
 *
 *  La transcription et son résumé ne passent pas par ici : depuis le
 *  15/12/2026, ils sont gardés sur l'ÉCHANGE importé (`flunter.ts`), jamais
 *  sur ce miroir. L'enregistrement n'est même pas lu (règle 25, `appels.ts`).
 * =============================================================================
 */

import { statutApresIssue } from "@/lib/business";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { lireContactFlunter, type AppelFlunter, type LecteurFlunter } from "@/lib/flunter/appels";
import { issueDeLAppel, libelleResultatFlunter } from "@/lib/flunter/issues";
import { enregistrerReferentielsFlunter, lireLibellesFlunter } from "@/lib/services/flunter-referentiels";
import type { LecteurFlunter as Lecteur } from "@/lib/flunter/appels";
import { lirePreferencesFlunter } from "@/lib/flunter/preferences";
import { leadDitDeLInteret, libelleStatutFlunter, statutDuLead, statutParDefaut } from "@/lib/flunter/statuts";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { contactVisible, estConnecte, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import { estContactLibre } from "@/lib/services/contacts";
import { ISSUES_APPEL } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { journaliserModification } from "@/lib/services/journal";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";

/** Au plus autant de contacts relus chez Flunter par import (limite de 2 500 requêtes par heure). */
export const CONTACTS_RELUS_MAX = 100;

export type BilanRetourFlunter = { contactsRelus: number; statutsMisAJour: number; statutsRefuses: number };

type Options = { lire: LecteurFlunter; cle: string; maintenant: Date; pause: number; source: string };

const attendre = (ms: number) => (ms > 0 ? new Promise<void>((fin) => setTimeout(fin, ms)) : Promise.resolve());

/**
 * Reflète l'état Flunter des contacts qui viennent d'être appelés.
 * `appelsParContact` : pour chaque contact, ses appels importés à l'instant.
 */
export async function refleterEtatFlunter(
  appelsParContact: ReadonlyMap<string, readonly AppelFlunter[]>,
  correspondancesIssues: { reglees: ReadonlyMap<number, string | null>; libelles: ReadonlyMap<number, string> },
  contexte: Contexte,
  options: Options,
): Promise<BilanRetourFlunter> {
  const bilan: BilanRetourFlunter = { contactsRelus: 0, statutsMisAJour: 0, statutsRefuses: 0 };
  if (appelsParContact.size === 0) return bilan;

  const reglesStatuts = new Map((await db.statutFlunter.findMany()).map((l) => [l.cleFlunter, l.statutContact]));
  let libellesStatuts: Map<string, string> | null = null;
  const libelles = async () => {
    if (libellesStatuts) return libellesStatuts;
    const lues = await lirePreferencesFlunter(options.lire, options.cle);
    libellesStatuts = new Map(lues.succes ? lues.donnees.statuts.map((s) => [s.cle, s.libelle]) : []);
    if (lues.succes) await enregistrerReferentielsFlunter(lues.donnees, options.maintenant);
    return libellesStatuts;
  };

  const ids = [...appelsParContact.keys()].slice(0, CONTACTS_RELUS_MAX);
  const miroirs = new Map((await db.contactFlunter.findMany({ where: { contactId: { in: ids } } })).map((m) => [m.contactId, m]));

  for (const contactId of ids) {
    const appels = [...(appelsParContact.get(contactId) ?? [])].sort((a, b) => a.le.getTime() - b.le.getTime());
    const dernier = appels.at(-1);
    if (!dernier) continue;
    const miroir = miroirs.get(contactId);
    const flunterUuid = miroir?.flunterUuid ?? dernier.contactUuid;

    // Le statut du lead : lu sur le contact Flunter, s'il le porte.
    let statutFlunter = miroir?.statutFlunter ?? null;
    if (flunterUuid) {
      const lu = await lireContactFlunter(options.lire, options.cle, flunterUuid);
      await attendre(options.pause);
      if (lu) {
        bilan.contactsRelus += 1;
        if (lu.statut) statutFlunter = lu.statut;
      }
    }

    const appelsFlunter = await db.activite.count({ where: { ...ACTIF, contactId, sourceExterne: options.source } });
    const dernierLe = miroir?.dernierAppelFlunterLe && miroir.dernierAppelFlunterLe > dernier.le ? miroir.dernierAppelFlunterLe : dernier.le;
    const estLePlusRecent = dernierLe === dernier.le;
    const miroirLu = {
      statutFlunter,
      issueFlunter: estLePlusRecent ? dernier.issue : (miroir?.issueFlunter ?? null),
      appelsFlunter,
      dernierAppelFlunterLe: dernierLe,
      reluLe: options.maintenant,
    };
    if (miroir) await db.contactFlunter.update({ where: { contactId }, data: miroirLu });
    else if (flunterUuid) await db.contactFlunter.create({ data: { contactId, flunterUuid, creeLe: options.maintenant, ...miroirLu } });

    // Le statut du contact dans le CRM.
    const parLeLead =
      statutFlunter && !reglesStatuts.has(statutFlunter)
        ? statutDuLead(statutFlunter, reglesStatuts, await libelles())
        : statutDuLead(statutFlunter, reglesStatuts);
    const issue = estLePlusRecent ? issueDeLAppel(dernier, correspondancesIssues.reglees, correspondancesIssues.libelles) : null;
    // Un résultat qui n'est pas une issue du Mode appel (« Numéro invalide »,
    // « Intéressé ») range quand même le contact, d'après son libellé — sauf
    // s'il est RÉGLÉ dans Administration (« aucune » veut dire ne rien changer).
    const libelleIssue = dernier.issue !== null ? correspondancesIssues.libelles.get(dernier.issue) : undefined;
    const parLibelle =
      estLePlusRecent && !issue && dernier.issue !== null && !correspondancesIssues.reglees.has(dernier.issue) && libelleIssue
        ? statutParDefaut(libelleIssue)
        : null;
    const parLIssue = issue ? (ISSUES_APPEL.find((entree) => entree.valeur === issue)?.statutContact || null) : parLibelle;
    // LE PLUS PRÉCIS L'EMPORTE (10/12/2026) : un statut de lead parlant
    // (« Warm lead », « Perdu ») prime ; un statut qui ne dit qu'« on a
    // appelé » (« En cours » → Contacté) cède au résultat du dernier appel —
    // « Pas de réponse » fait « Ne répond pas ».
    // 22/12/2026 : un lead qui dit de l'intérêt (« Warm lead »…) fait
    // désormais « Contacté », mais reste PARLANT : il garde la priorité.
    const leadParlant =
      parLeLead !== null &&
      (parLeLead !== "CONTACTE" ||
        leadDitDeLInteret(statutFlunter, reglesStatuts, statutFlunter && !reglesStatuts.has(statutFlunter) ? await libelles() : new Map()));
    const voulu = leadParlant ? parLeLead : (parLIssue ?? parLeLead);
    if (!voulu) continue;

    const actuel = await db.contact.findUnique({ where: { id: contactId }, include: SOCIETES_DU_CONTACT });
    // Jamais vers le bas (18/12/2026) : Flunter ne fait pas redescendre un
    // « Rencontré » confirmé dans le CRM.
    if (!actuel || actuel.optOut || actuel.archiveLe || actuel.supprimeLe || !statutApresIssue(voulu, actuel.statut)) continue;
    const refus = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
    if (refus) {
      bilan.statutsRefuses += 1;
      continue;
    }
    await db.$transaction(async (transaction) => {
      // Relue DANS la transaction : c'est elle que le journal compare (règle 9).
      const avant = await transaction.contact.findUniqueOrThrow({ where: { id: contactId } });
      if (avant.statut === voulu || avant.optOut) return;
      const apres = await transaction.contact.update({ where: { id: contactId }, data: { statut: voulu } });
      await journaliserModification(transaction, "CONTACT", contactId, avant, apres, contexte);
      bilan.statutsMisAJour += 1;
    });
  }
  return bilan;
}



export type VueFlunterContact = {
  statut: string | null;
  dernierResultat: string | null;
  appels: number;
  dernierAppelLe: Date | null;
  reluLe: Date | null;
};

/**
 * La carte « Flunter » de la fiche d'un contact : ce que Flunter dit de lui.
 * Se lit comme sa fiche (règle 17, même règle que « Avant d'appeler ») ;
 * `null` quand la connexion est éteinte, la fiche invisible ou le contact
 * inconnu de Flunter — la carte n'apparaît alors pas.
 */
export async function lireFlunterDuContact(
  contactId: string,
  contexte: Contexte,
  options: { lire?: Lecteur; cle?: string | null; maintenant?: Date; forcer?: boolean } = {},
): Promise<VueFlunterContact | null> {
  if (refusFonctionEteinte("CONNEXION_FLUNTER")) return null;
  const [contact, perimetre, miroir] = await Promise.all([
    db.contact.findUnique({ where: { id: contactId, supprimeLe: null }, select: { id: true, proprietaireId: true, compteId: true, ...SOCIETES_DU_CONTACT } }),
    perimetreDe(contexte),
    db.contactFlunter.findUnique({ where: { contactId } }),
  ]);
  if (!contact || !miroir) return null;
  if (!contactVisible(perimetre, contact) && !(estConnecte(perimetre) && (await estContactLibre(contact)))) return null;
  if (miroir.reluLe === null && miroir.appelsFlunter === 0 && miroir.statutFlunter === null) return null;

  // LE LIBELLÉ EXACT DE FLUNTER (10/12/2026) : le cache, relu d'abord s'il
  // ne connaît pas ce résultat ; puis le libellé gardé par une correspondance
  // réglée ; jamais un numéro (« Résultat Flunter » en dernier recours).
  const [statutRegle, issueReglee, libelles] = await Promise.all([
    miroir.statutFlunter ? db.statutFlunter.findUnique({ where: { cleFlunter: miroir.statutFlunter } }) : null,
    miroir.issueFlunter !== null ? db.issueFlunter.findUnique({ where: { valeurFlunter: miroir.issueFlunter } }) : null,
    lireLibellesFlunter({ issues: [miroir.issueFlunter], statuts: [miroir.statutFlunter] }, options),
  ]);
  if (issueReglee && !libelles.issues.has(issueReglee.valeurFlunter)) libelles.issues.set(issueReglee.valeurFlunter, issueReglee.libelleFlunter);
  return {
    statut: miroir.statutFlunter
      ? libelleStatutFlunter(miroir.statutFlunter, libelles.statuts.get(miroir.statutFlunter) ?? statutRegle?.libelleFlunter ?? null)
      : null,
    dernierResultat: libelleResultatFlunter(miroir.issueFlunter, libelles.issues),
    appels: miroir.appelsFlunter,
    dernierAppelLe: miroir.dernierAppelFlunterLe,
    reluLe: miroir.reluLe,
  };
}
