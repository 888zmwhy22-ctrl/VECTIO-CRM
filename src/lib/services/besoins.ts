/**
 * =============================================================================
 *  Service — Besoins clients
 * =============================================================================
 *  Un besoin ne se supprime jamais : il s'archive (voir `archivage.ts`). Un
 *  besoin perdu, lui, n'a pas à être archivé : le statut « Perdu » le garde
 *  dans les analyses d'échec, ce qui est précisément son intérêt.
 *
 *  Chaque écriture est consignée au journal des modifications, dans la même
 *  transaction (voir `journal.ts`).
 *
 *  DEPUIS LE LOT 5, LES LECTURES SONT ICI AUSSI (règle 17). Un besoin est un
 *  objet CLOISONNÉ : il n'est visible que dans le périmètre de qui le demande.
 *  Les pages ne lisent donc plus `db.besoin` elles-mêmes — c'est vérifié
 *  mécaniquement par `tests/architecture.test.ts`. La raison est la même que
 *  pour les écritures : au lot 6, l'API et l'assistant IA liront des besoins
 *  sans passer par un écran. Un cloisonnement posé dans une page ne vaudrait
 *  que pour cette page.
 * =============================================================================
 */

import { chiffresDeMissionVisibles } from "@/lib/services/visibilite";
import { signalerActivite } from "@/lib/signaux-activite";
import { preparerOrigineDuBesoin } from "@/lib/services/origines-besoin";
import { db } from "@/lib/db";
import { ACTIF, filtreArchives } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import { filtreBesoins, type Perimetre } from "@/lib/perimetre";
import {
  STATUT_BESOIN_PAR_DEFAUT,
  STATUTS_BESOIN_ACTIFS,
  STATUTS_BESOIN_CLOS,
  type VueArchives,
} from "@/lib/referentiels";
import { statutBesoinCalcule } from "@/lib/business";
import { contientTexte } from "@/lib/utils";
import {
  champsBesoinSurPlace,
  schemaBesoin,
  schemaBesoinACreer,
  schemaChampBesoinSurPlace,
  schemaStatutBesoin,
} from "@/lib/validations";
import {
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  changerArchivage,
  echecFicheArchivee,
  verifierReferencesActives,
} from "@/lib/services/archivage";
import {
  journaliserCreation,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";
import { exigerDroit, exigerLecture } from "@/lib/services/droits";
import { exigerDroitSurFiche, exigerLectureDansPerimetre, perimetreDe } from "@/lib/services/perimetre";
import { choisirSocietePorteuse, exigerAccesAuCompte } from "@/lib/services/societes";
import type { Besoin, Prisma } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Lectures cloisonnées
// -----------------------------------------------------------------------------

/** Filtres de la liste des besoins, tels qu'ils arrivent de l'URL ou de l'API. */
export type FiltresBesoins = {
  portee: Portee;
  vue?: VueArchives;
  recherche?: string | null;
  statut?: string | null;
  priorite?: string | null;
  seniorite?: string | null;
  /** Restreint à un porteur précis, à l'intérieur du périmètre. */
  proprietaireId?: string | null;
};

/**
 * Construit la clause Prisma d'une liste de besoins : archives, portée
 * d'entité, périmètre, puis les filtres de l'écran.
 *
 * Le périmètre et la portée sont DEUX choses différentes, qu'on confond
 * facilement : la portée dit de quelle MARQUE on parle (MISTRAL, CONSULTING ou
 * les deux), le périmètre dit de QUI. Les deux s'appliquent ensemble.
 */
function clauseBesoins(filtres: FiltresBesoins, perimetre: Perimetre): Prisma.BesoinWhereInput {
  const clause: Prisma.BesoinWhereInput = {
    ...filtreArchives(filtres.vue ?? "actifs"),
    ...filtreBesoinsParPortee(filtres.portee),
    ...filtreBesoins(perimetre),
  };

  if (filtres.recherche) {
    clause.OR = [
      { titre: contientTexte(filtres.recherche) },
      { competences: contientTexte(filtres.recherche) },
      { description: contientTexte(filtres.recherche) },
      { compte: { is: { nom: contientTexte(filtres.recherche) } } },
    ];
  }
  if (filtres.statut) clause.statut = filtres.statut;
  if (filtres.priorite) clause.priorite = filtres.priorite;
  if (filtres.seniorite) clause.seniorite = filtres.seniorite;
  // Un filtre « par ingénieur d'affaires » ne doit pas élargir le périmètre :
  // il le restreint. La clause de périmètre posée plus haut reste donc en
  // place, et celle-ci s'y ajoute.
  if (filtres.proprietaireId) clause.proprietaireId = filtres.proprietaireId;

  return clause;
}

/** Le pipeline des besoins, cloisonné par périmètre. */
export async function listerBesoins(filtres: FiltresBesoins, contexte: Contexte) {
  const perimetre = await perimetreDe(contexte);

  return db.besoin.findMany({
    where: clauseBesoins(filtres, perimetre),
    orderBy: [{ priorite: "desc" }, { modifieLe: "desc" }],
    include: {
      compte: { select: { id: true, nom: true } },
      contact: { select: { id: true, prenom: true, nom: true } },
      proprietaire: { select: { id: true, prenom: true, nom: true } },
      _count: { select: { taches: { where: ACTIF }, activites: { where: ACTIF } } },
    },
  });
}

export type BesoinListe = Awaited<ReturnType<typeof listerBesoins>>[number];

/** Combien de besoins actifs dans le périmètre : pour les indicateurs d'accueil. */
export async function compterBesoinsActifs(
  filtres: FiltresBesoins,
  contexte: Contexte,
): Promise<number> {
  const perimetre = await perimetreDe(contexte);

  return db.besoin.count({
    where: {
      ...clauseBesoins({ ...filtres, vue: "actifs" }, perimetre),
      statut: { in: STATUTS_BESOIN_ACTIFS },
    },
  });
}

/** Les besoins actifs les plus urgents du périmètre, pour l'écran d'accueil. */
export async function listerBesoinsPrioritaires(
  filtres: FiltresBesoins,
  contexte: Contexte,
  limite = 5,
) {
  const perimetre = await perimetreDe(contexte);

  return db.besoin.findMany({
    where: {
      ...clauseBesoins({ ...filtres, vue: "actifs" }, perimetre),
      statut: { in: STATUTS_BESOIN_ACTIFS },
    },
    orderBy: [{ priorite: "desc" }, { modifieLe: "desc" }],
    take: limite,
    include: { compte: { select: { id: true, nom: true } } },
  });
}

/**
 * Vérifie qu'un besoin désigné par son identifiant est lisible, et le renvoie
 * sommairement. Sert aux écrans et aux métadonnées de page.
 *
 * Renvoie un échec DISTINCT selon le cas — inexistant ou hors périmètre —
 * parce que les deux n'appellent pas la même réaction. L'appelant, lui, peut
 * afficher « page introuvable » dans les deux cas : l'existence d'un besoin
 * qu'on n'a pas le droit de voir n'est pas une information à donner.
 */
export async function lireBesoin(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; titre: string; archiveLe: Date | null; statut: string }>> {
  const besoin = await db.besoin.findUnique({
    where: { id, supprimeLe: null },
    // La société et le compte : c'est par eux que la règle 32 décide.
    select: { id: true, titre: true, archiveLe: true, statut: true, proprietaireId: true, entite: true, compteId: true },
  });
  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "BESOIN", besoin);
  if (refus) return refus;

  return reussite({ id: besoin.id, titre: besoin.titre, archiveLe: besoin.archiveLe, statut: besoin.statut });
}

