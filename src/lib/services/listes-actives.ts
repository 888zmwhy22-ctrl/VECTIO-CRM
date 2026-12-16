/**
 * =============================================================================
 *  Service — une seule liste active par contact (lot « Listes par BM »)
 * =============================================================================
 *  Lit, pour des centaines de contacts d'un coup, ce que la règle pure
 *  (`src/lib/listes-actives.ts`) a besoin de savoir, puis la rend contact par
 *  contact. TOUTES les portes d'entrée dans une liste l'appellent : case et
 *  ajout en masse (`refusDEntreeEnMasse`), déplacement, liste depuis une
 *  sélection, import, répartition. Écrite une fois : une porte qui la
 *  recopierait finirait par l'oublier.
 *
 *  Interrupteur `LISTES_PAR_BM` : éteint, rien n'est refusé (comportement
 *  d'avant). Aucun droit ici : c'est la porte de l'appelant qui l'a vérifié.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { fonctionActive } from "@/lib/interrupteurs";
import { libelleBm, refusDeChevauchement, type ListeOccupee, type SituationContact } from "@/lib/listes-actives";
import { nomComplet } from "@/lib/utils";

/** Une liste ACTIVE : ordinaire (pas « Déjà rencontré ») et non terminée. */
export const CLAUSE_LISTE_ACTIVE = { role: null, termineeLe: null } as const;

/**
 * Le BM d'une liste : son `proprietaireId`, sinon celui qui l'a créée — la
 * reprise de la migration, et la règle pour une ligne écrite sans BM.
 */
export function bmDe(liste: { proprietaireId: string | null; creeParId: string | null }): string | null {
  return liste.proprietaireId ?? liste.creeParId;
}

/** La règle s'applique-t-elle ici ? */
export function listesParBmActives(): boolean {
  return fonctionActive("LISTES_PAR_BM");
}

const PAQUET = 2_000;

/** Le libellé de chaque BM : son nom, et ses sociétés (sauf le Groupe). */
export async function libellesDesBm(ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const voulus = [...new Set(ids.filter((id): id is string => !!id))];
  if (voulus.length === 0) return new Map();
  const personnes = await db.utilisateur.findMany({
    where: { id: { in: voulus } },
    select: {
      id: true,
      prenom: true,
      nom: true,
      societes: { orderBy: { societeCode: "asc" }, select: { societe: { select: { nom: true, couvreLeGroupe: true } } } },
    },
  });
  return new Map(
    personnes.map((p) => [
      p.id,
      libelleBm(
        nomComplet(p.prenom, p.nom),
        p.societes.filter(({ societe }) => !societe.couvreLeGroupe).map(({ societe }) => societe.nom),
      ),
    ]),
  );
}

/**
 * La situation de chaque contact au regard des listes actives, la liste
 * visée et celle qu'il quitte mises à part.
 */
