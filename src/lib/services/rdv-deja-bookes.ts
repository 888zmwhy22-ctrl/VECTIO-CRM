/**
 * =============================================================================
 *  LES RENDEZ-VOUS DÉJÀ BOOKÉS D'UN CONTACT — la détection du doublon
 *  (19/12/2026, décision de Louis).
 * =============================================================================
 *
 *  Une seule détection pour les deux portes qui créent un P+ depuis un outil
 *  extérieur — le rendez-vous Outlook (`rdv-outlook.ts`, et le lien d'un
 *  invité) et le rendez-vous pris via Flunter (`rdv-flunter.ts`) — et pour
 *  les deux cartes de Ma journée qui les montrent (règle 21).
 *
 *  - LIRE : `rdvBookesDesContacts`, les P+ non annulés des contacts (tout
 *    rendez-vous business, règle 33 : saisi à la main, venu de Flunter ou
 *    d'Outlook). L'appelant ne passe que des contacts qu'il voit (règle 17) :
 *    leurs échanges se lisent comme leur fiche.
 *  - JUGER : `rdvProche`, pure — un P+ à `FENETRE_DEJA_CONSIGNE_MS` près,
 *    à quelques minutes comme à la même heure.
 *  - DEMANDER : `doublonAConfirmer`, le refus qui NOMME le rendez-vous
 *    existant (date, objet) et qui cède à « consigner quand même » : deux
 *    vrais rendez-vous le même jour restent possibles, jamais en silence.
 *
 *  Rien n'est stocké (règle 20) : tout se relit à l'affichage et à l'envoi.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { formaterDateHeure, nomComplet } from "@/lib/utils";
import type { EchecService } from "@/lib/services/contexte";

/** « La même date » d'un P+ déjà saisi : à un jour près (fuseau, heure tapée de mémoire). */
export const FENETRE_DEJA_CONSIGNE_MS = 24 * 60 * 60 * 1000;

/** Au plus autant de rendez-vous déjà bookés sous une ligne d'une carte. */
export const RDV_BOOKES_MAX = 3;

/** Un P+ déjà dans la fiche d'un contact. `proche` : à mettre en évidence. */
export type RdvBooke = { id: string; le: Date; sujet: string; par: string | null; proche: boolean };

/** « À un jour près » : la fenêtre du doublon, écrite une fois. */
export function estProche(le: Date, date: Date): boolean {
  return Math.abs(le.getTime() - date.getTime()) <= FENETRE_DEJA_CONSIGNE_MS;
}

/**
 * LE JUGEMENT, pur : le P+ le plus proche de `date` dans la fenêtre, ou
 * `null`. La carte (pré-marquage) et la consignation (confirmation) le lisent.
 */
export function rdvProche<T extends { le: Date }>(bookes: readonly T[], date: Date): T | null {
  let retenu: T | null = null;
  for (const rdv of bookes) {
    if (!estProche(rdv.le, date)) continue;
    if (!retenu || Math.abs(rdv.le.getTime() - date.getTime()) < Math.abs(retenu.le.getTime() - date.getTime())) retenu = rdv;
  }
  return retenu;
}

/**
 * Les P+ déjà dans la fiche de ces contacts, sauf ANNULÉS — un rendez-vous
 * annulé puis repris n'est pas un doublon. Qui les suit : leur auteur.
 */
export async function rdvBookesDesContacts(contactIds: string[]): Promise<Map<string, RdvBooke[]>> {
  const parContact = new Map<string, RdvBooke[]>();
  const ids = [...new Set(contactIds)];
  if (ids.length === 0) return parContact;
  const pPlus = await db.activite.findMany({
    where: {
      contactId: { in: ids },
      etapeBusiness: "P_PLUS",
      OR: [{ etatRendezVous: null }, { etatRendezVous: { not: "ANNULE" } }],
      archiveLe: null,
      supprimeLe: null,
    },
    select: { id: true, contactId: true, dateActivite: true, sujet: true, auteur: { select: { prenom: true, nom: true } } },
    orderBy: [{ dateActivite: "asc" }, { id: "asc" }],
  });
  for (const p of pPlus) {
    if (!p.contactId) continue;
    const liste = parContact.get(p.contactId) ?? [];
    liste.push({
      id: p.id,
      le: p.dateActivite,
      sujet: p.sujet,
      par: p.auteur ? nomComplet(p.auteur.prenom, p.auteur.nom) : null,
      proche: false,
    });
    parContact.set(p.contactId, liste);
  }
  return parContact;
}

/**
 * Ce qu'une carte montre sous une ligne : les plus proches de `autour`
 * d'abord, `RDV_BOOKES_MAX` au plus (le reste compté). `proche` met en
 * évidence le doublon probable — dans la fenêtre de `autour` (`rdvProche`),
 * ou, avec `aVenirDepuis`, tout rendez-vous encore à venir : un RDV pris via
 * Flunter n'a pas encore de date, un rendez-vous déjà planifié est alors
 * presque toujours le même.
 */
export function bookesAffiches(
  bookes: readonly RdvBooke[],
  options: { autour: Date; aVenirDepuis?: Date },
): { bookes: RdvBooke[]; autres: number } {
  const { autour, aVenirDepuis } = options;
  const ecart = (rdv: RdvBooke) => Math.abs(rdv.le.getTime() - autour.getTime());
  const tries = [...bookes]
    .sort((a, b) => ecart(a) - ecart(b))
    .map((rdv) => ({ ...rdv, proche: estProche(rdv.le, autour) || (!!aVenirDepuis && rdv.le >= aVenirDepuis) }));
  return { bookes: tries.slice(0, RDV_BOOKES_MAX), autres: Math.max(0, tries.length - RDV_BOOKES_MAX) };
}

/**
 * LA CONFIRMATION DU DOUBLON, dans le service (règle 15) : `null` si rien ne
 * s'approche de `date`, ou si la personne a confirmé (`confirmerDoublon`) ;
 * sinon un refus qui NOMME le rendez-vous existant et que l'écran transforme
 * en « consigner quand même ? ».
 */
export async function doublonAConfirmer(
  contactId: string,
  date: Date,
  confirmerDoublon: boolean | undefined,
): Promise<EchecService | null> {
  if (confirmerDoublon) return null;
  const proche = rdvProche((await rdvBookesDesContacts([contactId])).get(contactId) ?? [], date);
  if (!proche) return null;
  return {
    succes: false,
    code: "ETAT",
    message: `Un rendez-vous existe déjà le ${formaterDateHeure(proche.le)} (« ${proche.sujet} ») : consigner quand même ?`,
    rdvExistant: { id: proche.id, le: proche.le, sujet: proche.sujet },
  };
}

/** « AAAA-MM-JJTHH:mm » en heure locale : la date d'un P+ saisie à l'écran. */
export function dateSaisie(valeur: string): Date {
  const [jour, heure] = valeur.split("T");
  const [a, m, j] = jour.split("-").map(Number);
  const [h, min] = (heure ?? "00:00").split(":").map(Number);
  return new Date(a, m - 1, j, h, min);
}