/**
 * La fiche complète d'un besoin : conditions, positionnements, échanges,
 * tâches. Une seule requête, parce que tout s'affiche sur le même écran.
 *
 * `archives` montre aussi les échanges et les tâches archivés du besoin, sur
 * demande explicite de l'écran.
 */
export async function lireFicheBesoin(
  id: string,
  { archives = false }: { archives?: boolean },
  contexte: Contexte,
) {
  const historique = filtreArchives(archives ? "tous" : "actifs");
  const ARCHIVES = { archiveLe: { not: null } } as const;

  const besoin = await db.besoin.findUnique({
    where: { id, supprimeLe: null },
    include: {
      archivePar: { select: { prenom: true, nom: true } },
      _count: { select: { activites: { where: ARCHIVES }, taches: { where: ARCHIVES } } },
      compte: { select: { id: true, nom: true, secteur: true, ville: true } },
      contact: { select: { id: true, prenom: true, nom: true, intitulePoste: true } },
      proprietaire: { select: { prenom: true, nom: true } },
      positionnements: {
        where: ACTIF,
        orderBy: { modifieLe: "desc" },
        select: {
          id: true,
          etape: true,
          motifRefus: true,
          commentaireRefus: true,
          refuseLe: true,
          tjmVendu: true,
          demarragePrevuLe: true,
          etapeLe: true,
          creeLe: true,
          etapePar: { select: { prenom: true, nom: true } },
          mission: { select: { id: true, statut: true } },
          candidat: { select: { id: true, prenom: true, nom: true, titre: true } },
        },
      },
      activites: {
        where: historique,
        orderBy: { dateActivite: "desc" },
        include: {
          auteur: { select: { prenom: true, nom: true } },
          contact: { select: { id: true, prenom: true, nom: true } },
          besoin: { select: { id: true, titre: true } },
        },
      },
      taches: {
        where: historique,
        orderBy: [{ statut: "asc" }, { echeanceLe: "asc" }],
        include: {
          contact: { select: { id: true, prenom: true, nom: true } },
          compte: { select: { id: true, nom: true } },
          besoin: { select: { id: true, titre: true } },
          assigneA: { select: { prenom: true, nom: true } },
        },
      },
    },
  });

  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");

  const perimetre = await perimetreDe(contexte);
  const refus = exigerLecture(contexte, "BESOIN", besoin, perimetre);
  if (refus) return refus;

  // Vu par un accès partagé à son compte : le besoin s'ouvre — sa fourchette
  // de TJM aussi, sans quoi on ne saurait pas quel candidat proposer —, mais
  // pas le TJM négocié au R+ de chaque positionnement (règle 32).
  const chiffresMasques = !chiffresDeMissionVisibles(contexte, perimetre, besoin);
  return reussite({
    ...besoin,
    chiffresMasques,
    positionnements: chiffresMasques
      ? besoin.positionnements.map((positionnement) => ({ ...positionnement, tjmVendu: null }))
      : besoin.positionnements,
  });
}

