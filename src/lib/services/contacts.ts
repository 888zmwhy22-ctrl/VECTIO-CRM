/**
 * =============================================================================
 *  Service — Contacts (personnes)
 * =============================================================================
 *  ⚠️ RGPD — Ce service manipule des données personnelles. L'opposition au
 *  démarchage (`optOut`) et sa date ont une valeur probatoire : elles ne sont
 *  écrites qu'ici, selon les règles ci-dessous.
 *
 *  Un contact ne se supprime jamais : il s'archive (voir `archivage.ts`). C'est
 *  aussi ce qui conserve la PREUVE d'une opposition : supprimer la fiche d'une
 *  personne opposée permettrait à un futur import de la réintroduire.
 *
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction — y compris la pose et la levée d'une opposition, avec leur date.
 * =============================================================================
 */

import { departementDuContact, libelleDepartement } from "@/lib/regions";
import { clauseRechercheEmailSelonLecteur, selonLeLecteur } from "@/lib/services/coordonnees-contacts";
import { blocagesDeDemarchage } from "@/lib/services/reservations";
import { db } from "@/lib/db";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import {
  contactVisible,
  estConnecte,
  etiquetteBesoin,
  filtreContacts,
  filtreContactsDeSesSocietes,
  filtreContactsProspection,
  idsOuverts,
  SOCIETES_DU_CONTACT,
} from "@/lib/perimetre";
import { comptesLibres } from "@/lib/prospection";
import { societeDuFiltre } from "@/lib/filtres-contacts";
import { MESSAGE_STATUT_NON_SAISISSABLE, statutContactSaisissable, type VueArchives } from "@/lib/referentiels";
import { clausesRechercheMots, contientTexte, nomComplet, SANS_ACCENTS } from "@/lib/utils";
import { cleLinkedin, cleTelephone } from "@/lib/dedoublonnage";
import {
  schemaChampContactSurPlace,
  schemaContact,
  schemaContactACreer,
  schemaInfluenceContact,
  schemaNotesContact,
  schemaSocietesContact,
  schemaStatutContact,
} from "@/lib/validations";
import {
  avecManques,
  echec,
  echecDroit,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  echecFicheArchivee,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import {
  journaliserCreation,
  journaliserDecision,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";
import { exigerDroit, refusChangementDePorteur } from "@/lib/services/droits";
import { bornesPage, liste } from "@/lib/services/liste";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { exigerAccesAuCompte, societesDuNouveauContact, verifierSocietesDuContact } from "@/lib/services/societes";
import { verifierOpposition } from "@/lib/services/oppositions";
import type { Contact, Prisma } from "@/generated/prisma/client";
import { clauseDepartementsContact, clauseRegionsContact, type CodeRegion } from "@/lib/regions";

// -----------------------------------------------------------------------------
//  Lectures
// -----------------------------------------------------------------------------

export type FiltresContacts = {
  vue?: VueArchives;
  recherche?: string | null;
  statut?: string | null;
  /**
   * Plusieurs statuts d'un coup (16/12/2026, « Répartir » : « À contacter » et
   * « Ne répond pas »). L'onglet Contacts, lui, n'en pose qu'un (`statut`).
   */
  statuts?: readonly string[] | null;
  seniorite?: string | null;
  source?: string | null;
  compteId?: string | null;
  optOutSeulement?: boolean;
  /**
   * Ceux qu'on ne peut pas appeler faute de numéro (09/12/2026) : la ligne
   * « sans téléphone » du Mode appel ouvre cette liste pour les compléter.
   * Les opposés au démarchage n'y sont pas : on ne les appellera pas.
   */
  sansTelephone?: boolean;
  /** 11/12/2026 : un code, « toutes », ou absent (la société active, `societeDuFiltre`). */
  societe?: string | null;
  /** 21/12/2026 : la région du CONTACT (`clauseRegionsContact`, la règle du Mode appel). */
  region?: CodeRegion | null;
  /** 21/12/2026 (lot « Territoires ») : les départements du CONTACT (`clauseDepartementsContact`). */
  departements?: readonly string[] | null;
  page?: number | null;
  parPage?: number | null;
};

function clauseContacts(filtres: FiltresContacts, societeActive: string): Prisma.ContactWhereInput {
  const clause: Prisma.ContactWhereInput = { ...filtreArchives(filtres.vue ?? "actifs") };
  // LA SOCIÉTÉ DU CONTACT (11/12/2026) : sa liaison, jamais son compte. Elle
  // S'AJOUTE au périmètre, elle ne l'élargit jamais (règle 21).
  const societe = societeDuFiltre(filtres.societe, societeActive);
  if (societe) clause.societes = { some: { societeCode: societe } };

  // LA RECHERCHE PAR MOTS (16/12/2026) : « Jean Dupont » comme « Dupont
  // Jean » — chaque mot dans le prénom, le nom, l'email, le poste ou
  // l'entreprise (`clausesRechercheMots`). `contientTexte` porte le
  // `mode: "insensitive"` qu'exige PostgreSQL (règle 2).
  // SANS ACCENTS depuis le 18/12/2026 : prénom, nom, email et poste sont
  // rangés par PostgreSQL dans `rechercheSansAccents`, le nom du compte dans
  // `nomSansAccents` — « Neomi » trouve « Néomi ».
  const et: Prisma.ContactWhereInput[] = clausesRechercheMots(filtres.recherche, (mot) => [
    { rechercheSansAccents: contientTexte(mot, SANS_ACCENTS) },
    { compte: { is: { nomSansAccents: contientTexte(mot, SANS_ACCENTS) } } },
  ]);
  if (filtres.statut) clause.statut = filtres.statut;
  else if (filtres.statuts && filtres.statuts.length > 0) clause.statut = { in: [...filtres.statuts] };
  if (filtres.seniorite) clause.seniorite = filtres.seniorite;
  if (filtres.source) clause.source = filtres.source;
  if (filtres.compteId) clause.compteId = filtres.compteId;
  if (filtres.optOutSeulement) clause.optOut = true;
  if (filtres.region) et.push(clauseRegionsContact([filtres.region]));
  if (filtres.departements && filtres.departements.length > 0) et.push(clauseDepartementsContact(filtres.departements));
  if (filtres.sansTelephone) {
    et.push(
      { optOut: false },
      { OR: [{ mobile: null }, { mobile: "" }] },
      { OR: [{ telephone: null }, { telephone: "" }] },
    );
  }
  if (et.length > 0) clause.AND = et;

  return clause;
}

/**
 * La liste des contacts.
 *
 * CLOISONNÉS PAR PÉRIMÈTRE DEPUIS LE LOT 8 (règle 17). Jusque-là ils étaient
 * partagés comme les comptes ; la section C du lot tranche autrement, et la
 * distinction est juste : savoir qu'une ENTREPRISE est déjà suivie suffit à ne
 * pas la démarcher en double, tandis que savoir QUI y est connu, à quel poste
 * et où en est la discussion est le travail d'un commercial.
 *
 * LE DÉDOUBLONNAGE, LUI, CONTINUE DE CHERCHER DANS TOUTE LA BASE : c'est lui
 * qui répond « déjà contacté le 12/09 par un collègue », et il n'a jamais eu
 * besoin que la liste soit ouverte pour le faire (voir `verifierEmailLibre`).
 * Cloisonner la lecture sans garder le dédoublonnage global serait le pire des
 * deux mondes : on ne verrait pas le contact, et on le recréerait.
 *
 * `compteFiltre` accompagne la liste quand elle est filtrée sur une
 * entreprise : l'écran en a besoin pour son sous-titre, et il ne peut pas
 * aller le chercher lui-même sans relire la base en direct.
 */
export async function listerContacts(filtres: FiltresContacts, contexte: Contexte) {
  const bornes = bornesPage(filtres);
  const perimetre = await perimetreDe(contexte);
  // Comme la liste des comptes (08/12/2026) : jamais un contact d'un compte
  // attribué à un autre, et les contacts libres de tout le groupe.
  // Deux clauses côte à côte, jamais étalées : le filtre de périmètre rend la
  // sienne sous `AND`, qui écrasait le `AND` du filtre « sans téléphone ».
  //
  // DEPUIS LE 18/12/2026 (décision de Louis), TOUS LES CONTACTS DE SES SOCIÉTÉS
  // (`filtreContactsDeSesSocietes`, règle 81) : ceux d'un collègue hors de son
  // équipe reviennent GRISÉS, COORDONNÉES VIDÉES ICI, dans le service — jamais
  // par l'écran —, avec qui les suit. Un opposé d'un collègue n'apparaît pas.
  const base: Prisma.ContactWhereInput = {
    AND: [clauseContacts(filtres, contexte.entite), filtreContactsDeSesSocietes(perimetre)],
  };
  // RÈGLE 97 : un email tapé ne confirme pas celui d'un contact dont on ne
  // voit pas les coordonnées (`clauseRechercheEmailSelonLecteur`).
  const clause: Prisma.ContactWhereInput = {
    AND: [base, await clauseRechercheEmailSelonLecteur(filtres.recherche, base, perimetre)],
  };

  const [total, contactsLus, compteFiltre] = await Promise.all([
    db.contact.count({ where: clause }),
    db.contact.findMany({
      where: clause,
      // Les pistes les plus récemment modifiées d'abord : ce sont celles sur
      // lesquelles il se passe quelque chose.
      orderBy: [{ modifieLe: "desc" }],
      skip: bornes.skip,
      take: bornes.take,
      include: {
        // Le code postal et la ville du siège : le département du contact s'y
        // replie quand il n'a pas de code postal à lui (`departementDuContact`).
        compte: { select: { id: true, nom: true, codePostal: true, ville: true } },
        proprietaire: { select: { prenom: true, nom: true } },
        ...SOCIETES_DU_CONTACT,
      },
    }),
    filtres.compteId
      ? db.compte.findUnique({ where: { id: filtres.compteId }, select: { id: true, nom: true } })
      : null,
  ]);
  const ouverts = await idsOuverts(
    contactsLus.map((contact) => contact.id),
    // Ouvert = ce que sa FICHE ouvre (`filtreContacts`, jumeau de `contactVisible`).
    (ids) => db.contact.findMany({ where: { AND: [{ id: { in: ids } }, filtreContacts(perimetre)] }, select: { id: true } }),
    perimetre,
  );
  // LES COORDONNÉES (21/12/2026, règle 97) : une seule décision,
  // `coordonneesVisiblesPour` — ses fiches et les libres, jamais un contact
  // suivi par un autre, chez un client qui n'est pas à lui ou déjà rencontré
  // par un autre. Vidées ICI, pour l'écran, l'export et l'API à la fois.
  // `grise` dit seulement « pas à vous » (ni case ni édition sur place).
  const contacts = (await selonLeLecteur(contactsLus, perimetre)).contacts.map((contact) => {
    const suiviPar = contact.proprietaire ? nomComplet(contact.proprietaire.prenom, contact.proprietaire.nom) : null;
    return { ...contact, grise: !ouverts.has(contact.id), suiviPar };
  });

  return { ...liste(contacts, total, bornes), compteFiltre };
}

export type ContactListe = Awaited<ReturnType<typeof listerContacts>>["lignes"][number];

// 21/12/2026 : `masquerCoordonnees` vit dans `masque-coordonnees.ts` ; la
// DÉCISION de l'appliquer, dans `coordonnees-contacts.ts` (règle 97).

/**
 * TOUS les identifiants que la liste montre, avec ses filtres et son
 * périmètre — la même clause que `listerContacts`, sans pagination ni ordre
 * d'affichage (11/12/2026, « Nouvelle liste avec ces filtres »). `max` borne
 * la lecture : au-delà, `total` le dit et l'appelant refuse.
 */
export async function idsDesContacts(
  filtres: Omit<FiltresContacts, "page" | "parPage">,
  contexte: Contexte,
  max: number,
): Promise<{ ids: string[]; total: number }> {
  const perimetre = await perimetreDe(contexte);
  const clause: Prisma.ContactWhereInput = {
    AND: [clauseContacts(filtres, contexte.entite), filtreContactsProspection(perimetre)],
  };
  const total = await db.contact.count({ where: clause });
  if (total > max) return { ids: [], total };
  const lignes = await db.contact.findMany({ where: clause, orderBy: [{ modifieLe: "desc" }, { id: "asc" }], select: { id: true } });
  return { ids: lignes.map((ligne) => ligne.id), total };
}

/**
 * La fiche complète d'un contact : son entreprise, sa ligne hiérarchique, ses
 * listes de prospection, ses échanges et ses tâches.
 *
 * MÊME CLOISONNEMENT QUE LA LISTE (lot 8) : une liste filtrée ne protège rien
 * quand les identifiants circulent dans des liens. Le refus dit à qui
 * s'adresser sans nommer la discussion en cours.
 *
 * L'équipe ne montre que les personnes ACTIVES — un collaborateur archivé se
 * retrouve dans la liste des contacts, filtre « Archives ».
 */
/**
 * Le refus, écrit une fois : il dit que la fiche existe et à qui s'adresser,
 * sans rien dire de la discussion en cours — ce serait déjà l'information
 * qu'on cloisonne.
 */
function refusContact(): EchecService {
  return echecDroit(
    "Ce contact est suivi par un collaborateur qui n'est pas dans votre périmètre. Son responsable ou la direction peut vous le transférer.",
    "PERIMETRE",
  );
}

/**
 * Vrai si le contact est LIBRE — sans porteur, chez un compte libre : chacun
 * l'ouvre et l'appelle, dans tout le groupe (décision du 08/12/2026). Le
 * jumeau en mémoire de `CLAUSE_CONTACT_LIBRE`.
 */
export async function estContactLibre(contact: { proprietaireId: string | null; compteId: string | null }): Promise<boolean> {
  if (contact.proprietaireId || !contact.compteId) return false;
  return (await comptesLibres(db, [contact.compteId])).has(contact.compteId);
}

/**
 * CE QU'ON DIT D'UN CONTACT QU'ON NE PEUT PAS OUVRIR (18/12/2026, décision de
 * Louis) : il est dans l'une de ses sociétés, actif et non opposé, mais suivi
 * par un collègue hors de son équipe. Son nom, son poste, son entreprise et qui
 * le suit — aucune coordonnée, aucun échange. L'écran offre « Demander
 * l'accès » à son compte (`acces_comptes`, règle 32). `null` pour tout le
 * reste : un contact qu'on ouvre se lit par sa fiche, un autre est introuvable.
 */
export async function lireResumeContactAilleurs(id: string, contexte: Contexte) {
  const perimetre = await perimetreDe(contexte);
  if (perimetre.total || !estConnecte(perimetre)) return null;
  const contact = await db.contact.findFirst({
    where: { AND: [{ id, ...ACTIF, supprimeLe: null, optOut: false }, filtreContactsDeSesSocietes(perimetre)] },
    // AUCUNE COORDONNÉE N'EST LUE (règle 97) : ce qui n'est pas sélectionné ne
    // peut fuir ni vers l'écran, ni vers l'API.
    select: {
      id: true,
      prenom: true,
      nom: true,
      intitulePoste: true,
      departement: true,
      seniorite: true,
      codePostal: true,
      proprietaireId: true,
      compteId: true,
      compte: { select: { id: true, nom: true, codePostal: true, ville: true } },
      proprietaire: { select: { prenom: true, nom: true } },
      ...SOCIETES_DU_CONTACT,
    },
  });
  if (!contact) return null;
  if (contactVisible(perimetre, contact) || (await estContactLibre(contact))) return null;
  // LE CONTEXTE DU COMPTE (21/12/2026, règle 97) : ses missions EN COURS, en
  // résumé — société, consultant, intitulé —, comme « missions du groupe »
  // (règle 17). Ni TJM, ni coût, ni date, ni lien.
  const missions = contact.compteId
    ? await db.mission.findMany({
        where: { ...ACTIF, supprimeLe: null, compteId: contact.compteId, statut: "EN_COURS", candidat: { is: { anonymiseLe: null } } },
        orderBy: { id: "asc" },
        take: 10,
        select: { entite: true, candidat: { select: { prenom: true, nom: true } }, besoin: { select: { titre: true } } },
      })
    : [];
  const departement = departementDuContact(contact, contact.compte);
  return {
    id: contact.id,
    prenom: contact.prenom,
    nom: contact.nom,
    intitulePoste: contact.intitulePoste,
    metier: contact.departement,
    seniorite: contact.seniorite,
    departementGeo: departement ? libelleDepartement(departement) : null,
    compte: contact.compte ? { id: contact.compte.id, nom: contact.compte.nom } : null,
    suiviPar: contact.proprietaire ? nomComplet(contact.proprietaire.prenom, contact.proprietaire.nom) : null,
    missions: missions.map((mission) => ({
      societe: mission.entite,
      consultant: nomComplet(mission.candidat.prenom, mission.candidat.nom),
      intitule: mission.besoin.titre,
    })),
  };
}

export async function lireFicheContact(
  id: string,
  { archives = false }: { archives?: boolean },
  contexte: Contexte,
) {
  const historique = filtreArchives(archives ? "tous" : "actifs");
  const ARCHIVES = { archiveLe: { not: null } } as const;

  const [contact, perimetre] = await Promise.all([
    db.contact.findUnique({
      where: { id, supprimeLe: null },
      include: {
        archivePar: { select: { prenom: true, nom: true } },
        _count: { select: { activites: { where: ARCHIVES }, taches: { where: ARCHIVES } } },
        compte: { select: { id: true, nom: true, statut: true, secteur: true, ville: true, codePostal: true } },
        manager: { select: { id: true, prenom: true, nom: true, intitulePoste: true } },
        equipe: {
          where: ACTIF,
          select: { id: true, prenom: true, nom: true, intitulePoste: true },
          orderBy: { nom: "asc" },
        },
        proprietaire: { select: { prenom: true, nom: true } },
        ...SOCIETES_DU_CONTACT,
        importBatch: { select: { id: true, nomFichier: true, creeLe: true } },
        tags: { include: { tag: true } },
        listes: { include: { liste: { select: { id: true, nom: true, couleur: true } } } },
        activites: {
          where: historique,
          orderBy: { dateActivite: "desc" },
          include: {
            auteur: { select: { prenom: true, nom: true } },
            contact: { select: { id: true, prenom: true, nom: true } },
            besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true, compteId: true } },
            // Lot « Listes par BM » 3 : d'où vient un appel Flunter (liste et BM au moment de l'appel).
            provenanceFlunter: { select: { listeNom: true, bm: { select: { prenom: true, nom: true } } } },
          },
        },
        taches: {
          where: historique,
          orderBy: [{ statut: "asc" }, { echeanceLe: "asc" }],
          include: {
            contact: { select: { id: true, prenom: true, nom: true } },
            compte: { select: { id: true, nom: true } },
            besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true, compteId: true } },
            assigneA: { select: { prenom: true, nom: true } },
          },
        },
      },
    }),
    perimetreDe(contexte),
  ]);

  if (!contact) return echecIntrouvable("Ce contact n'existe plus.");
  // Pyramide ET société, ou un accès partagé à son compte (règle 32).
  if (!contactVisible(perimetre, contact) && !(estConnecte(perimetre) && (await estContactLibre(contact)))) return refusContact();

  // LES COORDONNÉES (21/12/2026, règle 97) : la même décision que la liste.
  // Un contact libre déjà rencontré par un autre s'ouvre, sans ses coordonnées.
  const lecture = await selonLeLecteur([contact], perimetre);
  const rendu = lecture.contacts[0] ?? contact;

  return reussite({
    ...rendu,
    coordonneesMasquees: lecture.masques.has(contact.id),
    activites: contact.activites.map((activite) => ({
      ...activite,
      besoin: etiquetteBesoin(perimetre, activite.besoin),
    })),
    taches: contact.taches.map((tache) => ({
      ...tache,
      besoin: etiquetteBesoin(perimetre, tache.besoin),
    })),
  });
}

