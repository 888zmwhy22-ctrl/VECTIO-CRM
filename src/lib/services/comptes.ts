/**
 * =============================================================================
 *  Service — Comptes (entreprises)
 * =============================================================================
 *  Un compte ne se supprime jamais : il s'archive (voir `archivage.ts`).
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
 * =============================================================================
 */

import { z } from "zod";
import { normaliserNumero, sirenDuSiret } from "@/lib/siret";
import { estRattacheAuGroupe } from "@/lib/rattachement-groupe";
import { db } from "@/lib/db";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import {
  compteVisible,
  estConnecte,
  contactVisible,
  SOCIETES_DU_CONTACT,
  societeVisible,
  estDeSonEquipe,
  etiquetteBesoin,
  filtreBesoins,
  filtreComptes,
  filtreComptesProspection,
  compteDeProspection,
  idsOuverts,
  filtreContacts,
  filtreMissions,
  type Perimetre,
} from "@/lib/perimetre";
import { compteEstClient } from "@/lib/business";
import { PORTEE_GROUPE } from "@/lib/entite";
import { finQuiFaitFoi, STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { masquerChiffres } from "@/lib/services/missions";
import { lireChiffresFinanciers, SANS_ACTIVITE } from "@/lib/services/pilotage";
import type { VueArchives } from "@/lib/referentiels";
import { clausesRechercheMots, contientTexte, nomComplet, SANS_ACCENTS } from "@/lib/utils";
import {
  schemaAttributionComptes,
  schemaClientHistorique,
  schemaReferenceCitable,
  schemaCompte,
  schemaCompteACreer,
  schemaCompteRapide,
  schemaMarchesPublics,
} from "@/lib/validations";
import { comptesLibres } from "@/lib/prospection";
import {
  avecManques,
  echec,
  echecDroit,
  echecEtat,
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
import { cleEntreprise, comptesRessemblants } from "@/lib/entreprises";
import { exigerDroit, exigerPermission, refusChangementDePorteur } from "@/lib/services/droits";
import { bornesPage, liste } from "@/lib/services/liste";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import { choisirSocietePorteuse, decrireCompteAilleurs } from "@/lib/services/societes";
import { voitLaFinanceDesMissions } from "@/lib/services/visibilite";
import type { Compte, Prisma } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Lectures
// -----------------------------------------------------------------------------

export type FiltresComptes = {
  vue?: VueArchives;
  recherche?: string | null;
  statut?: string | null;
  typeCompte?: string | null;
  page?: number | null;
  parPage?: number | null;
};

export function clauseComptes(filtres: FiltresComptes): Prisma.CompteWhereInput {
  const clause: Prisma.CompteWhereInput = { ...filtreArchives(filtres.vue ?? "actifs") };

  // PAR MOTS (16/12/2026) : chaque mot dans le nom, le secteur, la ville ou
  // le SIREN (`clausesRechercheMots`), dans n'importe quel ordre. SANS ACCENTS
  // depuis le 18/12/2026 : ces quatre champs, PostgreSQL les range dans
  // `rechercheSansAccents` — un mot ne contient pas d'espace, donc le trouver
  // dans leur suite revient à le trouver dans l'un d'eux.
  const mots = clausesRechercheMots(filtres.recherche, (mot): Prisma.CompteWhereInput[] => [
    { rechercheSansAccents: contientTexte(mot, SANS_ACCENTS) },
  ]);
  if (mots.length > 0) clause.AND = mots;
  if (filtres.statut) clause.statut = filtres.statut;
  if (filtres.typeCompte) clause.typeCompte = filtres.typeCompte;

  return clause;
}

/**
 * La liste des entreprises.
 *
 * DEPUIS LE LOT 9d, LES COMPTES DE SES SOCIÉTÉS (règle 32), et dans toute la
 * société — pas seulement dans sa pyramide : savoir qu'une entreprise est
 * suivie, et par qui, évite de la démarcher deux fois. C'est la décision du
 * lot 8, bornée à la société. S'y ajoutent les comptes d'une autre société
 * ouverts par un accès partagé.
 *
 * UNE RECHERCHE NOMME AUSSI CE QU'ELLE NE MONTRE PAS : un compte d'une autre
 * société qui correspond revient dans `ailleurs`, réduit à ce qu'on a le droit
 * d'en dire — chez qui, suivi par qui, quel Founder référent. Sans cela, on
 * ouvrirait une seconde fiche, et le dédoublonnage ne le dirait qu'au moment
 * d'enregistrer.
 *
 * LE COMPTEUR DE CONTACTS, LUI, SUIT LE PÉRIMÈTRE depuis le lot 8 : les
 * contacts sont cloisonnés, et annoncer leur nombre total reviendrait à
 * décrire ce qu'on refuse de montrer.
 */
export async function listerComptes(filtres: FiltresComptes, contexte: Contexte) {
  const bornes = bornesPage(filtres);
  const perimetre = await perimetreDe(contexte);
  // `filtreComptesProspection` est rendu sous `AND` : il ne touche pas au
  // `OR` de la recherche. DEPUIS LE 08/12/2026 (décision de Louis), la liste
  // ne montre plus toute la société : les siens, ceux de sa descendance, ceux
  // d'un accès partagé, et les comptes LIBRES de tout le groupe.
  // Sous `AND`, jamais étalés l'un dans l'autre : la recherche par mots et
  // le filtre de prospection portent chacun leur `AND` (16/12/2026).
  //
  // DEPUIS LE 18/12/2026 (décision de Louis), LA LISTE MONTRE TOUS LES COMPTES
  // DE SES SOCIÉTÉS (`filtreComptes`, règle 32) : ceux d'un collègue hors de
  // son équipe, ni libres ni partagés, reviennent GRISÉS (`grise`), avec qui
  // les suit — la règle de la prospection (`filtreComptesProspection`) les
  // reconnaît, relue sur la page, jamais réécrite. Le Mode appel, lui, ne
  // change pas.
  const clause: Prisma.CompteWhereInput = { AND: [clauseComptes(filtres), filtreComptes(perimetre)] };

  const [total, comptesLus, ailleurs] = await Promise.all([
    db.compte.count({ where: clause }),
    db.compte.findMany({
      where: clause,
      orderBy: [{ modifieLe: "desc" }],
      skip: bornes.skip,
      take: bornes.take,
      include: {
        // Les compteurs ne comptent que l'actif : une entreprise dont tous les
        // contacts sont archivés ne doit pas afficher « 12 contacts ». Et
        // depuis le lot 8, que ce que CE lecteur peut ouvrir : annoncer
        // « 12 contacts » devant une liste vide serait un compte à rebours
        // vers une demande de transfert qu'on n'a pas les moyens de formuler.
        _count: {
          select: {
            contacts: { where: { ...ACTIF, ...filtreContacts(perimetre) } },
            filiales: { where: ACTIF },
          },
        },
        compteParent: { select: { id: true, nom: true } },
        proprietaire: { select: { prenom: true, nom: true } },
      },
    }),
    filtres.recherche ? comptesAilleurs(filtres, perimetre) : Promise.resolve([]),
  ]);
  const ouverts = await idsOuverts(
    comptesLus.map((compte) => compte.id),
    (ids) => db.compte.findMany({ where: { AND: [{ id: { in: ids } }, filtreComptesProspection(perimetre)] }, select: { id: true } }),
    perimetre,
  );
  const comptes = comptesLus.map((compte) => ({
    ...compte,
    // Grisé = attribué à quelqu'un hors de son équipe. Un compte sans porteur
    // n'est celui de personne (`refusCompteDUnCollegue`).
    grise: compte.proprietaireId !== null && !ouverts.has(compte.id),
    suiviPar: compte.proprietaire ? nomComplet(compte.proprietaire.prenom, compte.proprietaire.nom) : null,
  }));

  return { ...liste(comptes, total, bornes), ailleurs };
}

/**
 * Les comptes d'une AUTRE société qui répondent à la recherche, réduits à ce
 * qu'on peut en dire (règle 32). Cinq au plus : c'est un signal, pas une liste.
 */
async function comptesAilleurs(filtres: FiltresComptes, perimetre: Perimetre) {
  if (perimetre.total) return [];
  const candidats = await db.compte.findMany({
    where: clauseComptes(filtres),
    select: { id: true, entite: true, proprietaireId: true },
    orderBy: { nom: "asc" },
    take: 50,
  });
  const caches = candidats.filter((compte) => !compteVisible(perimetre, compte)).slice(0, 5);
  const decrits = await Promise.all(caches.map((compte) => decrireCompteAilleurs(compte.id)));
  return decrits.filter((compte) => compte !== null);
}

export type CompteListe = Awaited<ReturnType<typeof listerComptes>>["lignes"][number];

/**
 * La fiche complète d'une entreprise : sa structure de groupe, ses contacts,
 * ses besoins, ses échanges et ses tâches.
 *
 * LE COMPTE EST PARTAGÉ, CE QUI PEND APRÈS LUI NE L'EST PAS. C'est le point
 * délicat de cette lecture : tout le monde peut ouvrir la fiche d'une
 * entreprise et voir qui la suit — c'est ce qui évite de la démarcher en
 * double —, mais ses BESOINS et, depuis le lot 8, ses CONTACTS sont
 * cloisonnés par périmètre (règle 17). Les lire par les relations
 * `compte.besoins` et `compte.contacts` les remontait TOUS : un ingénieur
 * d'affaires voyait les affaires et les interlocuteurs d'une autre équipe en
 * ouvrant un compte partagé. Ils sont donc lus à part, avec le filtre de
 * périmètre, et ceux qu'on ne montre pas sont ANNONCÉS en nombre — un trou
 * inexpliqué est pire qu'une ligne « 2 besoins hors de votre périmètre ».
 */
export async function lireFicheCompte(
  id: string,
  { archives = false }: { archives?: boolean },
  contexte: Contexte,
) {
  // Échanges et tâches archivés : masqués, sauf demande explicite. Contacts,
  // besoins et filiales archivés restent masqués : on les retrouve dans leurs
  // listes respectives, filtre « Archives ».
  const historique = filtreArchives(archives ? "tous" : "actifs");
  const ARCHIVES = { archiveLe: { not: null } } as const;

  // LE PÉRIMÈTRE SE CALCULE D'ABORD, et non plus en parallèle : depuis le
  // lot 8, les compteurs de contacts de la requête suivante en dépendent.
  const perimetre = await perimetreDe(contexte);
  const contactsVisibles = { ...ACTIF, ...filtreContacts(perimetre) };

  const compte = await db.compte.findUnique({
    where: { id, supprimeLe: null },
    include: {
      archivePar: { select: { prenom: true, nom: true } },
      _count: { select: { activites: { where: ARCHIVES }, taches: { where: ARCHIVES } } },
      activites: {
        where: historique,
        orderBy: { dateActivite: "desc" },
        take: 30,
        include: {
          auteur: { select: { prenom: true, nom: true } },
          contact: { select: { id: true, prenom: true, nom: true } },
          besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true, compteId: true } },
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
      compteParent: { select: { id: true, nom: true, statut: true } },
      filiales: {
        where: ACTIF,
        orderBy: { nom: "asc" },
        select: {
          id: true,
          nom: true,
          statut: true,
          ville: true,
          // Même règle que la liste : on ne décrit pas ce qu'on refuse
          // de montrer. « 3 contacts » en face d'une filiale dont on ne
          // peut ouvrir personne est une promesse qu'on ne tient pas.
          _count: { select: { contacts: { where: contactsVisibles } } },
        },
      },
      proprietaire: { select: { prenom: true, nom: true } },
      tags: { include: { tag: true } },
    },
  });

  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");

  // UN COMPTE D'UNE AUTRE SOCIÉTÉ NE S'OUVRE PAS (règle 32) : on dit chez qui il
  // est, et à qui demander l'accès — l'écran en fait un bouton.
  const refusCompte = await refusCompteAilleurs(compte, perimetre);
  if (refusCompte) return refusCompte;
  // NI CELUI D'UN COLLÈGUE (18/12/2026) : la liste le montre grisé, la fiche
  // n'en dit que qui le suit, et offre de demander l'accès.
  const refusCollegue = await refusCompteDUnCollegue(compte, perimetre);
  if (refusCollegue) return refusCollegue;

  // Le nombre caché se DÉDUIT du total, il ne se compte pas par une négation :
  // `NOT (proprietaireId IN …)` vaut NULL sur un besoin sans porteur, qui
  // manquerait alors aux deux comptages à la fois (règle 17).
  const [contacts, contactsDuCompte, contactsOpposes] = await Promise.all([
    db.contact.findMany({
      where: { compteId: id, ...contactsVisibles },
      orderBy: [{ seniorite: "asc" }, { nom: "asc" }],
      select: {
        id: true,
        prenom: true,
        nom: true,
        intitulePoste: true,
        seniorite: true,
        statut: true,
        email: true,
        optOut: true,
        managerId: true,
      },
    }),
    db.contact.count({ where: { compteId: id, ...ACTIF } }),
    // LES OPPOSÉS AU DÉMARCHAGE SE COMPTENT SUR TOUS LES CONTACTS, hors
    // périmètre compris, et c'est le même raisonnement que l'occupation d'un
    // consultant (règle 19) : savoir qu'un interlocuteur de cette entreprise
    // a refusé toute sollicitation n'est pas une information commerciale,
    // c'est une PROTECTION (règle 4). La taire parce qu'il est suivi par
    // quelqu'un d'autre ferait appeler une personne qui s'y est opposée — le
    // défaut exact qu'a révélé le cloisonnement des contacts.
    db.contact.count({ where: { compteId: id, ...ACTIF, optOut: true } }),
  ]);

  const [besoins, besoinsDuCompte] = await Promise.all([
    db.besoin.findMany({
      where: { compteId: id, ...ACTIF, ...filtreBesoins(perimetre) },
      orderBy: [{ statut: "asc" }, { modifieLe: "desc" }],
      select: {
        id: true,
        titre: true,
        statut: true,
        priorite: true,
        tjmMin: true,
        tjmMax: true,
        entite: true,
        // Lot 10c : la fiche dit, pour chaque besoin, où en est le staffing —
        // « 0 candidat » appelle « Positionner », « 1 RT en cours » appelle
        // la relance.
        dateDebut: true,
        contact: { select: { prenom: true, nom: true } },
        positionnements: { where: ACTIF, select: { etape: true } },
      },
    }),
    db.besoin.count({ where: { compteId: id, ...ACTIF } }),
  ]);

  return reussite({
    ...compte,
    // Le titre d'un besoin voyage aussi par les échanges et les tâches, qui
    // sont partagés : `etiquetteBesoin` l'arrête (voir `src/lib/perimetre.ts`).
    activites: compte.activites.map((activite) => ({
      ...activite,
      besoin: etiquetteBesoin(perimetre, activite.besoin),
    })),
    taches: compte.taches.map((tache) => ({
      ...tache,
      besoin: etiquetteBesoin(perimetre, tache.besoin),
    })),
    besoins,
    besoinsHorsPerimetre: besoinsDuCompte - besoins.length,
    contacts,
    contactsHorsPerimetre: contactsDuCompte - contacts.length,
    contactsOpposes,
  });
}

export type FicheCompte = Extract<
  Awaited<ReturnType<typeof lireFicheCompte>>,
  { succes: true }
>["donnees"];

/**
 * Le compte tel que son formulaire de modification en a besoin, avec les
 * compteurs qui alimentent la fenêtre d'archivage (« ses 12 contacts restent
 * actifs »). Comptes partagés : aucun refus de périmètre à opposer ici, seul
 * le droit d'écrire sera vérifié, par le service, au moment d'enregistrer.
 */
export async function lireCompteAModifier(id: string, contexte: Contexte) {
  const compte = await db.compte.findUnique({
    where: { id, supprimeLe: null },
    include: {
      _count: {
        select: {
          contacts: { where: ACTIF },
          filiales: { where: ACTIF },
          besoins: { where: ACTIF },
        },
      },
    },
  });
  if (!compte) return echecIntrouvable("Ce compte n'existe plus.");

  const refusCompte = await refusCompteAilleurs(compte, await perimetreDe(contexte));
  if (refusCompte) return refusCompte;

  return reussite(compte);
}

/** Le refus d'ouvrir un compte d'une autre société, avec de quoi demander l'accès. */
async function refusCompteAilleurs(
  compte: { id: string; entite: string; proprietaireId: string | null },
  perimetre: Perimetre,
): Promise<EchecService | null> {
  if (compteVisible(perimetre, compte)) return null;
  // Un compte LIBRE s'ouvre dans tout le groupe (08/12/2026).
  if (estConnecte(perimetre) && (await comptesLibres(db, [compte.id])).has(compte.id)) return null;
  const ailleurs = await decrireCompteAilleurs(compte.id);
  const phrase = ailleurs?.phrase ?? "Ce compte appartient à une autre société.";
  return {
    ...echecDroit(`${phrase} Demandez l'accès pour le consulter.`, "PERIMETRE"),
    compteDejaOuvert: { id: compte.id, phrase },
  };
}

/**
 * LE COMPTE D'UN COLLÈGUE (décision de Louis du 18/12/2026, règle 17) : dans
 * sa société, attribué à quelqu'un hors de son équipe, ni libre ni partagé —
 * la règle même de la liste de prospection (`compteDeProspection`). Sa fiche
 * ne s'ouvre pas : on dit qui le suit, et l'écran offre « Demander l'accès »
 * (`acces_comptes`, règle 32). CE QU'ON SUIT y garde l'entrée : un besoin,
 * une mission ou un contact de son périmètre sur ce compte ouvre la fiche. Un
 * compte sans porteur n'est celui de personne : la règle d'avant s'applique.
 */
export async function refusCompteDUnCollegue(
  compte: { id: string; entite: string; proprietaireId: string | null },
  perimetre: Perimetre,
): Promise<EchecService | null> {
  // Un compte SANS porteur n'est le compte de personne : la règle d'avant.
  if (perimetre.total || compte.proprietaireId === null) return null;
  const libre = estConnecte(perimetre) && (await comptesLibres(db, [compte.id])).has(compte.id);
  if (compteDeProspection(perimetre, compte, libre)) return null;
  const [besoins, missions, contacts] = await Promise.all([
    db.besoin.count({ where: { compteId: compte.id, ...filtreBesoins(perimetre) } }),
    db.mission.count({ where: { compteId: compte.id, ...filtreMissions(perimetre) } }),
    db.contact.count({ where: { compteId: compte.id, ...ACTIF, ...filtreContacts(perimetre) } }),
  ]);
  if (besoins + missions + contacts > 0) return null;
  const ailleurs = await decrireCompteAilleurs(compte.id);
  const phrase = ailleurs?.suiviPar ? `Ce compte est suivi par ${ailleurs.suiviPar}.` : "Ce compte n'a pas de porteur dans votre équipe.";
  return {
    ...echecDroit(`${phrase} Demandez l'accès pour le consulter.`, "PERIMETRE"),
    compteDejaOuvert: { id: compte.id, phrase, collegue: true },
  };
}

/**
 * Refuse si cette entreprise existe DÉJÀ, et dit qui la suit.
 *
 * LE PENDANT INDISPENSABLE DU CLOISONNEMENT DES CONTACTS (lot 8, section C).
 * Depuis que les contacts suivent le périmètre, quelqu'un peut ne pas voir un
 * seul interlocuteur chez un client que son collègue travaille depuis six
 * mois. Si rien ne l'arrêtait à la création, il ouvrirait une seconde fiche
 * « Groupe Méridien », et c'est précisément le doublon que le principe 6
 * veut éviter — en pire, puisque les deux fiches vivraient leur vie.
 *
 * LA RECHERCHE IGNORE LE PÉRIMÈTRE, volontairement : elle regarde TOUTE la
 * base. On ne peut pas prévenir d'un doublon qu'on s'interdit de voir.
 *
 * DEUX CLÉS, dans l'ordre de sûreté. Le SIREN d'abord — neuf chiffres, pas
 * d'orthographe — puis le nom NORMALISÉ. Depuis le lot « Intelligence de
 * compte », la normalisation est `cleEntreprise` (accents, forme juridique,
 * « groupe ») : « Groupe Méridien » et « MERIDIEN SAS » sont la même
 * entreprise. C'est la MÊME clé que le rapprochement des expériences de
 * candidats — écrite deux fois, l'une aurait reconnu ce que l'autre créait.
 *
 * LA COMPARAISON DES NOMS SE FAIT EN MÉMOIRE, SUR TOUTE LA TABLE, et c'est
 * assumé : la normalisation du CRM (accents, ponctuation, casse) n'est pas
 * celle de PostgreSQL. Une présélection en SQL — même insensible à la casse —
 * laisse passer « GROUPE MERIDIEN » face à « Groupe Méridien », et le
 * garde-fou ne garderait rien tout en ayant l'air de fonctionner. C'est le
 * même choix que `rapprochement.ts` pour les factures, pour la même raison.
 * On lit donc quatre colonnes de chaque entreprise : une création est un
 * geste humain, rare, et quelques milliers de lignes se comparent en
 * millisecondes.
 */
async function verifierCompteExistant(
  donnees: { nom: string; siren?: string | null; siret?: string | null },
  contexte: Contexte,
  idExclu?: string,
  /** À la MODIFICATION, seuls les identifiants comptent : un nom déjà voisin n'y est pas un doublon nouveau. */
  options: { parNom: boolean } = { parNom: true },
): Promise<EchecService | null> {
  const cle = cleEntreprise(donnees.nom);

  // Un compte supprimé définitivement (lot J) ne bloque plus une création :
  // pour Louis, il n'existe plus.
  const candidats = await db.compte.findMany({
    where: { supprimeLe: null, ...(idExclu ? { id: { not: idExclu } } : {}) },
    select: {
      id: true,
      nom: true,
      siren: true,
      siret: true,
      archiveLe: true,
      entite: true,
      proprietaireId: true,
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });

  // UN COMPTE = UN SIREN (corrections terrain V1, point 10, décision de
  // Louis) : même SIRET OU même SIREN, c'est la même société — refus, avec le
  // lien vers la fiche. Une filiale a SON SIREN, et se rattache par GROUPE.
  // Les SIREN d'avant ce lot peuvent porter des espaces : on compare à nu.
  const siren = donnees.siren ? normaliserNumero(donnees.siren) : null;
  const existant = candidats.find(
    (compte) =>
      (donnees.siret && compte.siret === donnees.siret) ||
      (siren && compte.siren && normaliserNumero(compte.siren) === siren) ||
      (options.parNom && cleEntreprise(compte.nom) === cle),
  );
  if (!existant) return null;

  // DANS UNE AUTRE SOCIÉTÉ (règle 32) : on dit qu'il existe, chez qui, suivi
  // par qui et à quel Founder référent demander l'accès — rien d'autre.
  // L'écran en fait un bouton « Demander l'accès ».
  const perimetre = await perimetreDe(contexte);
  if (!compteVisible(perimetre, existant)) {
    const ailleurs = await decrireCompteAilleurs(existant.id);
    return {
      ...echec(
        `${ailleurs?.phrase ?? `« ${existant.nom} » existe déjà dans une autre société.`} Demandez l'accès plutôt que d'ouvrir une seconde fiche.`,
        { nom: ["Cette entreprise est déjà ouverte dans une autre société."] },
      ),
      compteDejaOuvert: { id: existant.id, phrase: ailleurs?.phrase ?? existant.nom },
    };
  }

  const suivi = existant.proprietaire
    ? `suivie par ${nomComplet(existant.proprietaire.prenom, existant.proprietaire.nom)}`
    : "sans propriétaire : la direction peut vous l'attribuer";
  const archive = existant.archiveLe
    ? " Sa fiche est archivée : restaurez-la plutôt que d'en créer une autre."
    : "";

  // Lot « Débloquer en un clic » : la fiche existe et se voit — on l'ouvre
  // (et on la restaure là-bas si elle est archivée), au lieu d'en créer une.
  return avecManques(
    echec(
      `« ${existant.nom} » existe déjà, ${suivi}. Demandez-lui le transfert plutôt que d'ouvrir une seconde fiche.${archive}`,
      { nom: ["Cette entreprise est déjà enregistrée."] },
    ),
    await resoudreManques([manque("COMPTE_EXISTANT", `la fiche existante de « ${existant.nom} »`, { ficheId: existant.id })], contexte),
  );
}

/**
 * LE SIRET ET LE SIREN ENSEMBLE (corrections terrain V1, point 10). Le SIRET
 * saisi remplit le SIREN s'il est vide (ses 9 premiers chiffres) et est
 * REFUSÉ s'il le contredit : deux identifiants qui ne désignent pas la même
 * société, c'est une faute de saisie, et le CRM ne choisit pas lequel croire.
 */
export function coherenceSiret(
  siret: string | null | undefined,
  siren: string | null | undefined,
): ResultatService<{ siren: string | null }> {
  const sirenNu = siren ? normaliserNumero(siren) : null;
  if (!siret) return reussite({ siren: sirenNu });
  const sirenDuNumero = sirenDuSiret(siret);
  if (sirenNu && sirenNu !== sirenDuNumero) {
    return echec(
      `Ce SIRET appartient à la société ${sirenDuNumero}, pas au SIREN ${sirenNu} de la fiche. Un compte = une société : vérifiez l'un ou l'autre.`,
      { siret: ["Ses 9 premiers chiffres doivent être le SIREN du compte."] },
    );
  }
  return reussite({ siren: sirenDuNumero });
}

/**
 * Un SIRET posé sur un compte EXISTANT hors de sa fiche — le panneau du D+
 * (point 10) : cohérent avec son SIREN, et à aucun autre compte. Rend le SIREN
 * à écrire avec (rempli depuis le SIRET s'il était vide).
 */
export async function verifierSiretPourCompte(
  compte: { id: string; nom: string; siren: string | null },
  siret: string,
  contexte: Contexte,
): Promise<ResultatService<{ siren: string | null }>> {
  const identifiants = coherenceSiret(siret, compte.siren);
  if (!identifiants.succes) return identifiants;
  const refus = await verifierCompteExistant(
    { nom: compte.nom, siren: identifiants.donnees.siren, siret },
    contexte,
    compte.id,
    { parNom: false },
  );
  return refus ?? identifiants;
}

/** Client = ouvert par un D+, ou déclaré client d'avant le CRM (`compteEstClient`). */
async function estDejaClient(compte: { id: string; dejaClientAvantCrm: boolean }): Promise<boolean> {
  if (compte.dejaClientAvantCrm) return true;
  return (await db.ouvertureDeCompte.count({ where: { compteId: compte.id } })) > 0;
}

/**
 * LES NOMS VOISINS (lot « Intelligence de compte », décision de Louis du
 * 25/11/2026) : un nom contenu dans l'autre, mot pour mot — « Méridien »
 * face à « Méridien Tech ». Peut-être une filiale, peut-être une homonymie :
 * le CRM ne tranche pas, il AVERTIT, et une personne choisit entre
 * « Rattacher comme filiale de X » et « C'est une entité distincte ».
 * Jamais un refus : les deux choix créent le compte.
 *
 * Seuls les comptes que la personne VOIT sont proposés : on ne rattache pas
 * une filiale à un compte qu'on ne peut pas ouvrir, et nommer un compte d'une
 * autre société pour un simple voisinage de nom serait en dire plus que le
 * refus d'un doublon exact (`decrireCompteAilleurs`).
 */
async function comptesVoisins(nom: string, contexte: Contexte) {
  const [comptes, perimetre] = await Promise.all([
    db.compte.findMany({
      where: ACTIF,
      select: { id: true, nom: true, siren: true, compteParentId: true, entite: true, proprietaireId: true },
    }),
    perimetreDe(contexte),
  ]);
  return comptesRessemblants({ nom }, comptes)
    .filter((ressemblance) => ressemblance.motif === "NOM_CONTENU" && compteVisible(perimetre, ressemblance.compte))
    .map(({ compte }) => ({ id: compte.id, nom: compte.nom }));
}

export async function creerCompte(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const preparation = await preparerCreationCompte(entree, contexte);
  if (!preparation.succes) return preparation;
  return reussite(await db.$transaction((transaction) => preparation.donnees(transaction)));
}

/**
 * « + NOUVEAU COMPTE » DEPUIS UN BESOIN (19/12/2026, retours de Sophie) : le
 * nom seul (et la société quand on en a plusieurs), sans quitter le
 * formulaire. Une entreprise de MÊME CLÉ (`cleEntreprise`) déjà visible n'est
 * pas recréée : on la PROPOSE (`existant`), et l'écran la sélectionne. Sinon,
 * la création ordinaire (`preparerCreationCompte`) — mêmes droits, même
 * dédoublonnage (SIREN, autre société, archive), même choix « filiale ou
 * entité distincte » pour un nom voisin, même journal.
 */
export async function creerCompteRapide(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; nom: string; existant: boolean }>> {
  const analyse = schemaCompteRapide.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refusDroit = exigerDroit(contexte, "creer", "COMPTE");
  if (refusDroit) return refusDroit;

  const cle = cleEntreprise(analyse.data.nom);
  const perimetre = await perimetreDe(contexte);
  const memeCle = (
    await db.compte.findMany({
      where: { ...ACTIF, supprimeLe: null },
      select: { id: true, nom: true, entite: true, proprietaireId: true },
    })
  ).find((compte) => cleEntreprise(compte.nom) === cle && compteVisible(perimetre, compte));
  if (memeCle) return reussite({ id: memeCle.id, nom: memeCle.nom, existant: true });

  const preparation = await preparerCreationCompte(analyse.data, contexte);
  if (!preparation.succes) return preparation;
  const cree = await db.$transaction((transaction) => preparation.donnees(transaction));
  return reussite({ id: cree.id, nom: cree.nom, existant: false });
}

/**
 * La création d'un compte, VÉRIFIÉE SANS RIEN ÉCRIRE : schéma, droit,
 * doublon, nom voisin, société. Rend l'écriture à lancer dans la transaction
 * de l'appelant — même motif que `preparerCreationActivite`. Le parcours d'un
 * candidat (« Créer le compte prospect ») crée le compte ET le rattache dans
 * UNE transaction ; deux écritures séparées laisseraient, à la première
 * panne, un compte que rien ne relie à ce qui l'a fait naître.
 */
export async function preparerCreationCompte(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<(transaction: ClientTransaction) => Promise<Compte>>> {
  const analyse = schemaCompteACreer.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  // La décision n'est pas une colonne : elle part au journal.
  const { decisionRessemblance, ...donnees } = analyse.data;

  const refusDroit = exigerDroit(contexte, "creer", "COMPTE");
  if (refusDroit) return refusDroit;

  const identifiants = coherenceSiret(donnees.siret, donnees.siren);
  if (!identifiants.succes) return identifiants;
  donnees.siren = identifiants.donnees.siren;

  const refusDoublon = await verifierCompteExistant(donnees, contexte);
  if (refusDoublon) return refusDoublon;

  // UN NOM VOISIN DEMANDE UN CHOIX, et le choix se journalise.
  const voisins = await comptesVoisins(donnees.nom, contexte);
  let parentChoisi: { id: string; nom: string } | null = null;
  if (voisins.length > 0) {
    if (!decisionRessemblance) {
      return {
        ...echecEtat(
          `Un compte au nom voisin existe déjà : ${voisins.map((v) => `« ${v.nom} »`).join(", ")}. Est-ce une filiale, ou une entité distincte ?`,
        ),
        ressemblances: voisins,
      };
    }
    if (decisionRessemblance.startsWith("FILIALE:")) {
      parentChoisi = voisins.find((v) => v.id === decisionRessemblance.slice("FILIALE:".length)) ?? null;
      if (!parentChoisi) {
        return { ...echecEtat("Choisissez la maison-mère parmi les comptes proposés."), ressemblances: voisins };
      }
      donnees.compteParentId = parentChoisi.id;
    }
  }

  const refus = await verifierReferencesActives({
    compteParentId: donnees.compteParentId,
  });
  if (refus) return refus;

  // UN COMPTE S'OUVRE DANS UNE SOCIÉTÉ, l'une de celles de qui le crée — jamais
  // le Groupe, qui ne porte aucune affaire (règle 32).
  const societe = await choisirSocietePorteuse(donnees.entite, contexte);
  if (!societe.succes) return societe;

  // Un compte créé reste au nom de qui l'apporte ; le confier à un autre est
  // une attribution, réservée aux Founders (08/12/2026).
  const refusPorteur = refusChangementDePorteur(
    contexte,
    contexte.utilisateurId,
    donnees.proprietaireId ?? contexte.utilisateurId,
  );
  if (refusPorteur) return refusPorteur;

  return reussite(async (transaction: ClientTransaction) => {
    // Toute création a un propriétaire : à défaut de choix explicite, c'est la
    // personne qui saisit. Une fiche orpheline n'apparaît dans aucun portefeuille.
    const cree = await transaction.compte.create({
      data: {
        ...donnees,
        entite: societe.donnees,
        proprietaireId: donnees.proprietaireId ?? contexte.utilisateurId,
      },
    });
    await journaliserCreation(transaction, "COMPTE", cree.id, contexte);
    if (voisins.length > 0) {
      const decision = parentChoisi
        ? `Filiale de « ${parentChoisi.nom} »`
        : `Entité distincte de ${voisins.map((v) => `« ${v.nom} »`).join(", ")}`;
      await journaliserDecision(transaction, "COMPTE", cree.id, "ressemblance", decision, contexte);
    }
    return cree;
  });
}

/**
 * LA VUE D'ENSEMBLE SE MODIFIE SUR PLACE (lot E, décision de Louis du
 * 08/12/2026) : un champ à la fois, sans ouvrir le formulaire. Ce n'est PAS
 * un second chemin d'écriture : la fiche est relue, le champ remplace sa
 * valeur, et le tout repart par `modifierCompte` — mêmes validations, mêmes
 * droits, même journal. Le porteur n'est jamais transmis (il garde sa valeur,
 * règle 29) ; seuls les champs de `CHAMPS_COMPTE_SUR_PLACE` sont acceptés.
 */
export const CHAMPS_COMPTE_SUR_PLACE = [
  "siret",
  "statut",
  "typeCompte",
  "secteur",
  "codeNaf",
  "effectif",
  "chiffreAffaires",
  "siteWeb",
  "linkedinUrl",
  "adresse",
  "codePostal",
  "ville",
  "notes",
] as const;

const schemaChampSurPlace = z.object({
  champ: z.enum(CHAMPS_COMPTE_SUR_PLACE, { message: "Ce champ ne se modifie pas sur place." }),
  valeur: z.string().max(5000, "5 000 caractères maximum."),
});

export async function modifierChampCompte(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaChampSurPlace.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const actuel = await db.compte.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce compte n'existe plus.");
  const fiche: Record<string, string> = {};
  for (const cle of [
    "nom",
    "siteWeb",
    "linkedinUrl",
    "siren",
    "siret",
    "statut",
    "typeCompte",
    "secteur",
    "codeNaf",
    "effectif",
    "chiffreAffaires",
    "adresse",
    "codePostal",
    "ville",
    "pays",
    "compteParentId",
    "notes",
  ] as const) {
    fiche[cle] = actuel[cle] ?? "";
  }
  fiche[analyse.data.champ] = analyse.data.valeur;
  return modifierCompte(id, fiche, contexte);
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierCompte(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaCompte.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // Garde-fou : un compte ne peut pas être sa propre maison-mère. Sans ce test,
  // on créerait un cycle qui ferait boucler l'affichage de l'organigramme.
  if (analyse.data.compteParentId === id) {
    return echec("Un compte ne peut pas être sa propre maison-mère.", {
      compteParentId: ["Choisissez une autre entreprise."],
    });
  }

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.compte.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce compte n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce compte est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", actuel);
  if (refusDroit) return refusDroit;

  // LE PORTEUR : un champ ABSENT garde sa valeur (un appel d'API ou un
  // formulaire sans le champ ne libère pas le compte) ; le changer est une
  // attribution, réservée aux Founders (08/12/2026).
  const porteurPresent = typeof entree === "object" && entree !== null && "proprietaireId" in entree;
  const proprietaireId = porteurPresent ? (analyse.data.proprietaireId ?? null) : actuel.proprietaireId;
  const refusPorteur = refusChangementDePorteur(contexte, actuel.proprietaireId, proprietaireId);
  if (refusPorteur) return refusPorteur;

  const refus = await verifierReferencesActives(
    { compteParentId: analyse.data.compteParentId },
    { compteParentId: actuel.compteParentId },
  );
  if (refus) return refus;

  // LE SIRET (corrections terrain V1, point 10) : cohérent avec le SIREN, qu'il
  // remplit s'il est vide ; jamais celui d'un autre compte.
  // Un SIRET ABSENT de la demande garde sa valeur : un appel d'API écrit
  // avant ce champ ne doit pas l'effacer en corrigeant une ville.
  const siretPresent = typeof entree === "object" && entree !== null && "siret" in entree;
  const siret = siretPresent ? analyse.data.siret : actuel.siret;
  const identifiants = coherenceSiret(siret, analyse.data.siren);
  if (!identifiants.succes) return identifiants;
  const donnees = { ...analyse.data, proprietaireId, siret, siren: identifiants.donnees.siren };
  if (donnees.siret !== actuel.siret || (donnees.siren ?? null) !== (actuel.siren ?? null)) {
    const refusDoublon = await verifierCompteExistant(
      { nom: donnees.nom, siren: donnees.siren, siret: donnees.siret },
      contexte,
      id,
      { parNom: false },
    );
    if (refusDoublon) return refusDoublon;
  }

  // UN CLIENT A UN SIRET : un compte déjà client (ouvert par un D+, ou client
  // d'avant le CRM) l'exige à sa prochaine modification — c'est elle qui
  // rattrape les clients venus d'avant ce lot. Un prospect, lui, s'en passe.
  if (!donnees.siret && (await estDejaClient(actuel))) {
    return echec("Ce compte est client : son SIRET (l'établissement facturé) est obligatoire.", {
      siret: ["Renseignez le SIRET de l'établissement facturé (14 chiffres)."],
    });
  }

  const compte = await db.$transaction(async (transaction) => {
    const modifie = await transaction.compte.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "COMPTE", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(compte);
}

/**
 * LOT 10a — « Déjà client avant le CRM ».
 *
 * Un compte devient client à son premier D+ ; un client de dix ans n'en a
 * aucun dans le CRM, et tous ses rendez-vous partiraient en « prospect ».
 * Cette case le dit. Elle a SA permission (`DECLARER_CLIENT_HISTORIQUE`),
 * distincte de la modification d'un compte : elle change l'étiquette de tous
 * les rendez-vous à venir, donc des objectifs « prospects » de toute une
 * équipe. Et il faut AUSSI pouvoir modifier ce compte : la permission ne
 * franchit pas le périmètre.
 *
 * Les rendez-vous DÉJÀ PRIS gardent leur étiquette : elle est figée à la
 * prise (règle du lot 10a), et cocher la case ne réécrit pas l'histoire.
 */
export async function declarerClientHistorique(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaClientHistorique.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusPermission = exigerPermission(contexte, "DECLARER_CLIENT_HISTORIQUE");
  if (refusPermission) return refusPermission;

  const actuel = await db.compte.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce compte n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce compte est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", actuel);
  if (refusDroit) return refusDroit;

  if (actuel.dejaClientAvantCrm === analyse.data.dejaClientAvantCrm) return reussite(actuel);

  const compte = await db.$transaction(async (transaction) => {
    const modifie = await transaction.compte.update({
      where: { id },
      data: { dejaClientAvantCrm: analyse.data.dejaClientAvantCrm },
    });
    await journaliserModification(transaction, "COMPTE", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(compte);
}

/**
 * AIDE À L'APPEL — « Référence citable » (décision de Louis du 02/12/2026).
 *
 * Un client coché peut être NOMMÉ à un prospect du même secteur. C'est une
 * parole donnée au nom du client : seul celui qui le PORTE la donne, ou qui
 * porte `DECLARER_REFERENCE_CITABLE` (les Founders livrés) — jamais d'après
 * le nom d'une habilitation (règle 15). Et il faut pouvoir modifier ce
 * compte : la permission ne franchit pas le périmètre. Seul un CLIENT (D+ ou
 * client d'avant le CRM) peut l'être. Journalisée.
 */
export async function declarerReferenceCitable(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  const analyse = schemaReferenceCitable.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.compte.findUnique({ where: { id }, include: { ouverture: { select: { id: true } } } });
  if (!actuel) return echecIntrouvable("Ce compte n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce compte est archivé");

  const porteur = !!contexte.utilisateurId && actuel.proprietaireId === contexte.utilisateurId;
  if (!porteur) {
    const refusPermission = exigerPermission(contexte, "DECLARER_REFERENCE_CITABLE");
    if (refusPermission) return refusPermission;
  }
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", actuel);
  if (refusDroit) return refusDroit;

  if (analyse.data.referenceCitable && !compteEstClient({ ouvert: !!actuel.ouverture, dejaClientAvantCrm: actuel.dejaClientAvantCrm })) {
    return echecEtat("Seul un compte client peut être une référence citable.");
  }
  const { ouverture: _ouverture, ...avant } = actuel;
  if (avant.referenceCitable === analyse.data.referenceCitable) return reussite(avant);

  const compte = await db.$transaction(async (transaction) => {
    const modifie = await transaction.compte.update({ where: { id }, data: { referenceCitable: analyse.data.referenceCitable } });
    await journaliserModification(transaction, "COMPTE", id, avant, modifie, contexte);
    return modifie;
  });
  return reussite(compte);
}

/**
 * LOT « INTELLIGENCE DE COMPTE » — SECTEUR PUBLIC OU MARCHÉS PUBLICS.
 *
 * Un tel compte s'achète par appel d'offres, pas par la chasse : il sort du
 * classement « les 10 comptes à travailler » et de « la prochaine personne à
 * approcher », SAUF exception cochée (décision de Louis du 25/11/2026). Les
 * deux cases se journalisent comme n'importe quel champ du compte ; elles
 * relèvent du même droit que la fiche (modifier le compte), et de la fonction
 * allumée (interrupteur `INTELLIGENCE_COMPTE`, règle 40).
 */
export async function changerMarchesPublics(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {

  const analyse = schemaMarchesPublics.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.compte.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce compte n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce compte est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "COMPTE", actuel);
  if (refusDroit) return refusDroit;

  const donnees = {
    marchesPublics: analyse.data.marchesPublics ?? actuel.marchesPublics,
    exceptionMarchesPublics: analyse.data.exceptionMarchesPublics ?? actuel.exceptionMarchesPublics,
  };
  if (
    donnees.marchesPublics === actuel.marchesPublics &&
    donnees.exceptionMarchesPublics === actuel.exceptionMarchesPublics
  ) {
    return reussite(actuel);
  }

  const compte = await db.$transaction(async (transaction) => {
    const modifie = await transaction.compte.update({ where: { id }, data: donnees });
    await journaliserModification(transaction, "COMPTE", id, actuel, modifie, contexte);
    return modifie;
  });
  return reussite(compte);
}

// -----------------------------------------------------------------------------
//  L'attribution en cascade (lot 9b)
// -----------------------------------------------------------------------------

export type ResultatAttribution = {
  /** Comptes effectivement déplacés. */
  comptes: number;
  /** Contacts déplacés avec eux. */
  contacts: number;
  /**
   * Contacts de ces comptes qu'on n'a PAS déplacés, parce qu'ils sont portés
   * hors du périmètre de qui attribue. Annoncés, jamais tus : un compte qui
   * change de main en laissant trois interlocuteurs ailleurs doit le dire.
   */
  contactsHorsPerimetre: number;
  /** Nom de la personne qui reprend, pour le message de confirmation. */
  versQui: string;
};

/**
 * Attribue des comptes — et, par défaut, leurs contacts — à quelqu'un de son
 * équipe.
 *
 * LA CASCADE N'EST PAS CODÉE, ELLE TOMBE DU PÉRIMÈTRE. Le lot décrit une
 * chaîne — les Founders attribuent aux Directeurs, qui attribuent à leurs
 * Responsables, qui attribuent à leurs Managers — et il serait tentant de
 * l'écrire telle quelle. Ce serait revenir aux rôles que le lot 8 a démontés
 * (règle 15) : la chaîne se déduit d'une seule condition, « la personne qui
 * reprend est dans mon périmètre ». Un Founder a un périmètre total et atteint
 * donc tout le monde ; un Directeur atteint ses Responsables ; un Responsable
 * ses Managers ; un Manager, qui ne porte pas la permission, n'attribue rien.
 * Ajouter un niveau à l'organigramme ne demandera aucune ligne de code.
 *
 * DEUX PERMISSIONS AURAIENT PU CONVENIR, et le choix compte : attribuer n'est
 * pas MODIFIER un compte — « ne modifie pas une fiche mais son porteur », dit
 * le catalogue. C'est donc `REPARTIR_SES_COMPTES` qui ouvre la porte, comme
 * pour `reattribuerPortefeuille`, et non `PROSPECTION_MODIFIER` : on peut
 * vouloir confier la répartition d'un marché à quelqu'un sans lui ouvrir la
 * saisie.
 *
 * CHAQUE FICHE EST JOURNALISÉE SÉPARÉMENT (règle 9). Une ligne « 40 fiches
 * attribuées » ne dirait pas, six mois plus tard, qui suivait tel compte le
 * jour où il a été perdu — et c'est exactement la question qu'on pose.
 *
 * TOUT EN UNE TRANSACTION : une attribution à moitié faite laisserait des
 * comptes chez l'un et leurs contacts chez l'autre, sans moyen de savoir où
 * elle s'est arrêtée.
 */
export async function attribuerComptes(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<ResultatAttribution>> {
  const analyse = schemaAttributionComptes.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { compteIds, proprietaireId, avecContacts } = analyse.data;

  const refusPermission = exigerPermission(contexte, "REPARTIR_SES_COMPTES");
  if (refusPermission) return refusPermission;

  // Sans les accès partagés : on répartit ce qu'on PORTE, pas un compte
  // qu'une autre société nous laisse travailler (règle 32).
  const perimetre = await perimetreDe(contexte, { partages: false });
  const dansLePerimetre = (id: string | null) => estDeSonEquipe(perimetre, id);

  // ON NE DONNE QU'À QUELQU'UN DE SON ÉQUIPE : c'est la cascade, et c'est
  // aussi ce qui empêche d'envoyer un portefeuille hors de sa vue, où l'on ne
  // pourrait plus le reprendre.
  if (!dansLePerimetre(proprietaireId)) {
    return echec(
      "Vous ne pouvez attribuer des comptes qu'à quelqu'un de votre périmètre.",
      { proprietaireId: ["Cette personne n'est pas dans votre équipe."] },
    );
  }

  const vers = await db.utilisateur.findUnique({
    where: { id: proprietaireId },
    select: {
      id: true,
      prenom: true,
      nom: true,
      actif: true,
      societes: { select: { societeCode: true, societe: { select: { couvreLeGroupe: true } } } },
      habilitation: { select: { verrouillee: true } },
    },
  });
  if (!vers) return echecIntrouvable("Ce collaborateur n'existe plus.");
  if (!vers.actif) {
    return echec(
      `${nomComplet(vers.prenom, vers.nom)} est désactivé : choisissez quelqu'un en poste.`,
      { proprietaireId: ["Ce collaborateur n'est plus en poste."] },
    );
  }

  // Les fiches sont relues COMPLÈTES : c'est ce que le journal compare.
  const comptes = await db.compte.findMany({ where: { id: { in: compteIds } } });
  if (comptes.length === 0) return echecIntrouvable("Ces comptes n'existent plus.");

  // UN COMPTE ARCHIVÉ NE S'ATTRIBUE PAS : une fiche archivée est en lecture
  // seule, et rien de nouveau ne s'y rattache (règle 8). Le cas d'un départ,
  // où les archives doivent suivre, est celui de `reattribuerPortefeuille`.
  const archive = comptes.find((compte) => compte.archiveLe !== null);
  if (archive) return echecFicheArchivee(`« ${archive.nom} » est archivé`);

  // Le périmètre vaut aussi pour la SOURCE : on ne se sert pas dans l'équipe
  // du voisin. Un compte sans propriétaire n'entre dans aucun périmètre
  // restreint — seule la direction le voit, et c'est elle qui le réattribue.
  const horsPortee = comptes.find(
    (compte) => !dansLePerimetre(compte.proprietaireId) || !societeVisible(perimetre, compte.entite),
  );
  if (horsPortee) {
    return echecDroit(
      `« ${horsPortee.nom} » est suivi par un collaborateur qui n'est pas dans votre périmètre : son responsable ou la direction peut vous le transférer.`,
      "PERIMETRE",
    );
  }

  // UN COMPTE RESTE DANS SA SOCIÉTÉ (règle 32) : le confier à quelqu'un qui
  // n'y est pas rattaché le ferait suivre par une personne qui ne voit ni ses
  // contacts ni ses affaires. Pour la faire travailler dessus, on lui donne un
  // accès partagé ; on ne déplace pas le compte.
  const siennes = vers.societes.map((ligne) => ligne.societeCode);
  const auGroupe = estRattacheAuGroupe(vers);
  const horsSociete = comptes.filter((compte) => !auGroupe && !siennes.includes(compte.entite));
  if (horsSociete.length > 0) {
    // Lot « Blocages d'administration » : l'accès partagé se donne SUR PLACE,
    // compte par compte, par le geste ordinaire (`accorderAcces`).
    return avecManques(
      echec(
        `${nomComplet(vers.prenom, vers.nom)} n'est pas rattaché à la société de « ${horsSociete[0].nom} » : donnez-lui plutôt un accès partagé à ce compte.`,
        { proprietaireId: ["Cette personne n'est pas dans la société de ce compte."] },
      ),
      await resoudreManques(
        horsSociete.map((compte) =>
          manque("COMPTE_AUTRE_SOCIETE", `un accès partagé à « ${compte.nom} » pour ${nomComplet(vers.prenom, vers.nom)}`, {
            ficheId: compte.id,
            personneId: vers.id,
          }),
        ),
        contexte,
      ),
    );
  }

  const aDeplacer = comptes.filter((compte) => compte.proprietaireId !== proprietaireId);

  const resultat = await db.$transaction(async (transaction) => {
    let contactsDeplaces = 0;

    for (const compte of aDeplacer) {
      const modifie = await transaction.compte.update({
        where: { id: compte.id },
        data: { proprietaireId },
      });
      await journaliserModification(transaction, "COMPTE", compte.id, compte, modifie, contexte);
    }

    if (avecContacts) {
      // SEULEMENT LES CONTACTS DU PÉRIMÈTRE. On ne déplace pas la relation
      // qu'un collègue hors de notre vue entretient chez ce client : nous ne
      // la voyons pas, et la lui retirer sans le savoir serait la pire façon
      // de « cascader ». Ceux-là sont comptés et annoncés.
      const contacts = await transaction.contact.findMany({
        where: {
          compteId: { in: comptes.map((compte) => compte.id) },
          ...ACTIF,
          ...filtreContacts(perimetre),
        },
      });

      for (const contact of contacts) {
        if (contact.proprietaireId === proprietaireId) continue;
        const modifie = await transaction.contact.update({
          where: { id: contact.id },
          data: { proprietaireId },
        });
        await journaliserModification(
          transaction,
          "CONTACT",
          contact.id,
          contact,
          modifie,
          contexte,
        );
        contactsDeplaces += 1;
      }
    }

    const contactsDuCompte = await transaction.contact.count({
      where: { compteId: { in: comptes.map((compte) => compte.id) }, ...ACTIF },
    });
    const visibles = await transaction.contact.count({
      where: {
        compteId: { in: comptes.map((compte) => compte.id) },
        ...ACTIF,
        ...filtreContacts(perimetre),
      },
    });

    return {
      comptes: aDeplacer.length,
      contacts: contactsDeplaces,
      // Déduit du total, jamais compté par une négation (règle 17).
      contactsHorsPerimetre: contactsDuCompte - visibles,
      versQui: nomComplet(vers.prenom, vers.nom),
    };
  });

  return reussite(resultat);
}

/**
 * Archive un compte. Ses contacts, besoins, échanges et tâches ne sont PAS
 * archivés avec lui : chacun garde sa vie propre (un contact peut changer
 * d'entreprise, un besoin perdu reste une donnée d'analyse).
 */
export async function archiverCompte(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  return changerArchivage(
    "archiver",
    "COMPTE",
    {
      lire: () => db.compte.findUnique({ where: { id } }),
      ecrire: (client, data) => client.compte.update({ where: { id }, data }),
    },
    contexte,
    "Ce compte n'existe plus.",
  );
}

export async function restaurerCompte(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Compte>> {
  return changerArchivage(
    "restaurer",
    "COMPTE",
    {
      lire: () => db.compte.findUnique({ where: { id } }),
      ecrire: (client, data) => client.compte.update({ where: { id }, data }),
    },
    contexte,
    "Ce compte n'existe plus.",
  );
}

// -----------------------------------------------------------------------------
//  Lot 10c — la bande de résumé de la fiche compte
// -----------------------------------------------------------------------------

/**
 * Ce que la fiche compte dit d'un coup d'œil : statut, dernier contact,
 * prochaine action, missions en cours, CA du mois.
 *
 * CHAQUE CASE RELIT LÀ OÙ ÇA SE CALCULE. Le statut client par
 * `compteEstClient` (règle 33), le CA par `lireChiffresFinanciers` (règle 21)
 * — jamais une somme refaite ici. Et ce qu'on lit des contacts suit le
 * périmètre (règle 17) : le « dernier contact » d'un collègue d'une autre
 * équipe ne s'affiche pas.
 *
 * UN ACCÈS PARTAGÉ N'OUVRE PAS LES CHIFFRES (règle 32) : sur un compte vu
 * par un partage, le CA vaut `null` et l'écran dit pourquoi. Le calculer avec
 * le périmètre des chiffres donnerait 0 €, et un zéro se croit.
 */
export async function lireResumeCompte(id: string, contexte: Contexte, maintenant = new Date()) {
  const [perimetre, perimetreChiffres] = await Promise.all([
    perimetreDe(contexte),
    perimetreDe(contexte, { partages: false }),
  ]);
  const compte = await db.compte.findUnique({
    where: { id, supprimeLe: null },
    select: {
      id: true,
      entite: true,
      proprietaireId: true,
      dejaClientAvantCrm: true,
      ouverture: { select: { ouvertLe: true } },
    },
  });
  if (!compte || !compteVisible(perimetre, compte)) return null;
  if (await refusCompteDUnCollegue(compte, perimetre)) return null;

  const surLeCompte = {
    OR: [{ compteId: id }, { contact: { is: { compteId: id, ...ACTIF, ...filtreContacts(perimetre) } } }],
  };
  const debutDuMois = new Date(maintenant.getFullYear(), maintenant.getMonth(), 1);
  const finDuMois = new Date(maintenant.getFullYear(), maintenant.getMonth() + 1, 0, 23, 59, 59, 999);
  const chiffresOuverts = compteVisible(perimetreChiffres, compte);

  const [dernier, prochaine, missions, rtEnCours, chiffres] = await Promise.all([
    db.activite.findFirst({
      where: { ...ACTIF, ...surLeCompte, type: { not: "NOTE" }, dateActivite: { lte: maintenant } },
      orderBy: { dateActivite: "desc" },
      select: { type: true, dateActivite: true, sujet: true, contact: { select: { prenom: true, nom: true } } },
    }),
    db.tache.findFirst({
      where: { ...ACTIF, ...surLeCompte, statut: "A_FAIRE" },
      orderBy: { echeanceLe: "asc" },
      include: {
        contact: { select: { id: true, prenom: true, nom: true, proprietaireId: true, compteId: true, optOut: true, ...SOCIETES_DU_CONTACT } },
        compte: { select: { id: true, nom: true } },
        besoin: { select: { id: true, titre: true, proprietaireId: true, entite: true, compteId: true } },
        assigneA: { select: { prenom: true, nom: true } },
      },
    }),
    db.mission.findMany({
      where: { ...ACTIF, compteId: id, statut: { in: [...STATUTS_MISSION_ACTIFS] }, ...filtreMissions(perimetre) },
      orderBy: { demarragePrevuLe: "asc" },
      select: {
        id: true,
        statut: true,
        tjmVendu: true,
        coutJournalier: true,
        proprietaireId: true,
        entite: true,
        demarragePrevuLe: true,
        demarrageReelLe: true,
        finPrevueLe: true,
        candidat: { select: { prenom: true, nom: true } },
        besoin: { select: { titre: true } },
        renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
      },
    }),
    db.positionnement.count({
      where: { ...ACTIF, etape: "RT", besoin: { is: { ...ACTIF, compteId: id, ...filtreBesoins(perimetre) } } },
    }),
    chiffresOuverts
      ? lireChiffresFinanciers(
          { portee: PORTEE_GROUPE, du: debutDuMois, au: finDuMois, compteIds: [id] },
          contexte,
          maintenant,
          SANS_ACTIVITE,
        )
      : Promise.resolve(null),
  ]);

  return {
    client: compteEstClient({ ouvert: !!compte.ouverture, dejaClientAvantCrm: compte.dejaClientAvantCrm }),
    clientDepuis: compte.ouverture?.ouvertLe ?? null,
    dernierContact: dernier
      ? {
          le: dernier.dateActivite,
          type: dernier.type,
          avec: dernier.contact ? nomComplet(dernier.contact.prenom, dernier.contact.nom) : null,
          sujet: dernier.sujet,
        }
      : null,
    // Le titre d'un besoin ne voyage pas hors de son périmètre par une tâche.
    prochaineAction: prochaine ? { ...prochaine, besoin: etiquetteBesoin(perimetre, prochaine.besoin) } : null,
    // LES TÂCHES SONT PARTAGÉES, LES CONTACTS NON : la prochaine action peut
    // viser un contact suivi par une autre équipe. On ne propose alors pas de
    // l'appeler — le mode appel ne l'ouvrirait pas, et passerait en silence
    // à quelqu'un d'autre (vu à l'écran, sur le jeu de démonstration).
    contactAppelable:
      prochaine?.contact && !prochaine.contact.optOut && contactVisible(perimetre, prochaine.contact)
        ? { id: prochaine.contact.id, nom: nomComplet(prochaine.contact.prenom, prochaine.contact.nom) }
        : null,
    missions: missions.map((mission) => {
      const masque = masquerChiffres({ ...mission, marge: null }, perimetre, contexte);
      return {
        id: mission.id,
        statut: mission.statut,
        consultant: nomComplet(mission.candidat.prenom, mission.candidat.nom),
        poste: mission.besoin.titre,
        tjmVendu: masque.tjmVendu,
        depuisLe: mission.demarrageReelLe ?? mission.demarragePrevuLe,
        finLe: finQuiFaitFoi(mission),
      };
    }),
    rtEnCours,
    caDuMois: chiffres
      ? {
          caRealiseCentimes: chiffres.caRealiseCentimes,
          // La marge est la finance des missions : aux Founders (08/12/2026).
          margePourcent: voitLaFinanceDesMissions(contexte) ? chiffres.margeTheoriquePourcent : null,
        }
      : null,
  };
}

export type ResumeCompte = NonNullable<Awaited<ReturnType<typeof lireResumeCompte>>>;