export type FicheBesoin = Extract<
  Awaited<ReturnType<typeof lireFicheBesoin>>,
  { succes: true }
>["donnees"];

/** Le besoin tel que l'écran de modification en a besoin. */
export async function lireBesoinAModifier(id: string, contexte: Contexte) {
  const besoin = await db.besoin.findUnique({
    where: { id, supprimeLe: null },
    include: {
      _count: { select: { activites: { where: ACTIF }, taches: { where: ACTIF } } },
    },
  });
  if (!besoin) return echecIntrouvable("Ce besoin n'existe plus.");

  const refus = await exigerLectureDansPerimetre(contexte, "BESOIN", besoin);
  if (refus) return refus;

  return reussite(besoin);
}

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

/**
 * `origineExigee` : la création À L'ÉCRAN (décision de Louis du 09/12/2026).
 * L'action serveur du formulaire la passe ; l'API, le mode appel et les
 * imports ne la passent pas, et le besoin naît « Non renseigné ».
 */
export type OptionsCreationBesoin = {
  origineExigee?: boolean;
  /**
   * Placement éclair (19/12/2026) : le compte naît dans la MÊME transaction,
   * par `preparerCreationCompte` de qui saisit ; il n'existe pas encore pour
   * la vérification des références. L'écriture reçoit alors son identifiant.
   */
  compteCreeDansLaTransaction?: boolean;
};

/** Ce qu'une écriture préparée reçoit au moment d'écrire (placement éclair). */
export type SurchargeCreationBesoin = { compteId?: string; creeLe?: Date };

