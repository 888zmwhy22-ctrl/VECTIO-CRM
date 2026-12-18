/**
 * =============================================================================
 *  « Nouvelle liste depuis cette sélection » (décision de Louis du 11/12/2026)
 * =============================================================================
 *  Les critères du Mode appel (métier, secteur, séniorité, localisation,
 *  entreprise, recherche…) deviennent, d'un clic, une liste de prospection.
 *
 *  - LA SÉLECTION EST CELLE DU MODE APPEL : `selectionnerProspects`, la même
 *    que la session d'appels et que l'export (règle 21) — donc déjà dans le
 *    périmètre, la portée et les sociétés de qui demande (règles 17, 32).
 *    Aucune seconde requête.
 *  - LE CRM NE REFUSE RIEN TOUT SEUL (décision de Louis du 18/12/2026) :
 *    seule l'OPPOSITION au démarchage (règle 4) est un blocage dur, non
 *    décochable — et l'archive. Clients, rendez-vous à venir, appelés
 *    récemment, réservés par un collègue sont des CASES que l'on coche
 *    (`src/lib/filtres-composition.ts`) ; seule la réservation d'un collègue
 *    est cochée par défaut. Mode appel et onglet Contacts passent par la même
 *    porte, `refusDeComposition`. Chaque écarté est NOMMÉ, avec sa raison et
 *    la case qui l'a écarté ; « Ajouter quand même » (`ajouterEcartesALaListe`)
 *    le fait entrer d'un clic, opposition toujours exclue.
 *  - UN INSTANTANÉ : la liste garde les contacts qui correspondent À CET
 *    INSTANT. Le « dynamique » reste le filtre enregistré (règle 74).
 *  - UN PLAFOND, JAMAIS UNE COUPE : au-delà de `LIGNES_EXPORT_MAX` (l'export,
 *    règle 52), REFUS avec le nombre — jamais une liste tronquée en silence.
 *  - TOUT OU RIEN, JOURNALISÉ (règle 9) : la liste (création, objet `LISTE`)
 *    et chaque rattachement (champ « Listes » du contact, avant / après) dans
 *    UNE transaction. Jamais en « voir comme » (`exigerDroit`).
 * =============================================================================
 */

import { z } from "zod";
import { addDays } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtreContacts } from "@/lib/perimetre";
import {
  AUCUN_FILTRE_COMPOSITION,
  JOURS_APPEL_RECENT,
  motifDeComposition,
  schemaFiltresComposition,
  type FiltresComposition,
  type MotifComposition,
} from "@/lib/filtres-composition";
import { reserveAUnAutre } from "@/lib/reservation-contact";
import { contactsChezUnClient, reservationsDesContacts } from "@/lib/services/reservations";
import { perimetreDe } from "@/lib/services/perimetre";
import { brutDe, lireFiltresBase, resoudreMoi, type FiltresBase } from "@/lib/filtres-prospection";
import { schemaListe } from "@/lib/validations";
import { nomComplet } from "@/lib/utils";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { exigerDroitSurFiche } from "@/lib/services/perimetre";
import { journaliserCreation, journaliserModificationsEnMasse } from "@/lib/services/journal";
import { CHAMPS_DROITS } from "@/lib/services/listes";
import { bmDeLaListe, refusDeListeActive } from "@/lib/services/listes-actives";
import { selectionnerProspects } from "@/lib/services/prospection";
import { idsDesContacts } from "@/lib/services/contacts";
import { brutDeLaRequete, filtresContactsDeLAdresse } from "@/lib/filtres-contacts";
import { LIGNES_EXPORT_MAX } from "@/lib/services/exports-listes";

/** Le plafond de l'export (règle 52) : au-delà, on resserre les critères. */
export const LISTE_DEPUIS_SELECTION_MAX = LIGNES_EXPORT_MAX;

/** PostgreSQL plafonne les paramètres d'une requête : les rattachements partent par paquets. */
const TAILLE_PAQUET = 1_000;

const schemaListeDepuisSelection = schemaListe.extend({
  /** Les critères, tels que l'adresse du Mode appel les porte (`versRequete`). */
  requete: z.string().max(4_000).default(""),
  /** Les cases de la composition ; absentes, leur défaut (seuls les réservés d'un collègue exclus). */
  filtres: schemaFiltresComposition,
});

