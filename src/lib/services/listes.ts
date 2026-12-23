/**
 * =============================================================================
 *  Service — Listes de prospection
 * =============================================================================
 *  UNE LISTE EST PARTAGÉE, SES MEMBRES NE LE SONT PAS. C'est tout le point
 *  délicat de ce service, et le défaut que le lot 9b a trouvé : jusqu'ici
 *  l'écran lisait `db.liste` en direct avec ses `membres`, ce qui remontait
 *  TOUS les contacts rattachés. Or les contacts suivent le périmètre depuis le
 *  lot 8 (règle 17) : un ingénieur d'affaires voyait, dans une liste, les
 *  interlocuteurs d'une autre équipe — leur nom, leur poste, leur téléphone et
 *  le commentaire du collègue qui les travaille. La lecture vit donc ICI, avec
 *  `filtreContacts`, et ceux qu'on ne montre pas sont ANNONCÉS en nombre.
 *
 *  LES OPPOSÉS AU DÉMARCHAGE SORTENT DU TABLEAU, MAIS PAS DU COMPTEUR, et la
 *  nuance est la même qu'ailleurs (règle 17) : on ne les propose pas à
 *  l'appel — c'est la règle 4 — mais on dit qu'ils sont là. Les faire
 *  disparaître en silence ferait croire la liste plus petite qu'elle n'est, et
 *  on les rechercherait dans un autre fichier.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtreContacts, SOCIETES_DU_CONTACT } from "@/lib/perimetre";
import {
  FILTRES_COMPOSITION_PAR_DEFAUT,
  schemaFiltresComposition,
  type FiltresComposition,
  type MotifComposition,
} from "@/lib/filtres-composition";
import { refusDeComposition } from "@/lib/services/porte-des-listes";
import { contientTexte, rechercheMultiMots } from "@/lib/utils";
import { lireTriProspection, ROLE_DEJA_RENCONTRE, ROLES_LISTE, STATUTS_CONTACT, type TriProspection } from "@/lib/referentiels";
import { schemaAppartenanceListe, schemaDeplacementListeImport, schemaListe } from "@/lib/validations";
import { bmDe } from "@/lib/services/listes-actives";
import { journaliserModification, type ClientTransaction } from "@/lib/services/journal";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { bornesPage, liste as pageDeListe } from "@/lib/services/liste";
import { exigerDroitSurFiche, fichesModifiables, perimetreDe } from "@/lib/services/perimetre";
import { retirerDeFlunterApresSortie, viderLesCampagnesDeLaListe } from "@/lib/services/flunter-sorties";
import type { Liste, Prisma } from "@/generated/prisma/client";

/** Champs nécessaires au contrôle des droits : qui a créé la liste. */
// Le BM de la liste (`proprietaireId`, 16/12/2026) porte la liste comme son
// créateur : `porteursDe` lit les deux.
export const CHAMPS_DROITS = { id: true, creeParId: true, proprietaireId: true } as const;

// -----------------------------------------------------------------------------
//  Lectures
// -----------------------------------------------------------------------------

export type FiltresProspection = {
  recherche?: string | null;
  statut?: string | null;
  seniorite?: string | null;
  tri?: string | null;
  page?: number | null;
  parPage?: number | null;
};

/**
 * L'ordre des lignes, selon le tri demandé.
 *
 * `dernierContactLe` EN PREMIER ET LES VIDES AVANT : un contact jamais appelé
 * doit passer avant celui qu'on a appelé il y a six mois. PostgreSQL place les
 * NULL en dernier par défaut sur un tri croissant, ce qui cacherait en fin de
 * liste exactement les personnes qu'on cherche — d'où le `nulls: "first"`.
 */
function ordreProspection(tri: TriProspection): Prisma.ContactDansListeOrderByWithRelationInput[] {
  switch (tri) {
    case "entreprise":
      // Une entreprise peut manquer : le contact sans compte passe en dernier.
      return [{ contact: { compte: { nom: "asc" } } }, { contact: { nom: "asc" } }];
    case "prospect":
      return [{ contact: { nom: "asc" } }, { contact: { prenom: "asc" } }];
    case "statut":
      // L'ordre alphabétique des valeurs techniques n'a aucun sens métier :
      // le tri utile est celui du référentiel, appliqué plus bas en mémoire.
      return [{ contact: { nom: "asc" } }];
    case "ajout":
      return [{ ajouteLe: "desc" }];
    case "relance":
      return [
        { contact: { dernierContactLe: { sort: "asc", nulls: "first" } } },
        { contact: { nom: "asc" } },
      ];
  }
}

/**
 * Le statut d'avancement, dans l'ordre du référentiel et non de l'alphabet.
 *
 * La clé est une chaîne quelconque et non un `StatutContact` : la valeur lue
 * en base peut être un statut retiré du référentiel depuis. Elle tombe alors
 * en fin de tri plutôt que de faire échouer la lecture.
 */
