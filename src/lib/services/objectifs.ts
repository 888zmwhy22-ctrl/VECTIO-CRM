/**
 * =============================================================================
 *  Service — Objectifs répartis en cascade (lot 10a, corrigé le 12/11/2026)
 * =============================================================================
 *  Un objectif : une personne, une période, un indicateur, une cible.
 *
 *  RÉPARTITION DE HAUT EN BAS :
 *
 *    · l'objectif d'une personne qui a des n-1 porte sur TOUT SON PÉRIMÈTRE
 *      (elle et ses n-1 en cascade) ; celui d'une personne sans n-1 est
 *      personnel ;
 *    · elle répartit cet objectif entre ses n-1 directs ; SA PART est
 *      « son objectif − la somme attribuée à ses n-1 directs ». Cette part
 *      se CALCULE à la lecture, elle ne se saisit jamais : stockée à côté,
 *      elle finirait par contredire la somme ;
 *    · chaque n-1 répartit à son tour ce qu'il a reçu.
 *
 *  L'ALERTE ne crie que si l'on a attribué PLUS que son objectif — une part
 *  négative. Une part positive est la règle, pas une anomalie.
 *
 *  LE SUIVI compare la production du PÉRIMÈTRE à l'objectif, et la
 *  production PERSONNELLE à la part. Les chiffres viennent des seuls endroits
 *  qui les calculent (règle 21) : `indicateurs.ts` pour l'activité et les
 *  ETP, `lireChiffresFinanciers` pour le CA et la marge.
 *
 *  QUI FIXE QUOI se lit dans l'ORGANIGRAMME, jamais dans le nom d'une
 *  habilitation (règle 15) : on fixe celui de ses n-1 directs, si l'on porte
 *  `FIXER_OBJECTIFS` ; on fixe le sien seulement si l'on n'a PAS de
 *  responsable — le sommet de la pyramide. Un Directeur ne touche ni à
 *  l'objectif d'un autre Directeur, ni à ceux des n-2 qu'il laisse à leurs
 *  responsables : c'est ce qui fait la cascade.
 *
 *  RIEN NE S'EFFACE (règle 8) : retirer un objectif l'archive, le refixer le
 *  restaure. Le journal garde chaque cible, et qui l'a fixée.
 * =============================================================================
 */

import { signalerActivite } from "@/lib/signaux-activite";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { lireCentiemes, lireMontantCentimes } from "@/lib/finance/valeurs";
import {
  bornesPeriode,
  estDebutDePeriode,
  libellePeriode,
  periodePrecedente,
} from "@/lib/periodes";
import {
  indicateurAPeriodicite,
  indicateurAvecProspects,
  INDICATEURS_OBJECTIF,
  libelle,
  PERIODICITES_OBJECTIF,
  uniteObjectif,
  type PeriodiciteObjectif,
} from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { schemaCopieObjectifs, schemaObjectif, schemaPeriodeObjectifs } from "@/lib/validations";
import {
  echec,
  echecDroit,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
} from "@/lib/services/journal";
import {
  lireEtpEnMission,
  lireEvenementsActivite,
  type EtpEnMission,
  type EvenementActivite,
} from "@/lib/services/indicateurs";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireChiffresFinanciers } from "@/lib/services/pilotage";
import type { Objectif } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Qui peut fixer quoi
// -----------------------------------------------------------------------------

/** Ce qu'il faut savoir d'une personne pour décider. */
export type PersonneObjectifs = {
  id: string;
  responsableId: string | null;
  actif: boolean;
};

/**
 * Le refus, en clair, ou `null` si l'on peut fixer l'objectif de cette
 * personne.
 *
 * PURE : elle reçoit le contexte et la personne déjà lue, et se teste sans
 * base. L'écran l'appelle pour griser ce qu'il refuserait ; le service
 * l'appelle pour refuser. C'est le service qui décide.
 */