/** Un écarté : nommé, avec sa raison et la case qui l'a écarté (`null` = blocage dur ou règle d'une liste). */
export type EcarteDeComposition = { contactId: string; nom: string; raison: string; filtre: MotifComposition["filtre"] };

export type BilanListeDepuisSelection = {
  ajoutes: number;
  /** Chaque contact écarté est NOMMÉ, avec la raison : jamais compté en silence. */
  ecartes: EcarteDeComposition[];
  liste: { id: string; nom: string };
  /** Déjà dans la liste : ni dupliqués ni journalisés, comptés à part (toujours 0 à la création). */
  dejaPresents: number;
};

/** Les critères d'une adresse, lus comme la page du Mode appel les lit. */
async function filtresDeLaRequete(requete: string, contexte: Contexte): Promise<FiltresBase> {
  const lus = resoudreMoi(lireFiltresBase(brutDe(new URLSearchParams(requete))), contexte.utilisateurId);
  // Une liste qui n'existe plus ne filtre pas (même garde que la page).
  if (lus.listeId && !(await db.liste.findUnique({ where: { id: lus.listeId }, select: { id: true } }))) {
    return { ...lus, listeId: null };
  }
  return lus;
}

export async function creerListeDepuisSelection(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanListeDepuisSelection>> {
  const analyse = schemaListeDepuisSelection.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { requete, filtres: cases, ...donneesListe } = analyse.data;

  // Le droit d'abord : sans lui (ou en « voir comme »), on ne lit rien.
  const refusDroit = exigerDroit(contexte, "creer", "LISTE");
  if (refusDroit) return refusDroit;

  const filtres = await filtresDeLaRequete(requete, contexte);
  const selection = await selectionnerProspects(filtres, contexte, { maintenant });

  // Tous les contacts que la sélection MONTRE : ceux qu'on appelle, dans
  // l'ordre d'appel, puis ceux qu'elle affiche avec leur motif (client,
  // réservé). Ce sont les CASES cochées qui en écartent, en les nommant.
  const affiches = selection.comptes.flatMap((compte) => compte.prospects.map((prospect) => prospect.id));
  const ids = [...new Set([...selection.ordre, ...affiches])];
  if (ids.length === 0) return echec("Aucun contact ne correspond à cette sélection : la liste n'a pas été créée.");
  if (ids.length > LISTE_DEPUIS_SELECTION_MAX) return tropDeContacts(ids.length);
  const refus = await refusDeComposition(ids, cases, contexte.utilisateurId, maintenant);
  return ecrireDansLaListe({ creer: donneesListe }, ids, refus, contexte);
}

/**
 * Comptes & contacts (11/12/2026, demande de Louis) : les filtres de l'onglet
 * Contacts — recherche, statut, séniorité, source, entreprise — deviennent
 * une liste. Les contacts sont TOUS ceux que la vue MONTRE (`idsDesContacts`,
 * même clause, périmètre et sociétés que `listerContacts`), lus par le même
 * lecteur d'adresse que la page et l'export. La même porte que le Mode appel
 * (`refusDeComposition`, 18/12/2026) : l'opposition toujours, le reste selon
 * les cases.
 */
export async function creerListeDepuisContacts(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanListeDepuisSelection>> {
  const analyse = schemaListeDepuisSelection.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { requete, filtres: cases, ...donneesListe } = analyse.data;

  const refusDroit = exigerDroit(contexte, "creer", "LISTE");
  if (refusDroit) return refusDroit;

  // La vue elle-même : ses filtres, son périmètre et ses sociétés (règles
  // 17, 32), archives comprises si on les affiche — pour les NOMMER.
  const filtres = filtresContactsDeLAdresse(brutDeLaRequete(requete));
  const { ids, total } = await idsDesContacts(filtres, contexte, LISTE_DEPUIS_SELECTION_MAX);
  if (total > LISTE_DEPUIS_SELECTION_MAX) return tropDeContacts(total);
  if (ids.length === 0) return echec("Aucun contact ne correspond à ces filtres : la liste n'a pas été créée.");
  const refus = await refusDeComposition(ids, cases, contexte.utilisateurId, maintenant);
  return ecrireDansLaListe({ creer: donneesListe }, ids, refus, contexte);
}

const schemaAjoutDepuisContacts = z.object({
  listeId: z.string().min(1),
  requete: z.string().max(4_000).default(""),
  filtres: schemaFiltresComposition,
});

/**
 * « Ajouter depuis la base » (décision de Louis du 11/12/2026) : le pendant de
 * `creerListeDepuisContacts` vers une liste EXISTANTE. Même sélection (les
 * filtres de l'onglet Contacts, `idsDesContacts`), même porte
 * (`refusDeComposition`, du point de vue du BM de la liste), même plafond,
 * même journal. Le droit est
 * celui de MODIFIER la liste visée (`exigerDroitSurFiche`, donc rien en « voir
 * comme ») ; un contact déjà présent n'est ni dupliqué ni journalisé, il est
 * compté à part.
 */
export async function ajouterALaListeDepuisContacts(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanListeDepuisSelection>> {
  const analyse = schemaAjoutDepuisContacts.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { listeId, requete, filtres: cases } = analyse.data;

  // La liste d'abord : sans le droit de l'écrire, on ne lit aucun contact.
  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { nom: true, ...CHAMPS_DROITS } });
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
  if (refusDroit) return refusDroit;

  const filtres = filtresContactsDeLAdresse(brutDeLaRequete(requete));
  const { ids, total } = await idsDesContacts(filtres, contexte, LISTE_DEPUIS_SELECTION_MAX);
  if (total > LISTE_DEPUIS_SELECTION_MAX) return tropDeContacts(total);
  if (ids.length === 0) return echec("Aucun contact ne correspond à ces filtres : rien n'a été ajouté.");
  const bm = (await bmDeLaListe(liste.id))?.bmId ?? contexte.utilisateurId;
  const refus = await refusDeComposition(ids, cases, bm, maintenant);
  return ecrireDansLaListe({ liste: { id: liste.id, nom: liste.nom } }, ids, refus, contexte);
}

const schemaAjoutDesEcartes = z.object({
  listeId: z.string().min(1),
  contactIds: z.array(z.string().min(1)).min(1).max(LISTE_DEPUIS_SELECTION_MAX),
});

/**
 * « Ajouter quand même » (décision de Louis du 18/12/2026) : un contact qu'une
 * CASE a écarté — réservé par un collègue, client, rendez-vous à venir, appelé
 * récemment — entre d'un clic dans la liste. L'utilisateur garde le dernier
 * mot ; l'opposition au démarchage (règle 4) et l'archive restent exclues,
 * comme la règle d'une liste active (règle 87). Le droit : modifier la liste
 * (`exigerDroitSurFiche`, rien en « voir comme ») ; seuls les contacts
 * VISIBLES sont pris — une liste d'identifiants écrite à la main n'ouvre rien.
 */
export async function ajouterEcartesALaListe(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanListeDepuisSelection>> {
  const analyse = schemaAjoutDesEcartes.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { listeId, contactIds } = analyse.data;

  const liste = await db.liste.findUnique({ where: { id: listeId }, select: { nom: true, ...CHAMPS_DROITS } });
  if (!liste) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
  if (refusDroit) return refusDroit;

  const ids = [...new Set(contactIds)];
  const visibles = new Set(
    (
      await db.contact.findMany({
        where: { id: { in: ids }, supprimeLe: null, ...filtreContacts(await perimetreDe(contexte)) },
        select: { id: true },
      })
    ).map((contact) => contact.id),
  );
  const refus = await refusDeComposition(ids, AUCUN_FILTRE_COMPOSITION, contexte.utilisateurId, maintenant);
  for (const id of ids) {
    if (!visibles.has(id)) refus.set(id, { raison: "Hors de votre périmètre ou supprimé.", filtre: null });
  }
  return ecrireDansLaListe({ liste: { id: liste.id, nom: liste.nom } }, ids, refus, contexte);
}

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
): Promise<Map<string, MotifComposition>> {
  const refus = new Map<string, MotifComposition>();
  const tous = [...new Set(ids)];
  for (let debut = 0; debut < tous.length; debut += TAILLE_PAQUET_FAITS) {
    const paquet = tous.slice(debut, debut + TAILLE_PAQUET_FAITS);
    const contacts = await db.contact.findMany({
      where: { id: { in: paquet } },
      select: { id: true, optOut: true, archiveLe: true },
    });
    const vivants = contacts.filter((c) => !c.optOut && !c.archiveLe).map((c) => c.id);
    const [clients, rendezVous, appels, reservations] = await Promise.all([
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
        },
        filtres,
      );
      if (motif) refus.set(contact.id, motif);
    }
  }
  return refus;
}