const RANG_STATUT = new Map<string, number>(
  STATUTS_CONTACT.map((statut, index) => [statut.valeur, index]),
);

function clauseMembres(filtres: FiltresProspection): Prisma.ContactWhereInput {
  const clause: Prisma.ContactWhereInput = { ...ACTIF };

  // `contientTexte` porte le `mode: "insensitive"` qu'exige PostgreSQL
  // (règle 2) : chercher « durand » doit retrouver « DURAND ». Par mots
  // (21/12/2026) : « Jean Durand » trouve le membre.
  Object.assign(
    clause,
    rechercheMultiMots(filtres.recherche, (mot): Prisma.ContactWhereInput[] => [
      { prenom: contientTexte(mot) },
      { nom: contientTexte(mot) },
      { email: contientTexte(mot) },
      { intitulePoste: contientTexte(mot) },
      { localisation: contientTexte(mot) },
      { notes: contientTexte(mot) },
      { compte: { is: { nom: contientTexte(mot) } } },
    ]),
  );
  if (filtres.statut) clause.statut = filtres.statut;
  if (filtres.seniorite) clause.seniorite = filtres.seniorite;

  return clause;
}

/**
 * Les listes de prospection, avec leurs effectifs.
 *
 * LES COMPTEURS SUIVENT LE PÉRIMÈTRE, pour la même raison que ceux de la
 * fiche compte depuis le lot 8 : annoncer « 312 contacts » au-dessus d'une
 * liste qui en montre quatre décrirait ce qu'on refuse de montrer.
 */
export async function listerListes(contexte: Contexte) {
  const perimetre = await perimetreDe(contexte);
  const visibles = { ...ACTIF, ...filtreContacts(perimetre) };

  const listes = await db.liste.findMany({
    orderBy: { modifieLe: "desc" },
    include: {
      creePar: { select: { prenom: true, nom: true } },
      // Lot « Listes par BM » (16/12/2026) : le BM de la liste.
      proprietaire: { select: { prenom: true, nom: true } },
      _count: {
        select: {
          // Démarchables d'un côté, opposés de l'autre : c'est le premier
          // nombre qui compte avant de lancer une campagne, et le second qui
          // dit pourquoi il est plus petit que prévu.
          membres: { where: { contact: { is: { ...visibles, optOut: false } } } },
        },
      },
    },
  });

  // Les deux autres effectifs ne peuvent pas tenir dans le même `_count`
  // (Prisma n'accepte qu'une clause par relation) : ils sont comptés à part.
  const effectifs = await Promise.all(
    listes.map(async (ligne) => {
      const [opposes, total] = await Promise.all([
        db.contactDansListe.count({
          where: { listeId: ligne.id, contact: { is: { ...visibles, optOut: true } } },
        }),
        db.contactDansListe.count({
          where: { listeId: ligne.id, contact: { is: ACTIF } },
        }),
      ]);
      return { opposes, total };
    }),
  );

  return listes.map((ligne, index) => ({
    ...ligne,
    demarchables: ligne._count.membres,
    opposes: effectifs[index].opposes,
    // Le nombre caché se DÉDUIT du total, il ne se compte pas par une
    // négation : `NOT (proprietaireId IN …)` vaut NULL sur un contact sans
    // porteur, qui manquerait alors aux deux comptages (règle 17).
    horsPerimetre:
      effectifs[index].total - ligne._count.membres - effectifs[index].opposes,
  }));
}

export type ListeAvecEffectifs = Awaited<ReturnType<typeof listerListes>>[number];

/**
 * Une liste et ses membres : la vue de travail de la prospection (lot 9b).
 *
 * TOUT CE QUE LA LIGNE AFFICHE EST LU ICI, et c'est le point 1 du lot :
 * entreprise, prospect, poste, information, téléphone, email, localisation —
 * de quoi appeler quelqu'un sans ouvrir sa fiche. Le `dernierContactLe` et le
 * nombre d'échanges viennent avec : ce sont eux qui disent si la piste est
 * fraîche.
 */