export async function creerBesoin(
  entree: unknown,
  contexte: Contexte,
  options: OptionsCreationBesoin = {},
): Promise<ResultatService<Besoin>> {
  const preparation = await preparerCreationBesoin(entree, contexte, options);
  if (!preparation.succes) return preparation;
  const besoin = await db.$transaction(preparation.donnees);
  signalerActivite();
  return reussite(besoin);
}

/**
 * Les vérifications de `creerBesoin`, sans rien écrire : rend l'écriture à
 * lancer dans une transaction. Le mode appel (lot 10c) crée le besoin détecté
 * dans la MÊME transaction que l'appel qui l'a fait naître.
 */
export async function preparerCreationBesoin(
  entree: unknown,
  contexte: Contexte,
  options: OptionsCreationBesoin = {},
): Promise<ResultatService<(transaction: ClientTransaction, surcharge?: SurchargeCreationBesoin) => Promise<Besoin>>> {
  const analyse = schemaBesoinACreer.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { origine: _origine, plateformeCode: _plateforme, appelOffres: _ao, ...champs } = analyse.data;

  const refusDroit = exigerDroit(contexte, "creer", "BESOIN");
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives({
    compteId: options.compteCreeDansLaTransaction ? undefined : analyse.data.compteId,
    contactId: analyse.data.contactId,
  });
  if (refus) return refus;

  // RÈGLE 32 : un besoin naît dans l'une des sociétés de son créateur, sur un
  // compte qu'il peut travailler — le sien, celui de sa société, ou un compte
  // partagé en ÉCRITURE. On y crée alors un besoin de SA société : c'est la
  // vente croisée, et le compte reste à la société qui l'a ouvert.
  const societe = await choisirSocietePorteuse(analyse.data.entite, contexte);
  if (!societe.succes) return societe;
  if (!options.compteCreeDansLaTransaction) {
    const refusCompte = await exigerAccesAuCompte(analyse.data.compteId, contexte, { ecriture: true });
    if (refusCompte) return refusCompte;
  }

  const origine = await preparerOrigineDuBesoin(analyse.data, null, options);
  if (!origine.succes) return origine;

  return reussite(async (transaction: ClientTransaction, surcharge: SurchargeCreationBesoin = {}) => {
    // Toute création a un propriétaire : à défaut de choix explicite, c'est la
    // personne qui saisit. Une fiche orpheline n'apparaît dans aucun portefeuille.
    const cree = await transaction.besoin.create({
      data: {
        ...champs,
        ...origine.donnees,
        // Un besoin NAÎT OUVERT (lot 10a) : son statut se calcule ensuite.
        statut: STATUT_BESOIN_PAR_DEFAUT,
        proprietaireId: analyse.data.proprietaireId ?? contexte.utilisateurId,
        // Un besoin saisi « depuis » VECTIO CONSULTING lui appartient, sauf
        // choix contraire explicite — parmi les sociétés de qui le saisit.
        entite: societe.donnees,
        ...surcharge,
      },
    });
    await journaliserCreation(transaction, "BESOIN", cree.id, contexte);
    return cree;
  });
}

/** Remplace la fiche complète, comme le fait le formulaire de modification. */
export async function modifierBesoin(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.besoin.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce besoin n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce besoin est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", actuel);
  if (refusDroit) return refusDroit;

  const refus = await verifierReferencesActives(
    { compteId: analyse.data.compteId, contactId: analyse.data.contactId },
    { compteId: actuel.compteId, contactId: actuel.contactId },
  );
  if (refus) return refus;

  // Changer de société porteuse : vers l'une des siennes seulement (règle 32).
  // Sans société précisée, le besoin garde la sienne.
  let entite = actuel.entite;
  if (analyse.data.entite && analyse.data.entite !== actuel.entite) {
    const societe = await choisirSocietePorteuse(analyse.data.entite, contexte);
    if (!societe.succes) return societe;
    entite = societe.donnees;
  }
  if (analyse.data.compteId !== actuel.compteId) {
    const refusCompte = await exigerAccesAuCompte(analyse.data.compteId, contexte, { ecriture: true });
    if (refusCompte) return refusCompte;
  }

  const { origine: _origine, plateformeCode: _plateforme, appelOffres: _ao, ...champs } = analyse.data;
  const origine = await preparerOrigineDuBesoin(analyse.data, actuel);
  if (!origine.succes) return origine;

  const besoin = await db.$transaction(async (transaction) => {
    const modifie = await transaction.besoin.update({
      where: { id },
      data: { ...champs, ...origine.donnees, entite },
    });
    await journaliserModification(transaction, "BESOIN", id, actuel, modifie, contexte);
    return modifie;
  });
  signalerActivite();
  return reussite(besoin);
}