export function refusFixation(contexte: Contexte, personne: PersonneObjectifs): string | null {
  if (!aLaPermission(contexte, "FIXER_OBJECTIFS")) {
    return "Votre habilitation ne permet pas de fixer des objectifs.";
  }
  if (!personne.actif) return "Cette personne n'est plus active : on ne lui fixe plus d'objectif.";

  const soi = personne.id === contexte.utilisateurId;
  if (soi && personne.responsableId) {
    return "Vous avez un responsable : c'est lui qui vous attribue votre objectif.";
  }
  if (!soi && personne.responsableId !== contexte.utilisateurId) {
    return "On n'attribue d'objectif qu'à ses n-1 directs. Celui-ci relève de son responsable.";
  }
  return null;
}

async function lirePersonne(utilisateurId: string): Promise<PersonneObjectifs | null> {
  return db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { id: true, responsableId: true, actif: true },
  });
}

/**
 * Ce qui dépend de l'indicateur, au-delà de Zod : la période (le CA se lit
 * sur des CRA mensuels, les ETP au dernier jour d'un mois, d'un trimestre ou
 * d'une année) et « prospects seulement », qui n'a de sens que pour P+ et RDV.
 */
function refusForme(donnees: {
  periodicite: PeriodiciteObjectif;
  debutPeriode: string;
  indicateur: string;
  prospectsSeulement: boolean;
}): string | null {
  if (!estDebutDePeriode(donnees.debutPeriode, donnees.periodicite)) {
    return `La date de début ne commence pas ${
      { SEMAINE: "une semaine (un lundi)", MOIS: "un mois", TRIMESTRE: "un trimestre", ANNEE: "une année" }[
        donnees.periodicite
      ]
    }.`;
  }
  if (!indicateurAPeriodicite(donnees.indicateur, donnees.periodicite)) {
    const permises = INDICATEURS_OBJECTIF.find((i) => i.valeur === donnees.indicateur)?.periodicites ?? [];
    return `Un objectif « ${libelle(INDICATEURS_OBJECTIF, donnees.indicateur)} » se fixe par ${permises
      .map((p) => libelle(PERIODICITES_OBJECTIF, p).toLowerCase())
      .join(", ")}.`;
  }
  if (donnees.prospectsSeulement && !indicateurAvecProspects(donnees.indicateur)) {
    return "« Prospects seulement » ne vaut que pour les P+ et les RDV.";
  }
  return null;
}

/** La cible en unité de stockage : un nombre, des centimes ou des centièmes (règle 27). */
function lireCible(indicateur: string, cible: string): number | null {
  switch (uniteObjectif(indicateur)) {
    case "CENTIMES":
      return lireMontantCentimes(cible);
    case "CENTIEMES":
      return lireCentiemes(cible);
    case "NOMBRE": {
      const nettoyee = cible.replace(/\s/g, "");
      return /^\d+$/.test(nettoyee) ? Number(nettoyee) : null;
    }
  }
}

/** La cible telle qu'on l'écrit : euros et ETP repassent par la virgule. */
export function cibleEnSaisie(indicateur: string, cible: number): string {
  return uniteObjectif(indicateur) === "NOMBRE" ? String(cible) : String(cible / 100).replace(".", ",");
}

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

/**
 * Fixe (ou change, ou retire) l'objectif d'une personne.
 *
 * UNE CIBLE VIDE RETIRE l'objectif : il est archivé, jamais supprimé. Une
 * cible donnée sur un objectif archivé le restaure — la contrainte d'unicité
 * l'impose, et c'est ce qu'on veut : un seul fil d'historique par case.
 */
