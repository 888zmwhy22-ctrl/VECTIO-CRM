/**
 * =============================================================================
 *  Service — Base de prospection et sessions d'appels (lot 10c)
 * =============================================================================
 *  UNE SÉLECTION, UN SEUL CALCUL. La base de prospection l'affiche, le mode
 *  appel l'appelle, « Ma journée » la compte : les trois passent par
 *  `selectionnerProspects`. Écrite trois fois, « Appeler cette sélection ·
 *  47 contacts » aurait ouvert une session de 45 — et personne n'aurait su
 *  lequel des deux nombres croire (règle 21).
 *
 *  CE QU'ON NE VOIT PAS EST ANNONCÉ, PAS MONTRÉ (règles 17 et 32) :
 *    · en « Mon périmètre », les contacts du périmètre, et rien d'autre ;
 *    · en « Toute la base Vectio », s'y ajoutent les comptes de ses sociétés
 *      dont les prospects sont suivis par un collègue — leur NOMBRE et le nom
 *      de qui les suit, jamais un nom, un poste ni un téléphone. La
 *      visibilité se décide par `contactVisible`, le jumeau en mémoire de
 *      `filtreContacts` : les deux disent la même chose ;
 *    · un compte d'une AUTRE société n'apparaît que sur une recherche, réduit
 *      à `decrireCompteAilleurs` — comme dans la liste des comptes. Le lister
 *      d'office révélerait tout le portefeuille de l'autre société.
 *
 *  JAMAIS UN OPPOSÉ AU DÉMARCHAGE (règle 4), dans aucune portée.
 *
 *  LE MÉTIER SE FILTRE EN MÉMOIRE : il se déduit du poste (`metiersDuPoste`),
 *  par mots entiers, ce que SQL ne sait pas faire sans ignorer les accents.
 *  La sélection lit donc des lignes LÉGÈRES (identité, compte, dates), et les
 *  coordonnées ne sont lues que pour la page affichée.
 * =============================================================================
 */

