/**
 * =============================================================================
 *  Service — Réservations de contacts (lot 14, « Pas de double appel »)
 * =============================================================================
 *  La règle se juge dans `src/lib/reservation-contact.ts` (pure) ; ici, on
 *  LIT ce qu'il faut pour la juger, et on écrit la seule chose qui s'écrit :
 *  une libération.
 *
 *  UNE RÉSERVATION SE LIT POUR TOUS LES CONTACTS AU MÊME NUMÉRO (décision 5
 *  de Louis) : le même standard saisi sur deux fiches, dans deux sociétés,
 *  reste la même personne au bout du fil. Jamais sur un nom seul — deux
 *  « Martin » ne sont pas une personne. Le numéro se compare par
 *  `cleTelephone`, en mémoire : SQL ne sait pas que « 06 12… » et
 *  « +33 6 12… » sont le même.
 *
 *  LA RÉSERVATION IGNORE LE PÉRIMÈTRE, comme l'opposition au démarchage
 *  (règle 17) : savoir qu'on ne DOIT PAS appeler n'est pas une information
 *  commerciale. L'écran ne nomme que qui suit, et jusqu'à quand.
 *
 *  LIBÉRER : celui qui suit, sa ligne hiérarchique, ou `LIBERER_RESERVATIONS`
 *  (COSMIC FOUNDER). Jamais en « voir comme » (`exigerEcriture`). La
 *  libération vaut pour toutes les fiches au même numéro, et se journalise
 *  sur chacune (`DECISION`).
 * =============================================================================
 */

import { libelleTerritoire, territoireReserveAUnAutre, type FaitsTerritoire } from "@/lib/territoires";
import { faitsTerritoireDesContacts } from "@/lib/services/reservations-territoire";
import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { cleTelephone } from "@/lib/dedoublonnage";
import { ascendantsDe } from "@/lib/point-hebdo";
import { CLAUSE_COMPTE_CLIENT, RELANCE_OUVERTE } from "@/lib/prospection";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import {
  libelleReservation,
  natureDeLEchange,
  REGLAGES_RESERVATION_PAR_DEFAUT,
  reservationEnCours,
  reserveAUnAutre,
  type EchangeJuge,
  type EtapePlanifiee,
  type ReglagesReservation,
  type Reservation,
} from "@/lib/reservation-contact";
import { nomComplet } from "@/lib/utils";
import {
  echecEtat,
  echecIntrouvable,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerEcriture, exigerPermission } from "@/lib/services/droits";
import { journaliserDecision } from "@/lib/services/journal";

/** Les deux délais réglés (Réglages du pilotage). */
export async function lireReglagesReservation(): Promise<ReglagesReservation> {
  const parametres = await db.parametresPilotage.findUnique({
    where: { id: "GENERAL" },
    select: { joursReservationEchange: true, joursReservationSansReponse: true },
  });
  return parametres ?? REGLAGES_RESERVATION_PAR_DEFAUT;
}

export type ReservationLue = Reservation & { parNom: string };

/**
 * Les groupes de numéros : pour chaque contact demandé, les fiches (lui
 * compris) qui partagent l'un de ses numéros. Une fiche sans numéro est seule
 * dans son groupe.
 */
async function groupesDeNumeros(contactIds: readonly string[]): Promise<Map<string, string[]>> {
  const groupes = new Map<string, string[]>(contactIds.map((id) => [id, [id]]));
  const demandes = await db.contact.findMany({
    where: { id: { in: [...contactIds] } },
    select: { id: true, telephone: true, mobile: true },
  });
  const clesDemandees = new Set(
    demandes.flatMap((c) => [cleTelephone(c.telephone), cleTelephone(c.mobile)]).filter((cle): cle is string => !!cle),
  );
  if (clesDemandees.size === 0) return groupes;

  // Toutes les fiches qui ont un numéro : la comparaison se fait en mémoire.
  const numerotes = await db.contact.findMany({
    where: { ...ACTIF, OR: [{ telephone: { not: null } }, { mobile: { not: null } }] },
    select: { id: true, telephone: true, mobile: true },
  });
  const parCle = new Map<string, string[]>();
  for (const fiche of numerotes) {
    for (const cle of new Set([cleTelephone(fiche.telephone), cleTelephone(fiche.mobile)])) {
      if (!cle || !clesDemandees.has(cle)) continue;
      parCle.set(cle, [...(parCle.get(cle) ?? []), fiche.id]);
    }
  }
  for (const demande of demandes) {
    const membres = new Set([demande.id]);
    for (const cle of [cleTelephone(demande.telephone), cleTelephone(demande.mobile)]) {
      for (const id of (cle && parCle.get(cle)) || []) membres.add(id);
    }
    groupes.set(demande.id, [...membres]);
  }
  return groupes;
}

