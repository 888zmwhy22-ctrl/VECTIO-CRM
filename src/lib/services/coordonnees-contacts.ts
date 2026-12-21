/**
 * =============================================================================
 *  Qui voit les COORDONNÉES d'un contact (21/12/2026, lot « Territoires »,
 *  partie C) — une seule décision, lue partout
 * =============================================================================
 *  La VISIBILITÉ d'un contact s'ouvre à toute sa société (règles 17 et 81) :
 *  nom, poste, entreprise, qui le suit, le contexte du compte. Ses
 *  COORDONNÉES — email, téléphones, LinkedIn, notes — non : elles restent à
 *  qui le porte. Même modèle que le salaire (règle 19) : UNE fonction décide,
 *  le SERVICE vide la charge utile (fiche, liste, carte et liste du Mode
 *  appel, export, API), jamais l'écran.
 *
 *  Le lecteur voit les coordonnées :
 *    · de ses fiches — sa pyramide et ses sociétés, un accès partagé au
 *      compte (règle 32), tout pour un périmètre total (`contactVisible`) ;
 *    · d'un contact LIBRE (`CLAUSE_CONTACT_LIBRE`), sauf s'il a déjà été
 *      rencontré par quelqu'un hors de sa pyramide (membre d'une liste
 *      « Déjà rencontré » d'un autre, règle 79).
 *  Masquées dans tous les autres cas : suivi par un autre BM, chez un client
 *  sans lui appartenir, déjà rencontré par un autre.
 *
 *  L'ÉCRITURE NE BOUGE PAS : modifier reste au périmètre
 *  (`exigerDroitSurFiche`, règle 15) ; ce fichier ne décide que d'une lecture.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { contactVisible, estDansPerimetre, type Perimetre } from "@/lib/perimetre";
import { CLAUSE_CONTACT_LIBRE } from "@/lib/prospection";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { masquerCoordonnees } from "@/lib/services/masque-coordonnees";
import { perimetreDe } from "@/lib/services/perimetre";

const TAILLE_PAQUET = 2_000;

/** Ce qu'il faut avoir lu d'un contact pour décider. */
export type ContactAJuger = {
  id: string;
  proprietaireId: string | null;
  compteId?: string | null;
  societes: readonly { societeCode: string }[];
};

/**
 * LE JUGEMENT, pur : `possede` (sa fiche, au sens de `contactVisible`),
 * `libre`, et qui l'a déjà rencontré (les BM de ses listes « Déjà rencontré »).
 */
export function voitLesCoordonnees(
  perimetre: Perimetre,
  faits: { possede: boolean; libre: boolean; rencontrePar: readonly (string | null)[] },
): boolean {
  if (perimetre.total || faits.possede) return true;
  if (!faits.libre) return false;
  const soi = perimetre.soi ?? null;
  return faits.rencontrePar.every((id) => id === soi || estDansPerimetre(perimetre, id));
}

/**
 * LA DÉCISION, EN LOT : parmi ces contacts, ceux dont le lecteur voit les
 * coordonnées. Deux lectures au plus (les libres, les « déjà rencontré »),
 * et seulement pour les contacts qui ne sont pas déjà à lui.
 */
export async function coordonneesVisibles(contacts: readonly ContactAJuger[], contexte: Contexte): Promise<Set<string>> {
  const perimetre = await perimetreDe(contexte);
  return coordonneesVisiblesPour(contacts, perimetre);
}

export async function coordonneesVisiblesPour(contacts: readonly ContactAJuger[], perimetre: Perimetre): Promise<Set<string>> {
  if (perimetre.total) return new Set(contacts.map((contact) => contact.id));
  const visibles = new Set<string>();
  const aJuger: string[] = [];
  for (const contact of contacts) {
    if (contactVisible(perimetre, contact)) visibles.add(contact.id);
    else if (!contact.proprietaireId) aJuger.push(contact.id);
  }
  for (let debut = 0; debut < aJuger.length; debut += TAILLE_PAQUET) {
    const paquet = aJuger.slice(debut, debut + TAILLE_PAQUET);
    const [libres, rencontres] = await Promise.all([
      db.contact.findMany({ where: { id: { in: paquet }, ...CLAUSE_CONTACT_LIBRE }, select: { id: true } }),
      db.contactDansListe.findMany({
        where: { contactId: { in: paquet }, liste: { is: { role: ROLE_DEJA_RENCONTRE } } },
        orderBy: { ajouteLe: "asc" },
        select: { contactId: true, liste: { select: { proprietaireId: true, creeParId: true } } },
      }),
    ]);
    const rencontrePar = new Map<string, (string | null)[]>();
    for (const membre of rencontres) {
      rencontrePar.set(membre.contactId, [...(rencontrePar.get(membre.contactId) ?? []), membre.liste.proprietaireId ?? membre.liste.creeParId]);
    }
    for (const { id } of libres) {
      if (voitLesCoordonnees(perimetre, { possede: false, libre: true, rencontrePar: rencontrePar.get(id) ?? [] })) visibles.add(id);
    }
  }
  return visibles;
}

/** Les contacts, coordonnées vidées pour ceux que le lecteur ne voit pas — la seule façon de les rendre. */
export async function avecCoordonneesSelonLecteur<T extends ContactAJuger>(contacts: readonly T[], contexte: Contexte): Promise<T[]> {
  const voit = await coordonneesVisibles(contacts, contexte);
  return contacts.map((contact) => (voit.has(contact.id) ? contact : masquerCoordonnees(contact)));
}