import { etiquetteRegion, lireReferentsRegions } from "@/lib/services/referents-regions";
import { clauseDepartementsContact, clauseRegionsContact } from "@/lib/regions";
import { addDays, endOfDay, startOfDay } from "date-fns";
import { db } from "@/lib/db";
import { decrireLignesAppel } from "@/lib/services/liste-appel";
import { ACTIF } from "@/lib/archivage";
import { suggererAccroche, type Accroche } from "@/lib/accroche";
import { compteEstClient } from "@/lib/business";
import {
  filtresARecontacter,
  filtresProspectionDuJour,
  metiersDuPoste,
  PORTEUR_NON_ATTRIBUES,
  versRequete,
  type FiltresBase,
} from "@/lib/filtres-prospection";
import { finQuiFaitFoi, STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { societeDuFiltre } from "@/lib/filtres-contacts";
import {
  compteDeProspection,
  contactVisible,
  estConnecte,
  SOCIETES_DU_CONTACT,
  filtreComptes,
  filtreContacts,
  filtreContactsProspection,
  filtreMissions,
  type Perimetre,
} from "@/lib/perimetre";
import {
  ISSUES_DECROCHEES,
  libelle,
  METIERS_PROSPECT,
  ROLE_DEJA_RENCONTRE,
  SENIORITES,
  STATUTS_CONTACT,
  TYPES_COMPTE,
} from "@/lib/referentiels";
import { contientTexte, SANS_ACCENTS, nomComplet, rechercheMultiMots } from "@/lib/utils";
import { reussite, type Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";
import { coordonneesVisiblesPour } from "@/lib/services/coordonnees-contacts";
import { masquerCoordonnees } from "@/lib/services/masque-coordonnees";
import { aLaPermission } from "@/lib/services/droits";
import { decrireCompteAilleurs } from "@/lib/services/societes";
import { blocagesDeDemarchage, type Blocage } from "@/lib/services/reservations";
import { CLAUSE_COMPTE_CLIENT, CLAUSE_CONTACT_LIBRE, comptesLibres, RELANCE_OUVERTE } from "@/lib/prospection";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Un client sans nouvelles depuis ce nombre de jours est « à appeler », quel
 * que soit son statut. La même règle que « Ma journée » depuis le lot 10b —
 * c'est désormais elle qui la tient.
 */
export const JOURS_SANS_NOUVELLES_CLIENT = 30;

/** Statuts d'un prospect qu'on n'a jamais appelé. */
const STATUTS_JAMAIS_APPELE = ["A_CONTACTER"];
/**
 * Déjà essayé, sans réponse qui tranche : on le relance (09/12/2026).
 * `EN_DISCUSSION` (« À relancer ») n'y est PAS (décision de Louis du
 * 15/12/2026, qui retire l'ajout du matin) : les anciens « en discussion »
 * sans date noyaient le filtre. Un « Rappeler » qui doit revenir porte sa
 * relance DATÉE, et c'est elle qui le fait entrer.
 */
const STATUTS_DEJA_ESSAYE = ["NRP", "CONTACTE"];

/**
 * Le dernier rendez-vous business d'un contact (P+, quel que soit son état) :
 * sa date et son état. Écrit UNE fois, lu par l'aide à l'appel (les collègues
 * d'un compte) et par « À recontacter » (un RDV pris à venir prime).
 */
const DERNIER_P_PLUS = {
  where: { ...ACTIF, etapeBusiness: "P_PLUS" },
  orderBy: { dateActivite: "desc" },
  take: 1,
  select: { dateActivite: true, etatRendezVous: true },
} satisfies Prisma.Contact$activitesArgs;

/**
 * Les statuts d'un contact CLIENT qu'on relance après trente jours de
 * silence : tous, sauf qui a dit non ou reste injoignable. Écrit comme un
 * ensemble à inclure, jamais comme une négation (pièges connus).
 */
const STATUTS_CLIENT_A_RELANCER = STATUTS_CONTACT.map((s) => s.valeur as string).filter(
  (statut) => statut !== "PAS_INTERESSE" && statut !== "INJOIGNABLE",
);

/** Les métiers qu'une accroche peut citer : ceux où l'on place des consultants. */
const METIERS_TECHNIQUES: readonly string[] = ["DATA_IA", "CLOUD_INFRA", "DEV", "CYBER"];

/** Comptes affichés par page de la base. */
export const COMPTES_PAR_PAGE = 20;


/** Clause : le compte est client — un D+, ou déclaré client avant le CRM. */
const COMPTE_CLIENT: Prisma.CompteWhereInput = {
  OR: [{ ouverture: { isNot: null } }, { dejaClientAvantCrm: true }],
};

/**
 * Clause : le compte est un prospect. Écrite comme un ensemble à INCLURE
 * (`is: null`, `false`), jamais comme `NOT (client)` — une négation SQL perd
 * les lignes aux colonnes vides (pièges connus).
 */
const COMPTE_PROSPECT: Prisma.CompteWhereInput = {
  ouverture: { is: null },
  dejaClientAvantCrm: false,
};

// -----------------------------------------------------------------------------
//  La clause SQL des critères
// -----------------------------------------------------------------------------

/** Tous les types de compte sauf « ESN / concurrent ». */
const TYPES_PROSPECTABLES = TYPES_COMPTE.map((type) => type.valeur).filter((valeur) => valeur !== "ESN_CONCURRENT");

/**
 * Les critères qui se disent en SQL — tous sauf le métier. Le statut est à
 * part (`clauseStatut`) : la session d'appels a besoin de la même sélection
 * SANS lui, pour retrouver ceux qu'elle vient d'appeler.
 */
function clauseCriteres(
  filtres: FiltresBase,
  societeActive: string,
  { avecExclus = false }: { avecExclus?: boolean } = {},
): Prisma.ContactWhereInput[] {
  const et: Prisma.ContactWhereInput[] = avecExclus
    ? // Pour COMPTER ce que le Mode appel écarte (opposés, ESN) : les mêmes
      // critères, sans ces deux exclusions (`compterExclusFixes`).
      [ACTIF]
    : [
        ACTIF,
        { optOut: false },
        // UNE ESN CONCURRENTE NE SE PROSPECTE PAS (décision de Louis du
        // 26/11/2026) : ni dans la base, ni dans le mode appel, ni dans « Ma
        // journée », qui lisent tous cette sélection (règle 21). Écrit comme un
        // ensemble À INCLURE (règle 17) ; un contact sans entreprise reste dedans.
        { OR: [{ compteId: null }, { compte: { is: { typeCompte: { in: TYPES_PROSPECTABLES } } } }] },
      ];

  // LA SOCIÉTÉ DES CONTACTS (11/12/2026) : la société active par défaut, « Les
  // deux » sur demande. La liaison du contact, jamais son compte ; elle
  // S'AJOUTE au périmètre (règle 21).
  const societe = societeDuFiltre(filtres.societe, societeActive);
  if (societe) et.push({ societes: { some: { societeCode: societe } } });

  // PAR MOTS (21/12/2026) : « Jean Dupont » comme « Dupont Jean » — chaque
  // mot dans au moins un champ, comme Comptes & contacts.
  et.push(
    rechercheMultiMots(filtres.recherche, (q): Prisma.ContactWhereInput[] => [
      { prenom: contientTexte(q) },
      { nom: contientTexte(q) },
      { email: contientTexte(q) },
      { intitulePoste: contientTexte(q) },
      // Le métier (09/12/2026) : le poste ne le dit pas toujours, le département si.
      { departement: contientTexte(q) },
      { localisation: contientTexte(q) },
      { notes: contientTexte(q) },
      { compte: { is: { nom: contientTexte(q) } } },
      { compte: { is: { ville: contientTexte(q) } } },
      { compte: { is: { secteur: contientTexte(q) } } },
      // SANS ACCENTS (18/12/2026) : « Neomi » trouve « Néomi », comme dans
      // Comptes & contacts — les colonnes que PostgreSQL tient sans accents.
      { rechercheSansAccents: contientTexte(q, SANS_ACCENTS) },
      { compte: { is: { rechercheSansAccents: contientTexte(q, SANS_ACCENTS) } } },
    ]),
  );
  if (filtres.secteurs.length > 0) et.push({ compte: { is: { secteur: { in: filtres.secteurs } } } });
  if (filtres.compteId) et.push({ compteId: filtres.compteId });
  // 19/12/2026 : la région ; depuis le 21/12/2026 celle du CONTACT — son code
  // postal, sinon le siège de son compte (code postal, puis ville). Le
  // département suit la même règle (`departementDuContact`). Sans rien de
  // lisible, ni région ni département.
  if (filtres.regions.length > 0) et.push(clauseRegionsContact(filtres.regions));
  if (filtres.departements.length > 0) et.push(clauseDepartementsContact(filtres.departements));
  if (filtres.localisation) {
    // La personne d'abord (un décideur basé à Lyon d'un siège parisien), et
    // la ville du compte quand la personne n'en dit rien.
    et.push({
      OR: [
        { localisation: contientTexte(filtres.localisation) },
        { compte: { is: { ville: contientTexte(filtres.localisation) } } },
      ],
    });
  }
  if (filtres.seniorites.length > 0) et.push({ seniorite: { in: filtres.seniorites } });
  if (filtres.listeId) et.push({ listes: { some: { listeId: filtres.listeId } } });
  if (filtres.porteurId === PORTEUR_NON_ATTRIBUES) et.push(CLAUSE_CONTACT_LIBRE);
  else if (filtres.porteurId) et.push({ proprietaireId: filtres.porteurId });
  if (filtres.comptes === "CLIENTS") et.push({ compte: { is: COMPTE_CLIENT } });
  if (filtres.comptes === "PROSPECTS") {
    // Un contact sans entreprise n'est pas chez un client : il reste un prospect.
    et.push({ OR: [{ compteId: null }, { compte: { is: COMPTE_PROSPECT } }] });
  }
  return et;
}

/**
 * « À appeler », tel que le référentiel le décrit (décision de Louis du
 * 09/12/2026) :
 *   - AUJOURD'HUI : les relances arrivées à terme (en retard comprises), et
 *     ceux qu'on n'a jamais appelés — « À contacter », sans relance future ;
 *   - À RELANCER : ceux qu'on a déjà essayés — une relance prévue, à
 *     n'importe quelle date, ou « ne répond pas » / « contacté » sans suite ;
 *   - TOUS : tout le monde (opposés exceptés, règle 4).
 */
function clauseStatut(
  filtres: FiltresBase,
  maintenant: Date,
): Prisma.ContactWhereInput | null {
  const finDuJour = endOfDay(maintenant);
  const seuilClient = addDays(startOfDay(maintenant), -JOURS_SANS_NOUVELLES_CLIENT);
  // Chez un PROSPECT (ou sans entreprise), c'est le statut qui dit où l'on en est.
  const chezUnProspect: Prisma.ContactWhereInput = { OR: [{ compteId: null }, { compte: { is: COMPTE_PROSPECT } }] };

  const relanceDuJour: Prisma.ContactWhereInput = {
    taches: { some: { ...RELANCE_OUVERTE, echeanceLe: { lte: finDuJour } } },
  };
  const jamaisAppele: Prisma.ContactWhereInput = {
    AND: [
      {
        OR: [
          { AND: [chezUnProspect, { statut: { in: STATUTS_JAMAIS_APPELE } }] },
          // Chez un CLIENT, c'est le silence : trente jours sans nouvelles,
          // quel que soit le statut — sauf qui a dit non ou reste injoignable.
          // LOT 14 : un client ne s'appelle plus depuis le mode appel ; son porteur le retrouve dans « Ma journée »
          // (`listerClientsSansNouvelles`).
          // Sauf si l'on a CHOISI « Clients seulement » (08/12/2026).
          ...(filtres.comptes !== "CLIENTS"
            ? []
            : [
                {
                  AND: [
                    { compte: { is: COMPTE_CLIENT } },
                    { statut: { in: STATUTS_CLIENT_A_RELANCER } },
                    { OR: [{ dernierContactLe: null }, { dernierContactLe: { lt: seuilClient } }] },
                  ],
                },
              ]),
        ],
      },
      // On lui a dit quand on rappellerait : il n'est pas « à appeler » avant.
      // `none` est un NOT EXISTS, sans le piège du NULL d'une négation.
      { taches: { none: { ...RELANCE_OUVERTE, echeanceLe: { gt: finDuJour } } } },
    ],
  };
  const dejaEssaye: Prisma.ContactWhereInput = {
    OR: [
      { taches: { some: RELANCE_OUVERTE } },
      { AND: [chezUnProspect, { statut: { in: STATUTS_DEJA_ESSAYE } }] },
    ],
  };

  switch (filtres.statut) {
    case "AUJOURDHUI":
      return { OR: [relanceDuJour, jamaisAppele] };
    case "A_RELANCER":
      return dejaEssaye;
    case "TOUS":
      return null;
  }
}

// -----------------------------------------------------------------------------
//  La sélection
// -----------------------------------------------------------------------------

const CHAMPS_LEGERS = {
  id: true,
  prenom: true,
  nom: true,
  intitulePoste: true,
  departement: true,
  seniorite: true,
  dernierContactLe: true,
  proprietaireId: true,
  ...SOCIETES_DU_CONTACT,
  compteId: true,
  compte: {
    select: {
      id: true,
      nom: true,
      ville: true,
      secteur: true,
      dejaClientAvantCrm: true,
      proprietaireId: true,
      entite: true,
      proprietaire: { select: { prenom: true, nom: true } },
      ouverture: { select: { id: true } },
    },
  },
} satisfies Prisma.ContactSelect;

type LigneLegere = Prisma.ContactGetPayload<{ select: typeof CHAMPS_LEGERS }>;

/** Un prospect de la sélection : de quoi le classer et l'afficher en liste. */
export type ProspectSelectionne = {
  id: string;
  compteId: string | null;
  /** Échéance de la relance arrivée à terme, s'il y en a une. */
  relanceLe: Date | null;
  dernierContactLe: Date | null;
  /**
   * Lot 14 : pourquoi on ne l'appelle pas — « Client — contact géré par X »,
   * « Suivi par X jusqu'au JJ/MM ». Un contact bloqué reste AFFICHÉ (la base
   * dit qui le suit) mais n'entre jamais dans `ordre` : le mode appel ne le
   * propose pas.
   */
  blocage: string | null;
};

/**
 * Ce que le Mode appel n'affiche pas, et pourquoi (décision de Louis du
 * 09/12/2026) : « 21 contacts non affichés : 19 sans téléphone, 1 client,
 * 1 réservé par Paul ». Des NOMBRES, jamais des personnes — sauf le nom de qui
 * réserve, que la fiche du contact dit déjà (règle 54).
 */
export type ExclusDeLaSelection = {
  /** Chez un client : visibles seulement avec « Comptes : clients seulement ». */
  clients: number;
  /** Déjà rencontrés (membres d'une liste « Déjà rencontré ») : hors de la prospection froide. */
  dejaRencontres: number;
  /** Réservés à un collègue par un échange récent, par nom de collègue. */
  reserves: { nom: string; nombre: number }[];
  /** Dans la zone réservée à un autre BM (règle 96), par « BM — zone ». */
  territoires: { nom: string; nombre: number }[];
  /** Attribués à un collègue hors de son périmètre (compte ou contact). */
  collegues: number;
};

export type CompteDeLaSelection = {
  id: string | null;
  nom: string;
  ville: string | null;
  secteur: string | null;
  client: boolean;
  suiviPar: string | null;
  suiviParMoi: boolean;
  prospects: ProspectSelectionne[];
  /**
   * « Toute la base » : les prospects retenus de CE compte que suit un
   * collègue — un nombre, jamais une personne. Le compte n'apparaît pas une
   * seconde fois plus bas : vu à l'écran, le doublon faisait croire à deux
   * entreprises.
   */
  suivisAilleurs: number;
};

/** Un compte de ses sociétés dont les prospects sont suivis par un collègue. */
export type CompteSuiviAilleurs = {
  id: string;
  nom: string;
  ville: string | null;
  secteur: string | null;
  client: boolean;
  suiviPar: string | null;
  prospects: number;
};

export type Selection = {
  filtres: FiltresBase;
  /** Vrai si l'interrupteur n'a pas d'objet : on voit déjà toute la base. */
  perimetreTotal: boolean;
  comptes: CompteDeLaSelection[];
  /** Tous les prospects, dans l'ordre d'appel. C'est CETTE liste que le mode appel parcourt. */
  ordre: string[];
  /**
   * COSMIC FOUNDER et Founder (09/12/2026) : les contacts réservés à un
   * collègue restent dans leur Mode appel, avec le nom de qui les suit en
   * badge. Identifiant → nom.
   */
  reservesPar: Record<string, string>;
  exclus: ExclusDeLaSelection;
  suivisAilleurs: CompteSuiviAilleurs[];
  ailleurs: NonNullable<Awaited<ReturnType<typeof decrireCompteAilleurs>>>[];
  stats: {
    contacts: number;
    comptes: number;
    aRappelerAujourdhui: number;
    jamaisAppeles: number;
    /** Prospects de la sélection suivis par un collègue (« Toute la base » seulement). */
    horsPerimetre: number;
    /** Lot 14 : affichés, mais hors du mode appel (client, ou suivi par un collègue). */
    bloques: number;
  };
};

/** Le rang d'une séniorité : les décideurs d'abord. */
const RANG_SENIORITE = new Map<string, number>(SENIORITES.map((s, index) => [s.valeur, index]));

function horodatage(date: Date | null): number {
  // Jamais appelé = le plus ancien de tous.
  return date ? date.getTime() : Number.NEGATIVE_INFINITY;
}

/**
 * L'ordre des prospects d'un compte : la relance due d'abord, puis le moins
 * récemment touché (jamais appelé en tête), puis le plus décideur.
 */
function comparerProspects(
  a: ProspectSelectionne & { seniorite: string | null; nom: string },
  b: ProspectSelectionne & { seniorite: string | null; nom: string },
): number {
  // Un contact qu'on n'appelle pas ferme la marche de son compte.
  if (!a.blocage !== !b.blocage) return a.blocage ? 1 : -1;
  if (a.relanceLe || b.relanceLe) {
    if (!a.relanceLe) return 1;
    if (!b.relanceLe) return -1;
    if (a.relanceLe.getTime() !== b.relanceLe.getTime()) return a.relanceLe.getTime() - b.relanceLe.getTime();
  }
  const ecart = horodatage(a.dernierContactLe) - horodatage(b.dernierContactLe);
  if (ecart !== 0 && Number.isFinite(ecart)) return ecart;
  if (!a.dernierContactLe !== !b.dernierContactLe) return a.dernierContactLe ? 1 : -1;
  const rang = (RANG_SENIORITE.get(a.seniorite ?? "") ?? 99) - (RANG_SENIORITE.get(b.seniorite ?? "") ?? 99);
  if (rang !== 0) return rang;
  return a.nom.localeCompare(b.nom, "fr");
}

/**
 * La sélection : les prospects qui répondent aux critères, regroupés par
 * compte et rangés dans l'ordre où il faut les appeler.
 *
 * `sansStatut` lève le seul critère de statut : c'est ce dont la session
 * d'appels a besoin pour reconnaître ceux qu'elle vient d'appeler, et qui ne
 * sont plus « à appeler » précisément parce qu'on les a appelés.
 */
export async function selectionnerProspects(
  filtres: FiltresBase,
  contexte: Contexte,
  { maintenant = new Date(), sansStatut = false }: { maintenant?: Date; sansStatut?: boolean } = {},
): Promise<Selection> {
  const perimetre = await perimetreDe(contexte);
  const toutLaBase = filtres.portee === "BASE" && !perimetre.total;

  const et = clauseCriteres(filtres, contexte.entite);
  const statut = sansStatut ? null : clauseStatut(filtres, maintenant);
  if (statut) et.push(statut);

  // La portée borne la REQUÊTE : en « Toute la base », les contacts des
  // comptes de ses sociétés s'ajoutent — pour être COMPTÉS, jamais montrés.
  const portee: Prisma.ContactWhereInput = toutLaBase
    ? { OR: [filtreContacts(perimetre), { compte: { is: { ...ACTIF, ...filtreComptes(perimetre) } } }] }
    : filtreContacts(perimetre);

  const lignes = await db.contact.findMany({
    where: { AND: [...et, portee] },
    select: {
      ...CHAMPS_LEGERS,
      taches: {
        where: { ...RELANCE_OUVERTE, echeanceLe: { lte: endOfDay(maintenant) } },
        select: { echeanceLe: true },
        orderBy: { echeanceLe: "asc" },
        take: 1,
      },
    },
  });

  // Le métier, en mémoire (voir l'en-tête).
  const retenues =
    filtres.metiers.length === 0
      ? lignes
      : lignes.filter((ligne) =>
          metiersDuPoste(ligne.intitulePoste, ligne.departement).some((m) => filtres.metiers.includes(m)),
        );

  const visibles: (typeof retenues)[number][] = [];
  const caches: LigneLegere[] = [];
  // DÉCISION DE LOUIS DU 08/12/2026 : on appelle ses contacts et les contacts
  // LIBRES de tout le groupe, jamais ceux d'un compte attribué à un autre (hors
  // descendance et accès partagé). Le jumeau en mémoire de
  // `filtreContactsProspection`.
  const libres = await comptesLibres(db, retenues.map((ligne) => ligne.compteId));
  for (const ligne of retenues) {
    const libre = estConnecte(perimetre) && !!ligne.compteId && libres.has(ligne.compteId);
    const contactVu = contactVisible(perimetre, ligne) || (libre && !ligne.proprietaireId);
    const compteVu = !ligne.compte || compteDeProspection(perimetre, ligne.compte, libre);
    if (contactVu && compteVu) visibles.push(ligne);
    else caches.push(ligne);
  }

  // LOT 14 : client, ou réservé à un collègue. Calculé sur les seuls
  // contacts visibles : ce sont les seuls qu'on montre ou qu'on appelle.
  // Un contact client ne s'appelle que si l'on a choisi « Clients seulement ».
  // DÉJÀ RENCONTRÉ (21/12/2026) : hors de la prospection FROIDE seulement.
  // Une relance tiède les garde : la liste « Déjà rencontré » elle-même, ou
  // une session de relance (« À recontacter », `filtres.relance`).
  const listeFiltree = filtres.listeId
    ? await db.liste.findUnique({ where: { id: filtres.listeId }, select: { role: true } })
    : null;
  const tousLesBlocages = await blocagesDeDemarchage(
    visibles.map((ligne) => ligne.id),
    contexte,
    maintenant,
    {
      clientsAppelables: filtres.comptes === "CLIENTS",
      destination: { tiede: filtres.relance || listeFiltree?.role === ROLE_DEJA_RENCONTRE },
    },
  );
  // LES FOUNDERS VOIENT LES RÉSERVÉS (décision de Louis du
  // 09/12/2026) : les Founders appellent aussi un contact réservé à un
  // collègue, son nom en badge. Désigné par la PERMISSION, jamais par le nom
  // de l'habilitation (règle 15). Un client reste derrière le filtre, pour
  // tout le monde.
  const voitLesReserves = aLaPermission(contexte, "VOIR_CONTACTS_RESERVES");
  const reservesPar: Record<string, string> = {};
  const blocages = new Map<string, Blocage>();
  for (const [id, blocage] of tousLesBlocages) {
    if (blocage.type === "RESERVE" && voitLesReserves) reservesPar[id] = blocage.parNom ?? "un collègue";
    // Une ZONE d'un autre BM (règle 96) : badge, jamais masquage, pour qui
    // voit les réservés — « Réservé · Alexis — Occitanie ».
    else if (blocage.type === "TERRITOIRE" && voitLesReserves) reservesPar[id] = `${blocage.parNom ?? "un collègue"} — ${blocage.zone ?? ""}`;
    else blocages.set(id, blocage);
  }
  const appelables = visibles.filter((ligne) => !blocages.has(ligne.id));

  const parReservant = new Map<string, number>();
  const parTerritoire = new Map<string, number>();
  let clientsExclus = 0;
  let dejaRencontres = 0;
  for (const blocage of blocages.values()) {
    if (blocage.type === "CLIENT") clientsExclus += 1;
    else if (blocage.type === "DEJA_RENCONTRE") dejaRencontres += 1;
    else if (blocage.type === "TERRITOIRE") {
      const nom = `${blocage.parNom ?? "un collègue"} — ${blocage.zone ?? ""}`;
      parTerritoire.set(nom, (parTerritoire.get(nom) ?? 0) + 1);
    } else {
      const nom = blocage.parNom ?? "un collègue";
      parReservant.set(nom, (parReservant.get(nom) ?? 0) + 1);
    }
  }

  const comptes = regrouper(visibles, filtres, contexte.utilisateurId, blocages);
  const ordre = ordreDAppel(appelables, filtres);
  const ailleursParCompte = toutLaBase ? suivisAilleurs(caches, filtres) : [];
  const parId = new Map(comptes.map((compte) => [compte.id, compte]));
  for (const compte of ailleursParCompte) {
    const visible = parId.get(compte.id);
    if (visible) visible.suivisAilleurs = compte.prospects;
  }

  return {
    filtres,
    perimetreTotal: perimetre.total,
    comptes,
    ordre,
    reservesPar,
    exclus: {
      clients: clientsExclus,
      dejaRencontres,
      reserves: [...parReservant].map(([nom, nombre]) => ({ nom, nombre })).sort((a, b) => b.nombre - a.nombre || a.nom.localeCompare(b.nom, "fr")),
      // 21/12/2026 (règle 96) : les zones réservées à un autre BM, par zone.
      territoires: [...parTerritoire].map(([nom, nombre]) => ({ nom, nombre })).sort((a, b) => b.nombre - a.nombre || a.nom.localeCompare(b.nom, "fr")),
      // « Toute la base » compte ses contacts cachés à part (`horsPerimetre`) ;
      // dans le périmètre, ils ne sont pas même lus — sauf ceux d'un compte
      // attribué à un collègue, écartés ici.
      collegues: caches.length,
    },
    // Seulement les comptes dont on ne voit AUCUN prospect retenu : les autres
    // portent leur nombre sur leur propre ligne.
    suivisAilleurs: ailleursParCompte.filter((compte) => !parId.has(compte.id)),
    ailleurs: filtres.recherche && !perimetre.total ? await comptesAilleurs(filtres.recherche, perimetre) : [],
    stats: {
      contacts: ordre.length,
      comptes: comptes.length,
      aRappelerAujourdhui: appelables.filter((ligne) => ligne.taches.length > 0).length,
      jamaisAppeles: appelables.filter((ligne) => !ligne.dernierContactLe).length,
      horsPerimetre: caches.length,
      bloques: visibles.length - appelables.length,
    },
  };
}

/**
 * L'ORDRE D'APPEL, À PLAT (décision de Louis du 09/12/2026) : les relances du
 * jour d'abord, puis les jamais appelés, puis les autres — quelle que soit
 * l'entreprise. Regroupé par compte, l'ordre faisait passer les cinq jamais
 * appelés d'un compte avant la relance du jour du suivant. « Clients
 * d'abord » départage à l'intérieur d'un même rang.
 */
function ordreDAppel(
  lignes: (LigneLegere & { taches: { echeanceLe: Date }[] })[],
  filtres: FiltresBase,
): string[] {
  const rang = (ligne: (typeof lignes)[number]) => (ligne.taches.length > 0 ? 0 : !ligne.dernierContactLe ? 1 : 2);
  const client = (ligne: (typeof lignes)[number]) =>
    !!ligne.compte && compteEstClient({ ouvert: !!ligne.compte.ouverture, dejaClientAvantCrm: ligne.compte.dejaClientAvantCrm });
  const cle = (ligne: (typeof lignes)[number]) => ({
    id: ligne.id,
    compteId: ligne.compteId,
    relanceLe: ligne.taches[0]?.echeanceLe ?? null,
    dernierContactLe: ligne.dernierContactLe,
    blocage: null,
    seniorite: ligne.seniorite,
    nom: ligne.nom,
  });
  return [...lignes]
    .sort((a, b) => {
      const ecart = rang(a) - rang(b);
      if (ecart !== 0) return ecart;
      if (filtres.comptes === "CLIENTS_DABORD" && client(a) !== client(b)) return client(a) ? -1 : 1;
      return comparerProspects(cle(a), cle(b));
    })
    .map((ligne) => ligne.id);
}

function regrouper(
  lignes: (LigneLegere & { taches: { echeanceLe: Date }[] })[],
  filtres: FiltresBase,
  moi: string | null,
  blocages: ReadonlyMap<string, Blocage>,
): CompteDeLaSelection[] {
  const groupes = new Map<string, CompteDeLaSelection & { cles: (ProspectSelectionne & { seniorite: string | null; nom: string })[] }>();

  for (const ligne of lignes) {
    const cle = ligne.compteId ?? "";
    let groupe = groupes.get(cle);
    if (!groupe) {
      const compte = ligne.compte;
      groupe = {
        id: compte?.id ?? null,
        nom: compte?.nom ?? "Sans entreprise",
        ville: compte?.ville ?? null,
        secteur: compte?.secteur ?? null,
        client: compte ? compteEstClient({ ouvert: !!compte.ouverture, dejaClientAvantCrm: compte.dejaClientAvantCrm }) : false,
        suiviPar: compte?.proprietaire ? nomComplet(compte.proprietaire.prenom, compte.proprietaire.nom) : null,
        suiviParMoi: !!moi && compte?.proprietaireId === moi,
        prospects: [],
        suivisAilleurs: 0,
        cles: [],
      };
      groupes.set(cle, groupe);
    }
    groupe.cles.push({
      id: ligne.id,
      compteId: ligne.compteId,
      relanceLe: ligne.taches[0]?.echeanceLe ?? null,
      dernierContactLe: ligne.dernierContactLe,
      blocage: blocages.get(ligne.id)?.libelle ?? null,
      seniorite: ligne.seniorite,
      nom: ligne.nom,
    });
  }

  const liste = [...groupes.values()].map((groupe) => {
    groupe.cles.sort(comparerProspects);
    const { cles, ...reste } = groupe;
    return {
      ...reste,
      prospects: cles.map(({ id, compteId, relanceLe, dernierContactLe, blocage }) => ({
        id,
        compteId,
        relanceLe,
        dernierContactLe,
        blocage,
      })),
      _tete: cles[0],
    };
  });

  // L'ordre des comptes : clients d'abord si demandé, puis celui dont le
  // prospect de tête est le plus urgent, puis l'alphabet. Les contacts sans
  // entreprise ferment la marche.
  liste.sort((a, b) => {
    if (!a.id !== !b.id) return a.id ? -1 : 1;
    if (filtres.comptes === "CLIENTS_DABORD" && a.client !== b.client) return a.client ? -1 : 1;
    const urgence = comparerProspects(a._tete, b._tete);
    if (urgence !== 0) return urgence;
    return a.nom.localeCompare(b.nom, "fr");
  });

  return liste.map(({ _tete: _ignore, ...compte }) => compte);
}

/** Les comptes visibles dont les prospects retenus sont suivis par un collègue — en NOMBRE. */
function suivisAilleurs(caches: LigneLegere[], filtres: FiltresBase): CompteSuiviAilleurs[] {
  const parCompte = new Map<string, CompteSuiviAilleurs>();
  for (const ligne of caches) {
    const compte = ligne.compte;
    // Un contact sans entreprise hors périmètre ne se décrit d'aucune façon.
    if (!compte) continue;
    const deja = parCompte.get(compte.id);
    if (deja) {
      deja.prospects += 1;
      continue;
    }
    parCompte.set(compte.id, {
      id: compte.id,
      nom: compte.nom,
      ville: compte.ville,
      secteur: compte.secteur,
      client: compteEstClient({ ouvert: !!compte.ouverture, dejaClientAvantCrm: compte.dejaClientAvantCrm }),
      suiviPar: compte.proprietaire ? nomComplet(compte.proprietaire.prenom, compte.proprietaire.nom) : null,
      prospects: 1,
    });
  }
  return [...parCompte.values()].sort((a, b) => {
    if (filtres.comptes === "CLIENTS_DABORD" && a.client !== b.client) return a.client ? -1 : 1;
    return a.nom.localeCompare(b.nom, "fr");
  });
}

/** Les comptes d'une autre société qui répondent à la recherche — cinq au plus. */
async function comptesAilleurs(recherche: string, perimetre: Perimetre) {
  const candidats = await db.compte.findMany({
    where: { ...ACTIF, OR: [{ nom: contientTexte(recherche) }, { ville: contientTexte(recherche) }] },
    select: { id: true, entite: true, proprietaireId: true },
    orderBy: { nom: "asc" },
    take: 50,
  });
  const visibles = await db.compte.findMany({
    where: { id: { in: candidats.map((c) => c.id) }, ...filtreComptes(perimetre) },
    select: { id: true },
  });
  const vus = new Set(visibles.map((c) => c.id));
  const decrits = await Promise.all(
    candidats.filter((c) => !vus.has(c.id)).slice(0, 5).map((c) => decrireCompteAilleurs(c.id)),
  );
  return decrits.filter((compte) => compte !== null);
}

// -----------------------------------------------------------------------------
//  La base de prospection : la page affichée
// -----------------------------------------------------------------------------

const CHAMPS_PROSPECT = {
  id: true,
  prenom: true,
  nom: true,
  intitulePoste: true,
  departement: true,
  seniorite: true,
  statut: true,
  email: true,
  telephone: true,
  mobile: true,
  linkedinUrl: true,
  localisation: true,
  codePostal: true,
  notes: true,
  dernierContactLe: true,
  proprietaireId: true,
  ...SOCIETES_DU_CONTACT,
  compteId: true,
} satisfies Prisma.ContactSelect;

/**
 * Le détail des prospects d'une sélection, avec les champs que la base
 * affiche (lot 12, export) : des identifiants DÉJÀ retenus par
 * `selectionnerProspects`, donc déjà dans le périmètre de qui demande.
 */
export async function detaillerProspects(ids: readonly string[], perimetre: Perimetre) {
  const details = await masquerSelonPerimetre(
    await db.contact.findMany({ where: { id: { in: [...ids] } }, select: CHAMPS_PROSPECT }),
    perimetre,
  );
  return new Map(details.map((contact) => [contact.id, contact]));
}

/** Règle 97 : les coordonnées vidées pour les fiches dont le lecteur ne les voit pas. */
async function masquerSelonPerimetre<T extends { id: string; proprietaireId: string | null; compteId: string | null; societes: { societeCode: string }[] }>(
  contacts: T[],
  perimetre: Perimetre,
): Promise<T[]> {
  const voit = await coordonneesVisiblesPour(contacts, perimetre);
  return contacts.map((contact) => (voit.has(contact.id) ? contact : masquerCoordonnees(contact)));
}

export type ProspectAffiche = Prisma.ContactGetPayload<{ select: typeof CHAMPS_PROSPECT }> & {
  relanceLe: Date | null;
  blocage: string | null;
  metiers: string[];
};

/**
 * La base de prospection : la sélection, ses chiffres, et le détail des
 * comptes de la page — coordonnées comprises, lues pour eux seuls.
 */
export async function lireBaseProspection(
  filtres: FiltresBase,
  { page = 1 }: { page?: number },
  contexte: Contexte,
) {
  const selection = await selectionnerProspects(filtres, contexte);
  const pages = Math.max(1, Math.ceil(selection.comptes.length / COMPTES_PAR_PAGE));
  const pageCourante = Math.min(Math.max(1, page), pages);
  const comptesDeLaPage = selection.comptes.slice(
    (pageCourante - 1) * COMPTES_PAR_PAGE,
    pageCourante * COMPTES_PAR_PAGE,
  );

  const ids = comptesDeLaPage.flatMap((compte) => compte.prospects.map((p) => p.id));
  const compteIds = comptesDeLaPage.map((compte) => compte.id).filter((id): id is string => !!id);
  const perimetre = await perimetreDe(contexte);

  const [details, demarchables] = await Promise.all([
    db.contact
      .findMany({ where: { id: { in: ids } }, select: CHAMPS_PROSPECT })
      .then((contacts) => masquerSelonPerimetre(contacts, perimetre)),
    // « N restants sur M » : M compte les prospects VISIBLES et démarchables
    // du compte, tous statuts confondus — la taille du compte pour soi.
    db.contact.groupBy({
      by: ["compteId"],
      where: { ...ACTIF, optOut: false, compteId: { in: compteIds }, ...filtreContacts(perimetre) },
      _count: { _all: true },
    }),
  ]);
  const parId = new Map(details.map((contact) => [contact.id, contact]));
  const taille = new Map(demarchables.map((ligne) => [ligne.compteId, ligne._count._all]));

  return reussite({
    ...selection,
    page: pageCourante,
    pages,
    comptesDeLaPage: comptesDeLaPage.map((compte) => ({
      ...compte,
      demarchables: compte.id ? (taille.get(compte.id) ?? compte.prospects.length) : compte.prospects.length,
      prospects: compte.prospects
        .map((prospect) => {
          const detail = parId.get(prospect.id);
          return detail
            ? {
                ...detail,
                relanceLe: prospect.relanceLe,
                blocage: prospect.blocage,
                metiers: metiersDuPoste(detail.intitulePoste, detail.departement).map((m) =>
                  libelle(METIERS_PROSPECT, m),
                ),
              }
            : null;
        })
        .filter((p): p is ProspectAffiche => p !== null),
    })),
  });
}

export type BaseProspection = Extract<
  Awaited<ReturnType<typeof lireBaseProspection>>,
  { succes: true }
>["donnees"];

// -----------------------------------------------------------------------------
//  Le prospect sélectionné : panneau de la base et carte du mode appel
// -----------------------------------------------------------------------------

/**
 * Tout ce qu'il faut savoir avant de décrocher : la personne, son compte, la
 * mission qu'on y a, ses collègues qu'on connaît, et une accroche.
 *
 * Rend `null` si le contact n'est pas visible : un identifiant tapé dans
 * l'adresse n'ouvre rien (règle 17).
 */
export async function lireProspect(contactId: string, contexte: Contexte, maintenant = new Date()) {
  const perimetre = await perimetreDe(contexte);
  const contact = await db.contact.findFirst({
    where: { id: contactId, ...ACTIF, ...filtreContacts(perimetre) },
    select: {
      ...CHAMPS_PROSPECT,
      optOut: true,
      // Lot 18 : la carte du mode appel coche ses listes, comme sa fiche.
      listes: { select: { listeId: true } },
      compte: {
        select: {
          id: true,
          nom: true,
          ville: true,
          codePostal: true,
          secteur: true,
          dejaClientAvantCrm: true,
          proprietaire: { select: { prenom: true, nom: true } },
          ouverture: { select: { ouvertLe: true } },
        },
      },
      activites: {
        where: ACTIF,
        orderBy: { dateActivite: "desc" },
        take: 1,
        select: { type: true, dateActivite: true, sujet: true },
      },
      taches: {
        where: RELANCE_OUVERTE,
        orderBy: { echeanceLe: "asc" },
        take: 1,
        select: { titre: true, echeanceLe: true },
      },
    },
  });
  if (!contact || contact.optOut) return null;
  // Règle 97 : la carte d'un contact dont on ne voit pas les coordonnées les
  // reçoit vides — la même décision que la fiche et la liste.
  if (!(await coordonneesVisiblesPour([contact], perimetre)).has(contact.id)) Object.assign(contact, masquerCoordonnees(contact));

  const compte = contact.compte;
  const client = compte
    ? compteEstClient({ ouvert: !!compte.ouverture, dejaClientAvantCrm: compte.dejaClientAvantCrm })
    : false;

  const [missions, collegues, collegesCaches] = compte
    ? await Promise.all([
        db.mission.findMany({
          where: { ...ACTIF, compteId: compte.id, statut: { in: [...STATUTS_MISSION_ACTIFS] }, ...filtreMissions(perimetre) },
          orderBy: { demarragePrevuLe: "asc" },
          take: 3,
          select: {
            id: true,
            statut: true,
            demarragePrevuLe: true,
            finPrevueLe: true,
            candidat: { select: { prenom: true, nom: true } },
            besoin: { select: { titre: true } },
            renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
          },
        }),
        db.contact.findMany({
          where: { ...ACTIF, compteId: compte.id, id: { not: contact.id }, ...filtreContacts(perimetre) },
          orderBy: [{ dernierContactLe: { sort: "desc", nulls: "last" } }, { nom: "asc" }],
          take: 6,
          select: {
            id: true,
            prenom: true,
            nom: true,
            intitulePoste: true,
            statut: true,
            optOut: true,
            dernierContactLe: true,
            activites: DERNIER_P_PLUS,
          },
        }),
        db.contact.count({ where: { ...ACTIF, compteId: compte.id } }),
      ])
    : [[], [], 0];

  // Le collègue « rencontré » : un rendez-vous réalisé dans les 90 derniers
  // jours. Plus ancien, le citer sonnerait faux au téléphone.
  const seuilRencontre = addDays(maintenant, -90);
  const rencontre = collegues.find(
    (c) => c.activites[0]?.etatRendezVous === "REALISE" && c.activites[0].dateActivite >= seuilRencontre,
  );
  const mission = missions[0];
  const metiers = metiersDuPoste(contact.intitulePoste, contact.departement);
  const metierCitable = metiers.find((m) => METIERS_TECHNIQUES.includes(m));

  const accroche: Accroche = suggererAccroche({
    client,
    // « Data Engineer — socle de données clients » : au téléphone, le poste
    // suffit, le détail du chantier reste dans le CRM.
    consultant: mission ? { prenom: mission.candidat.prenom, poste: mission.besoin.titre.split(" — ")[0] } : null,
    collegueRencontre: rencontre
      ? { nom: nomComplet(rencontre.prenom, rencontre.nom), poste: rencontre.intitulePoste }
      : null,
    information: contact.notes,
    // Seul un métier TECHNIQUE se cite : « vos chantiers sur la partie
    // Ressources humaines » sonne faux face à une recruteuse — vérifié à
    // l'écran, sur le jeu de démonstration.
    metier: metierCitable ? libelle(METIERS_PROSPECT, metierCitable) : null,
  });

  return {
    ...contact,
    client,
    // 19/12/2026 (retours de Sophie) : la région et ses référents — une
    // information, jamais un accès. Depuis le 21/12/2026, celle du CONTACT
    // (son code postal, sinon le siège du compte). Sans code postal, pas de région.
    region: etiquetteRegion(contact, compte, await lireReferentsRegions()),
    metiers: metiers.map((m) => libelle(METIERS_PROSPECT, m)),
    dernierEchange: contact.activites[0] ?? null,
    relance: contact.taches[0] ?? null,
    compte: compte
      ? {
          id: compte.id,
          nom: compte.nom,
          ville: compte.ville,
          secteur: compte.secteur,
          clientDepuis: compte.ouverture?.ouvertLe ?? null,
          suiviPar: compte.proprietaire ? nomComplet(compte.proprietaire.prenom, compte.proprietaire.nom) : null,
        }
      : null,
    missions: missions.map((m) => ({
      id: m.id,
      statut: m.statut,
      consultant: nomComplet(m.candidat.prenom, m.candidat.nom),
      poste: m.besoin.titre,
      demarrageLe: m.demarragePrevuLe,
      finLe: finQuiFaitFoi(m),
    })),
    collegues: collegues.map((c) => ({
      id: c.id,
      nom: nomComplet(c.prenom, c.nom),
      poste: c.intitulePoste,
      etat: c.optOut
        ? "opposé au démarchage"
        : c.activites[0]
          ? c.activites[0].etatRendezVous === "PRIS"
            ? "RDV prévu"
            : "RDV passé"
          : libelle(STATUTS_CONTACT, c.statut).toLowerCase(),
      rdvLe: c.activites[0]?.dateActivite ?? null,
    })),
    // Déduit du total, jamais compté par une négation (règle 17).
    colleguesCaches: Math.max(0, collegesCaches - 1 - collegues.length),
    accroche,
  };
}

export type Prospect = NonNullable<Awaited<ReturnType<typeof lireProspect>>>;

// -----------------------------------------------------------------------------
//  La session d'appels
// -----------------------------------------------------------------------------

/**
 * Une session d'appels : la sélection, moins ceux qu'on a déjà appelés depuis
 * son début, et ce que ces appels ont donné.
 *
 * RIEN N'EST STOCKÉ (choix de Louis, 12/11/2026). Une session, c'est une
 * adresse — les critères et l'heure de début. Ceux qu'on a traités, ce sont
 * les appels consignés par le mode appel depuis cette heure, PAR SOI, sur des
 * contacts qui répondent aux critères hors statut. Les restants, c'est la
 * sélection d'aujourd'hui, moins ceux-là. Ainsi la session ne se périme pas,
 * ne se nettoie pas, et deux onglets ouverts sur la même adresse disent la
 * même chose. La conséquence voulue : un contact appelé reste dans la
 * session même si l'appel l'a sorti de « à appeler ».
 */
export async function lireSessionAppel(
  filtres: FiltresBase,
  {
    debut,
    contactId,
    passes = [],
  }: {
    debut: Date;
    contactId?: string | null;
    /** Lot E : les contacts « passés » sans appel, renvoyés en fin de session. */
    passes?: readonly string[];
  },
  contexte: Contexte,
  maintenant = new Date(),
) {
  const [selection, elargie, appels] = await Promise.all([
    selectionnerProspects(filtres, contexte, { maintenant }),
    selectionnerProspects(filtres, contexte, { maintenant, sansStatut: true }),
    contexte.utilisateurId
      ? db.activite.findMany({
          where: {
            ...ACTIF,
            type: "APPEL",
            auteurId: contexte.utilisateurId,
            issueAppel: { not: null },
            contactId: { not: null },
            // LES APPELÉS DU JOUR (09/12/2026) : depuis le début de la journée
            // de la session, pas de son heure de début — changer un filtre ne
            // fait pas oublier qui l'on a déjà appelé aujourd'hui.
            creeLe: { gte: startOfDay(debut) },
          },
          orderBy: { creeLe: "asc" },
          select: { contactId: true, issueAppel: true },
        })
      : Promise.resolve([]),
  ]);

  const dansLaSession = new Set(elargie.ordre);
  const traites = new Map<string, string>();
  for (const appel of appels) {
    if (appel.contactId && dansLaSession.has(appel.contactId)) traites.set(appel.contactId, appel.issueAppel ?? "");
  }
  const aAppeler = selection.ordre.filter((id) => !traites.has(id));

  // LOT E (décision de Louis du 08/12/2026) : un contact SANS AUCUN NUMÉRO
  // n'entre pas dans la file — on ne peut pas l'appeler. Il est mis à part
  // (« à enrichir »), nommé, avec un lien vers sa fiche pour y ajouter un numéro.
  // Cherché parmi TOUS les appelables des critères, statut compris : un numéro
  // manque aussi à qui n'est pas à rappeler aujourd'hui (09/12/2026).
  const nonTraites = elargie.ordre.filter((id) => !traites.has(id));
  const sansNumero = nonTraites.length
    ? await db.contact.findMany({
        where: {
          id: { in: nonTraites },
          AND: [
            { OR: [{ mobile: null }, { mobile: "" }] },
            { OR: [{ telephone: null }, { telephone: "" }] },
          ],
        },
        orderBy: [{ nom: "asc" }, { id: "asc" }],
        select: { id: true, prenom: true, nom: true, compte: { select: { nom: true } } },
      })
    : [];
  const exclus = new Set(sansNumero.map((contact) => contact.id));
  const fixes = await compterExclusFixes(filtres, contexte);
  const horsStatut = nonTraites.filter((id) => !exclus.has(id) && !aAppeler.includes(id)).length;
  // Ceux qu'on a passés reviennent en fin de file, dans l'ordre où on les a passés.
  const passesDansLaFile = passes.filter((id) => aAppeler.includes(id) && !exclus.has(id));
  const restants = [
    ...aAppeler.filter((id) => !exclus.has(id) && !passesDansLaFile.includes(id)),
    ...passesDansLaFile,
  ];

  // Les comptes de la session : ceux de la sélection, plus ceux dont tous les
  // prospects ont été appelés (« terminé »), dans l'ordre de la sélection.
  const comptesParId = new Map(elargie.comptes.map((compte) => [compte.id ?? "", compte]));
  const restantsParCompte = new Map<string, number>();
  for (const compte of selection.comptes) {
    // « À enrichir » n'est pas un restant : on ne peut pas l'appeler (lot E).
    restantsParCompte.set(compte.id ?? "", compte.prospects.filter((p) => !p.blocage && !traites.has(p.id) && !exclus.has(p.id)).length);
  }
  const traitesParCompte = new Map<string, number>();
  for (const compte of elargie.comptes) {
    const n = compte.prospects.filter((p) => traites.has(p.id)).length;
    if (n > 0) traitesParCompte.set(compte.id ?? "", n);
  }
  const cles = [
    ...selection.comptes.map((c) => c.id ?? ""),
    ...[...traitesParCompte.keys()].filter((cle) => !restantsParCompte.has(cle)),
  ];
  const comptes = [...new Set(cles)]
    .map((cle) => {
      const compte = comptesParId.get(cle) ?? selection.comptes.find((c) => (c.id ?? "") === cle);
      if (!compte) return null;
      const reste = restantsParCompte.get(cle) ?? 0;
      const faits = traitesParCompte.get(cle) ?? 0;
      return { id: compte.id, nom: compte.nom, client: compte.client, restants: reste, traites: faits };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null && c.restants + c.traites > 0);

  // Le contact en cours : celui qu'on a demandé, s'il est de la session, sinon
  // le premier restant.
  const demande = contactId && (restants.includes(contactId) || traites.has(contactId)) ? contactId : null;
  const courantId = demande ?? restants[0] ?? null;
  const [courant, liste] = await Promise.all([
    courantId ? lireProspect(courantId, contexte, maintenant) : Promise.resolve(null),
    // La liste « comme un tableau Excel », dans le même ordre (09/12/2026).
    perimetreDe(contexte).then((perimetre) => decrireLignesAppel(restants, traites, maintenant, perimetre)),
  ]);

  const issues = [...traites.values()];
  return {
    filtres,
    debut,
    // Lot 18 : le Mode appel porte le choix de portée qu'offrait la base.
    perimetreTotal: selection.perimetreTotal,
    comptes,
    // Ceux qu'on peut appeler : « à enrichir » est compté à part (lot E), pour
    // que « Contact 3 sur N » et les restants des comptes disent la même chose
    // (contrôle 13).
    total: restants.length + traites.size,
    traites: traites.size,
    restants,
    // La position du contact en cours dans la session, à partir de 1.
    position: courantId ? traites.size + Math.max(1, restants.indexOf(courantId) + 1) : null,
    dejaAppele: courantId ? traites.get(courantId) ?? null : null,
    courant,
    // Le suivant : le premier restant qui n'est pas celui en cours.
    suivantId: restants.find((id) => id !== courantId) ?? null,
    lignes: liste.lignes,
    lignesTronquees: liste.tronquee,
    // Ce que la session n'affiche pas, et pourquoi (09/12/2026).
    nonAffiches: decrireNonAffiches({
      sansTelephone: sansNumero.length,
      horsStatut,
      clients: elargie.exclus.clients,
      dejaRencontres: elargie.exclus.dejaRencontres,
      reserves: elargie.exclus.reserves,
      territoires: elargie.exclus.territoires,
      collegues: elargie.exclus.collegues,
      opposes: fixes.opposes,
      esn: fixes.esn,
    }),
    reservesPar: selection.reservesPar,
    aEnrichir: sansNumero.map((contact) => ({
      id: contact.id,
      nom: nomComplet(contact.prenom, contact.nom),
      compte: contact.compte?.nom ?? null,
    })),
    compteurs: {
      appels: traites.size,
      decroches: issues.filter((issue) => ISSUES_DECROCHEES.includes(issue)).length,
      rdv: issues.filter((issue) => issue === "RDV_PRIS").length,
    },
  };
}

export type SessionAppel = Awaited<ReturnType<typeof lireSessionAppel>>;

/** Une raison de ne pas afficher des contacts : « 19 sans téléphone ». */
export type MotifNonAffiche = { code: "SANS_TELEPHONE" | "HORS_STATUT" | "CLIENTS" | "DEJA_RENCONTRES" | "RESERVES" | "TERRITOIRES" | "COLLEGUES" | "OPPOSES" | "ESN"; nombre: number; libelle: string };

/**
 * « 21 contacts non affichés : 19 sans téléphone, 1 client, 1 réservé par
 * Paul ». Pure : la session compte, cette fonction met en mots, dans l'ordre
 * où l'on peut agir (un numéro se complète ; un client ou une opposition, non).
 */
export function decrireNonAffiches(comptes: {
  sansTelephone: number;
  horsStatut: number;
  clients: number;
  /** Absent d'un appel ancien : zéro. */
  dejaRencontres?: number;
  reserves: readonly { nom: string; nombre: number }[];
  /** Absent d'un appel ancien : aucun. « Alexis Martin — Occitanie ». */
  territoires?: readonly { nom: string; nombre: number }[];
  collegues: number;
  opposes: number;
  esn: number;
}): { total: number; motifs: MotifNonAffiche[] } {
  const s = (n: number) => (n > 1 ? "s" : "");
  const motifs: MotifNonAffiche[] = [
    { code: "SANS_TELEPHONE" as const, nombre: comptes.sansTelephone, libelle: `${comptes.sansTelephone} sans téléphone` },
    { code: "HORS_STATUT" as const, nombre: comptes.horsStatut, libelle: `${comptes.horsStatut} hors du filtre « À appeler »` },
    { code: "CLIENTS" as const, nombre: comptes.clients, libelle: `${comptes.clients} client${s(comptes.clients)}` },
    {
      code: "DEJA_RENCONTRES" as const,
      nombre: comptes.dejaRencontres ?? 0,
      libelle: `${comptes.dejaRencontres ?? 0} déjà rencontré${s(comptes.dejaRencontres ?? 0)} (liste « Déjà rencontré »)`,
    },
    ...comptes.reserves.map((r) => ({
      code: "RESERVES" as const,
      nombre: r.nombre,
      libelle: `${r.nombre} réservé${s(r.nombre)} par ${r.nom}`,
    })),
    ...(comptes.territoires ?? []).map((t) => ({
      code: "TERRITOIRES" as const,
      nombre: t.nombre,
      libelle: `${t.nombre} dans la zone réservée à ${t.nom}`,
    })),
    { code: "COLLEGUES" as const, nombre: comptes.collegues, libelle: `${comptes.collegues} suivi${s(comptes.collegues)} par un collègue` },
    { code: "OPPOSES" as const, nombre: comptes.opposes, libelle: `${comptes.opposes} opposé${s(comptes.opposes)} au démarchage` },
    { code: "ESN" as const, nombre: comptes.esn, libelle: `${comptes.esn} chez une ESN concurrente` },
  ].filter((motif) => motif.nombre > 0);
  return { total: motifs.reduce((n, m) => n + m.nombre, 0), motifs };
}

/**
 * Les contacts des critères que la sélection écarte TOUJOURS : opposés au
 * démarchage (règle 4) et ESN concurrentes. Comptés dans ce que l'on voit dans
 * Comptes & contacts (`filtreContactsProspection`), jamais au-delà.
 */
async function compterExclusFixes(filtres: FiltresBase, contexte: Contexte): Promise<{ opposes: number; esn: number }> {
  const perimetre = await perimetreDe(contexte);
  const lignes = await db.contact.findMany({
    where: {
      AND: [
        ...clauseCriteres(filtres, contexte.entite, { avecExclus: true }),
        filtreContactsProspection(perimetre),
        { OR: [{ optOut: true }, { compte: { is: { typeCompte: "ESN_CONCURRENT" } } }] },
      ],
    },
    select: { optOut: true, intitulePoste: true, departement: true, compte: { select: { typeCompte: true } } },
  });
  const retenues =
    filtres.metiers.length === 0
      ? lignes
      : lignes.filter((ligne) => metiersDuPoste(ligne.intitulePoste, ligne.departement).some((m) => filtres.metiers.includes(m)));
  // L'opposition prime : un opposé chez une ESN est compté une fois, opposé.
  const opposes = retenues.filter((ligne) => ligne.optOut).length;
  return { opposes, esn: retenues.length - opposes };
}

// -----------------------------------------------------------------------------
//  Les options des filtres
// -----------------------------------------------------------------------------

/**
 * Les secteurs et entreprises proposés dans les filtres, DÉCOUVERTS dans ce
 * qu'on voit — comme les lignes de l'explorateur. Les énumérer depuis toute
 * la base proposerait des choix qui ne rendent rien, et nommerait des
 * comptes d'autres sociétés.
 */
export async function lireOptionsFiltresProspection(contexte: Contexte) {
  const perimetre = await perimetreDe(contexte);
  const comptes = await db.compte.findMany({
    where: { ...ACTIF, ...filtreComptes(perimetre), contacts: { some: { ...ACTIF, optOut: false, ...filtreContacts(perimetre) } } },
    select: { id: true, nom: true, secteur: true },
    orderBy: { nom: "asc" },
  });
  const secteurs = [...new Set(comptes.map((c) => c.secteur?.trim()).filter((s): s is string => !!s))].sort(
    (a, b) => a.localeCompare(b, "fr"),
  );
  // 11/12/2026 : le filtre « Société » des contacts (sociétés qui portent
  // des affaires, jamais le Groupe).
  const societes = await db.societe.findMany({
    where: { couvreLeGroupe: false },
    orderBy: [{ ordre: "asc" }, { nom: "asc" }],
    select: { code: true, nom: true },
  });
  const [listes, porteurs] = await Promise.all([
    db.liste.findMany({ orderBy: { nom: "asc" }, select: { id: true, nom: true } }),
    perimetre.total
      ? db.utilisateur.findMany({ where: { actif: true }, orderBy: [{ prenom: "asc" }, { nom: "asc" }], select: { id: true, prenom: true, nom: true } })
      : db.utilisateur.findMany({
          where: { actif: true, id: { in: [...perimetre.utilisateurIds] } },
          orderBy: [{ prenom: "asc" }, { nom: "asc" }],
          select: { id: true, prenom: true, nom: true },
        }),
  ]);
  return {
    secteurs,
    comptes: comptes.map((c) => ({ id: c.id, libelle: c.nom })),
    listes: listes.map((l) => ({ id: l.id, libelle: l.nom })),
    porteurs: porteurs.map((u) => ({ id: u.id, libelle: nomComplet(u.prenom, u.nom) })),
    societes: societes.map((s) => ({ id: s.code, libelle: s.nom })),
    /** La société que le filtre retient quand l'adresse n'en dit rien. */
    societeActive: contexte.entite as string,
  };
}

// -----------------------------------------------------------------------------
//  « Ma journée » : la prospection du jour, comptée ici
// -----------------------------------------------------------------------------

/**
 * Ce que « Démarrer mes appels » ouvrira : mes contacts à appeler ou à
 * rappeler. Compté par `selectionnerProspects`, donc le nombre affiché dans
 * « Ma journée » est celui de la session qu'il lance.
 */
export async function compterProspectionDuJour(contexte: Contexte, maintenant = new Date()) {
  // Lot 18 : sans base de prospection, « clients » et « prospects » ouvrent
  // le Mode appel sur leur part de la sélection.
  const voir = "/prospection/appel";
  const vide = { total: 0, clients: 0, prospects: 0, aRappeler: 0, adresses: { appel: "/prospection/appel", clients: voir, prospects: voir } };
  if (!contexte.utilisateurId) return vide;
  const filtres = filtresProspectionDuJour(contexte.utilisateurId);
  const selection = await selectionnerProspects(filtres, contexte, { maintenant });
  // Clients et prospects PARTAGENT la sélection : un contact sans entreprise
  // est un prospect (`clauseCriteres`). Les deux nombres font donc le total,
  // et chaque lien ouvre exactement sa part.
  const clients = selection.comptes
    .filter((c) => c.client)
    .reduce((n, c) => n + c.prospects.filter((p) => !p.blocage).length, 0);
  return {
    total: selection.stats.contacts,
    clients,
    prospects: selection.stats.contacts - clients,
    aRappeler: selection.stats.aRappelerAujourdhui,
    adresses: {
      appel: `/prospection/appel?${versRequete(filtres)}`,
      clients: `${voir}?${versRequete({ ...filtres, comptes: "CLIENTS" })}`,
      prospects: `${voir}?${versRequete({ ...filtres, comptes: "PROSPECTS" })}`,
    },
  };
}

/** Ma journée montre les premiers ; « Voir les N » ouvre le reste dans le Mode appel. */
export const LIGNES_A_RECONTACTER_MAX = 8;

export type LigneARecontacter = {
  contactId: string;
  nom: string;
  compte: { id: string; nom: string } | null;
  /** La prochaine relance ouverte : toujours DATÉE (le bloc n'en garde pas d'autres). */
  relanceLe: Date;
  /** La relance est passée (avant aujourd'hui). */
  enRetard: boolean;
  /** Le Mode appel ouvert sur ce contact, dans la même sélection. */
  adresseAppel: string;
};

/**
 * MA JOURNÉE — « À RECONTACTER » (15/12/2026, décision de Louis) : mes
 * contacts à qui une relance DATÉE a été convenue. On part de la sélection
 * « À relancer » du Mode appel, « mes contacts » (`filtresARecontacter`) —
 * son périmètre, ses exclusions (opposés, ESN) et ses blocages (clients,
 * réservés par un collègue — règle 54) —, puis on n'en garde que :
 *   · les contacts qui ont une relance OUVERTE ET DATÉE — la même que la
 *     colonne « Relance » du Mode appel ; un contact là par son seul statut
 *     (« Ne répond pas », « Contacté ») n'y est pas : il noyait le bloc ;
 *   · hors RDV PRIS À VENIR (`DERNIER_P_PLUS` : son dernier P+ est « pris »
 *     et daté dans le futur) — on le revoit bientôt, la relance attendra.
 * Le bloc est donc un SOUS-ENSEMBLE de « Voir les N », calculé ici seulement
 * (règle 21). Ordre : la plus ancienne relance d'abord (le retard, puis
 * aujourd'hui, puis à venir), puis l'ordre d'appel. Calculé à l'affichage
 * (règle 20), rien n'est stocké.
 */
export async function lireContactsARecontacter(
  contexte: Contexte,
  maintenant = new Date(),
  { max = LIGNES_A_RECONTACTER_MAX }: { max?: number } = {},
): Promise<{ total: number; lignes: LigneARecontacter[]; adresseTous: string }> {
  if (!contexte.utilisateurId) return { total: 0, lignes: [], adresseTous: "/prospection/appel" };
  const filtres = filtresARecontacter(contexte.utilisateurId);
  const requete = versRequete(filtres);
  const adresseTous = `/prospection/appel?${requete}`;
  const selection = await selectionnerProspects(filtres, contexte, { maintenant });
  if (selection.ordre.length === 0) return { total: 0, lignes: [], adresseTous };

  const relances = await db.tache.findMany({
    where: { ...RELANCE_OUVERTE, contactId: { in: selection.ordre } },
    orderBy: { echeanceLe: "asc" },
    select: { contactId: true, echeanceLe: true },
  });
  const relanceDe = new Map<string, Date>();
  for (const r of relances) if (r.contactId && !relanceDe.has(r.contactId)) relanceDe.set(r.contactId, r.echeanceLe);
  const dates = selection.ordre.filter((id) => relanceDe.has(id));
  if (dates.length === 0) return { total: 0, lignes: [], adresseTous };

  const contacts = new Map(
    (
      await db.contact.findMany({
        where: { id: { in: dates } },
        select: { id: true, prenom: true, nom: true, compte: { select: { id: true, nom: true } }, activites: DERNIER_P_PLUS },
      })
    ).map((c) => [c.id, c]),
  );
  const rdvAVenir = (id: string) => {
    const dernier = contacts.get(id)?.activites[0];
    return dernier?.etatRendezVous === "PRIS" && dernier.dateActivite > maintenant;
  };
  const rang = new Map(selection.ordre.map((id, index) => [id, index]));
  const retenus = dates
    .filter((id) => contacts.has(id) && !rdvAVenir(id))
    .sort((a, b) => relanceDe.get(a)!.getTime() - relanceDe.get(b)!.getTime() || (rang.get(a) ?? 0) - (rang.get(b) ?? 0));

  const debutDuJour = startOfDay(maintenant);
  const lignes = retenus.slice(0, Math.max(0, max)).map((id): LigneARecontacter => {
    const contact = contacts.get(id)!;
    const relanceLe = relanceDe.get(id)!;
    const appel = new URLSearchParams(requete);
    appel.set("contact", id);
    return {
      contactId: id,
      nom: nomComplet(contact.prenom, contact.nom),
      compte: contact.compte,
      relanceLe,
      enRetard: relanceLe < debutDuJour,
      adresseAppel: `/prospection/appel?${appel.toString()}`,
    };
  });
  return { total: retenus.length, lignes, adresseTous };
}

/** Combien de clients silencieux « Ma journée » montre avant « + N autres ». */
const CLIENTS_SANS_NOUVELLES_AFFICHES = 8;

/**
 * LOT 14 — LES CLIENTS SANS NOUVELLES DEPUIS TRENTE JOURS, chez leur seul
 * porteur. Ils ont quitté le mode appel (un client ne se démarche pas à
 * froid, ni par un collègue) : c'est ici que celui qui porte le compte les
 * retrouve. Même règle de silence qu'avant (`JOURS_SANS_NOUVELLES_CLIENT`,
 * sauf qui a dit non ou reste injoignable), même définition du client que le
 * mode appel (`CLAUSE_COMPTE_CLIENT`).
 *
 * `null` interrupteur éteint : le mode appel les propose encore.
 */
export async function listerClientsSansNouvelles(contexte: Contexte, maintenant = new Date()) {
  if (!contexte.utilisateurId) return null;
  const seuil = addDays(startOfDay(maintenant), -JOURS_SANS_NOUVELLES_CLIENT);
  const where: Prisma.ContactWhereInput = {
    ...ACTIF,
    optOut: false,
    statut: { in: STATUTS_CLIENT_A_RELANCER },
    compte: { is: { ...ACTIF, ...CLAUSE_COMPTE_CLIENT, proprietaireId: contexte.utilisateurId } },
    OR: [{ dernierContactLe: null }, { dernierContactLe: { lt: seuil } }],
  };
  const [total, contacts] = await Promise.all([
    db.contact.count({ where }),
    db.contact.findMany({
      where,
      orderBy: [{ dernierContactLe: { sort: "asc", nulls: "first" } }, { nom: "asc" }],
      take: CLIENTS_SANS_NOUVELLES_AFFICHES,
      select: {
        id: true,
        prenom: true,
        nom: true,
        intitulePoste: true,
        dernierContactLe: true,
        compte: { select: { id: true, nom: true } },
      },
    }),
  ]);
  return {
    total,
    jours: JOURS_SANS_NOUVELLES_CLIENT,
    lignes: contacts.map((c) => ({
      id: c.id,
      nom: nomComplet(c.prenom, c.nom),
      poste: c.intitulePoste,
      compte: c.compte?.nom ?? null,
      dernierContactLe: c.dernierContactLe,
    })),
  };
}
