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
 *  `filtrePerimetre`, et ceux qu'on ne montre pas sont ANNONCÉS en nombre.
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
import { filtrePerimetre } from "@/lib/perimetre";
import { comptesFermesAuDemarchage, refusDeProspection } from "@/lib/prospection";
import { contientTexte } from "@/lib/utils";
import { lireTriProspection, STATUTS_CONTACT, type TriProspection } from "@/lib/referentiels";
import { schemaAppartenanceListe, schemaListe } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { bornesPage, liste as pageDeListe } from "@/lib/services/liste";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import type { Liste, Prisma } from "@/generated/prisma/client";

/** Champs nécessaires au contrôle des droits : qui a créé la liste. */
const CHAMPS_DROITS = { id: true, creeParId: true } as const;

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

  if (filtres.recherche) {
    // `contientTexte` porte le `mode: "insensitive"` qu'exige PostgreSQL
    // (règle 2) : chercher « durand » doit retrouver « DURAND ».
    clause.OR = [
      { prenom: contientTexte(filtres.recherche) },
      { nom: contientTexte(filtres.recherche) },
      { email: contientTexte(filtres.recherche) },
      { intitulePoste: contientTexte(filtres.recherche) },
      { localisation: contientTexte(filtres.recherche) },
      { notes: contientTexte(filtres.recherche) },
      { compte: { is: { nom: contientTexte(filtres.recherche) } } },
    ];
  }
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
  const visibles = { ...ACTIF, ...filtrePerimetre(perimetre) };

  const listes = await db.liste.findMany({
    orderBy: { modifieLe: "desc" },
    include: {
      creePar: { select: { prenom: true, nom: true } },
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
  const visibles = { ...ACTIF, ...filtrePerimetre(perimetre) };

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
    data: { ...analyse.data, creeParId: contexte.utilisateurId },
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

  // La table de liaison est en `onDelete: Cascade` : seuls les rattachements
  // disparaissent. Les contacts eux-mêmes ne sont jamais touchés.
  await db.liste.delete({ where: { id } });
  return reussite({ id });
}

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
): Promise<ResultatService<{ contactId: string; listeId: string }>> {
  const analyse = schemaAppartenanceListe.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const { contactId, listeId, present } = analyse.data;

  // La liste est relue dans les deux cas : ajouter comme retirer un contact,
  // c'est modifier la liste, et le droit se vérifie avant d'écrire.
  const listeVisee = await db.liste.findUnique({ where: { id: listeId }, select: CHAMPS_DROITS });
  if (!listeVisee) return echecIntrouvable("Cette liste n'existe plus.");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "LISTE", listeVisee);
  if (refusDroit) return refusDroit;

  if (!present) {
    await db.contactDansListe.deleteMany({ where: { contactId, listeId } });
    return reussite({ contactId, listeId });
  }

  const contact = await db.contact.findUnique({
    where: { id: contactId },
    select: { optOut: true, archiveLe: true, compteId: true },
  });
  if (!contact) return echecIntrouvable("Ce contact n'existe plus.");

  // Garde-fou RGPD : une personne opposée au démarchage ne doit jamais
  // pouvoir atterrir dans une liste de campagne, même manuellement.
  if (contact.optOut) {
    return echec(
      "Ce contact s'est opposé au démarchage : il ne peut pas être ajouté à une liste.",
    );
  }

  // Un contact archivé est hors du démarchage au même titre : on ne prospecte
  // pas une fiche que plus personne ne suit.
  if (contact.archiveLe) {
    return echec("Ce contact est archivé : il ne peut pas être ajouté à une liste.");
  }

  // UN COMPTE OUVERT NE RETOURNE PAS EN PROSPECTION (lot 9b). La règle est
  // écrite dans `src/lib/prospection.ts`, parce que l'import la pose aussi.
  if (contact.compteId) {
    const fermes = await comptesFermesAuDemarchage(db, [contact.compteId]);
    const nom = fermes.get(contact.compteId);
    if (nom) return echec(refusDeProspection(nom));
  }

  await db.contactDansListe.upsert({
    where: { contactId_listeId: { contactId, listeId } },
    create: { contactId, listeId },
    update: {},
  });
  return reussite({ contactId, listeId });
}