/**
 * Les seuls statuts qu'une personne décide (lot 10a) : PERDU ou ABANDONNÉ,
 * avec un motif, possibles à toute étape avant le D+ — et la RÉOUVERTURE d'un
 * besoin clos, qui reprend alors le statut que ses positionnements lui
 * donnent. Tout le reste se calcule (`recalculerStatutBesoin`).
 */
export async function changerStatutBesoin(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaStatutBesoin.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const actuel = await db.besoin.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce besoin n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce besoin est archivé");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", actuel);
  if (refusDroit) return refusDroit;

  const { statut, motifCloture, commentaireCloture } = analyse.data;

  if (statut === "OUVERT") {
    if (!STATUTS_BESOIN_CLOS.includes(actuel.statut)) {
      return echecEtat(
        "Ce besoin n'est ni perdu ni abandonné : il n'y a rien à rouvrir. Son statut suit ses positionnements.",
      );
    }
    const besoin = await db.$transaction(async (transaction) => {
      const rouvert = await transaction.besoin.update({
        where: { id },
        data: { statut: "OUVERT", motifCloture: null, commentaireCloture: null, clotureLe: null },
      });
      await journaliserModification(transaction, "BESOIN", id, actuel, rouvert, contexte);
      // Il reprend sa place exacte dans le pipeline : un besoin rouvert sur
      // lequel un RT est en cours est en RT, pas « ouvert ».
      return (await recalculerStatutBesoin(transaction, id, contexte)) ?? rouvert;
    });
    signalerActivite();
    return reussite(besoin);
  }

  // Après le D+, l'affaire est faite : on termine une mission, on ne perd
  // pas un besoin pourvu.
  if (actuel.statut === "D_PLUS") {
    return echecEtat("Un consultant a démarré sur ce besoin (D+) : il ne peut plus être perdu ni abandonné.");
  }

  const besoin = await db.$transaction(async (transaction) => {
    const modifie = await transaction.besoin.update({
      where: { id },
      data: {
        statut,
        motifCloture,
        commentaireCloture,
        clotureLe: actuel.statut === statut ? actuel.clotureLe : new Date(),
      },
    });
    await journaliserModification(transaction, "BESOIN", id, actuel, modifie, contexte);
    return modifie;
  });
  signalerActivite();
  return reussite(besoin);
}

/**
 * RECALCULE le statut d'un besoin d'après ses positionnements et ses
 * missions, et l'écrit s'il a changé — journalisé, dans la transaction de
 * l'écriture qui l'a provoqué : un CV envoyé, un RT, un R+, un D+, une
 * mission annulée, un positionnement archivé.
 *
 * Ce changement n'a été saisi par personne : il doit d'autant plus figurer au
 * journal, sinon nul ne comprendrait d'où il vient. La règle elle-même vit
 * dans `statutBesoinCalcule` (`src/lib/business.ts`), sans requête.
 *
 * Appelée par les services qui ont DÉJÀ vérifié leur droit : elle n'en
 * vérifie aucun, et n'est pas exposée au catalogue.
 */