export type FicheContact = Extract<
  Awaited<ReturnType<typeof lireFicheContact>>,
  { succes: true }
>["donnees"];

/** Le contact tel que son formulaire de modification en a besoin. */
export async function lireContactAModifier(id: string, _contexte: Contexte) {
  const contact = await db.contact.findUnique({ where: { id, supprimeLe: null } });
  if (!contact) return echecIntrouvable("Ce contact n'existe plus.");

  return reussite(contact);
}

/**
 * Enregistre la date d'opposition quand la case vient d'être cochée, et
 * l'efface quand l'opposition est levée. Ce champ a une valeur probatoire :
 * il faut pouvoir prouver DEPUIS QUAND une personne s'est opposée — une
 * nouvelle sauvegarde de la fiche ne doit donc jamais rajeunir la date.
 */
export function calculerDateOptOut(
  optOutDemande: boolean,
  optOutActuel: boolean,
  dateActuelle: Date | null,
  maintenant = new Date(),
): Date | null {
  if (!optOutDemande) return null;
  if (optOutActuel && dateActuelle) return dateActuelle;
  return maintenant;
}

/**
 * Contrôle d'unicité explicite AVANT l'écriture, pour rendre un message
 * compréhensible. Sans lui, l'utilisateur recevrait une erreur SQL brute.
 *
 * Le cas d'un email porté par un contact ARCHIVÉ a son propre message : la
 * fiche existe, mais l'utilisateur ne la voit plus dans les listes. Lui dire
 * « déjà utilisé » sans préciser où le laisserait chercher en vain.
 *
 * IL CHERCHE DANS TOUTE LA BASE, périmètre non compris, et c'est le pendant
 * indispensable du cloisonnement des contacts (lot 8) : depuis qu'on ne voit
 * plus les interlocuteurs d'un collègue, on les recréerait sans ce garde-fou.
 * Le message NOMME DONC QUI LE SUIT — sans cela, « déjà utilisé par Sarah
 * Benali » enverrait chercher une fiche qu'on ne peut pas ouvrir.
 */