export async function lireFicheListe(
  id: string,
  filtres: FiltresProspection,
  contexte: Contexte,
) {
  const bornes = bornesPage(filtres);
  const tri = lireTriProspection(filtres.tri);
  const perimetre = await perimetreDe(contexte);
  const visibles = { ...ACTIF, ...filtreContacts(perimetre) };

  const laListe = await db.liste.findUnique({
    where: { id },
    include: { creePar: { select: { prenom: true, nom: true } } },
  });
  if (!laListe) return echecIntrouvable("Cette liste n'existe plus.");

  // Les opposés au démarchage ne sont PAS dans le tableau de travail : on ne
  // propose pas d'appeler quelqu'un qui s'y est opposé (règle 4). Ils sont
  // comptés juste en dessous.
  const demarchable = { ...visibles, optOut: false, ...clauseMembres(filtres) };

  const [total, membres, visiblesDemarchables, opposes, totalDeLaListe] = await Promise.all([
    db.contactDansListe.count({ where: { listeId: id, contact: { is: demarchable } } }),
    db.contactDansListe.findMany({
      where: { listeId: id, contact: { is: demarchable } },
      orderBy: ordreProspection(tri),
      skip: bornes.skip,
      take: bornes.take,
      include: {
        contact: {
          select: {
            id: true,
            prenom: true,
            nom: true,
            intitulePoste: true,
            seniorite: true,
            statut: true,
            email: true,
            telephone: true,
            mobile: true,
            linkedinUrl: true,
            localisation: true,
            notes: true,
            dernierContactLe: true,
            // Le PORTEUR de la fiche voyage avec la ligne : l'écran s'en sert
            // pour ne pas proposer un geste que le service refuserait. C'est
            // lui qui décide (règle 15), mais un bouton qui ment est un défaut
            // à part entière.
            proprietaireId: true,
            // Ses SOCIÉTÉS et son compte : c'est par eux que le droit de
            // modifier se juge (`fichesModifiables`, 11/12/2026).
            compteId: true,
            ...SOCIETES_DU_CONTACT,
            compte: { select: { id: true, nom: true, ville: true, statut: true } },
            proprietaire: { select: { prenom: true, nom: true } },
          },
        },
      },
    }),
    // SANS LES FILTRES, celui-ci : les trois nombres annoncés sous le titre
    // décrivent la LISTE, pas la recherche en cours. Mélanger les deux ferait
    // dire « 48 hors de votre périmètre » à qui vient de taper trois lettres.
    db.contactDansListe.count({
      where: { listeId: id, contact: { is: { ...visibles, optOut: false } } },
    }),
    db.contactDansListe.count({
      where: { listeId: id, contact: { is: { ...visibles, optOut: true } } },
    }),
    db.contactDansListe.count({ where: { listeId: id, contact: { is: ACTIF } } }),
  ]);

  // Le tri par statut se finit en mémoire, sur la page affichée seulement.
  // C'EST ASSUMÉ ET BORNÉ : l'ordre du référentiel n'existe pas en SQL, et le
  // reproduire par un `CASE` figerait dans une requête un ordre qui appartient
  // au métier (règle 14). La page fait au plus 200 lignes (`PAR_PAGE_MAX`).
  const lignes =
    tri === "statut"
      ? [...membres].sort(
          (a, b) =>
            (RANG_STATUT.get(a.contact.statut) ?? 99) -
            (RANG_STATUT.get(b.contact.statut) ?? 99),
        )
      : membres;

  return reussite({
    ...laListe,
    ...pageDeListe(lignes, total, bornes),
    tri,
    demarchables: visiblesDemarchables,
    opposes,
    // Déduit du total, jamais compté par une négation (règle 17).
    horsPerimetre: totalDeLaListe - visiblesDemarchables - opposes,
  });
}

export type FicheListe = Extract<
  Awaited<ReturnType<typeof lireFicheListe>>,
  { succes: true }
>["donnees"];

export type MembreDeListe = FicheListe["lignes"][number];

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

export async function creerListe(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Liste>> {
  const analyse = schemaListe.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "LISTE");
  if (refusDroit) return refusDroit;

  const liste = await db.liste.create({
    // Le BM d'une liste créée à la main : qui la crée (lot « Listes par BM »).
    data: { ...analyse.data, creeParId: contexte.utilisateurId, proprietaireId: contexte.utilisateurId },
  });
  return reussite(liste);
}