export async function fixerObjectif(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Objectif | null>> {
  const analyse = schemaObjectif.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusPermission = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refusPermission) return refusPermission;

  const { utilisateurId, periodicite, debutPeriode, indicateur, prospectsSeulement } = analyse.data;

  const refus = refusForme(analyse.data);
  if (refus) return echec(refus);

  const personne = await lirePersonne(utilisateurId);
  if (!personne) return echecIntrouvable("Cette personne n'existe plus.");
  const refusPersonne = refusFixation(contexte, personne);
  if (refusPersonne) return echecDroit(refusPersonne);

  let cible: number | null = null;
  if (analyse.data.cible !== null) {
    cible = lireCible(indicateur, analyse.data.cible);
    if (cible === null) {
      return echec(
        {
          CENTIMES: "Montant illisible : écrivez-le en euros, par exemple 80 000.",
          CENTIEMES: "Nombre d'ETP illisible : par exemple 12 ou 12,5.",
          NOMBRE: "La cible est un nombre entier, sans décimale.",
        }[uniteObjectif(indicateur)],
        { cible: ["Valeur illisible."] },
      );
    }
  }

  const cle = { utilisateurId, periodicite, debutPeriode, indicateur };
  const actuel = await db.objectif.findUnique({
    where: { utilisateurId_periodicite_debutPeriode_indicateur: cle },
  });

  // RETIRER : archiver ce qui existe, ne rien faire sinon.
  if (cible === null) {
    if (!actuel || actuel.archiveLe) return reussite(null);
    const retire = await db.$transaction(async (transaction) => {
      const archive = await transaction.objectif.update({
        where: { id: actuel.id },
        data: { archiveLe: new Date(), archiveParId: contexte.utilisateurId },
      });
      await journaliserArchivage(transaction, "OBJECTIF", actuel.id, "ARCHIVAGE", contexte);
      return archive;
    });
    signalerActivite();
    return reussite(retire);
  }

  const objectif = await db.$transaction(async (transaction) => {
    if (!actuel) {
      const cree = await transaction.objectif.create({
        data: { ...cle, prospectsSeulement, cible, fixeParId: contexte.utilisateurId },
      });
      await journaliserCreation(transaction, "OBJECTIF", cree.id, contexte);
      return cree;
    }

    if (actuel.archiveLe) {
      await journaliserArchivage(transaction, "OBJECTIF", actuel.id, "RESTAURATION", contexte);
    }
    const modifie = await transaction.objectif.update({
      where: { id: actuel.id },
      data: { prospectsSeulement, cible, fixeParId: contexte.utilisateurId, archiveLe: null, archiveParId: null },
    });
    await journaliserModification(transaction, "OBJECTIF", actuel.id, actuel, modifie, contexte);
    return modifie;
  });

  signalerActivite();
  return reussite(objectif);
}

/**
 * « Copier la période précédente » en un clic : chaque objectif que l'on
 * PEUT fixer est recopié, sauf là où la nouvelle période en a déjà un — on
 * ne remplace jamais une cible déjà décidée.
 */
export async function copierObjectifsPeriodePrecedente(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ copies: number; dejaFixes: number; depuis: string }>> {
  const analyse = schemaCopieObjectifs.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusPermission = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refusPermission) return refusPermission;

  const { periodicite, debutPeriode } = analyse.data;
  if (!estDebutDePeriode(debutPeriode, periodicite)) {
    return echec("La période demandée ne commence pas au bon jour.");
  }
  const depuis = periodePrecedente(debutPeriode, periodicite);

  const [anciens, existants] = await Promise.all([
    db.objectif.findMany({
      where: { ...ACTIF, periodicite, debutPeriode: depuis },
      include: { utilisateur: { select: { id: true, responsableId: true, actif: true } } },
    }),
    db.objectif.findMany({
      where: { ...ACTIF, periodicite, debutPeriode },
      select: { utilisateurId: true, indicateur: true },
    }),
  ]);

  const dejaLa = new Set(existants.map((objectif) => `${objectif.utilisateurId}|${objectif.indicateur}`));

  let copies = 0;
  let dejaFixes = 0;
  for (const ancien of anciens) {
    if (refusFixation(contexte, ancien.utilisateur)) continue;
    if (dejaLa.has(`${ancien.utilisateurId}|${ancien.indicateur}`)) {
      dejaFixes += 1;
      continue;
    }

    const resultat = await fixerObjectif(
      {
        utilisateurId: ancien.utilisateurId,
        periodicite,
        debutPeriode,
        indicateur: ancien.indicateur,
        prospectsSeulement: ancien.prospectsSeulement,
        cible: cibleEnSaisie(ancien.indicateur, ancien.cible),
      },
      contexte,
    );
    if (resultat.succes) copies += 1;
  }

  return reussite({ copies, dejaFixes, depuis });
}