/**
 * LOT 14 : ce qu'un doublon refusé dit de plus — qui SUIT la personne et
 * jusqu'à quand, ou qu'elle est chez un client. Sans cela, on recréerait la
 * fiche pour l'appeler, et le double appel passerait par la porte de côté.
 */
async function mentionReservation(contactId: string, contexte: Contexte, maintenant = new Date()): Promise<string> {
  const blocage = (await blocagesDeDemarchage([contactId], contexte, maintenant)).get(contactId);
  return blocage ? ` (${blocage.libelle})` : "";
}

export async function verifierEmailLibre(
  email: string | null,
  contexte: Contexte,
  idExclu?: string,
): Promise<EchecService | null> {
  if (!email) return null;

  const existant = await db.contact.findUnique({
    where: { email },
    select: {
      id: true,
      prenom: true,
      nom: true,
      archiveLe: true,
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });
  if (!existant || existant.id === idExclu) return null;

  const suivi = existant.proprietaire
    ? `, suivi par ${nomComplet(existant.proprietaire.prenom, existant.proprietaire.nom)} — demandez-lui le transfert`
    : "";

  // Lot « Débloquer en un clic » : la fiche existe — on l'ouvre (et on la
  // restaure là-bas si elle est archivée) quand on peut la lire ; sinon, le
  // message dit qui la suit.
  const ouvrir = await resoudreManques(
    [manque("CONTACT_EXISTANT", `la fiche existante de ${existant.prenom} ${existant.nom}`, { ficheId: existant.id })],
    contexte,
  );

  if (existant.archiveLe) {
    return avecManques(
      echec(
        `Cet email appartient à ${existant.prenom} ${existant.nom}, dont la fiche est archivée : restaurez-la plutôt que d'en créer une nouvelle.`,
        { email: ["Adresse d'un contact archivé."] },
      ),
      ouvrir,
    );
  }

  return avecManques(
    echec(`Cet email est déjà utilisé par ${existant.prenom} ${existant.nom}${suivi}${await mentionReservation(existant.id, contexte)}.`, {
      email: ["Adresse déjà présente dans la base."],
    }),
    ouvrir,
  );
}

/**
 * LE MÊME PROFIL LINKEDIN DÉSIGNE LA MÊME PERSONNE (lot « Pré-remplissage »,
 * décision de Louis du 02/12/2026) : comme l'email, il ne se partage pas entre
 * deux contacts, et le refus nomme qui suit la fiche existante. C'est la clé
 * qui compte quand un export LinkedIn n'apporte aucun email.
 *
 * Toute la base, périmètre non compris (règle 17). Le contact n'a pas de
 * colonne de clé : on présélectionne en SQL par l'identifiant du profil,
 * insensible à la casse, puis on compare la clé normalisée en mémoire.
 */
export async function verifierLinkedinLibre(
  linkedinUrl: string | null | undefined,
  contexte: Contexte,
  idExclu?: string,
): Promise<EchecService | null> {
  const cle = cleLinkedin(linkedinUrl);
  if (!cle) return null;

  const proches = await db.contact.findMany({
    where: { linkedinUrl: contientTexte(cle), ...(idExclu ? { id: { not: idExclu } } : {}) },
    select: {
      id: true,
      prenom: true,
      nom: true,
      linkedinUrl: true,
      archiveLe: true,
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });
  const existant = proches.find((contact) => cleLinkedin(contact.linkedinUrl) === cle);
  if (!existant) return null;

  const suivi = existant.proprietaire
    ? `, suivi par ${nomComplet(existant.proprietaire.prenom, existant.proprietaire.nom)} — demandez-lui le transfert`
    : "";
  const ouvrir = await resoudreManques(
    [manque("CONTACT_EXISTANT", `la fiche existante de ${existant.prenom} ${existant.nom}`, { ficheId: existant.id })],
    contexte,
  );
  if (existant.archiveLe) {
    return avecManques(
      echec(
        `Ce profil LinkedIn appartient à ${existant.prenom} ${existant.nom}, dont la fiche est archivée : restaurez-la plutôt que d'en créer une nouvelle.`,
        { linkedinUrl: ["Profil d'un contact archivé."] },
      ),
      ouvrir,
    );
  }
  return avecManques(
    echec(`Ce profil LinkedIn est déjà celui de ${existant.prenom} ${existant.nom}${suivi}${await mentionReservation(existant.id, contexte)}.`, {
      linkedinUrl: ["Profil déjà présent dans la base."],
    }),
    ouvrir,
  );
}

export async function creerContact(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const preparation = await preparerCreationContact(entree, contexte);
  if (!preparation.succes) return preparation;
  return reussite(await db.$transaction((transaction) => preparation.donnees(transaction)));
}

/**
 * Ce que le CODE pose sur un contact, HORS DU SCHÉMA ZOD (règle 25) : un
 * appelant d'API ne peut pas le dicter. Le parcours d'un candidat s'en sert
 * pour un interlocuteur cité — sa famille de direction, et la date de la
 * citation comme date de collecte.
 */
/** Le compte créé dans la même transaction que le contact. */
export type RattachementEnCreation = { compteId: string; entite: string };

export type ComplementContact = { familleDirection?: string | null; dateCollecte?: Date };

/**
 * La création d'un contact, VÉRIFIÉE SANS RIEN ÉCRIRE ; l'écriture se lance
 * dans la transaction de l'appelant (même motif que `preparerCreationCompte`).
 */
export async function preparerCreationContact(
  entree: unknown,
  contexte: Contexte,
  complement: ComplementContact = {},
  options: { compteEnCreation?: boolean } = {},
): Promise<ResultatService<(transaction: ClientTransaction, rattachement?: RattachementEnCreation) => Promise<Contact>>> {
  const analyse = schemaContactACreer.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "CONTACT");
  if (refusDroit) return refusDroit;

  const { optOut, homonymeMotif, societes: societesDemandees, ...reste } = analyse.data;
  // 22/12/2026 : « Intéressé » ne se pose plus à la main, pas même à la naissance.
  if (!statutContactSaisissable(reste.statut, null)) return refusStatutNonSaisissable();

  // Lot I6 (règle 4) : une personne opposée au démarchage dont la fiche a été
  // effacée ne se recrée pas — ni à la main, ni depuis une citation, ni par
  // l'API. Le refus ne dit rien d'autre : il n'y a plus rien à dire d'elle.
  // Seule exception : un HOMONYME (même nom, même entreprise, rien d'autre en
  // commun), qu'un administrateur RGPD crée avec un motif, journalisé.
  const opposition = await verifierOpposition(reste, contexte, homonymeMotif);
  if ("refus" in opposition) return opposition.refus;

  const conflit = await verifierEmailLibre(reste.email, contexte);
  if (conflit) return conflit;
  const memeProfil = await verifierLinkedinLibre(reste.linkedinUrl, contexte);
  if (memeProfil) return memeProfil;

  // Le compte créé dans la MÊME transaction (« Créer le compte prospect »,
  // lot « Pré-remplissage ») n'existe pas encore : c'est l'écriture qui en
  // reçoit l'identifiant et la société. Sans lui, un compte nommé ici serait
  // une seconde porte de rattachement.
  if (options.compteEnCreation && reste.compteId) {
    return echec("Choisissez un compte existant OU créez-en un, pas les deux.", { compteId: ["Un seul compte."] });
  }

  const refus = await verifierReferencesActives({
    compteId: reste.compteId,
    managerId: reste.managerId,
  });
  if (refus) return refus;

  // RÈGLE 32 : on n'ajoute un interlocuteur que sur un compte qu'on peut
  // travailler, et il prend la société de ce compte.
  if (reste.compteId) {
    const refusCompte = await exigerAccesAuCompte(reste.compteId, contexte, { ecriture: true });
    if (refusCompte) return refusCompte;
  }
  // 11/12/2026 : UNE OU PLUSIEURS sociétés, celle du compte par défaut. Un
  // compte créé dans la même transaction n'existe pas encore : c'est sa
  // société, transmise à l'écriture, qui sert alors de défaut.
  const societes =
    options.compteEnCreation && !societesDemandees?.length
      ? null
      : await societesDuNouveauContact(reste.compteId, societesDemandees, contexte);
  if (societes && !societes.succes) return societes;

  // Un contact créé reste au nom de qui l'apporte ; le confier à un autre est
  // une attribution, réservée aux Founders (08/12/2026).
  const refusPorteur = refusChangementDePorteur(
    contexte,
    contexte.utilisateurId,
    reste.proprietaireId ?? contexte.utilisateurId,
  );
  if (refusPorteur) return refusPorteur;

  return reussite(async (transaction: ClientTransaction, rattachement?: RattachementEnCreation) => {
    if (options.compteEnCreation && !rattachement) {
      throw new Error("Le compte créé avec ce contact n'a pas été transmis à son écriture.");
    }
    const codes = societes?.succes ? societes.donnees : [rattachement?.entite as string];
    // Toute création a un propriétaire : à défaut de choix explicite, c'est la
    // personne qui saisit. Une fiche orpheline n'apparaît dans aucun portefeuille.
    const cree = await transaction.contact.create({
      data: {
        ...reste,
        ...complement,
        ...(rattachement ? { compteId: rattachement.compteId } : {}),
        // La liaison décide ; `entite` (dépréciée) ne reçoit que la première,
        // pour son NOT NULL, et n'est plus jamais lue pour le cloisonnement.
        entite: codes[0],
        societes: { create: codes.map((societeCode) => ({ societeCode })) },
        proprietaireId: reste.proprietaireId ?? contexte.utilisateurId,
        optOut,
        optOutLe: optOut ? new Date() : null,
      },
    });
    await journaliserCreation(transaction, "CONTACT", cree.id, contexte);
    if (opposition.homonymeAccepte) {
      await journaliserDecision(
        transaction,
        "CONTACT",
        cree.id,
        "homonyme",
        `Homonyme d'une personne opposée au démarchage et effacée : ${opposition.homonymeAccepte}`,
        contexte,
      );
    }
    return cree;
  });
}

/**
 * Remplace la fiche complète, comme le fait le formulaire de modification.
 * Renvoie aussi l'entreprise de rattachement AVANT modification : si le
 * contact change de société, les deux fiches entreprise sont à rafraîchir.
 */
export async function modifierContact(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ contact: Contact; compteIdPrecedent: string | null }>> {
  const analyse = schemaContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  if (analyse.data.managerId === id) {
    return echec("Un contact ne peut pas être son propre manager.", {
      managerId: ["Choisissez une autre personne."],
    });
  }

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.contact.findUnique({ where: { id }, include: SOCIETES_DU_CONTACT });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce contact est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
  if (refusDroit) return refusDroit;

  const { optOut, ...lu } = analyse.data;
  // LE PORTEUR : absent, il garde sa valeur ; changé, c'est une attribution,
  // réservée aux Founders (08/12/2026) — un contact libre qu'on appelle ne
  // devient pas le sien.
  const porteurPresent = typeof entree === "object" && entree !== null && "proprietaireId" in entree;
  const reste = { ...lu, proprietaireId: porteurPresent ? (lu.proprietaireId ?? null) : actuel.proprietaireId };
  const refusPorteur = refusChangementDePorteur(contexte, actuel.proprietaireId, reste.proprietaireId);
  if (refusPorteur) return refusPorteur;
  // 22/12/2026 : on GARDE « Intéressé » s'il est déjà là, on ne le POSE plus.
  if (!statutContactSaisissable(reste.statut, actuel.statut)) return refusStatutNonSaisissable();

  const conflit = await verifierEmailLibre(reste.email, contexte, id);
  if (conflit) return conflit;
  const memeProfil = await verifierLinkedinLibre(reste.linkedinUrl, contexte, id);
  if (memeProfil) return memeProfil;

  const refus = await verifierReferencesActives(
    { compteId: reste.compteId, managerId: reste.managerId },
    { compteId: actuel.compteId, managerId: actuel.managerId },
  );
  if (refus) return refus;

  // Changer d'entreprise : vers un compte qu'on peut travailler seulement.
  // Ses SOCIÉTÉS NE BOUGENT PAS (décision de Louis du 11/12/2026) : elles ne
  // dépendent plus du compte, et une écriture cachée compte → société
  // accumulerait des sociétés périmées. On les change explicitement
  // (`modifierSocietesContact`).
  if (reste.compteId !== actuel.compteId && reste.compteId) {
    const refusCompte = await exigerAccesAuCompte(reste.compteId, contexte, { ecriture: true });
    if (refusCompte) return refusCompte;
  }

  const contact = await db.$transaction(async (transaction) => {
    const modifie = await transaction.contact.update({
      where: { id },
      data: {
        ...reste,
        optOut,
        optOutLe: calculerDateOptOut(optOut, actuel.optOut, actuel.optOutLe),
      },
    });
    await journaliserModification(transaction, "CONTACT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite({ contact, compteIdPrecedent: actuel.compteId });
}

/**
 * UN CHAMP MODIFIÉ DANS LA CASE D'UNE LISTE (décision de Louis du 10/12/2026) :
 * téléphone, mobile, email, poste ou information, sans ouvrir la fiche.
 * Comme les notes, un service à part qui n'écrit QUE ce champ : renvoyer toute
 * la fiche écraserait ce qu'un collègue aurait changé entre-temps. Même droit
 * que la fiche (`exigerDroitSurFiche`, donc rien en « voir comme »), même
 * journal, même dédoublonnage de l'email que le formulaire. Un numéro doit
 * être LISIBLE (`cleTelephone`, la clé du dédoublonnage et de Flunter) : un
 * numéro qu'on ne saurait pas appeler ne s'enregistre pas.
 */
export async function modifierChampContact(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const analyse = schemaChampContactSurPlace.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { champ } = analyse.data;

  const lue = schemaContact.shape[champ].safeParse(analyse.data.valeur);
  if (!lue.success) {
    return echec(lue.error.issues[0]?.message ?? "Valeur invalide.", { [champ]: lue.error.issues.map((i) => i.message) });
  }
  const valeur = (lue.data as string | null) ?? null;
  if ((champ === "telephone" || champ === "mobile") && valeur !== null && cleTelephone(valeur) === null) {
    const message = "Numéro invalide : 10 chiffres (06 12 34 56 78) ou au format +33…";
    return echec(message, { [champ]: [message] });
  }

  const actuel = await db.contact.findUnique({ where: { id }, include: SOCIETES_DU_CONTACT });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce contact est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
  if (refusDroit) return refusDroit;
  if (actuel[champ] === valeur) return reussite(actuel);

  if (champ === "email") {
    const conflit = await verifierEmailLibre(valeur, contexte, id);
    if (conflit) return conflit;
  }
  if (champ === "linkedinUrl") {
    const memeProfil = await verifierLinkedinLibre(valeur, contexte, id);
    if (memeProfil) return memeProfil;
  }

  const contact = await db.$transaction(async (transaction) => {
    // Relue DANS la transaction : c'est elle que le journal compare (règle 9).
    const avant = await transaction.contact.findUniqueOrThrow({ where: { id } });
    const modifie = await transaction.contact.update({ where: { id }, data: { [champ]: valeur } });
    await journaliserModification(transaction, "CONTACT", id, avant, modifie, contexte);
    return modifie;
  });
  return reussite(contact);
}

/** La valeur journalisée des sociétés d'un contact : leurs codes, triés. */
export function societesJournalisees(societes: readonly { societeCode: string }[]): string {
  return societes
    .map((s) => s.societeCode)
    .sort()
    .join(", ");
}

/**
 * LES SOCIÉTÉS D'UN CONTACT, CHANGÉES D'UN GESTE (11/12/2026) — sur la fiche,
 * dans Comptes & contacts, une liste ou le Mode appel. On n'ajoute ni ne
 * retire QUE des sociétés que l'on porte, et il en reste une au moins
 * (`verifierSocietesDuContact`). Même droit que la fiche (`exigerDroitSurFiche`,
 * donc rien en « voir comme »), jamais sur une fiche archivée, journalisé
 * comme une liste triée (champ « Sociétés »), dans la transaction (règle 9).
 * `entite`, dépréciée, ne bouge pas : elle n'est plus lue.
 */
export async function modifierSocietesContact(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ societes: string[] }>> {
  const analyse = schemaSocietesContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.contact.findUnique({ where: { id, supprimeLe: null }, include: SOCIETES_DU_CONTACT });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce contact est archivé");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
  if (refusDroit) return refusDroit;

  const actuelles = actuel.societes.map((s) => s.societeCode).sort();
  const voulues = await verifierSocietesDuContact(actuelles, analyse.data.societes, contexte);
  if (!voulues.succes) return voulues;
  if (voulues.donnees.join() === actuelles.join()) return reussite({ societes: actuelles });

  await db.$transaction(async (transaction) => {
    // Relues DANS la transaction : c'est elles que le journal compare.
    const avant = await transaction.contactSociete.findMany({ where: { contactId: id }, select: { societeCode: true } });
    const codesAvant = avant.map((s) => s.societeCode);
    const retirees = codesAvant.filter((code) => !voulues.donnees.includes(code));
    const ajoutees = voulues.donnees.filter((code) => !codesAvant.includes(code));
    if (retirees.length > 0) {
      await transaction.contactSociete.deleteMany({ where: { contactId: id, societeCode: { in: retirees } } });
    }
    if (ajoutees.length > 0) {
      await transaction.contactSociete.createMany({
        data: ajoutees.map((societeCode) => ({ contactId: id, societeCode })),
        skipDuplicates: true,
      });
    }
    await journaliserModification(
      transaction,
      "CONTACT",
      id,
      { societesContact: societesJournalisees(avant) },
      { societesContact: voulues.donnees.join(", ") },
      contexte,
    );
  });
  return reussite({ societes: voulues.donnees });
}

/**
 * Change uniquement le statut. Utilisé par le menu rapide de la fiche contact :
 * envoyer tout le formulaire pour un simple changement de statut serait inutile
 * et risquerait d'écraser des champs modifiés ailleurs entre-temps.
 */
export async function changerStatutContact(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const analyse = schemaStatutContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.contact.findUnique({ where: { id }, include: SOCIETES_DU_CONTACT });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce contact est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
  if (refusDroit) return refusDroit;
  if (!statutContactSaisissable(analyse.data.statut, actuel.statut)) return refusStatutNonSaisissable();

  const contact = await db.$transaction(async (transaction) => {
    const modifie = await transaction.contact.update({
      where: { id },
      data: { statut: analyse.data.statut },
    });
    await journaliserModification(transaction, "CONTACT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(contact);
}

/**
 * Change uniquement le commentaire — l'« Information » de la vue de
 * prospection (lot 9b) : « échange intéressant, à rappeler le 12/11 ».
 *
 * MÊME RAISON QUE `changerStatutContact` : renvoyer tout le formulaire pour
 * une phrase écraserait ce qu'un collègue aurait modifié entre-temps. Et
 * comme lui, ce service fait le travail en entier — relecture complète,
 * droit sur la fiche, journal dans la transaction (règle 9) : la note est un
 * champ suivi, et savoir qui a écrit « ne pas rappeler » compte.
 */
export async function changerNotesContact(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const analyse = schemaNotesContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.contact.findUnique({ where: { id }, include: SOCIETES_DU_CONTACT });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce contact est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
  if (refusDroit) return refusDroit;

  const contact = await db.$transaction(async (transaction) => {
    const modifie = await transaction.contact.update({
      where: { id },
      data: { notes: analyse.data.notes },
    });
    await journaliserModification(transaction, "CONTACT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(contact);
}

/**
 * LOT « INTELLIGENCE DE COMPTE » — la place d'une personne dans la chaîne
 * d'influence de son compte : rôle (décideur, prescripteur…), famille de
 * direction, et la confiance DÉCLARÉE (le seul niveau de relation qui se
 * saisit ; les autres se calculent sur les échanges).
 *
 * Un service à part, comme les notes : la carte change un rôle d'un clic, et
 * renvoyer toute la fiche écraserait ce qu'un collègue aurait modifié. Chaque
 * champ absent reste tel quel. Même droit que la fiche, journal dans la
 * transaction, fonction allumée (règle 40).
 */
export async function changerInfluenceContact(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {

  const analyse = schemaInfluenceContact.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.contact.findUnique({ where: { id }, include: SOCIETES_DU_CONTACT });
  if (!actuel) return echecIntrouvable("Ce contact n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce contact est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CONTACT", actuel);
  if (refusDroit) return refusDroit;

  const contact = await db.$transaction(async (transaction) => {
    const modifie = await transaction.contact.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "CONTACT", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(contact);
}

/**
 * Archive un contact. Ses appartenances aux listes sont CONSERVÉES mais
 * neutralisées : un contact archivé n'apparaît dans aucune liste ni campagne.
 * Les conserver permet de le retrouver dans ses listes s'il est restauré.
 */
export async function archiverContact(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  return changerArchivage(
    "archiver",
    "CONTACT",
    {
      lire: () => db.contact.findUnique({ where: { id }, include: SOCIETES_DU_CONTACT }),
      ecrire: (client, data) => client.contact.update({ where: { id }, data }),
    },
    contexte,
    "Ce contact n'existe plus.",
  );
}

/**
 * Restaure un contact. Son opposition éventuelle au démarchage est conservée
 * telle quelle : restaurer une fiche ne vaut jamais levée d'opposition.
 */
export async function restaurerContact(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  // Lot I6 : une fiche anonymisée ne revient pas dans les listes — il n'y a
  // plus personne derrière, et rien ne doit s'y rattacher.
  const anonymise = await db.contact.findUnique({ where: { id }, select: { anonymiseLe: true } });
  if (anonymise?.anonymiseLe) {
    return echec("Ce contact a été anonymisé : sa fiche ne se restaure pas. Pour le suivre à nouveau, créez une nouvelle fiche.");
  }
  return changerArchivage(
    "restaurer",
    "CONTACT",
    {
      lire: () => db.contact.findUnique({ where: { id }, include: SOCIETES_DU_CONTACT }),
      ecrire: (client, data) => client.contact.update({ where: { id }, data }),
    },
    contexte,
    "Ce contact n'existe plus.",
  );
}

// -----------------------------------------------------------------------------
//  « + Interlocuteur » depuis le mode appel (audit « moins de clics », 10/12/2026)
// -----------------------------------------------------------------------------

/**
 * Le standard donne un autre nom : on le crée sans quitter la carte d'appel.
 * Quatre champs, le compte déjà connu. Tout passe par `creerContact`, donc par
 * `preparerCreationContact` : dédoublonnage de l'email (qui suit la fiche),
 * empreintes d'opposition (règle 4), accès au compte (règle 32), porteur posé
 * selon la règle 17 — un compte libre n'attribue rien. Un numéro illisible est
 * refusé comme à l'édition sur place.
 */
export async function creerInterlocuteur(
  compteId: string,
  entree: { prenom?: unknown; nom?: unknown; intitulePoste?: unknown; telephone?: unknown; email?: unknown },
  contexte: Contexte,
): Promise<ResultatService<Contact>> {
  const telephone = typeof entree.telephone === "string" ? entree.telephone.trim() : "";
  if (telephone && cleTelephone(telephone) === null) {
    return echec("Numéro invalide : 10 chiffres (06 12 34 56 78) ou au format +33…");
  }
  const mobile = telephone.replace(/[\s.()-]/g, "").match(/^(\+33|0033|0)[67]/) ? telephone : "";
  return creerContact(
    {
      prenom: entree.prenom,
      nom: entree.nom,
      intitulePoste: entree.intitulePoste,
      email: entree.email,
      telephone: mobile ? "" : telephone,
      mobile,
      compteId,
      statut: "A_CONTACTER",
      source: "SAISIE_MANUELLE",
    },
    contexte,
  );
}

/** Le refus commun des trois portes qui écrivent un statut à la main. */
function refusStatutNonSaisissable() {
  return echec(MESSAGE_STATUT_NON_SAISISSABLE, { statut: [MESSAGE_STATUT_NON_SAISISSABLE] });
}
