/**
 * =============================================================================
 *  LA PORTE D'ENTRÉE D'UNE LISTE, écrite une fois (décisions de Louis du
 *  18/12/2026 : « le CRM ne refuse rien tout seul », puis « partout »)
 * =============================================================================
 *  Case de la fiche contact, ajout en masse, déplacement, liste composée
 *  depuis une sélection, import : TOUS passent ici. Un seul blocage dur,
 *  l'OPPOSITION au démarchage (règle 4), avec l'archive. Le reste — clients,
 *  rendez-vous à venir, appelés récemment, réservés par un collègue — est une
 *  CASE (`src/lib/filtres-composition.ts`), seule la dernière cochée par
 *  défaut. Un contact peut être dans PLUSIEURS listes : rien ne refuse une
 *  seconde liste.
 * =============================================================================
 */

import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import {
  JOURS_APPEL_RECENT,
  motifDeComposition,
  type FiltresComposition,
  type MotifComposition,
} from "@/lib/filtres-composition";
import { reserveAUnAutre } from "@/lib/reservation-contact";
import { ROLE_DEJA_RENCONTRE } from "@/lib/referentiels";
import { contactsChezUnClient, contactsDejaRencontres, reservationsDesContacts } from "@/lib/services/reservations";
import { campagnesFlunterAilleurs } from "@/lib/services/campagnes-exclusives";
import { faitsTerritoireDesContacts } from "@/lib/services/reservations-territoire";
import { libelleTerritoire, territoireReserveAUnAutre, type FaitsTerritoire } from "@/lib/territoires";

/** PostgreSQL plafonne les paramètres d'une requête : les faits se lisent par paquets. */
const TAILLE_PAQUET_FAITS = 2_000;

/**
 * LA PORTE DE LA COMPOSITION, écrite une fois (18/12/2026) : pour chaque
 * contact, la raison qui l'écarte — opposition et archive toujours, le reste
 * selon les cases cochées (`motifDeComposition`, pur). Une réservation se juge
 * du point de vue du BM de la liste (`bmId`) : la sienne n'écarte rien. Seuls
 * les faits qu'une case cochée demande sont lus.
 */
export async function refusDeComposition(
  ids: readonly string[],
  filtres: FiltresComposition,
  bmId: string | null,
  maintenant: Date,
  {
    listeId = null,
    sortantDe = null,
  }: {
    /** Un DÉPLACEMENT : la campagne de la liste qu'on quitte ne retient pas le contact. */
    sortantDe?: string | null;
    /**
     * La liste visée, quand elle existe déjà (21/12/2026) : ses propres
     * campagnes Flunter ne sont pas « une autre campagne », et une liste
     * « Déjà rencontré » reçoit les déjà rencontrés.
     */
    listeId?: string | null;
  } = {},
): Promise<Map<string, MotifComposition>> {
  const refus = new Map<string, MotifComposition>();
  const tous = [...new Set(ids)];
  const visee = listeId ? await db.liste.findUnique({ where: { id: listeId }, select: { role: true } }) : null;
  const versDejaRencontre = visee?.role === ROLE_DEJA_RENCONTRE;
  for (let debut = 0; debut < tous.length; debut += TAILLE_PAQUET_FAITS) {
    const paquet = tous.slice(debut, debut + TAILLE_PAQUET_FAITS);
    const contacts = await db.contact.findMany({
      where: { id: { in: paquet } },
      select: { id: true, optOut: true, archiveLe: true },
    });
    const vivants = contacts.filter((c) => !c.optOut && !c.archiveLe).map((c) => c.id);
    const [clients, rendezVous, appels, reservations, dejaRencontres, campagnes, territoires] = await Promise.all([
      filtres.exclureClients ? contactsChezUnClient(vivants) : new Map<string, string | null>(),
      filtres.exclureRdvAVenir
        ? db.activite.findMany({
            where: { ...ACTIF, contactId: { in: vivants }, etapeBusiness: "P_PLUS", etatRendezVous: "PRIS", dateActivite: { gt: maintenant } },
            orderBy: { dateActivite: "asc" },
            select: { contactId: true, dateActivite: true },
          })
        : [],
      filtres.exclureAppelesRecemment
        ? db.activite.findMany({
            where: { ...ACTIF, contactId: { in: vivants }, type: "APPEL", dateActivite: { gte: addDays(maintenant, -JOURS_APPEL_RECENT), lte: maintenant } },
            orderBy: { dateActivite: "desc" },
            select: { contactId: true, dateActivite: true },
          })
        : [],
      filtres.exclureReservesCollegue ? reservationsDesContacts(vivants, maintenant) : new Map(),
      // Le même signal que la porte du démarchage (`blocagesDeDemarchage`).
      versDejaRencontre ? new Map<string, string>() : contactsDejaRencontres(vivants),
      filtres.exclureDansAutreCampagne ? campagnesFlunterAilleurs(vivants, { saufListeIds: [listeId, sortantDe], vivantesSeulement: true }) : new Map(),
      // La zone d'un autre BM (règle 96), du point de vue du BM de la liste ;
      // une liste « Déjà rencontré » est une relance tiède : elle ne juge pas.
      filtres.exclureTerritoiresAutres && !versDejaRencontre ? faitsTerritoireDesContacts(vivants, bmId) : new Map<string, FaitsTerritoire>(),
    ]);
    // Le PREMIER lu est le plus proche (rendez-vous) ou le plus récent (appel).
    const premier = (lignes: { contactId: string | null; dateActivite: Date }[]) => {
      const dates = new Map<string, Date>();
      for (const ligne of lignes) if (ligne.contactId && !dates.has(ligne.contactId)) dates.set(ligne.contactId, ligne.dateActivite);
      return dates;
    };
    const rdvDe = premier(rendezVous);
    const appelDe = premier(appels);

    for (const contact of contacts) {
      const reservation = reservations.get(contact.id) ?? null;
      const motif = motifDeComposition(
        {
          optOut: contact.optOut,
          archive: !!contact.archiveLe,
          client: clients.has(contact.id) ? { gerePar: clients.get(contact.id) ?? null } : null,
          rdvAVenirLe: rdvDe.get(contact.id) ?? null,
          appeleLe: appelDe.get(contact.id) ?? null,
          reserve: reservation && reserveAUnAutre(reservation, bmId) ? { parNom: reservation.parNom, jusquAu: reservation.jusquAu } : null,
          dejaRencontrePar: dejaRencontres.get(contact.id) ?? null,
          campagneAilleurs: campagnes.get(contact.id) ?? null,
          territoire: (() => {
            const zone = territoireReserveAUnAutre(territoires.get(contact.id), bmId);
            return zone ? libelleTerritoire(zone.nom, zone.zone) : null;
          })(),
        },
        filtres,
      );
      if (motif) refus.set(contact.id, motif);
    }
  }
  return refus;
}

