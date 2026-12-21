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
import { contactVisible, estDansPerimetre, filtreContacts, SOCIETES_DU_CONTACT, type Perimetre } from "@/lib/perimetre";
import { CLAUSE_CONTACT_LIBRE } from "@/lib/prospection";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { motsDeRecherche } from "@/lib/utils";
import type { Prisma } from "@/generated/prisma/client";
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

/**
 * LA SEULE APPLICATION DU MASQUE (règle 97) : la décision ci-dessus, puis
 * `masquerCoordonnees`. Toute lecture qui rend un contact passe ICI — liste,
 * fiche, carte et liste du Mode appel, export, API —, jamais par un masque
 * posé à la main à côté. `masques` dit lesquels l'ont été (`coordonneesMasquees`).
 */
export async function selonLeLecteur<T extends ContactAJuger>(
  contacts: readonly T[],
  perimetre: Perimetre,
): Promise<{ contacts: T[]; masques: Set<string> }> {
  const voit = await coordonneesVisiblesPour(contacts, perimetre);
  const masques = new Set<string>();
  const rendus = contacts.map((contact) => {
    if (voit.has(contact.id)) return contact;
    masques.add(contact.id);
    return masquerCoordonnees(contact);
  });
  return { contacts: rendus, masques };
}

/** Raccourci : la même application, depuis un contexte. */
export async function avecCoordonneesSelonLecteur<T extends ContactAJuger>(contacts: readonly T[], contexte: Contexte): Promise<T[]> {
  return (await selonLeLecteur(contacts, await perimetreDe(contexte))).contacts;
}

/** Au-delà, on ne juge pas contact par contact : on se replie sur ses fiches. */
const PLAFOND_RECHERCHE_EMAIL = 5_000;

/**
 * LA RECHERCHE PAR EMAIL SUIT LE MASQUE (règle 97) : on masque l'email d'un
 * contact suivi par un collègue, on ne doit donc pas pouvoir le CONFIRMER en le
 * tapant. Quand la saisie contient un mot à « @ », les contacts qui répondent à
 * la recherche et dont le lecteur ne voit PAS les coordonnées sont écartés —
 * jugés par `coordonneesVisiblesPour`, la même décision que le masque, jamais
 * une seconde expression. Sans « @ », rien ne change : le contact reste
 * trouvable par son nom. Au-delà du plafond (« @gmail.com »), on se replie sur
 * ses propres fiches plutôt que de laisser passer : refuser, jamais fuir.
 *
 * Le DÉDOUBLONNAGE (`verifierEmailLibre`, règle 17) ne passe pas ici : il
 * continue de dire « email déjà pris, suivi par X ».
 */
export async function clauseRechercheEmailSelonLecteur(
  recherche: string | null | undefined,
  clauseDeLaRecherche: Prisma.ContactWhereInput,
  perimetre: Perimetre,
): Promise<Prisma.ContactWhereInput> {
  if (perimetre.total || !motsDeRecherche(recherche).some((mot) => mot.includes("@"))) return {};
  const candidats = await db.contact.findMany({
    // Jamais un `NOT (filtre)` : il vaut NULL sur une fiche sans porteur, et
    // ferait disparaître les libres déjà rencontrés (piège d'AGENTS.md).
    where: clauseDeLaRecherche,
    orderBy: { id: "asc" },
    take: PLAFOND_RECHERCHE_EMAIL + 1,
    select: { id: true, proprietaireId: true, compteId: true, ...SOCIETES_DU_CONTACT },
  });
  if (candidats.length > PLAFOND_RECHERCHE_EMAIL) return filtreContacts(perimetre);
  const voit = await coordonneesVisiblesPour(candidats, perimetre);
  const ecartes = candidats.filter((contact) => !voit.has(contact.id)).map((contact) => contact.id);
  return ecartes.length > 0 ? { id: { notIn: ecartes } } : {};
}