export async function recalculerStatutBesoin(
  client: ClientTransaction,
  besoinId: string,
  contexte: Contexte,
): Promise<Besoin | null> {
  const besoin = await client.besoin.findUnique({
    where: { id: besoinId },
    include: {
      positionnements: {
        select: { etape: true, archiveLe: true, mission: { select: { statut: true } } },
      },
      missions: { where: { ...ACTIF, demarrageReelLe: { not: null } }, select: { id: true } },
    },
  });
  if (!besoin) return null;

  const statut = statutBesoinCalcule({
    statut: besoin.statut,
    missionDemarree: besoin.missions.length > 0,
    positionnements: besoin.positionnements.map((positionnement) => ({
      etape: positionnement.etape,
      archiveLe: positionnement.archiveLe,
      missionAnnulee: positionnement.mission?.statut === "ANNULEE_AVANT_DEMARRAGE",
    })),
  });

  const { positionnements: _positionnements, missions: _missions, ...actuel } = besoin;
  if (statut === actuel.statut) return actuel;

  // Un D+ l'emporte sur une clôture : le motif d'un « perdu » ne dirait plus
  // rien d'un besoin pourvu.
  const sortDeCloture = STATUTS_BESOIN_CLOS.includes(actuel.statut);
  const modifie = await client.besoin.update({
    where: { id: besoinId },
    data: {
      statut,
      ...(sortDeCloture ? { motifCloture: null, commentaireCloture: null, clotureLe: null } : {}),
    },
  });
  await journaliserModification(client, "BESOIN", besoinId, actuel, modifie, contexte);
  return modifie;
}

/** Archive un besoin. Ses échanges et ses tâches restent tels quels. */
export async function archiverBesoin(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  return changerArchivage(
    "archiver",
    "BESOIN",
    {
      lire: () => db.besoin.findUnique({ where: { id } }),
      ecrire: (client, data) => client.besoin.update({ where: { id }, data }),
    },
    contexte,
    "Ce besoin n'existe plus.",
  );
}

export async function restaurerBesoin(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  return changerArchivage(
    "restaurer",
    "BESOIN",
    {
      lire: () => db.besoin.findUnique({ where: { id } }),
      ecrire: (client, data) => client.besoin.update({ where: { id }, data }),
    },
    contexte,
    "Ce besoin n'existe plus.",
  );
}

// -----------------------------------------------------------------------------
//  Édition sur place (audit « moins de clics », 10/12/2026)
// -----------------------------------------------------------------------------

/**
 * UN CHAMP À LA FOIS depuis la fiche besoin : TJM, démarrage, durée,
 * compétences. Mêmes refus que `modifierBesoin` — archivé, droit de modifier
 * (donc rien en « voir comme »), fourchette de TJM cohérente — et un besoin
 * CLOS (perdu, abandonné) reste en lecture seule : on le rouvre d'abord. Le
 * statut ne s'écrit jamais ici (il se calcule, règle 33).
 */
export async function modifierChampBesoin(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Besoin>> {
  const analyse = schemaChampBesoinSurPlace.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { champ } = analyse.data;
  const lue = champsBesoinSurPlace[champ].safeParse(analyse.data.valeur);
  if (!lue.success) return echecValidation(lue.error);
  const valeur = (lue.data as string | number | Date | null) ?? null;

  const actuel = await db.besoin.findUnique({ where: { id } });
  if (!actuel || actuel.supprimeLe) return echecIntrouvable("Ce besoin n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Ce besoin est archivé");
  if (STATUTS_BESOIN_CLOS.includes(actuel.statut)) {
    return echecEtat("Ce besoin est clos : rouvrez-le avant de le modifier.");
  }
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "BESOIN", actuel);
  if (refusDroit) return refusDroit;

  const tjmMin = champ === "tjmMin" ? (valeur as number | null) : actuel.tjmMin;
  const tjmMax = champ === "tjmMax" ? (valeur as number | null) : actuel.tjmMax;
  if (tjmMin !== null && tjmMax !== null && tjmMin > tjmMax) {
    return echec("Le TJM minimum dépasse le maximum.", { [champ]: ["Le TJM minimum dépasse le maximum."] });
  }

  const avant = actuel[champ];
  const identiques =
    avant instanceof Date && valeur instanceof Date ? avant.getTime() === valeur.getTime() : avant === valeur;
  if (identiques) return reussite(actuel);

  const besoin = await db.$transaction(async (transaction) => {
    const modifie = await transaction.besoin.update({ where: { id }, data: { [champ]: valeur } });
    await journaliserModification(transaction, "BESOIN", id, actuel, modifie, contexte);
    return modifie;
  });
  signalerActivite();
  return reussite(besoin);
}