export async function situationsDesContacts(
  contactIds: readonly string[],
  { viseeId = null, sortantDe = null }: { viseeId?: string | null; sortantDe?: string | null } = {},
): Promise<Map<string, SituationContact>> {
  const situations = new Map<string, SituationContact>();
  const ids = [...new Set(contactIds)];
  const horsDeCompte = new Set([viseeId, sortantDe].filter((id): id is string => !!id));

  for (let debut = 0; debut < ids.length; debut += PAQUET) {
    const paquet = ids.slice(debut, debut + PAQUET);
    const contacts = await db.contact.findMany({
      where: { id: { in: paquet } },
      select: {
        id: true,
        compteId: true,
        compte: { select: { nom: true, proprietaireId: true, proprietaire: { select: { actif: true } } } },
      },
    });
    const compteIds = [...new Set(contacts.flatMap((c) => (c.compteId ? [c.compteId] : [])))];

    // Les listes actives de CES contacts, et celles des autres contacts de leurs comptes.
    const [membres, membresDesComptes, campagnes] = await Promise.all([
      db.contactDansListe.findMany({
        where: { contactId: { in: paquet }, liste: { is: CLAUSE_LISTE_ACTIVE } },
        orderBy: { ajouteLe: "asc" },
        select: { contactId: true, liste: { select: { id: true, nom: true, proprietaireId: true, creeParId: true } } },
      }),
      compteIds.length > 0
        ? db.contactDansListe.findMany({
            where: { contact: { is: { compteId: { in: compteIds }, archiveLe: null } }, liste: { is: CLAUSE_LISTE_ACTIVE } },
            orderBy: { ajouteLe: "asc" },
            select: { contactId: true, contact: { select: { compteId: true } }, liste: { select: { id: true, nom: true, proprietaireId: true, creeParId: true } } },
          })
        : Promise.resolve([]),
      // Encore dans la campagne Flunter d'une liste : il en sortira au lot 2.
      db.membreCampagneFlunter.findMany({
        where: { contactId: { in: paquet }, retireLe: null },
        select: { contactId: true, campagne: { select: { listeId: true, liste: { select: { nom: true, termineeLe: true, role: true } } } } },
      }),
    ]);

    const libelles = await libellesDesBm([
      ...membres.map((m) => bmDe(m.liste)),
      ...membresDesComptes.map((m) => bmDe(m.liste)),
      ...contacts.map((c) => (c.compte?.proprietaire?.actif ? c.compte.proprietaireId : null)),
    ]);
    const occupee = (liste: { id: string; nom: string; proprietaireId: string | null }): ListeOccupee => ({
      listeId: liste.id,
      nom: liste.nom,
      bmId: liste.proprietaireId,
      bmLibelle: (liste.proprietaireId && libelles.get(liste.proprietaireId)) || "personne",
    });

    const listesDe = new Map<string, ListeOccupee[]>();
    for (const membre of membres) {
      if (horsDeCompte.has(membre.liste.id)) continue;
      listesDe.set(membre.contactId, [...(listesDe.get(membre.contactId) ?? []), occupee(membre.liste)]);
    }
    // Les listes actives où le contact est MEMBRE : sa campagne Flunter
    // d'une de ces listes n'est pas « en attente de sortie ».
    const membreDe = new Map<string, Set<string>>();
    for (const membre of membres) membreDe.set(membre.contactId, (membreDe.get(membre.contactId) ?? new Set()).add(membre.liste.id));

    for (const contact of contacts) {
      const porteurActif = contact.compte?.proprietaire?.actif ? contact.compte.proprietaireId : null;
      const enAttente = campagnes.find(
        (c) =>
          c.contactId === contact.id &&
          c.campagne.listeId !== viseeId &&
          !(membreDe.get(contact.id)?.has(c.campagne.listeId) && !c.campagne.liste.termineeLe && !c.campagne.liste.role),
      );
      situations.set(contact.id, {
        listes: listesDe.get(contact.id) ?? [],
        compte: contact.compte
          ? {
              nom: contact.compte.nom,
              porteurId: porteurActif,
              porteurLibelle: porteurActif ? (libelles.get(porteurActif) ?? null) : null,
              listesDesAutres: membresDesComptes
                .filter((m) => m.contact.compteId === contact.compteId && m.contactId !== contact.id && m.liste.id !== sortantDe)
                .map((m) => occupee(m.liste)),
            }
          : null,
        campagneFlunterEnAttente: enAttente ? enAttente.campagne.liste.nom : null,
      });
    }
  }
  return situations;
}

/**
 * LA PORTE : le refus de chaque contact qui ne peut pas entrer dans la liste
 * visée (de BM `bmId`). Vide quand l'interrupteur est éteint.
 */
export async function refusDeListeActive(
  contactIds: readonly string[],
  visee: { listeId: string | null; bmId: string | null },
  { sortantDe = null }: { sortantDe?: string | null } = {},
): Promise<Map<string, string>> {
  const refus = new Map<string, string>();
  if (!listesParBmActives() || contactIds.length === 0) return refus;
  const situations = await situationsDesContacts(contactIds, { viseeId: visee.listeId, sortantDe });
  for (const [contactId, situation] of situations) {
    const message = refusDeChevauchement(situation, { bmId: visee.bmId });
    if (message) refus.set(contactId, message);
  }
  return refus;
}

/** Le BM d'une liste existante (`null` si elle n'existe plus). */
export async function bmDeLaListe(listeId: string): Promise<{ listeId: string; bmId: string | null } | null> {
  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { id: true, proprietaireId: true, creeParId: true } });
  return liste ? { listeId: liste.id, bmId: bmDe(liste) } : null;
}