// -----------------------------------------------------------------------------
//  La répartition, sans base
// -----------------------------------------------------------------------------

export type ObjectifReparti = {
  utilisateurId: string;
  indicateur: string;
  prospectsSeulement: boolean;
  /** L'objectif de son périmètre (ou personnel, sans n-1). */
  cible: number;
  /** La somme attribuée à ses n-1 directs. */
  reparti: number;
  /** Sa part : cible − réparti. Calculée, jamais saisie. */
  part: number;
  /**
   * N-1 directs dont l'objectif ne se compare pas (« prospects seulement »
   * d'un côté, total de l'autre) : non comptés dans le réparti, et annoncés.
   */
  nonComparables: number;
};

/**
 * La part de chacun, PURE : pour chaque objectif, la somme des objectifs de
 * ses n-1 DIRECTS sur le même indicateur. Les n-2 ne comptent pas ici : ce
 * qu'un n-1 répartit à son tour est déjà dans ce qu'il a reçu.
 *
 * On ne somme que ce qui se compare : un objectif « P+ prospects » ne
 * s'additionne pas à un objectif « P+ » tout court.
 */
export function repartirObjectifs(
  objectifs: readonly { utilisateurId: string; indicateur: string; prospectsSeulement: boolean; cible: number }[],
  n1Directs: ReadonlyMap<string, readonly string[]>,
): ObjectifReparti[] {
  return objectifs.map((objectif) => {
    let reparti = 0;
    let nonComparables = 0;
    for (const n1 of n1Directs.get(objectif.utilisateurId) ?? []) {
      const attribue = objectifs.find((o) => o.utilisateurId === n1 && o.indicateur === objectif.indicateur);
      if (!attribue) continue;
      if (attribue.prospectsSeulement === objectif.prospectsSeulement) reparti += attribue.cible;
      else nonComparables += 1;
    }
    return { ...objectif, reparti, part: objectif.cible - reparti, nonComparables };
  });
}

/** L'alerte : on a attribué plus que son objectif. */
export function alertesDeRepartition(reparts: readonly ObjectifReparti[]): ObjectifReparti[] {
  return reparts.filter((objectif) => objectif.part < 0);
}

// -----------------------------------------------------------------------------
//  Le suivi : ce qui a été fait, personnellement et dans le périmètre
// -----------------------------------------------------------------------------

/** Ce qui a été fait, en unité de l'indicateur (comme la cible). */
export type Realise = {
  personnel: number | null;
  perimetre: number | null;
};

/**
 * Ce que ces personnes ont produit sur un indicateur d'activité, tel qu'un
 * OBJECTIF le compte : « prospects seulement » ne retient que les P+ et RDV
 * étiquetés prospect. PURE, et seul endroit qui le sait : l'écran des
 * objectifs, le tableau de bord et « Ma journée » (lot 10b) passent par elle.
 */
export function compterPourObjectif(
  evenements: readonly EvenementActivite[],
  personneIds: readonly string[],
  indicateur: string,
  prospectsSeulement: boolean,
): number {
  return evenements.filter(
    (e) =>
      e.personneId !== null &&
      personneIds.includes(e.personneId) &&
      e.indicateur === indicateur &&
      (!prospectsSeulement || e.nature === "PROSPECT"),
  ).length;
}

/**
 * Ce que chaque personne a produit sur la période, indicateur par
 * indicateur. Le PÉRIMÈTRE d'une personne se compare à son objectif, sa
 * production PERSONNELLE à sa part.
 *
 * Le périmètre lu est celui de qui regarde, sans les accès partagés (règle
 * 32) : on ne compte pas dans les objectifs ce qu'on ne verrait pas dans un
 * tableau de bord.
 */