function tropDeContacts(nombre: number): ResultatService<never> {
  return echec(
    `${nombre.toLocaleString("fr-FR")} contacts correspondent : c'est plus que les ${LISTE_DEPUIS_SELECTION_MAX.toLocaleString("fr-FR")} ` +
      "qu'une liste peut recevoir d'un coup. Resserrez les critères — la liste n'est jamais coupée en silence.",
  );
}

/**
 * LE CŒUR COMMUN, écrit une fois : chaque écarté nommé, puis la liste et ses rattachements journalisés dans UNE
 * transaction. Le droit et la porte d'entrée sont ceux de l'appelant.
 */
async function ecrireDansLaListe(
  /** Une liste à créer, ou une liste existante (droit déjà vérifié par l'appelant). */
  cible: { creer: Omit<z.infer<typeof schemaListeDepuisSelection>, "requete" | "filtres"> } | { liste: { id: string; nom: string } },
  ids: string[],
  /** Les écartés de la porte de l'appelant, avec leur raison et la case qui les a écartés. */
  refus: Map<string, MotifComposition>,
  contexte: Contexte,
): Promise<ResultatService<BilanListeDepuisSelection>> {
  // Lot « Listes par BM » : une seule liste active par contact, un compte chez
  // un seul BM — la même porte que la case et l'ajout en masse. Une liste à
  // créer a pour BM qui la crée.
  const listeVisee =
    "liste" in cible
      ? (await bmDeLaListe(cible.liste.id)) ?? { listeId: cible.liste.id, bmId: null }
      : { listeId: null, bmId: contexte.utilisateurId };
  for (const [contactId, raison] of await refusDeListeActive(ids.filter((id) => !refus.has(id)), listeVisee)) {
    refus.set(contactId, { raison, filtre: null });
  }
  const contacts = await db.contact.findMany({
    where: { id: { in: ids } },
    select: { id: true, prenom: true, nom: true, listes: { select: { liste: { select: { id: true, nom: true } } } } },
  });
  const parId = new Map(contacts.map((contact) => [contact.id, contact]));

  // Une liste existante : qui y est déjà n'entre pas une seconde fois.
  const visee = "liste" in cible ? cible.liste.id : null;
  const dejaLa = (id: string) => !!visee && (parId.get(id)?.listes ?? []).some(({ liste: l }) => l.id === visee);
  const candidats = ids.filter((id) => !refus.has(id) && parId.has(id));
  const entrants = candidats.filter((id) => !dejaLa(id));
  const dejaPresents = candidats.length - entrants.length;
  const ecartes = ids
    .filter((id) => refus.has(id) || !parId.has(id))
    .map((id) => {
      const contact = parId.get(id);
      return {
        contactId: id,
        nom: contact ? nomComplet(contact.prenom, contact.nom) : "Contact introuvable",
        raison: refus.get(id)?.raison ?? "Ce contact n'existe plus.",
        filtre: refus.get(id)?.filtre ?? null,
      };
    });

  const noms = (listes: string[]) => (listes.length > 0 ? [...listes].sort((a, b) => a.localeCompare(b, "fr")).join(", ") : null);

  const liste = await db.$transaction(
    async (transaction) => {
      let creee: { id: string; nom: string };
      if ("creer" in cible) {
        creee = await transaction.liste.create({
          data: { ...cible.creer, creeParId: contexte.utilisateurId, proprietaireId: contexte.utilisateurId },
          select: { id: true, nom: true },
        });
        await journaliserCreation(transaction, "LISTE", creee.id, contexte);
      } else {
        creee = cible.liste;
      }
      for (let debut = 0; debut < entrants.length; debut += TAILLE_PAQUET) {
        await transaction.contactDansListe.createMany({
          data: entrants.slice(debut, debut + TAILLE_PAQUET).map((contactId) => ({ contactId, listeId: creee.id })),
          skipDuplicates: true,
        });
      }
      await journaliserModificationsEnMasse(
        transaction,
        "CONTACT",
        entrants.map((contactId) => {
          const avant = (parId.get(contactId)?.listes ?? []).map(({ liste: l }) => l.nom);
          return { objetId: contactId, avant: { listes: noms(avant) }, apres: { listes: noms([...avant, creee.nom]) } };
        }),
        contexte,
      );
      return creee;
    },
    // Des milliers de lignes d'un geste : la transaction a besoin de temps.
    { timeout: 120_000, maxWait: 10_000 },
  );

  return reussite({ liste, ajoutes: entrants.length, ecartes, dejaPresents });
}