export async function modifierListe(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Liste>> {
  const analyse = schemaListe.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuelle = await db.liste.findUnique({ where: { id }, select: CHAMPS_DROITS });
  if (!actuelle) return echecIntrouvable("Cette liste n'existe plus.");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", actuelle);
  if (refusDroit) return refusDroit;

  const liste = await db.liste.update({ where: { id }, data: analyse.data });
  return reussite(liste);
}

export async function supprimerListe(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const actuelle = await db.liste.findUnique({ where: { id }, select: CHAMPS_DROITS });
  if (!actuelle) return echecIntrouvable("Cette liste n'existe plus.");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", actuelle);
  if (refusDroit) return refusDroit;

  // Lot « Listes par BM » 2 : ses campagnes Flunter partent avec elle (en
  // cascade) — ses contacts en sortent d'abord, sinon ils y resteraient sans
  // que le CRM le sache. Rien interrupteur éteint.
  const restent = await viderLesCampagnesDeLaListe(id);
  if (restent > 0) {
    return echec(
      `${restent} contact(s) sont encore dans la campagne Flunter de cette liste (Flunter n'a pas répondu) : réessayez dans quelques minutes, ou terminez la liste plutôt.`,
    );
  }

  // La table de liaison est en `onDelete: Cascade` : seuls les rattachements
  // disparaissent. Les contacts eux-mêmes ne sont jamais touchés.
  await db.liste.delete({ where: { id } });
  return reussite({ id });
}

/** Les cases de la porte d'entrée (absentes : leur défaut) : « Ajouter quand même » les décoche toutes. */
const schemaAppartenanceAvecCases = schemaAppartenanceListe.extend({ filtres: schemaFiltresComposition });

/**
 * Ajoute ou retire un contact d'une liste.
 *
 * Idempotent des deux côtés : réajouter un contact déjà présent ne crée pas de
 * doublon, et retirer un contact absent ne lève pas d'erreur. Cela permet de
 * brancher directement une case à cocher dessus sans se soucier de l'état réel.
 */
export async function basculerContactDansListe(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ contactId: string; listeId: string }>> {
  const analyse = schemaAppartenanceAvecCases.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { contactId, listeId, present, filtres } = analyse.data;

  // La liste est relue dans les deux cas : ajouter comme retirer un contact,
  // c'est modifier la liste, et le droit se vérifie avant d'écrire.
  const listeVisee = await db.liste.findUnique({ where: { id: listeId }, select: CHAMPS_DROITS });
  if (!listeVisee) return echecIntrouvable("Cette liste n'existe plus.");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", listeVisee);
  if (refusDroit) return refusDroit;

  if (!present) {
    await db.contactDansListe.deleteMany({ where: { contactId, listeId } });
    // Lot « Listes par BM » 2 : il sort aussi de la campagne Flunter (rien éteint).
    await retirerDeFlunterApresSortie([contactId]);
    return reussite({ contactId, listeId });
  }

  const refusEntree = await refusDEntreeDansUneListe(contactId, maintenant, { bmId: bmDe(listeVisee), filtres, listeId });
  if (refusEntree) return refusEntree;

  await db.contactDansListe.upsert({
    where: { contactId_listeId: { contactId, listeId } },
    create: { contactId, listeId },
    update: {},
  });
  return reussite({ contactId, listeId });
}

/** Le refus d'entrée d'un contact : un échec ordinaire, et la case qui l'a écarté (`null` = blocage dur). */
export type RefusEntree = EchecService & { filtre: MotifComposition["filtre"] };

/**
 * CE QUI EMPÊCHE UN CONTACT D'ENTRER DANS UNE LISTE, écrit une fois (décision
 * de Louis du 18/12/2026 : « le CRM ne refuse rien tout seul, partout ») : la
 * case de la fiche, l'ajout en masse et le déplacement passent ici, la
 * composition depuis une sélection et l'import par la même porte commune
 * (`refusDeComposition`). L'opposition au démarchage (règle 4) et l'archive
 * sont les seuls refus durs ; clients, RDV à venir, appelés récemment et
 * réservés par un collègue sont des CASES (`filtres`, réservés cochés par
 * défaut), jugées du point de vue du BM de la liste. Un contact déjà dans une
 * autre liste ENTRE : plus de « liste active unique ».
 */
async function refusDEntreeDansUneListe(
  contactId: string,
  maintenant: Date,
  options: { bmId: string | null; filtres?: FiltresComposition; listeId: string; sortantDe?: string | null },
): Promise<RefusEntree | null> {
  return (await refusDEntreeEnMasse([contactId], maintenant, options)).get(contactId) ?? null;
}

/** La même règle, pour des centaines de contacts d'un coup. Un contact absent de la carte peut entrer. */
export async function refusDEntreeEnMasse(
  contactIds: readonly string[],
  maintenant: Date,
  {
    bmId,
    filtres = FILTRES_COMPOSITION_PAR_DEFAUT,
    listeId,
    sortantDe = null,
  }: {
    bmId: string | null;
    filtres?: FiltresComposition;
    /** La liste visée (21/12/2026). */
    listeId: string;
    /** Un déplacement : la liste quittée (sa campagne ne retient pas le contact). */
    sortantDe?: string | null;
  },
): Promise<Map<string, RefusEntree>> {
  const ids = [...new Set(contactIds)];
  const motifs = await refusDeComposition(ids, filtres, bmId, maintenant, { listeId, sortantDe });
  const refus = new Map<string, RefusEntree>();
  const connus = new Set<string>();
  for (let debut = 0; debut < ids.length; debut += 2_000) {
    const lus = await db.contact.findMany({ where: { id: { in: ids.slice(debut, debut + 2_000) } }, select: { id: true } });
    for (const contact of lus) connus.add(contact.id);
  }
  for (const contactId of ids) {
    if (!connus.has(contactId)) {
      refus.set(contactId, { ...echecIntrouvable("Ce contact n'existe plus."), filtre: null });
      continue;
    }
    const motif = motifs.get(contactId);
    if (motif) refus.set(contactId, { ...echec(motif.raison), filtre: motif.filtre });
  }
  return refus;
}

// -----------------------------------------------------------------------------
//  Un import versé dans la mauvaise liste (correctif du 26/11/2026)
// -----------------------------------------------------------------------------

export type BilanDeplacement = {
  /** Contacts créés par l'import, retirés de la liste d'origine. */
  retires: number;
  /** Ajoutés à la liste de destination. */
  ajoutes: number;
  /** Retirés sans être ajoutés : opposés, archivés, chez un client ou une ESN. */
  nonAjoutes: number;
};

/** Taille d'une transaction : un panel compte des milliers de contacts. */
const PAQUET = 200;

/**
 * DÉPLACE, d'une liste vers une autre, les contacts CRÉÉS par un import — et
 * seulement eux : `importBatchId` désigne le lot qui a fait naître la fiche.
 * Un contact que l'import a seulement COMPLÉTÉ existait avant lui, peut-être
 * déjà dans la liste d'origine à bon droit : il n'est pas touché.
 *
 * Les mêmes garde-fous que l'import pour entrer dans la liste de destination
 * (règle 4, lot 9b, ESN concurrente) : un contact qui ne peut pas y entrer
 * est quand même retiré de la liste d'origine, et compté.
 *
 * Journalisé contact par contact (« Listes : A → B »), dans la transaction
 * qui écrit. Idempotent : relancé, il ne trouve plus personne à déplacer.
 */
export async function deplacerContactsDeLImport(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanDeplacement>> {
  const analyse = schemaDeplacementListeImport.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { batchId, depuisListeId, versListeId } = analyse.data;

  // Défaire un import demande le même droit que l'importer.
  const refusImport = exigerDroit(contexte, "creer", "IMPORT_CONTACTS");
  if (refusImport) return refusImport;

  const lot = await db.importBatch.findUnique({ where: { id: batchId }, select: { objet: true } });
  if (!lot || lot.objet !== "CONTACT") return echecIntrouvable("Cet import de contacts n'existe plus.");

  const [depuis, vers] = await Promise.all([
    db.liste.findUnique({ where: { id: depuisListeId }, select: CHAMPS_DROITS }),
    db.liste.findUnique({ where: { id: versListeId }, select: CHAMPS_DROITS }),
  ]);
  if (!depuis || !vers) return echecIntrouvable("Cette liste n'existe plus.");
  for (const liste of [depuis, vers]) {
    const refus = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
    if (refus) return refus;
  }

  const contacts = await db.contact.findMany({
    where: { importBatchId: batchId, listes: { some: { listeId: depuisListeId } } },
    select: {
      id: true,
      optOut: true,
      archiveLe: true,
      compteId: true,
      compte: { select: { typeCompte: true } },
      listes: { select: { liste: { select: { id: true, nom: true } } } },
    },
  });

  // La porte commune (18/12/2026) : opposition et archive, puis les cases par
  // défaut (réservé par un collègue). Plus de « liste active unique », et un
  // client n'est plus refusé.
  const refusEntree = await refusDEntreeEnMasse(contacts.map((c) => c.id), maintenant, { bmId: bmDe(vers), listeId: versListeId, sortantDe: depuisListeId });
  const bilan: BilanDeplacement = { retires: 0, ajoutes: 0, nonAjoutes: 0 };
  const nomVers = (await db.liste.findUniqueOrThrow({ where: { id: versListeId }, select: { nom: true } })).nom;
  const noms = (listes: string[]) => (listes.length > 0 ? [...listes].sort((a, b) => a.localeCompare(b, "fr")).join(", ") : null);

  for (let debut = 0; debut < contacts.length; debut += PAQUET) {
    const paquet = contacts.slice(debut, debut + PAQUET);
    await db.$transaction(async (transaction) => {
      for (const contact of paquet) {
        const avant = contact.listes.map(({ liste }) => liste.nom);
        const peutEntrer = contact.compte?.typeCompte !== "ESN_CONCURRENT" && !refusEntree.has(contact.id);
        await transaction.contactDansListe.deleteMany({ where: { contactId: contact.id, listeId: depuisListeId } });
        const dejaDansVers = contact.listes.some(({ liste }) => liste.id === versListeId);
        if (peutEntrer && !dejaDansVers) {
          await transaction.contactDansListe.create({ data: { contactId: contact.id, listeId: versListeId } });
        }
        const apres = contact.listes
          .filter(({ liste }) => liste.id !== depuisListeId)
          .map(({ liste }) => liste.nom)
          .concat(peutEntrer && !dejaDansVers ? [nomVers] : []);
        await journaliserModification(
          transaction,
          "CONTACT",
          contact.id,
          { listes: noms(avant) },
          { listes: noms(apres) },
          contexte,
        );
        bilan.retires++;
        if (peutEntrer) bilan.ajoutes++;
        else bilan.nonAjoutes++;
      }
      // Deux cents contacts, trois écritures chacun : au-delà des cinq
      // secondes par défaut d'une transaction sur une base distante.
    }, { timeout: 60_000 });
  }
  return reussite(bilan);
}

// -----------------------------------------------------------------------------
//  Ajouter plusieurs contacts d'un geste (audit « moins de clics », 10/12/2026)
// -----------------------------------------------------------------------------

/** Au-delà, on découpe : la sélection d'une page en compte vingt-cinq. */
export const AJOUT_EN_MASSE_MAX = 500;

export type BilanAjoutEnMasse = {
  ajoutes: number;
  /** Chaque contact écarté est NOMMÉ, avec la raison : jamais compté en silence. */
  ecartes: { contactId: string; nom: string; raison: string; filtre: MotifComposition["filtre"] }[];
};

/**
 * « Ajouter à une liste » depuis Comptes & contacts : chaque contact passe par
 * `basculerContactDansListe`, la seule porte d'entrée d'une liste — opposition
 * au démarchage (règle 4), compte ouvert (lot 9b), réservation d'un collègue
 * (règle 54) s'y appliquent sans être réécrites. Seuls les contacts VISIBLES
 * sont pris : une sélection fabriquée à la main n'ouvre rien de plus.
 */
export async function ajouterContactsAListe(
  listeId: string,
  contactIds: readonly string[],
  contexte: Contexte,
  maintenant = new Date(),
  /** Les cases de la porte (18/12/2026) ; absentes, leur défaut. */
  filtres?: FiltresComposition,
): Promise<ResultatService<BilanAjoutEnMasse>> {
  const ids = [...new Set(contactIds.filter((id) => typeof id === "string" && id.length > 0))];
  if (ids.length === 0) return echec("Cochez au moins un contact.");
  if (ids.length > AJOUT_EN_MASSE_MAX) {
    return echec(`${AJOUT_EN_MASSE_MAX} contacts au plus d'un coup : réduisez la sélection.`);
  }

  // La liste d'abord : sans le droit de l'écrire (ou en « voir comme »), rien
  // ne part, et l'on ne nomme aucun contact.
  const listeVisee = await db.liste.findUnique({ where: { id: listeId }, select: CHAMPS_DROITS });
  if (!listeVisee) return echecIntrouvable("Cette liste n'existe plus.");
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", listeVisee);
  if (refusDroit) return refusDroit;

  const visibles = await db.contact.findMany({
    where: { id: { in: ids }, supprimeLe: null, ...filtreContacts(await perimetreDe(contexte)) },
    select: { id: true, prenom: true, nom: true },
  });
  const noms = new Map(visibles.map((c) => [c.id, `${c.prenom} ${c.nom}`.trim()]));

  const bilan: BilanAjoutEnMasse = { ajoutes: 0, ecartes: [] };
  for (const contactId of ids) {
    const nom = noms.get(contactId);
    if (!nom) {
      bilan.ecartes.push({ contactId, nom: "Contact introuvable", raison: "hors de votre périmètre ou supprimé", filtre: null });
      continue;
    }
    const resultat = await basculerContactDansListe({ contactId, listeId, present: true, filtres }, contexte, maintenant);
    if (resultat.succes) bilan.ajoutes += 1;
    else if (resultat.code === "DROIT" || resultat.code === "PERIMETRE") return resultat;
    else bilan.ecartes.push({ contactId, nom, raison: resultat.message, filtre: "filtre" in resultat ? (resultat.filtre as MotifComposition["filtre"]) : null });
  }
  return reussite(bilan);
}

/**
 * Les listes où l'on peut AJOUTER : le menu de la barre de sélection. Les
 * mêmes droits que `basculerContactDansListe`, calculés d'un coup ; rien en
 * « voir comme ».
 */
export async function listerListesModifiables(contexte: Contexte): Promise<{ id: string; nom: string }[]> {
  if (contexte.observateur) return [];
  const listes = await db.liste.findMany({ orderBy: { nom: "asc" }, select: { nom: true, ...CHAMPS_DROITS } });
  const modifiables = await fichesModifiables(contexte, "LISTE", listes);
  return listes.filter((liste) => modifiables.has(liste.id)).map(({ id, nom }) => ({ id, nom }));
}

// -----------------------------------------------------------------------------
//  Retirer ou déplacer plusieurs contacts d'une liste (audit, ligne 13)
// -----------------------------------------------------------------------------

export type BilanSortieDeListe = {
  /** Sortis de la liste (retirés, ou déplacés vers l'autre). */
  traites: number;
  /** Chaque contact laissé en place est NOMMÉ, avec la raison. */
  ecartes: { contactId: string; nom: string; raison: string }[];
};

/**
 * RETIRER ou DÉPLACER plusieurs contacts d'une liste d'un geste (audit
 * « moins de clics », ligne 13, décision de Louis du 10/12/2026). Le droit
 * de modifier la liste d'origine — et la liste d'arrivée pour un
 * déplacement — se vérifie d'abord ; rien en « voir comme ». Un contact qui
 * ne peut pas entrer dans la liste d'arrivée (opposé, archivé, réservé par
 * un collègue — la case par défaut : `refusDEntreeDansUneListe`) RESTE où il
 * est et il est nommé — un déplacement ne fait jamais perdre une fiche.
 * Chaque changement se journalise sur le contact (« Listes : A → B »), dans
 * la transaction qui l'écrit. Retirer d'une liste envoyée à Flunter l'en
 * sortira au prochain envoi (comportement de l'envoi, inchangé).
 */
export async function sortirContactsDeListe(
  entree: { depuisListeId: string; versListeId?: string | null; contactIds: readonly string[] },
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<BilanSortieDeListe>> {
  const ids = [...new Set(entree.contactIds.filter((id) => typeof id === "string" && id.length > 0))];
  if (ids.length === 0) return echec("Cochez au moins un contact.");
  if (ids.length > AJOUT_EN_MASSE_MAX) return echec(`${AJOUT_EN_MASSE_MAX} contacts au plus d'un coup : réduisez la sélection.`);
  const versListeId = entree.versListeId || null;
  if (versListeId === entree.depuisListeId) return echec("Choisissez une AUTRE liste d'arrivée.");

  const [depuis, vers] = await Promise.all([
    db.liste.findUnique({ where: { id: entree.depuisListeId }, select: { nom: true, ...CHAMPS_DROITS } }),
    versListeId ? db.liste.findUnique({ where: { id: versListeId }, select: { nom: true, ...CHAMPS_DROITS } }) : null,
  ]);
  if (!depuis || (versListeId && !vers)) return echecIntrouvable("Cette liste n'existe plus.");
  for (const liste of vers ? [depuis, vers] : [depuis]) {
    const refus = await exigerDroitSurFiche(contexte, "modifier", "LISTE", liste);
    if (refus) return refus;
  }

  // Seuls les MEMBRES de la liste d'origine, et visibles : une sélection
  // fabriquée à la main ne touche rien d'autre.
  const membres = await db.contact.findMany({
    where: {
      id: { in: ids },
      listes: { some: { listeId: depuis.id } },
      ...filtreContacts(await perimetreDe(contexte)),
    },
    select: { id: true, prenom: true, nom: true, listes: { select: { liste: { select: { id: true, nom: true } } } } },
  });
  const parId = new Map(membres.map((m) => [m.id, m]));
  const noms = (listes: string[]) => (listes.length > 0 ? [...listes].sort((a, b) => a.localeCompare(b, "fr")).join(", ") : null);

  const bilan: BilanSortieDeListe = { traites: 0, ecartes: [] };
  for (const contactId of ids) {
    const membre = parId.get(contactId);
    if (!membre) {
      bilan.ecartes.push({ contactId, nom: "Contact introuvable", raison: "absent de cette liste ou hors de votre périmètre" });
      continue;
    }
    const nom = `${membre.prenom} ${membre.nom}`.trim();
    const dejaDansVers = vers ? membre.listes.some(({ liste }) => liste.id === versListeId) : false;
    if (vers && !dejaDansVers) {
      const refus = await refusDEntreeDansUneListe(contactId, maintenant, { bmId: bmDe(vers), listeId: vers.id, sortantDe: depuis.id });
      if (refus) {
        bilan.ecartes.push({ contactId, nom, raison: refus.message });
        continue;
      }
    }
    const avant = membre.listes.map(({ liste }) => liste.nom);
    const apres = membre.listes
      .filter(({ liste }) => liste.id !== depuis.id)
      .map(({ liste }) => liste.nom)
      .concat(vers && !dejaDansVers ? [vers.nom] : []);
    await db.$transaction(async (transaction) => {
      await transaction.contactDansListe.deleteMany({ where: { contactId, listeId: depuis.id } });
      if (vers && !dejaDansVers) await transaction.contactDansListe.create({ data: { contactId, listeId: vers.id } });
      await journaliserModification(transaction, "CONTACT", contactId, { listes: noms(avant) }, { listes: noms(apres) }, contexte);
    });
    bilan.traites += 1;
  }
  // Lot « Listes par BM » 2 : ils sortent aussi de la campagne Flunter de la
  // liste quittée (rien interrupteur éteint).
  await retirerDeFlunterApresSortie(ids);
  return reussite(bilan);
}

// -----------------------------------------------------------------------------
//  « Déjà rencontré » : un P+ y range le contact, sans le sortir d'ailleurs
// -----------------------------------------------------------------------------

/**
 * UN RENDEZ-VOUS PRIS RANGE LE CONTACT DANS « DÉJÀ RENCONTRÉ ».
 *
 * Le contact ENTRE dans la liste « Déjà rencontré » de l'AUTEUR du P+, créée à
 * la volée. DEPUIS LE 18/12/2026 (décision de Louis), il NE SORT PLUS de ses
 * autres listes : un contact peut être à la fois dans « Déjà rencontré » et
 * dans la liste envoyée à Flunter. Ne pas rappeler quelqu'un avec qui l'on a
 * un rendez-vous se décide à la composition (case « Exclure ceux qui ont un
 * rendez-vous à venir »), jamais par un retrait automatique.
 *
 * APPELÉE PAR LE SEUL `preparerCreationActivite`, DANS LA TRANSACTION DU P+
 * (règle 9) : mode appel, fiche et confirmation d'un RDV Flunter passent tous
 * par là. Le droit est celui de consigner l'échange (`exigerDroit`, donc rien
 * en « voir comme ») : c'est une conséquence, pas un geste de répartition.
 *
 * CE QUI NE L'EMPÊCHE PAS : la réservation que ce rendez-vous vient de créer,
 * ni un compte client. CE QUI L'EMPÊCHE : l'opposition au démarchage
 * (règle 4) et l'archivage.
 *
 * IDEMPOTENTE : déjà rangé, rien ne s'écrit, rien ne se journalise.
 */
export async function rangerDansDejaRencontre(
  transaction: ClientTransaction,
  contactId: string,
  auteurId: string | null,
  contexte: Contexte,
): Promise<void> {
  const contact = await transaction.contact.findUnique({
    where: { id: contactId },
    select: {
      optOut: true,
      archiveLe: true,
      listes: { select: { liste: { select: { id: true, nom: true, role: true, creeParId: true } } } },
    },
  });
  if (!contact) return;

  const entre = Boolean(auteurId) && !contact.optOut && !contact.archiveLe;
  let cible: { id: string; nom: string } | null = null;
  if (entre && auteurId) {
    // Créée à la volée ; l'index unique partiel garantit qu'il n'y en a
    // qu'une, même si deux P+ arrivent ensemble (`skipDuplicates`).
    await transaction.liste.createMany({
      data: [{ nom: ROLES_LISTE[0].libelle, role: ROLE_DEJA_RENCONTRE, creeParId: auteurId, proprietaireId: auteurId }],
      skipDuplicates: true,
    });
    cible = await transaction.liste.findFirst({
      where: { creeParId: auteurId, role: ROLE_DEJA_RENCONTRE },
      select: { id: true, nom: true },
    });
  }

  const dejaDedans = cible ? contact.listes.some(({ liste }) => liste.id === cible.id) : true;
  if (!cible || dejaDedans) return;
  await transaction.contactDansListe.create({ data: { contactId, listeId: cible.id } });

  // Journalisé comme tout changement de listes : la liste triée, avant / après.
  const noms = (listes: string[]) => (listes.length > 0 ? [...listes].sort((a, b) => a.localeCompare(b, "fr")).join(", ") : null);
  const avant = contact.listes.map(({ liste }) => liste.nom);
  const apres = [...avant, cible.nom];
  await journaliserModification(transaction, "CONTACT", contactId, { listes: noms(avant) }, { listes: noms(apres) }, contexte);
}

/**
 * L'INVERSE DE `rangerDansDejaRencontre`, pour un seul geste : un rendez-vous
 * RECRÉDITÉ à un autre auteur (`reassignerAuteurActivite`, 23/12/2026). Le
 * contact quitte la liste « Déjà rencontré » de l'ANCIEN auteur — SAUF si
 * celui-ci garde un autre rendez-vous avec lui (un P+ actif, annulé compris :
 * un P+ annulé ne remet personne en prospection, règle 79). Ses autres listes
 * ne bougent pas. Journalisé comme tout changement de listes, dans la
 * transaction de l'appelant. Rend VRAI s'il est sorti : l'appelant le retire
 * de Flunter APRÈS le commit (`retirerDeFlunterApresSortie`).
 */
export async function sortirDeDejaRencontre(
  transaction: ClientTransaction,
  contactId: string,
  ancienAuteurId: string,
  activiteRecrediteeId: string,
  contexte: Contexte,
): Promise<boolean> {
  const autreRendezVous = await transaction.activite.count({
    where: {
      contactId,
      auteurId: ancienAuteurId,
      etapeBusiness: "P_PLUS",
      archiveLe: null,
      supprimeLe: null,
      id: { not: activiteRecrediteeId },
    },
  });
  if (autreRendezVous > 0) return false;

  const liste = await transaction.liste.findFirst({
    where: { creeParId: ancienAuteurId, role: ROLE_DEJA_RENCONTRE },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  if (!liste) return false;

  const contact = await transaction.contact.findUnique({
    where: { id: contactId },
    select: { listes: { select: { liste: { select: { id: true, nom: true } } } } },
  });
  if (!contact || !contact.listes.some(({ liste: l }) => l.id === liste.id)) return false;

  await transaction.contactDansListe.deleteMany({ where: { contactId, listeId: liste.id } });
  const noms = (listes: string[]) => (listes.length > 0 ? [...listes].sort((a, b) => a.localeCompare(b, "fr")).join(", ") : null);
  const avant = contact.listes.map(({ liste: l }) => l.nom);
  const apres = contact.listes.filter(({ liste: l }) => l.id !== liste.id).map(({ liste: l }) => l.nom);
  await journaliserModification(transaction, "CONTACT", contactId, { listes: noms(avant) }, { listes: noms(apres) }, contexte);
  return true;
}