async function lireRealise(
  contexte: Contexte,
  personnes: readonly string[],
  cascade: (id: string) => string[],
  periodicite: PeriodiciteObjectif,
  debutPeriode: string,
) {
  const { debut, fin } = bornesPeriode(debutPeriode, periodicite);
  const perimetre = await perimetreDe(contexte, { partages: false });

  const [evenements, etp] = await Promise.all([
    periodicite === "SEMAINE" || periodicite === "MOIS"
      ? lireEvenementsActivite(perimetre, { debut, fin })
      : Promise.resolve([]),
    lireEtpEnMission(perimetre, { debut, fin }),
  ]);

  // CA et marge : au mois, par le seul service qui les calcule. Un appel par
  // personne, comme l'explorateur — une agrégation réécrite ici donnerait un
  // autre total que le tableau de bord.
  const finances = new Map<string, { ca: number; marge: number }>();
  if (periodicite === "MOIS") {
    await Promise.all(
      personnes.map(async (id) => {
        const chiffres = await lireChiffresFinanciers(
          { portee: "groupe", proprietaireId: id, du: debut, au: fin },
          contexte,
        );
        finances.set(id, { ca: chiffres.caRealiseCentimes, marge: chiffres.margeTheoriqueCentimes });
      }),
    );
  }

  const personnel = (id: string, indicateur: string, prospectsSeulement: boolean): number | null => {
    switch (indicateur) {
      case "CA":
        return finances.get(id)?.ca ?? null;
      case "MARGE":
        return finances.get(id)?.marge ?? null;
      case "ETP":
        return etp.parPersonne.get(id)?.etpCentiemes ?? 0;
      default:
        if (periodicite !== "SEMAINE" && periodicite !== "MOIS") return null;
        return compterPourObjectif(evenements, [id], indicateur, prospectsSeulement);
    }
  };

  const realise = (id: string, indicateur: string, prospectsSeulement: boolean): Realise => {
    const lui = personnel(id, indicateur, prospectsSeulement);
    if (lui === null) return { personnel: null, perimetre: null };
    const total = cascade(id).reduce((somme, membre) => somme + (personnel(membre, indicateur, prospectsSeulement) ?? 0), 0);
    return { personnel: lui, perimetre: total };
  };

  /** Le détail des ETP : salariés / freelances, croissance nette. */
  const detailEtp = (id: string, toutLePerimetre: boolean): EtpEnMission => {
    const membres = toutLePerimetre ? cascade(id) : [id];
    const cumul: EtpEnMission = {
      etpCentiemes: 0,
      salariesCentiemes: 0,
      freelancesCentiemes: 0,
      nonPrecisesCentiemes: 0,
      demarrages: 0,
      fins: 0,
    };
    for (const membre of membres) {
      const sien = etp.parPersonne.get(membre);
      if (!sien) continue;
      for (const cle of Object.keys(cumul) as (keyof EtpEnMission)[]) cumul[cle] += sien[cle];
    }
    return cumul;
  };

  return { realise, detailEtp };
}

// -----------------------------------------------------------------------------
//  Lecture : l'écran « Fixer les objectifs »
// -----------------------------------------------------------------------------

/**
 * Les objectifs d'une période, pour soi et toute sa descendance : la cible,
 * ce qui a été réparti, la part de chacun, ce qui a été fait, et ce que
 * chacun peut changer.
 *
 * LES PERSONNES NE SONT PAS CLOISONNÉES PAR SOCIÉTÉ (règle 17 : le périmètre
 * cloisonne les affaires, pas les personnes). On voit les objectifs de qui
 * est sous soi dans la pyramide, à toute profondeur — on n'attribue qu'à ses
 * n-1 directs.
 */