/**
 * Les réservations en cours des contacts demandés — un contact libre est
 * absent de la réponse. Quatre requêtes, quel que soit le nombre de
 * contacts : la base de prospection en demande plusieurs centaines.
 */
export async function reservationsDesContacts(
  contactIds: readonly string[],
  maintenant: Date,
): Promise<Map<string, ReservationLue>> {
  const resultat = new Map<string, ReservationLue>();
  if (contactIds.length === 0) return resultat;

  const reglages = await lireReglagesReservation();
  const groupes = await groupesDeNumeros(contactIds);
  const tous = [...new Set([...groupes.values()].flat())];
  const plusLong = Math.max(reglages.joursReservationEchange, reglages.joursReservationSansReponse);

  // Les étapes À VENIR (règle 54, 16/12/2026) : un RDV pris et une relance
  // ouverte prolongent le suivi jusqu'à leur date. Une étape passée ne compte
  // pas, inutile de la lire.
  const [rendezVousPris, relances] = await Promise.all([
    db.activite.findMany({
      where: { ...ACTIF, contactId: { in: tous }, etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", dateActivite: { gt: maintenant } },
      select: { contactId: true, dateActivite: true, creeLe: true },
    }),
    db.tache.findMany({
      where: { ...RELANCE_OUVERTE, contactId: { in: tous }, echeanceLe: { gt: maintenant } },
      select: { contactId: true, echeanceLe: true, creeLe: true },
    }),
  ]);
  const etapes: EtapePlanifiee[] = [
    ...rendezVousPris.map((r) => ({ contactId: r.contactId, date: r.dateActivite, consigneLe: r.creeLe })),
    ...relances.map((t) => ({ contactId: t.contactId, date: t.echeanceLe, consigneLe: t.creeLe })),
  ].filter((etape): etape is EtapePlanifiee => !!etape.contactId);
  // Une fiche qui a une étape à venir peut être suivie depuis un échange plus
  // ancien que la fenêtre : ses échanges se lisent sans borne de date.
  const avecEtape = [...new Set(etapes.map((etape) => etape.contactId))];

  const [activites, liberations] = await Promise.all([
    db.activite.findMany({
      where: {
        ...ACTIF,
        auteurId: { not: null },
        OR: [
          { contactId: { in: tous }, dateActivite: { gte: addDays(maintenant, -plusLong) } },
          ...(avecEtape.length > 0 ? [{ contactId: { in: avecEtape } }] : []),
        ],
      },
      select: {
        contactId: true,
        auteurId: true,
        dateActivite: true,
        creeLe: true,
        type: true,
        sens: true,
        issueAppel: true,
        etapeBusiness: true,
        etatRendezVous: true,
      },
    }),
    db.liberationReservation.groupBy({
      by: ["contactId"],
      where: { contactId: { in: tous } },
      _max: { libereLe: true },
    }),
  ]);

  const echangesParContact = new Map<string, EchangeJuge[]>();
  for (const activite of activites) {
    const nature = natureDeLEchange(activite);
    if (!nature || !activite.contactId) continue;
    const liste = echangesParContact.get(activite.contactId) ?? [];
    liste.push({
      contactId: activite.contactId,
      auteurId: activite.auteurId,
      dateActivite: activite.dateActivite,
      consigneLe: activite.creeLe,
      nature,
    });
    echangesParContact.set(activite.contactId, liste);
  }
  const libereLe = new Map(
    liberations.filter((l) => l._max.libereLe).map((l) => [l.contactId, l._max.libereLe as Date]),
  );

  const auteurs = [...new Set(activites.map((a) => a.auteurId).filter((id): id is string => !!id))];
  const personnes = await db.utilisateur.findMany({
    where: { id: { in: auteurs } },
    select: { id: true, prenom: true, nom: true, actif: true },
  });
  const actifs = new Set(personnes.filter((p) => p.actif).map((p) => p.id));
  const noms = new Map(personnes.map((p) => [p.id, nomComplet(p.prenom, p.nom)]));

  for (const [contactId, membres] of groupes) {
    const echanges = membres.flatMap((id) => echangesParContact.get(id) ?? []);
    const etapesDuGroupe = etapes.filter((etape) => membres.includes(etape.contactId));
    const reservation = reservationEnCours(echanges, libereLe, actifs, reglages, maintenant, etapesDuGroupe);
    if (reservation) resultat.set(contactId, { ...reservation, parNom: noms.get(reservation.parId) ?? "un collègue" });
  }
  return resultat;
}

/** Parmi les contacts demandés, ceux d'un compte CLIENT, avec le porteur du compte. */
export async function contactsChezUnClient(contactIds: readonly string[]): Promise<Map<string, string | null>> {
  if (contactIds.length === 0) return new Map();
  const contacts = await db.contact.findMany({
    where: { id: { in: [...contactIds] }, compte: { is: CLAUSE_COMPTE_CLIENT } },
    select: { id: true, compte: { select: { proprietaire: { select: { prenom: true, nom: true } } } } },
  });
  return new Map(
    contacts.map((c) => [c.id, c.compte?.proprietaire ? nomComplet(c.compte.proprietaire.prenom, c.compte.proprietaire.nom) : null]),
  );
}

/**
 * DÉJÀ RENCONTRÉ (décision de Louis du 21/12/2026) : les contacts membres
 * d'une liste de rôle `DEJA_RENCONTRE` (règle 79) — de n'importe quel BM.
 * Ce rôle EST le signal : on ne recalcule pas « a-t-il un P+ », la liste est
 * alimentée par chaque P+ dans sa transaction. Lu par la porte du démarchage
 * (`blocagesDeDemarchage`) et par celle des listes (`refusDeComposition`),
 * jamais ailleurs. Rend, pour chaque contact, le nom d'un BM qui l'a rencontré.
 */
export async function contactsDejaRencontres(contactIds: readonly string[]): Promise<Map<string, string>> {
  const resultat = new Map<string, string>();
  const ids = [...new Set(contactIds)];
  for (let debut = 0; debut < ids.length; debut += 2_000) {
    const membres = await db.contactDansListe.findMany({
      where: { contactId: { in: ids.slice(debut, debut + 2_000) }, liste: { is: { role: ROLE_DEJA_RENCONTRE } } },
      orderBy: { ajouteLe: "asc" },
      select: { contactId: true, liste: { select: { proprietaire: { select: { prenom: true, nom: true } }, creePar: { select: { prenom: true, nom: true } } } } },
    });
    for (const membre of membres) {
      if (resultat.has(membre.contactId)) continue;
      const qui = membre.liste.proprietaire ?? membre.liste.creePar;
      resultat.set(membre.contactId, qui ? nomComplet(qui.prenom, qui.nom) : "un collègue");
    }
  }
  return resultat;
}

/** Le motif nommé d'un contact déjà rencontré, le même partout (Mode appel, envoi Flunter, listes). */
export const LIBELLE_DEJA_RENCONTRE = "Déjà rencontré";

/** Pourquoi un contact ne se démarche pas — ou rien. */
export type Blocage = {
  type: "CLIENT" | "RESERVE" | "DEJA_RENCONTRE" | "TERRITOIRE";
  libelle: string;
  parId: string | null;
  parNom: string | null;
  /** La fin de la réservation (RESERVE seulement) : l'envoi Flunter la cite. */
  jusquAu: Date | null;
  /** La zone du réservataire (TERRITOIRE seulement) : « Occitanie ». */
  zone?: string | null;
};

/**
 * Ce qui écarte chaque contact du mode appel de `contexte` : chez un client
 * (pour TOUT LE MONDE, porteur compris — il a sa liste dans « Ma journée »),
 * ou réservé à un AUTRE. Sa propre réservation n'écarte rien.
 *
 * Interrupteur éteint : rien n'est écarté.
 */
export async function blocagesDeDemarchage(
  contactIds: readonly string[],
  contexte: Contexte,
  maintenant: Date,
  {
    clientsAppelables = false,
    reservationsIgnorees = false,
    destination,
    appelantId,
  }: {
    /**
     * Le filtre « Clients seulement » du mode appel (décision de Louis du
     * 08/12/2026) : on a CHOISI d'appeler ses clients, ils ne sont pas
     * écartés. La réservation par un collègue, elle, vaut toujours.
     */
    clientsAppelables?: boolean;
    /**
     * L'envoi Flunter part EN ENTIER (règle 25) : ni client ni réservation ne
     * l'arrêtent, il ne demande ici que « déjà rencontré » — sans lire les
     * réservations pour rien.
     */
    reservationsIgnorees?: boolean;
    /**
     * OÙ L'ON APPELLE (21/12/2026). Donnée, la porte écarte aussi les contacts
     * DÉJÀ RENCONTRÉS de la prospection FROIDE — sauf quand la destination est
     * TIÈDE : une liste « Déjà rencontré » (la relance de son BM) ou une
     * session de relance (« À recontacter »). Absente (fiche, doublon, import
     * des appels), rien n'est écarté pour ce motif.
     */
    destination?: { tiede: boolean };
    /**
     * QUI APPELLE, quand ce n'est pas `contexte` (21/12/2026, territoires) :
     * l'envoi Flunter juge pour le BM de la liste, pas pour qui clique.
     */
    appelantId?: string | null;
  } = {},
): Promise<Map<string, Blocage>> {
  const blocages = new Map<string, Blocage>();
  if (contactIds.length === 0) return blocages;

  // LA PROSPECTION FROIDE (une destination donnée, non tiède) est la seule
  // que juge la réservation TERRITORIALE (règle 96) : une fiche, un doublon ou
  // une relance tiède n'en sont jamais arrêtés.
  const froide = !!destination && !destination.tiede;
  const appelant = appelantId === undefined ? contexte.utilisateurId : appelantId;
  const [clients, reservations, dejaRencontres, territoires] = await Promise.all([
    clientsAppelables ? Promise.resolve(new Map<string, string | null>()) : contactsChezUnClient(contactIds),
    reservationsIgnorees ? Promise.resolve(new Map<string, ReservationLue>()) : reservationsDesContacts(contactIds, maintenant),
    froide ? contactsDejaRencontres(contactIds) : Promise.resolve(new Map<string, string>()),
    froide ? faitsTerritoireDesContacts(contactIds, appelant) : Promise.resolve(new Map<string, FaitsTerritoire>()),
  ]);
  for (const id of contactIds) {
    if (clients.has(id) && !clientsAppelables) {
      blocages.set(id, { type: "CLIENT", libelle: libelleReservation({ type: "CLIENT", gerePar: clients.get(id) ?? null }), parId: null, parNom: null, jusquAu: null });
      continue;
    }
    // Un contact déjà rencontré n'est pas un prospect froid : il ne se
    // rappelle que depuis sa fiche ou la liste « Déjà rencontré » de son BM.
    if (dejaRencontres.has(id)) {
      blocages.set(id, { type: "DEJA_RENCONTRE", libelle: LIBELLE_DEJA_RENCONTRE, parId: null, parNom: dejaRencontres.get(id) ?? null, jusquAu: null });
      continue;
    }
    // LA ZONE D'UN AUTRE BM (règle 96) : une priorité, pas une prison — sa
    // zone, une attribution (règle 29), un département libre ou inconnu
    // n'écartent rien (`territoireReserveAUnAutre`, pur).
    const zone = territoireReserveAUnAutre(territoires.get(id), appelant);
    if (zone) {
      blocages.set(id, { type: "TERRITOIRE", libelle: libelleTerritoire(zone.nom, zone.zone), parId: zone.id, parNom: zone.nom, jusquAu: null, zone: zone.zone });
      continue;
    }
    const reservation = reservations.get(id) ?? null;
    if (reservation && reserveAUnAutre(reservation, contexte.utilisateurId)) {
      blocages.set(id, {
        type: "RESERVE",
        libelle: libelleReservation({ type: "RESERVE", par: reservation.parNom, jusquAu: reservation.jusquAu }),
        parId: reservation.parId,
        parNom: reservation.parNom,
        jusquAu: reservation.jusquAu,
      });
    }
  }
  return blocages;
}

/**
 * Qui peut lever une réservation : celui qui suit, sa ligne hiérarchique, ou
 * qui porte `LIBERER_RESERVATIONS`. Une LECTURE (le bouton) : l'écriture
 * repasse par `libererReservation`, qui revérifie tout.
 */
export async function peutLiberer(reservation: Pick<Reservation, "parId">, contexte: Contexte): Promise<boolean> {
  if (aLaPermission(contexte, "LIBERER_RESERVATIONS")) return true;
  const moi = contexte.utilisateurId;
  if (!moi) return false;
  if (reservation.parId === moi) return true;
  const maillons = await db.utilisateur.findMany({ select: { id: true, responsableId: true, actif: true } });
  return ascendantsDe(reservation.parId, new Map(maillons.map((m) => [m.id, m]))).includes(moi);
}

/** Ce que la fiche d'un contact affiche : sa réservation, et si l'on peut la lever. */
export async function lireReservationDuContact(contactId: string, contexte: Contexte, maintenant = new Date()) {
  const [reservation, client] = await Promise.all([
    reservationsDesContacts([contactId], maintenant).then((m) => m.get(contactId) ?? null),
    contactsChezUnClient([contactId]),
  ]);
  if (client.has(contactId)) {
    return { libelle: libelleReservation({ type: "CLIENT", gerePar: client.get(contactId) ?? null }), client: true, parMoi: false, peutLiberer: false };
  }
  if (!reservation) return null;
  return {
    libelle: libelleReservation({ type: "RESERVE", par: reservation.parNom, jusquAu: reservation.jusquAu }),
    client: false,
    parMoi: reservation.parId === contexte.utilisateurId,
    peutLiberer: !contexte.observateur && (await peutLiberer(reservation, contexte)),
  };
}

/**
 * Lève la réservation d'un contact — et de ses fiches au même numéro. Les
 * échanges restent ; seule leur fenêtre de réservation se ferme.
 */
export async function libererReservation(
  contactId: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; liberees: number }>> {
  const refusLecture = exigerEcriture(contexte);
  if (refusLecture) return refusLecture;

  const contact = await db.contact.findFirst({ where: { id: contactId, ...ACTIF }, select: { id: true } });
  if (!contact) return echecIntrouvable("Ce contact est introuvable.");

  const reservation = (await reservationsDesContacts([contactId], maintenant)).get(contactId);
  if (!reservation) return echecEtat("Ce contact n'est réservé à personne : il n'y a rien à libérer.");

  if (!(await peutLiberer(reservation, contexte))) {
    const refus = exigerPermission(contexte, "LIBERER_RESERVATIONS");
    if (refus) {
      return { ...refus, message: `Seuls ${reservation.parNom}, sa ligne hiérarchique et la direction peuvent libérer ce contact.` };
    }
  }

  const membres = (await groupesDeNumeros([contactId])).get(contactId) ?? [contactId];
  await db.$transaction(async (transaction) => {
    for (const id of membres) {
      await transaction.liberationReservation.create({
        data: { contactId: id, reservationDeId: reservation.parId, libereParId: contexte.utilisateurId, libereLe: maintenant },
      });
      await journaliserDecision(transaction, "CONTACT", id, "Réservation", `Libérée (suivi par ${reservation.parNom})`, contexte);
    }
  });
  return reussite({ id: contactId, liberees: membres.length });
}