export async function lireObjectifs(entree: unknown, contexte: Contexte) {
  const analyse = schemaPeriodeObjectifs.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { periodicite, debutPeriode } = analyse.data;
  if (!estDebutDePeriode(debutPeriode, periodicite)) {
    return echec("La période demandée ne commence pas au bon jour.");
  }
  const indicateurs = INDICATEURS_OBJECTIF.filter((indicateur) =>
    indicateurAPeriodicite(indicateur.valeur, periodicite),
  ).map((indicateur) => indicateur.valeur as string);
  const vide = {
    periodicite,
    debutPeriode,
    libelle: libellePeriode(debutPeriode, periodicite),
    precedente: periodePrecedente(debutPeriode, periodicite),
    indicateurs,
    personnes: [],
    objectifs: [],
    alertes: [],
  };
  if (!contexte.utilisateurId) return reussite(vide);

  // Toute la pyramide en UNE requête, puis la descente en mémoire.
  const tous = await db.utilisateur.findMany({
    where: { anonymiseLe: null },
    select: { id: true, prenom: true, nom: true, responsableId: true, actif: true, intitulePoste: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
  const n1Directs = new Map<string, string[]>();
  for (const personne of tous) {
    if (!personne.responsableId || !personne.actif) continue;
    n1Directs.set(personne.responsableId, [...(n1Directs.get(personne.responsableId) ?? []), personne.id]);
  }

  /** La cascade active d'une personne, elle comprise. */
  const cascade = (id: string): string[] => {
    const vus = new Set<string>([id]);
    const pile = [id];
    while (pile.length > 0) {
      for (const enfant of n1Directs.get(pile.pop() as string) ?? []) {
        if (vus.has(enfant)) continue;
        vus.add(enfant);
        pile.push(enfant);
      }
    }
    return [...vus];
  };

  // Ordre d'affichage : la pyramide en profondeur d'abord, soi en tête.
  const ordre: { id: string; profondeur: number }[] = [];
  const parcourir = (id: string, profondeur: number, vus: Set<string>) => {
    if (vus.has(id)) return;
    vus.add(id);
    ordre.push({ id, profondeur });
    for (const enfant of n1Directs.get(id) ?? []) parcourir(enfant, profondeur + 1, vus);
  };
  parcourir(contexte.utilisateurId, 0, new Set());

  const parId = new Map(tous.map((personne) => [personne.id, personne]));
  const ids = ordre.map((ligne) => ligne.id);

  const [objectifs, suivi] = await Promise.all([
    db.objectif.findMany({
      where: { ...ACTIF, periodicite, debutPeriode, utilisateurId: { in: ids }, indicateur: { in: indicateurs } },
      include: { fixePar: { select: { prenom: true, nom: true } } },
    }),
    lireRealise(contexte, ids, cascade, periodicite, debutPeriode),
  ]);

  const reparts = repartirObjectifs(objectifs, n1Directs);

  const personnes = ordre.map(({ id, profondeur }) => {
    const fiche = parId.get(id)!;
    const aDesN1 = (n1Directs.get(id) ?? []).length > 0;
    return {
      id,
      nom: nomComplet(fiche.prenom, fiche.nom),
      intitulePoste: fiche.intitulePoste,
      profondeur,
      aDesN1,
      tailleEquipe: cascade(id).length,
      peutFixer:
        refusFixation(contexte, { id, responsableId: fiche.responsableId, actif: fiche.actif }) === null,
      // Les ETP se suivent aussi sans objectif : c'est la croissance.
      etp: indicateurs.includes("ETP")
        ? { personnel: suivi.detailEtp(id, false), perimetre: suivi.detailEtp(id, true) }
        : null,
    };
  });

  return reussite({
    ...vide,
    personnes,
    objectifs: reparts.map((objectif) => {
      const fiche = objectifs.find(
        (o) => o.utilisateurId === objectif.utilisateurId && o.indicateur === objectif.indicateur,
      )!;
      return {
        ...objectif,
        id: fiche.id,
        aDesN1: (n1Directs.get(objectif.utilisateurId) ?? []).length > 0,
        fixePar: fiche.fixePar ? nomComplet(fiche.fixePar.prenom, fiche.fixePar.nom) : null,
        realise: suivi.realise(objectif.utilisateurId, objectif.indicateur, objectif.prospectsSeulement),
      };
    }),
    alertes: alertesDeRepartition(reparts),
  });
}

export type ObjectifsDeLaPeriode = Extract<
  Awaited<ReturnType<typeof lireObjectifs>>,
  { succes: true }
>["donnees"];
