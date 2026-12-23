/**
 * =============================================================================
 *  Service — Objectifs cohérents à toutes les échelles
 *  (lot 10a, refondu au lot « Objectifs : cohérence semaine, mois, année »)
 * =============================================================================
 *  DEPUIS LE LOT 16 (décision de Louis du 07/12/2026), UN OBJECTIF SE FIXE
 *  PAR MOIS, EN NOMBRE ENTIER (`objectifs_mensuels`, une ligne par mois de
 *  l'objectif annuel). Le trimestre et l'année en sont la SOMME ; un stock
 *  (ETP) vaut le niveau de son dernier mois. Une semaine, ou un morceau de
 *  mois, n'a PAS d'objectif : les écrans y montrent le réalisé et « reste à
 *  faire ce mois ». Plus de prorata, plus de semaine ISO.
 *
 *  Un mois sans ligne relit l'ANCIEN RYTHME (`objectifs_rythmes`), arrondi à
 *  l'entier (`src/lib/objectifs-mensuels.ts`). C'est un FILET SILENCIEUX
 *  depuis le 23/12/2026 : l'écran « Objectifs en mois entiers » est retiré,
 *  et personne ne perd un objectif qu'il voyait.
 *
 *  SAISIR, c'est fixer un mois — ou ce mois et les suivants jusqu'en
 *  décembre. Un mois passé ne change plus. Chaque ligne est journalisée.
 *
 *  RÉPARTITION DE HAUT EN BAS (inchangée depuis le 12/11/2026) : l'objectif
 *  de qui a des n-1 porte sur TOUT SON PÉRIMÈTRE ; sa PART = objectif −
 *  somme attribuée à ses n-1 directs, calculée à la lecture, à l'échelle
 *  affichée. L'alerte ne crie que sur une part négative.
 *
 *  LE SUIVI compare la production du PÉRIMÈTRE à l'objectif, et la
 *  production PERSONNELLE à la part. Les chiffres viennent des seuls endroits
 *  qui les calculent (règle 21) : `indicateurs.ts` pour l'activité, les ETP
 *  et la croissance organique, `pilotage.ts` pour le CA et la marge réelle.
 *
 *  QUI FIXE QUOI se lit dans l'ORGANIGRAMME (règle 15) : ses n-1 directs, si
 *  l'on porte `FIXER_OBJECTIFS` ; soi-même seulement au sommet.
 *
 *  RIEN NE S'EFFACE (règle 8) : retirer un objectif garde la ligne du mois,
 *  valeur vide. L'ancienne table `objectifs` (lot 10a) n'est plus lue : sa
 *  conversion, faite une fois, est retirée le 23/12/2026 ; la table reste en
 *  base (`scripts/sql/objectifs-a-convertir.sql` vérifie qu'il n'y reste
 *  rien à convertir).
 * =============================================================================
 */

import { estIndicateurQualite } from "@/lib/referentiels";
import { mesurerQualite, valeurPourObjectif, type MesuresQualite } from "@/lib/services/indicateurs-qualite";
import { signalerActivite } from "@/lib/signaux-activite";
import { db } from "@/lib/db";
import { cleDeLecture, unParRendu } from "@/lib/lecture-par-rendu";
import { n1SansHorsPilotage } from "@/lib/hors-pilotage";
import { lireCentiemes, lireMontantCentimes } from "@/lib/finance/valeurs";
import {
  bornesPeriode,
  cleJour,
  estDebutDePeriode,
  libellePeriode,
  periodePrecedente,
} from "@/lib/periodes";
import { repartirLeReste, type PeriodeObjectif } from "@/lib/periodes-objectifs";
import type { Calendrier } from "@/lib/calendrier";
import {
  enNombre,
  fraction,
  lireDecimal,
  repartirObjectifs,
  versionEnVigueur,
  type Fraction,
  type ObjectifCalcul,
  type VersionRythme,
} from "@/lib/rythmes-objectifs";
import { formaterValeurIndicateur } from "@/lib/rythme";
import {
  bornesDuMois,
  enFraction,
  estEntiere,
  moisDeLAnnee,
  moisDuJour,
  moisEntiersDe,
  rangDuMois,
  valeurArrondieDuMois,
  valeurSurMois,
  type Mois,
} from "@/lib/objectifs-mensuels";
import { estUneSemaine, moisDeLaSemaine, propositionDeLaSemaine, semainesDuMois } from "@/lib/objectifs-hebdo";
import {
  calculerCascadePersonne,
  sommeCascade,
  COLONNES_CASCADE,
  estColonneCascade,
  retenirTaux,
  type CelluleCascade,
  type ColonneCascade,
  type SaisieCascade,
  type TauxSociete,
  type ValeurCascade,
} from "@/lib/objectifs-cascade";
import { lireTauxDesSocietes, societeDesTaux } from "@/lib/services/taux-entonnoir";
import {
  ECHELLES_SAISIE_OBJECTIF,
  indicateurAPeriodicite,
  indicateurAvecProspects,
  INDICATEURS_OBJECTIF,
  libelle,
  natureObjectif,
  PERIODICITES_OBJECTIF,
  uniteObjectif,
  type PeriodiciteObjectif,
} from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import {
  schemaObjectif,
  schemaPartPerso,
  schemaPeriodeObjectifs,
  schemaReconductionMois,
  schemaReconductionObjectifs,
} from "@/lib/validations";
import {
  echec,
  echecEtat,
  echecDroit,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import {
  lireCroissanceOrganique,
  lireEtpEnMission,
  lireEvenementsActivite,
  type EtpEnMission,
  type EvenementActivite,
} from "@/lib/services/indicateurs";
import { lireCalendrier } from "@/lib/services/calendrier";
import { descendanceDe, perimetreDe } from "@/lib/services/perimetre";
import { lireChiffresFinanciers, lireMargeReelle, SANS_ACTIVITE } from "@/lib/services/pilotage";
import type { CoutManquant } from "@/lib/finance";
import { manque, type ManqueAffiche } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";

export { repartirObjectifs, type ObjectifReparti } from "@/lib/rythmes-objectifs";

// -----------------------------------------------------------------------------
//  Qui peut fixer quoi
// -----------------------------------------------------------------------------

/** Ce qu'il faut savoir d'une personne pour décider. */
export type PersonneObjectifs = {
  id: string;
  responsableId: string | null;
  actif: boolean;
  /** 11/12/2026 : un profil non commercial ne reçoit aucun objectif commercial. */
  horsPilotageCommercial?: boolean;
};

/**
 * Le refus, en clair, ou `null` si l'on peut fixer l'objectif de cette
 * personne. PURE : l'écran l'appelle pour griser, le service pour refuser.
 */
export function refusFixation(contexte: Contexte, personne: PersonneObjectifs): string | null {
  if (!aLaPermission(contexte, "FIXER_OBJECTIFS")) {
    return "Votre habilitation ne permet pas de fixer des objectifs.";
  }
  if (!personne.actif) return "Cette personne n'est plus active : on ne lui fixe plus d'objectif.";
  // Un profil NON COMMERCIAL (CFO, CTO…) ne reçoit aucun objectif commercial,
  // pas même d'un Founder (11/12/2026). On le décoche d'abord s'il le faut.
  if (personne.horsPilotageCommercial) {
    return "Cette personne est hors pilotage commercial : elle ne reçoit pas d'objectif commercial.";
  }
  // Les Founders agissent à TOUS les niveaux (décision de Louis du
  // 10/12/2026) : désignés par leur permission, jamais par un nom (règle 15).
  if (fixeATousLesNiveaux(contexte)) return null;

  const soi = personne.id === contexte.utilisateurId;
  if (soi && personne.responsableId) {
    return "Vous avez un responsable : c'est lui qui vous attribue votre objectif.";
  }
  if (!soi && personne.responsableId !== contexte.utilisateurId) {
    return "On n'attribue d'objectif qu'à ses n-1 directs. Celui-ci relève de son responsable.";
  }
  return null;
}

/**
 * Vrai pour qui fixe les objectifs à TOUS les niveaux de la pyramide — la
 * société, le périmètre de n'importe qui, la part perso de n'importe qui :
 * les Founders (`FIXER_OBJECTIFS` et `VOIR_DIRECTION`, la même condition que
 * l'objectif d'une société). Les autres ne répartissent qu'entre leurs N-1.
 */
export function fixeATousLesNiveaux(contexte: Contexte): boolean {
  return aLaPermission(contexte, "FIXER_OBJECTIFS") && aLaPermission(contexte, "VOIR_DIRECTION");
}

async function lirePersonne(utilisateurId: string): Promise<PersonneObjectifs | null> {
  return db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: { id: true, responsableId: true, actif: true, horsPilotageCommercial: true },
  });
}

/** La cible tapée, en fraction EXACTE de l'unité de stockage (règle 27). */
function lireCible(indicateur: string, cible: string): Fraction | null {
  switch (uniteObjectif(indicateur)) {
    case "CENTIMES": {
      const centimes = lireMontantCentimes(cible);
      return centimes === null || centimes < 0 ? null : fraction(centimes);
    }
    case "CENTIEMES": {
      const centiemes = lireCentiemes(cible);
      return centiemes === null || centiemes < 0 ? null : fraction(centiemes);
    }
    case "NOMBRE":
      return lireDecimal(cible);
  }
}

// -----------------------------------------------------------------------------
//  Lecture des versions
// -----------------------------------------------------------------------------

/** Une version telle que stockée, avec ce qu'il faut pour l'afficher. */
export type VersionStockee = VersionRythme & {
  id: string;
  saisie: Fraction | null;
  echelleSaisie: string;
  origine: string;
  fixePar: string | null;
};

const fractionOuNull = (n: bigint | null, d: bigint | null): Fraction | null =>
  n === null || d === null ? null : fraction(n, d);

/**
 * Un objectif annuel chargé : ses versions de rythme (l'ancien modèle, encore
 * lu pour les mois sans ligne) et ses lignes mensuelles (lot 16).
 */
type LigneMensuelle = {
  id: string;
  valeur: bigint | null;
  /** Objectifs en cascade (09/12/2026) : la part perso choisie, vide = proposée. */
  partPerso: bigint | null;
  prospectsSeulement: boolean;
  fixePar: string | null;
  /**
   * 18/12/2026 : « DIVISION » = la part d'un trimestre ou d'une année, qu'une
   * nouvelle saisie de la période remplace ; sinon tapé pour CE mois, que
   * rien ne remplace d'office. Une semaine n'en a pas besoin (« SAISIE »).
   */
  origine: string;
  originePartPerso: string | null;
};
type ObjectifCharge = ObjectifCalcul<VersionStockee> & {
  id: string;
  mensuels: Map<number, LigneMensuelle>;
  /** Lot C : les semaines saisies, par lundi « AAAA-MM-JJ ». */
  hebdomadaires: Map<string, LigneMensuelle>;
};

/**
 * Les objectifs annuels de ces personnes sur ces années, rangés par
 * « personne|indicateur ». Une seule requête, versions et mois compris.
 */
async function chargerObjectifs(
  utilisateurIds: readonly string[],
  annees: readonly number[],
): Promise<Map<string, ObjectifCharge[]>> {
  // Une fois par rendu pour les mêmes personnes et années (11/12/2026).
  const lignes = await unParRendu(cleDeLecture("objectifsAnnuels", [...utilisateurIds], [...annees]), () => lireObjectifsAnnuels(utilisateurIds, annees));
  return rangerObjectifs(lignes);
}

function lireObjectifsAnnuels(utilisateurIds: readonly string[], annees: readonly number[]) {
  return db.objectifAnnuel.findMany({
    where: { utilisateurId: { in: [...utilisateurIds] }, annee: { in: [...annees] } },
    include: {
      rythmes: {
        orderBy: { appliqueDepuis: "asc" },
        include: { fixePar: { select: { prenom: true, nom: true } } },
      },
      mensuels: { include: { fixePar: { select: { prenom: true, nom: true } } } },
      hebdomadaires: { include: { fixePar: { select: { prenom: true, nom: true } } } },
    },
    orderBy: { id: "asc" },
  });
}

function rangerObjectifs(lignes: Awaited<ReturnType<typeof lireObjectifsAnnuels>>): Map<string, ObjectifCharge[]> {
  const parCle = new Map<string, ObjectifCharge[]>();
  for (const ligne of lignes) {
    const cle = `${ligne.utilisateurId}|${ligne.indicateur}`;
    const objectif: ObjectifCharge = {
      id: ligne.id,
      annee: ligne.annee,
      nature: natureObjectif(ligne.indicateur),
      versions: ligne.rythmes.map((rythme) => ({
        id: rythme.id,
        appliqueDepuis: rythme.appliqueDepuis,
        rythme: fractionOuNull(rythme.rythmeNumerateur, rythme.rythmeDenominateur),
        prospectsSeulement: rythme.prospectsSeulement,
        saisie: fractionOuNull(rythme.saisieNumerateur, rythme.saisieDenominateur),
        echelleSaisie: rythme.echelleSaisie,
        origine: rythme.origine,
        fixePar: rythme.fixePar ? nomComplet(rythme.fixePar.prenom, rythme.fixePar.nom) : null,
      })),
      mensuels: new Map(
        ligne.mensuels.map((mensuel) => [
          mensuel.mois,
          {
            id: mensuel.id,
            valeur: mensuel.valeur,
            partPerso: mensuel.partPerso,
            prospectsSeulement: mensuel.prospectsSeulement,
            fixePar: mensuel.fixePar ? nomComplet(mensuel.fixePar.prenom, mensuel.fixePar.nom) : null,
            origine: mensuel.origine,
            originePartPerso: mensuel.originePartPerso,
          },
        ]),
      ),
      hebdomadaires: new Map(
        ligne.hebdomadaires.map((semaine) => [
          semaine.semaine,
          {
            id: semaine.id,
            valeur: semaine.valeur,
            partPerso: semaine.partPerso,
            prospectsSeulement: semaine.prospectsSeulement,
            fixePar: semaine.fixePar ? nomComplet(semaine.fixePar.prenom, semaine.fixePar.nom) : null,
            origine: "SAISIE",
            originePartPerso: null,
          },
        ]),
      ),
    };
    parCle.set(cle, [...(parCle.get(cle) ?? []), objectif].sort((a, b) => a.annee - b.annee));
  }
  return parCle;
}

/**
 * L'OBJECTIF D'UN MOIS (lot 16) : sa ligne mensuelle s'il en a une — vide =
 * retiré —, sinon l'ancien rythme ARRONDI à l'entier, le même calcul que
 * l'aperçu de l'écran « Objectifs en mois entiers ». `null` : aucun objectif.
 */
function objectifDuMois(
  objectif: ObjectifCharge,
  indicateur: string,
  mois: number,
  cal: Calendrier,
): { valeur: bigint; prospectsSeulement: boolean; fixePar: string | null; arrondi: boolean } | null {
  const ligne = objectif.mensuels.get(mois);
  if (ligne) {
    return ligne.valeur === null
      ? null
      : { valeur: ligne.valeur, prospectsSeulement: ligne.prospectsSeulement, fixePar: ligne.fixePar, arrondi: false };
  }
  const valeur = valeurArrondieDuMois(objectif, indicateur, mois, cal);
  if (valeur === null) return null;
  const version = versionEnVigueur(objectif, bornesDuMois({ annee: objectif.annee, mois }).fin);
  return { valeur, prospectsSeulement: version?.prospectsSeulement ?? false, fixePar: version?.fixePar ?? null, arrondi: true };
}

function anneesEntre(debut: string, fin: string): number[] {
  const annees: number[] = [];
  for (let annee = Number(debut.slice(0, 4)); annee <= Number(fin.slice(0, 4)); annee += 1) annees.push(annee);
  return annees;
}

/** Ce qu'un objectif vaut sur une période, et d'où il vient. */
export type ObjectifDePeriode = {
  utilisateurId: string;
  indicateur: string;
  prospectsSeulement: boolean;
  /** Exacte, dans l'unité de stockage : un ENTIER depuis le lot 16. */
  cible: Fraction;
  /** Ce qui a été tapé, à quelle échelle — plus renseigné depuis le lot 16 (les mois sont tapés tels quels). */
  saisie: { valeur: number; echelle: string } | null;
  fixePar: string | null;
  /**
   * Lot C : une semaine sans objectif saisi PROPOSE l'objectif du mois ÷ ses
   * semaines, arrondi au-dessus. Objectifs en cascade : une étape de
   * l'entonnoir déduite du R+ est aussi proposée. Vrai : la cible est une
   * proposition du CRM.
   */
  proposee?: boolean;
  /**
   * OBJECTIFS EN CASCADE (09/12/2026) : la PART PERSO, saisie ou proposée,
   * pour une colonne de l'entonnoir. Absente pour les autres indicateurs
   * (ETP, D+, qualité), dont la part reste « objectif − somme des N-1 ».
   */
  partPerso?: Fraction | null;
  persoProposee?: boolean;
};

/**
 * LA LECTURE DES OBJECTIFS D'UNE OU PLUSIEURS PÉRIODES : le mois d'une jauge,
 * le trimestre du variable, l'année d'une lettre d'objectifs. Tous les
 * écrans passent par elle — c'est ce qui garantit qu'ils disent la même
 * chose. Une seule requête pour toutes les périodes ; le résultat est rangé
 * dans le même ordre qu'elles.
 *
 * LOT 16 : seule une période faite de MOIS ENTIERS a un objectif — la somme
 * de ses mois (le niveau du dernier pour un stock). Une semaine, ou un
 * morceau de mois, n'en a AUCUN : il n'y a plus de prorata. L'écran y montre
 * le réalisé et « reste à faire ce mois ».
 */
export async function lireObjectifsSurPeriodes(p: {
  utilisateurIds: readonly string[];
  periodes: readonly { debut: string; fin: string }[];
  indicateurs?: readonly string[];
  calendrier?: Calendrier;
  /** Pour les taux réels de l'entonnoir (six derniers mois clos). */
  maintenant?: Date;
}): Promise<ObjectifDePeriode[][]> {
  if (p.periodes.length === 0) return [];
  const decoupes = p.periodes.map(({ debut, fin }) => moisEntiersDe(debut, fin));
  // Lot C : une SEMAINE (lundi → dimanche) a de nouveau un objectif.
  const semaines = p.periodes.map(({ debut, fin }) => (estUneSemaine(debut, fin) ? debut : null));
  if (decoupes.every((mois) => mois === null) && semaines.every((lundi) => lundi === null)) return p.periodes.map(() => []);
  const cal = p.calendrier ?? (await lireCalendrier());
  const premier = p.periodes.reduce((min, periode) => (periode.debut < min ? periode.debut : min), p.periodes[0].debut);
  const dernier = p.periodes.reduce((max, periode) => (periode.fin > max ? periode.fin : max), p.periodes[0].fin);

  // OBJECTIFS EN CASCADE : le périmètre d'une personne qui a une équipe est
  // la SOMME de sa part perso et des périmètres de ses N-1, eux-mêmes des
  // sommes (23/12/2026) — on lit donc TOUTE sa descendance commerciale.
  const veutCascade = !p.indicateurs || p.indicateurs.some(estColonneCascade);
  const arbre = veutCascade ? await chargerArbreCascade() : null;
  const demandes = new Set(p.utilisateurIds);
  const lus = arbre ? descendanceCommerciale(arbre, p.utilisateurIds) : [...p.utilisateurIds];
  const parCle = await chargerObjectifs(lus, anneesEntre(premier, dernier));
  const cascade = arbre
    ? await preparerCascade({
        parCle,
        arbre,
        demandes: p.utilisateurIds,
        cal,
        maintenant: p.maintenant,
      })
    : null;
  const veutColonne = (indicateur: ColonneCascade) => !p.indicateurs || p.indicateurs.includes(indicateur);

  return decoupes.map((mois, rang) => {
    const resultat: ObjectifDePeriode[] = [];
    const lundi = semaines[rang];
    if (mois === null && lundi !== null) {
      const autres = objectifsDeLaSemaine(parCle, lundi, p.indicateurs, cal).filter(
        (objectif) => demandes.has(objectif.utilisateurId) && !estColonneCascade(objectif.indicateur),
      );
      return [...autres, ...(cascade ? cascade.semaine(lundi).filter((o) => veutColonne(o.indicateur as ColonneCascade)) : [])];
    }
    if (mois === null) return resultat;
    for (const [cle, objectifs] of parCle) {
      const [utilisateurId, indicateur] = cle.split("|");
      if (!demandes.has(utilisateurId)) continue;
      if (cascade && estColonneCascade(indicateur)) continue;
      if (p.indicateurs && !p.indicateurs.includes(indicateur)) continue;
      const lus = new Map<number, ReturnType<typeof objectifDuMois>>();
      const lire = (m: Mois) => {
        const rang = rangDuMois(m);
        if (!lus.has(rang)) {
          const objectif = objectifs.find((o) => o.annee === m.annee);
          lus.set(rang, objectif ? objectifDuMois(objectif, indicateur, m.mois, cal) : null);
        }
        return lus.get(rang) ?? null;
      };
      const cible = valeurSurMois(natureObjectif(indicateur), mois, (m) => lire(m)?.valeur ?? null);
      if (cible === null) continue;
      // Ce qui s'affiche avec la cible (prospects, qui l'a fixée) : le
      // dernier mois de la période qui a un objectif.
      const retenu = [...mois].reverse().map(lire).find((lu) => lu !== null) ?? null;
      resultat.push({
        utilisateurId,
        indicateur,
        prospectsSeulement: retenu?.prospectsSeulement ?? false,
        cible: enFraction(cible),
        saisie: null,
        fixePar: retenu?.fixePar ?? null,
      });
    }
    if (cascade) resultat.push(...cascade.surMois(mois).filter((o) => veutColonne(o.indicateur as ColonneCascade)));
    return resultat;
  });
}

// -----------------------------------------------------------------------------
//  La cascade de l'entonnoir (objectifs en cascade, 09/12/2026)
// -----------------------------------------------------------------------------

/** La somme de plusieurs mois ; proposée dès qu'un mois l'est. `null` si aucun. */
function cumulerCascade(valeurs: readonly (ValeurCascade | null)[]): ValeurCascade | null {
  const presentes = valeurs.filter((v): v is ValeurCascade => v !== null);
  if (presentes.length === 0) return null;
  return {
    valeur: presentes.reduce((somme, v) => somme + v.valeur, BigInt(0)),
    proposee: presentes.some((v) => v.proposee),
  };
}

/** L'organigramme actif : N-1 directs et sociétés de chacun. */
type ArbreCascade = {
  n1: Map<string, string[]>;
  societes: Map<string, string[]>;
};

/**
 * L'organigramme COMMERCIAL : un profil hors pilotage est transparent, ses
 * rattachés comptent comme les N-1 de son responsable (`n1SansHorsPilotage`)
 * — exactement les lignes de « Mon périmètre » et de « Mon équipe », sans
 * quoi la somme d'un périmètre ne retomberait pas sur les lignes affichées.
 */
export async function chargerArbreCascade(): Promise<ArbreCascade> {
  const personnes = await unParRendu(cleDeLecture("arbreCascade"), () =>
    db.utilisateur.findMany({
      where: { actif: true, anonymiseLe: null },
      orderBy: { id: "asc" },
      select: { id: true, responsableId: true, horsPilotageCommercial: true, societes: { select: { societeCode: true } } },
    }),
  );
  const reels = new Map<string, string[]>();
  for (const personne of personnes) {
    if (!personne.responsableId) continue;
    reels.set(personne.responsableId, [...(reels.get(personne.responsableId) ?? []), personne.id]);
  }
  const horsPilotage = new Set(personnes.filter((personne) => personne.horsPilotageCommercial).map((personne) => personne.id));
  return {
    n1: n1SansHorsPilotage(reels, horsPilotage),
    societes: new Map(personnes.map((personne) => [personne.id, personne.societes.map((s) => s.societeCode)])),
  };
}

/** Les personnes demandées et toute leur descendance commerciale. */
function descendanceCommerciale(arbre: ArbreCascade, ids: readonly string[]): string[] {
  const vus = new Set<string>();
  const pile = [...ids];
  while (pile.length > 0) {
    const id = pile.pop()!;
    if (vus.has(id)) continue;
    vus.add(id);
    pile.push(...(arbre.n1.get(id) ?? []));
  }
  return [...vus];
}

/** Une personne a-t-elle une équipe commerciale ? Son périmètre est alors une somme. */
export async function aUneEquipeCommerciale(utilisateurId: string): Promise<boolean> {
  return ((await chargerArbreCascade()).n1.get(utilisateurId) ?? []).length > 0;
}

/**
 * Prépare la cascade des personnes DEMANDÉES : par mois (somme des mois pour
 * un trimestre ou une année) et par semaine. Le PÉRIMÈTRE de qui a une équipe
 * est une SOMME (23/12/2026) : sa part perso plus le périmètre de chaque N-1,
 * calculé de la même façon, récursivement — au mois comme à la semaine. Les
 * taux ne se lisent que s'il y a au moins un objectif de l'entonnoir.
 */
async function preparerCascade(p: {
  parCle: Map<string, ObjectifCharge[]>;
  arbre: ArbreCascade;
  demandes: readonly string[];
  cal: Calendrier;
  maintenant?: Date;
}) {
  const aDesObjectifs = [...p.parCle.keys()].some((cle) => estColonneCascade(cle.split("|")[1]));
  const societeDe = (id: string) => societeDesTaux(p.arbre.societes.get(id) ?? []);
  const taux = aDesObjectifs
    ? await lireTauxDesSocietes(
        [...new Set([...p.parCle.keys()].map((cle) => societeDe(cle.split("|")[0])))],
        { maintenant: p.maintenant },
      )
    : new Map<string, TauxSociete>();
  const tauxDe = (id: string): TauxSociete => taux.get(societeDe(id)) ?? retenirTaux({}, null);
  const n1De = (id: string) => p.arbre.n1.get(id) ?? [];

  const ligne = (id: string, colonne: string, m: Mois) =>
    p.parCle.get(`${id}|${colonne}`)?.find((o) => o.annee === m.annee) ?? null;

  /** Ce qui est saisi pour une personne, un mois : périmètre et part perso. */
  const saisiesDuMois = (id: string, m: Mois) =>
    Object.fromEntries(
      COLONNES_CASCADE.map((colonne) => {
        const objectif = ligne(id, colonne, m);
        if (!objectif) return [colonne, { perimetre: null, perso: null }];
        return [
          colonne,
          {
            perimetre: objectifDuMois(objectif, colonne, m.mois, p.cal)?.valeur ?? null,
            perso: objectif.mensuels.get(m.mois)?.partPerso ?? null,
          },
        ];
      }),
    ) as Record<ColonneCascade, SaisieCascade>;

  const fixeParDuMois = (id: string, colonne: ColonneCascade, m: Mois) => {
    const objectif = ligne(id, colonne, m) ?? ligne(id, "R_PLUS", m);
    return objectif?.mensuels.get(m.mois)?.fixePar ?? null;
  };

  // Un garde contre une boucle de l'organigramme (refusée à l'écriture par
  // `verifierResponsable`) : une personne déjà en cours de calcul compte zéro.
  const enCours = new Set<string>();
  const memo = new Map<string, Record<ColonneCascade, CelluleCascade>>();
  const cascadeDuMois = (id: string, m: Mois): Record<ColonneCascade, CelluleCascade> => {
    const cle = `${id}|${rangDuMois(m)}`;
    const deja = memo.get(cle);
    if (deja) return deja;
    enCours.add(cle);
    const n1 = n1De(id)
      .filter((enfant) => !enCours.has(`${enfant}|${rangDuMois(m)}`))
      .map((enfant) => {
        const cellules = cascadeDuMois(enfant, m);
        return Object.fromEntries(COLONNES_CASCADE.map((c) => [c, cellules[c].perimetre]));
      });
    const calcul = calculerCascadePersonne({ saisies: saisiesDuMois(id, m), n1, taux: tauxDe(id) });
    enCours.delete(cle);
    memo.set(cle, calcul);
    return calcul;
  };

  /**
   * LA SEMAINE : sans équipe, la saisie de la semaine, sinon le mois ÷ ses
   * semaines (arrondi au-dessus) ; avec une équipe, la part perso de la
   * semaine (saisie, sinon proposée de même) plus le périmètre de la semaine
   * de chaque N-1. Un périmètre de semaine tapé pour qui a une équipe ne se lit
   * plus, comme celui du mois.
   */
  const memoSemaine = new Map<string, Record<ColonneCascade, CelluleCascade & { saisie: boolean }>>();
  const cascadeDeLaSemaine = (id: string, lundi: string): Record<ColonneCascade, CelluleCascade & { saisie: boolean }> => {
    const cle = `${id}|${lundi}`;
    const deja = memoSemaine.get(cle);
    if (deja) return deja;
    enCours.add(cle);
    const m = moisDeLaSemaine(lundi);
    const nombre = semainesDuMois(m).length;
    const duMois = cascadeDuMois(id, m);
    const enfants = n1De(id)
      .filter((enfant) => !enCours.has(`${enfant}|${lundi}`))
      .map((enfant) => cascadeDeLaSemaine(enfant, lundi));
    const resultat = {} as Record<ColonneCascade, CelluleCascade & { saisie: boolean }>;
    for (const colonne of COLONNES_CASCADE) {
      const saisie = ligne(id, colonne, m)?.hebdomadaires.get(lundi) ?? null;
      const tape = (valeur: bigint | null | undefined): ValeurCascade | null =>
        valeur !== null && valeur !== undefined ? { valeur, proposee: false } : null;
      const propose = (duMoisValeur: ValeurCascade | null): ValeurCascade | null =>
        duMoisValeur ? { valeur: propositionDeLaSemaine(duMoisValeur.valeur, nombre), proposee: true } : null;
      if (n1De(id).length === 0) {
        const perimetre = tape(saisie?.valeur) ?? propose(duMois[colonne].perimetre);
        resultat[colonne] = { perimetre, perso: perimetre, saisie: tape(saisie?.valeur) !== null };
        continue;
      }
      const perso = tape(saisie?.partPerso) ?? propose(duMois[colonne].perso);
      resultat[colonne] = {
        perimetre: sommeCascade([perso, ...enfants.map((enfant) => enfant[colonne].perimetre)]),
        perso,
        saisie: false,
      };
    }
    enCours.delete(cle);
    memoSemaine.set(cle, resultat);
    return resultat;
  };

  const versObjectif = (
    id: string,
    colonne: ColonneCascade,
    perimetre: ValeurCascade,
    perso: ValeurCascade | null,
    fixePar: string | null,
    saisie: { valeur: number; echelle: string } | null,
  ): ObjectifDePeriode => ({
    utilisateurId: id,
    indicateur: colonne,
    // Les anciennes cibles « prospects seulement » sont reprises comme
    // cibles TOTALES (décision du 09/12/2026) : l'entonnoir compte tout.
    prospectsSeulement: false,
    cible: enFraction(perimetre.valeur),
    saisie,
    fixePar,
    proposee: perimetre.proposee,
    partPerso: perso ? enFraction(perso.valeur) : null,
    persoProposee: perso?.proposee ?? false,
  });

  return {
    surMois(mois: readonly Mois[]): ObjectifDePeriode[] {
      const resultat: ObjectifDePeriode[] = [];
      for (const id of p.demandes) {
        for (const colonne of COLONNES_CASCADE) {
          const cellules = mois.map((m) => cascadeDuMois(id, m)[colonne]);
          const perimetre = cumulerCascade(cellules.map((c) => c.perimetre));
          if (!perimetre) continue;
          const perso = cumulerCascade(cellules.map((c) => c.perso));
          resultat.push(versObjectif(id, colonne, perimetre, perso, fixeParDuMois(id, colonne, mois[mois.length - 1]), null));
        }
      }
      return resultat;
    },
    semaine(lundi: string): ObjectifDePeriode[] {
      const m = moisDeLaSemaine(lundi);
      const resultat: ObjectifDePeriode[] = [];
      for (const id of p.demandes) {
        const semaine = cascadeDeLaSemaine(id, lundi);
        for (const colonne of COLONNES_CASCADE) {
          const { perimetre, perso, saisie } = semaine[colonne];
          if (!perimetre) continue;
          const tapee = ligne(id, colonne, m)?.hebdomadaires.get(lundi) ?? null;
          resultat.push(
            versObjectif(
              id,
              colonne,
              perimetre,
              perso,
              tapee?.fixePar ?? fixeParDuMois(id, colonne, m),
              saisie ? { valeur: Number(perimetre.valeur), echelle: "SEMAINE" } : null,
            ),
          );
        }
      }
      return resultat;
    },
  };
}

/**
 * LES OBJECTIFS D'UNE SEMAINE (lot C) : la valeur saisie pour cette semaine
 * — vide = retirée —, sinon la PROPOSITION tirée du mois (`proposee`). Un
 * flux seulement : un niveau (ETP, qualité) n'a pas d'objectif de semaine.
 */
function objectifsDeLaSemaine(
  parCle: Map<string, ObjectifCharge[]>,
  lundi: string,
  indicateurs: readonly string[] | undefined,
  cal: Calendrier,
): ObjectifDePeriode[] {
  const mois = moisDeLaSemaine(lundi);
  const nombreDeSemaines = semainesDuMois(mois).length;
  const resultat: ObjectifDePeriode[] = [];
  for (const [cle, objectifs] of parCle) {
    const [utilisateurId, indicateur] = cle.split("|");
    if (indicateurs && !indicateurs.includes(indicateur)) continue;
    if (!indicateurAPeriodicite(indicateur, "SEMAINE") || natureObjectif(indicateur) === "STOCK") continue;
    const objectif = objectifs.find((o) => o.annee === mois.annee);
    if (!objectif) continue;
    const saisie = objectif.hebdomadaires.get(lundi);
    if (saisie) {
      if (saisie.valeur === null) continue;
      resultat.push({
        utilisateurId,
        indicateur,
        prospectsSeulement: saisie.prospectsSeulement,
        cible: enFraction(saisie.valeur),
        saisie: { valeur: Number(saisie.valeur), echelle: "SEMAINE" },
        fixePar: saisie.fixePar,
      });
      continue;
    }
    const duMois = objectifDuMois(objectif, indicateur, mois.mois, cal);
    if (!duMois) continue;
    resultat.push({
      utilisateurId,
      indicateur,
      prospectsSeulement: duMois.prospectsSeulement,
      cible: enFraction(propositionDeLaSemaine(duMois.valeur, nombreDeSemaines)),
      saisie: null,
      fixePar: duMois.fixePar,
      proposee: true,
    });
  }
  return resultat;
}

/** La même lecture, pour une seule période. */
export async function lireObjectifsSurPeriode(p: {
  utilisateurIds: readonly string[];
  debut: string;
  fin: string;
  indicateurs?: readonly string[];
  calendrier?: Calendrier;
  maintenant?: Date;
}): Promise<ObjectifDePeriode[]> {
  const [resultat] = await lireObjectifsSurPeriodes({ ...p, periodes: [{ debut: p.debut, fin: p.fin }] });
  return resultat ?? [];
}

/**
 * « saisi : 8 / mois · 6,5 en mai (17 jours ouvrés) » — dit partout où une
 * valeur DÉRIVÉE apparaît (décision A du 16/11/2026). `null` quand la valeur
 * affichée est exactement celle qui a été tapée, à la même échelle.
 */
export function explicationObjectif(p: {
  indicateur: string;
  cible: number;
  saisie: { valeur: number; echelle: string } | null;
  periodicite: PeriodiciteObjectif;
  debutPeriode: string;
  joursOuvres: number;
}): string | null {
  if (!p.saisie) return null;
  const unite = uniteObjectif(p.indicateur);
  const saisi = formaterValeurIndicateur(unite, p.saisie.valeur);
  if (natureObjectif(p.indicateur) === "STOCK") {
    return p.saisie.echelle === p.periodicite ? null : `niveau visé, le même à toutes les échelles`;
  }
  const memeValeur = Math.abs(p.saisie.valeur - p.cible) < 1e-9;
  // Une cible reprise du lot 10a vaut pour SA période : affichée sur elle,
  // elle n'est pas dérivée.
  if (memeValeur && (p.saisie.echelle === p.periodicite || p.saisie.echelle === "PERIODE")) return null;
  const echelle =
    p.saisie.echelle === "PERIODE" ? "sa période (repris du lot 10a)" : libelle(ECHELLES_SAISIE_OBJECTIF, p.saisie.echelle);
  const quand = {
    SEMAINE: "cette semaine-là",
    MOIS: `en ${libellePeriode(p.debutPeriode, "MOIS").split(" ")[0].toLowerCase()}`,
    TRIMESTRE: "sur le trimestre",
    ANNEE: `en ${p.debutPeriode.slice(0, 4)}`,
  }[p.periodicite];
  return `saisi : ${saisi} / ${echelle} · ${formaterValeurIndicateur(unite, p.cible)} ${quand} (${p.joursOuvres} jours ouvrés)`;
}

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

/**
 * Fixe (ou change, ou retire) l'objectif d'une personne, à l'échelle de la
 * période affichée, à partir du lundi de la semaine en cours.
 *
 * `periodicite` + `debutPeriode` : la période que l'on regarde. Son échelle
 * est celle de la saisie (« 8 » sur un mois = « 8 / mois ») ; son année est
 * celle de l'objectif. Une période entièrement passée ne se modifie plus.
 *
 * UNE CIBLE VIDE RETIRE l'objectif : une version sans rythme, jamais une
 * suppression.
 */
export async function fixerObjectif(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string; avertissement?: string | null } | null>> {
  const analyse = schemaObjectif.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusPermission = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refusPermission) return refusPermission;

  const { utilisateurId, periodicite, debutPeriode, indicateur, prospectsSeulement } = analyse.data;

  if (!estDebutDePeriode(debutPeriode, periodicite)) {
    return echec("La date de début ne commence pas la période demandée.");
  }
  if (!indicateurAPeriodicite(indicateur, periodicite)) {
    const permises = INDICATEURS_OBJECTIF.find((i) => i.valeur === indicateur)?.periodicites ?? [];
    return echec(
      `Un objectif « ${libelle(INDICATEURS_OBJECTIF, indicateur)} » se lit et se fixe par ${permises
        .map((p) => libelle(PERIODICITES_OBJECTIF, p).toLowerCase())
        .join(", ")}.`,
    );
  }
  if (prospectsSeulement && !indicateurAvecProspects(indicateur)) {
    return echec("« Prospects seulement » ne vaut que pour les P+ et les RDV.");
  }

  const personne = await lirePersonne(utilisateurId);
  if (!personne) return echecIntrouvable("Cette personne n'existe plus.");
  const refusPersonne = refusFixation(contexte, personne);
  if (refusPersonne) return echecDroit(refusPersonne);
  // LE PÉRIMÈTRE D'UNE ÉQUIPE EST UNE SOMME (décision de Louis du 23/12/2026) :
  // part perso + périmètre de chaque N-1. Il ne se tape plus — une cible venue
  // d'en haut se pose sur l'objectif de la société.
  if (estColonneCascade(indicateur) && (await aUneEquipeCommerciale(utilisateurId))) {
    return echecEtat(
      "Ce périmètre est la somme de la part perso et des objectifs de l'équipe : il ne se tape plus. Changez la part perso ou les objectifs de l'équipe, ou posez une cible sur la société.",
    );
  }

  let valeur: Fraction | null = null;
  if (analyse.data.cible !== null) {
    valeur = lireCible(indicateur, analyse.data.cible);
    if (valeur === null) {
      return echec(
        {
          CENTIMES: "Montant illisible : écrivez-le en euros, par exemple 80 000.",
          CENTIEMES: "Nombre d'ETP illisible : par exemple 12 ou 12,5.",
          NOMBRE: "Nombre illisible : par exemple 8, ou 0,2.",
        }[uniteObjectif(indicateur)],
        { cible: ["Valeur illisible."] },
      );
    }
  }

  if (valeur !== null && (valeur.d !== BigInt(1) || !estEntiere(indicateur, valeur.n))) {
    return echec(
      {
        CENTIMES: "Un objectif se fixe en euros entiers : par exemple 80 000.",
        CENTIEMES: estIndicateurQualite(indicateur)
          ? "Valeur illisible."
          : "Un objectif se fixe en personnes entières : par exemple 12.",
        NOMBRE: "Un objectif est un nombre entier : par exemple 8.",
      }[uniteObjectif(indicateur)],
      { cible: ["Nombre entier attendu."] },
    );
  }

  // LES MOIS VISÉS (lot 16). Un flux se fixe au MOIS — ce mois, ou ce mois
  // et les suivants jusqu'en décembre ; le trimestre et l'année en sont la
  // somme, ils ne se saisissent pas. Un stock (ETP, niveau qualité) se fixe
  // aussi sur un trimestre ou une année : le même niveau pour chacun de ses
  // mois. Une semaine n'a pas d'objectif.
  const nature = natureObjectif(indicateur);

  // LOT C : UNE SEMAINE SE FIXE À PART, en nombre entier, sans toucher au
  // mois — le mois ne se recalcule jamais à partir de ses semaines.
  if (periodicite === "SEMAINE") {
    if (nature === "STOCK") return echec("Un niveau (ETP, qualité) ne se fixe pas à la semaine.");
    const dimanche = cleJour(bornesPeriode(debutPeriode, "SEMAINE").fin);
    if (dimanche < cleJour(maintenant)) return echec("Cette semaine est passée : son objectif ne change plus.");
    const id = await ecrireSemaine(
      { utilisateurId, lundi: debutPeriode, indicateur, valeur: valeur?.n ?? null, prospectsSeulement },
      contexte,
    );
    if (id === null) return reussite(null);
    signalerActivite();
    return reussite({ id });
  }

  const premierMois = moisDuJour(debutPeriode);
  let vises: Mois[];
  if (periodicite === "MOIS") {
    vises = analyse.data.jusquALaFinDeLAnnee
      ? moisDeLAnnee(premierMois.annee).filter((m) => m.mois >= premierMois.mois)
      : [premierMois];
  } else if (nature === "STOCK" && (periodicite === "TRIMESTRE" || periodicite === "ANNEE")) {
    vises = moisEntiersDe(debutPeriode, cleJour(bornesPeriode(debutPeriode, periodicite).fin)) ?? [];
  } else if (periodicite === "TRIMESTRE" || periodicite === "ANNEE") {
    // 18/12/2026 (décision de Louis) : un flux se tape aussi au trimestre ou à
    // l'année, et s'écrit dans ses mois : le RESTE, une fois retiré ce que
    // comptent les mois figés, va aux mois libres (`moisADiviser`, 23/12/2026).
    const id = await diviserDansLesMois(
      { utilisateurId, indicateur, periode: { periodicite, debut: debutPeriode }, valeur: valeur?.n ?? null, prospectsSeulement },
      contexte,
      maintenant,
    );
    if (typeof id !== "string" && id !== null) return id;
    if (id === null) return reussite(null);
    signalerActivite();
    return reussite({ id });
  } else {
    return echec("Cette période ne se fixe pas.");
  }
  // UN MOIS PASSÉ NE CHANGE PLUS : il garde l'objectif sur lequel on l'a jugé.
  const moisCourant = moisDuJour(cleJour(maintenant));
  const ouverts = vises.filter((m) => rangDuMois(m) >= rangDuMois(moisCourant));
  if (ouverts.length === 0) {
    return echec("Cette période est passée : son objectif ne change plus.");
  }

  const objectifId = await ecrireMois(
    {
      utilisateurId,
      annee: premierMois.annee,
      indicateur,
      mois: ouverts.map((m) => ({ mois: m.mois, valeur: valeur?.n ?? null })),
      prospectsSeulement,
      origine: "SAISIE",
    },
    contexte,
  );
  if (objectifId === null) return reussite(null);

  signalerActivite();
  return reussite({
    id: objectifId,
    avertissement: indicateur === "ETP" && valeur !== null ? await avertissementEtp(utilisateurId, enNombre(valeur), maintenant) : null,
  });
}

/** Un mois dont la valeur a été tapée POUR LUI : une division ne le touche pas. */
const tapePourLuiMeme = (ligne: LigneMensuelle | undefined) =>
  ligne !== undefined && ligne.valeur !== null && ligne.origine !== "DIVISION";
const partTapeePourLuiMeme = (ligne: LigneMensuelle | undefined) =>
  ligne !== undefined && ligne.partPerso !== null && ligne.originePartPerso !== "DIVISION";

/**
 * CE QUE CHAQUE MOIS D'UNE PÉRIODE VAUT À L'ÉCRAN, pour une personne et un
 * indicateur : le périmètre, ou la part perso — saisi ou proposé, tel que
 * `lireObjectifsSurPeriodes` le rend (la même lecture que l'écran, règle 21).
 * Un mois sans objectif vaut zéro.
 */
async function valeursDesMois(
  utilisateurId: string,
  indicateur: string,
  periode: PeriodeObjectif,
  quoi: "PERIMETRE" | "PERSO",
  maintenant: Date,
): Promise<Map<number, bigint>> {
  const tous = moisEntiersDe(periode.debut, cleJour(bornesPeriode(periode.debut, periode.periodicite).fin)) ?? [];
  const periodes = tous.map((m) => {
    const debut = `${m.annee}-${String(m.mois).padStart(2, "0")}-01`;
    return { debut, fin: cleJour(bornesPeriode(debut, "MOIS").fin) };
  });
  const lus = await lireObjectifsSurPeriodes({
    utilisateurIds: [utilisateurId],
    periodes,
    indicateurs: [indicateur],
    maintenant,
  });
  const entier = (f: Fraction | null | undefined) => (f ? BigInt(Math.round(enNombre(f))) : BigInt(0));
  return new Map(
    tous.map((m, rang) => {
      const objectif = lus[rang]?.find((o) => o.utilisateurId === utilisateurId && o.indicateur === indicateur);
      const valeur = !objectif
        ? BigInt(0)
        : quoi === "PERSO"
          ? entier(objectif.partPerso)
          : entier(objectif.cible);
      return [m.mois, valeur];
    }),
  );
}

/**
 * LES MOIS QU'UNE SAISIE DE TRIMESTRE OU D'ANNÉE ÉCRIT (18/12/2026, revu le
 * 23/12/2026). Seuls les mois en cours ou à venir s'écrivent (règle 38 : un
 * mois passé ne change plus — un mois validé du variable l'est toujours), et
 * pas un mois tapé pour lui-même (la valeur tapée prime). Mais la période doit
 * se RELIRE comme on l'a tapée : ce que les autres mois comptent déjà
 * (`valeursDesMois`) est retiré, et le RESTE se partage exactement entre les
 * mois libres (`repartirLeReste`). Le 23 décembre, « 24 » sur l'année ne met
 * plus 2 dans décembre (l'année se relisait 2) : elle met ce qui manque.
 *
 * Vide, la saisie ne retire que ce qu'une division avait mis.
 */
function moisADiviser(
  periode: PeriodeObjectif,
  valeur: bigint | null,
  maintenant: Date,
  libre: (mois: number) => boolean,
  aRetirer: (mois: number) => boolean,
  affichees: ReadonlyMap<number, bigint>,
): { mois: number; valeur: bigint | null }[] | { refus: string } {
  const fin = cleJour(bornesPeriode(periode.debut, periode.periodicite).fin);
  const tous = moisEntiersDe(periode.debut, fin) ?? [];
  const courant = rangDuMois(moisDuJour(cleJour(maintenant)));
  const ouverts = tous.filter((m) => rangDuMois(m) >= courant);
  const nomPeriode = libellePeriode(periode.debut, periode.periodicite);
  if (ouverts.length === 0) return { refus: `Cette période est passée (${nomPeriode}) : son objectif ne change plus.` };
  if (valeur === null) {
    return ouverts.filter((m) => aRetirer(m.mois)).map((m) => ({ mois: m.mois, valeur: null }));
  }
  const libres = ouverts.filter((m) => libre(m.mois)).map((m) => m.mois);
  const dejaCompte = tous
    .filter((m) => !libres.includes(m.mois))
    .reduce((somme, m) => somme + (affichees.get(m.mois) ?? BigInt(0)), BigInt(0));
  const parts = repartirLeReste(valeur, dejaCompte, libres);
  if (parts === null) {
    if (valeur === dejaCompte) return [];
    return {
      refus: `Chaque mois ouvert de ${nomPeriode} a déjà son propre objectif : changez-le au mois.`,
    };
  }
  if ("depasse" in parts) {
    return {
      refus: `Les mois passés ou déjà fixés de ${nomPeriode} comptent déjà ${parts.depasse} : la période ne peut pas valoir moins.`,
    };
  }
  return parts;
}

/**
 * Un objectif de PÉRIMÈTRE tapé au trimestre ou à l'année, écrit dans ses mois
 * (origine « DIVISION »), journalisé mois par mois. Les droits sont vérifiés
 * par `fixerObjectif`.
 */
async function diviserDansLesMois(
  p: { utilisateurId: string; indicateur: string; periode: PeriodeObjectif; valeur: bigint | null; prospectsSeulement: boolean },
  contexte: Contexte,
  maintenant: Date,
): Promise<string | null | ReturnType<typeof echec>> {
  const annee = Number(p.periode.debut.slice(0, 4));
  const charges = await chargerObjectifs([p.utilisateurId], [annee]);
  const existant = charges.get(`${p.utilisateurId}|${p.indicateur}`)?.find((o) => o.annee === annee) ?? null;
  const ligne = (mois: number) => existant?.mensuels.get(mois);
  const mois = moisADiviser(
    p.periode,
    p.valeur,
    maintenant,
    (m) => !tapePourLuiMeme(ligne(m)),
    (m) => ligne(m)?.origine === "DIVISION" && ligne(m)?.valeur !== null,
    p.valeur === null ? new Map() : await valeursDesMois(p.utilisateurId, p.indicateur, p.periode, "PERIMETRE", maintenant),
  );
  if ("refus" in mois) return echec(mois.refus);
  if (mois.length === 0) return existant?.id ?? null;
  return ecrireMois(
    { utilisateurId: p.utilisateurId, annee, indicateur: p.indicateur, mois, prospectsSeulement: p.prospectsSeulement, origine: "DIVISION" },
    contexte,
  );
}

/**
 * ÉCRIT LES MOIS D'UN OBJECTIF, dans une transaction, chaque ligne
 * journalisée : l'objectif annuel naît s'il n'existe pas, une ligne
 * inchangée n'est pas réécrite. Un mois vidé garde sa ligne, valeur vide
 * (règle 8) — sauf s'il n'avait déjà aucun objectif, pas même dans l'ancien
 * rythme : il n'y a alors rien à retirer.
 *
 * Rend l'identifiant de l'objectif annuel, ou `null` si rien n'a changé.
 * Seuls `fixerObjectif`, la reconduction et l'arrondi l'appellent : ils ont
 * vérifié les droits.
 */
async function ecrireMois(
  p: {
    utilisateurId: string;
    annee: number;
    indicateur: string;
    mois: readonly { mois: number; valeur: bigint | null }[];
    prospectsSeulement: boolean;
    origine: "SAISIE" | "ARRONDI" | "DIVISION";
  },
  contexte: Contexte,
): Promise<string | null> {
  const [charges, cal] = await Promise.all([chargerObjectifs([p.utilisateurId], [p.annee]), lireCalendrier()]);
  const existant = charges.get(`${p.utilisateurId}|${p.indicateur}`)?.find((o) => o.annee === p.annee) ?? null;

  const aEcrire = p.mois.filter(({ mois, valeur }) => {
    const ligne = existant?.mensuels.get(mois);
    if (ligne) {
      return ligne.valeur !== valeur || ligne.prospectsSeulement !== p.prospectsSeulement || (valeur !== null && ligne.origine !== p.origine);
    }
    if (valeur !== null) return true;
    return existant !== null && objectifDuMois(existant, p.indicateur, mois, cal) !== null;
  });
  if (aEcrire.length === 0) return existant?.id ?? null;

  return db.$transaction(async (transaction) => {
    let id = existant?.id;
    if (!id) {
      const cree = await transaction.objectifAnnuel.create({
        data: { utilisateurId: p.utilisateurId, annee: p.annee, indicateur: p.indicateur },
      });
      await journaliserCreation(transaction, "OBJECTIF_ANNUEL", cree.id, contexte);
      id = cree.id;
    }
    for (const { mois, valeur } of aEcrire) {
      const donnees = {
        valeur,
        prospectsSeulement: p.prospectsSeulement,
        origine: p.origine,
        fixeParId: contexte.utilisateurId,
      };
      const ligne = existant?.mensuels.get(mois);
      if (ligne) {
        const avant = await transaction.objectifMensuel.findUniqueOrThrow({ where: { id: ligne.id } });
        const apres = await transaction.objectifMensuel.update({ where: { id: ligne.id }, data: donnees });
        await journaliserModification(transaction, "OBJECTIF_MENSUEL", ligne.id, avant, apres, contexte);
      } else {
        const creee = await transaction.objectifMensuel.create({ data: { objectifId: id, mois, ...donnees } });
        await journaliserCreation(transaction, "OBJECTIF_MENSUEL", creee.id, contexte);
      }
    }
    return id;
  });
}

/**
 * ÉCRIT L'OBJECTIF D'UNE SEMAINE (lot C), journalisé, dans l'objectif annuel
 * de l'année du MOIS de la semaine (celui de son jeudi), qui naît s'il
 * n'existe pas. Une ligne inchangée n'est pas réécrite ; vidée, elle garde sa
 * place, valeur vide. Rend l'identifiant de la ligne, ou `null`.
 */
async function ecrireSemaine(
  p: { utilisateurId: string; lundi: string; indicateur: string; valeur: bigint | null; prospectsSeulement: boolean },
  contexte: Contexte,
): Promise<string | null> {
  const { annee } = moisDeLaSemaine(p.lundi);
  const charges = await chargerObjectifs([p.utilisateurId], [annee]);
  const existant = charges.get(`${p.utilisateurId}|${p.indicateur}`)?.find((o) => o.annee === annee) ?? null;
  const ligne = existant?.hebdomadaires.get(p.lundi);
  if (ligne && ligne.valeur === p.valeur && ligne.prospectsSeulement === p.prospectsSeulement) return ligne.id;
  if (!ligne && p.valeur === null) return null;

  return db.$transaction(async (transaction) => {
    let objectifId = existant?.id;
    if (!objectifId) {
      const cree = await transaction.objectifAnnuel.create({
        data: { utilisateurId: p.utilisateurId, annee, indicateur: p.indicateur },
      });
      await journaliserCreation(transaction, "OBJECTIF_ANNUEL", cree.id, contexte);
      objectifId = cree.id;
    }
    const donnees = { valeur: p.valeur, prospectsSeulement: p.prospectsSeulement, fixeParId: contexte.utilisateurId };
    if (ligne) {
      const avant = await transaction.objectifHebdomadaire.findUniqueOrThrow({ where: { id: ligne.id } });
      const apres = await transaction.objectifHebdomadaire.update({ where: { id: ligne.id }, data: donnees });
      await journaliserModification(transaction, "OBJECTIF_HEBDO", ligne.id, avant, apres, contexte);
      return ligne.id;
    }
    const creee = await transaction.objectifHebdomadaire.create({ data: { objectifId, semaine: p.lundi, ...donnees } });
    await journaliserCreation(transaction, "OBJECTIF_HEBDO", creee.id, contexte);
    return creee.id;
  });
}

/**
 * OBJECTIFS EN CASCADE (09/12/2026) : CHOISIR SA PART PERSO sur une colonne
 * de l'entonnoir — au mois (ou jusqu'en décembre), ou à la semaine. On ne
 * la choisit que pour soi, et seulement si l'on a des N-1 : sans équipe, le
 * périmètre EST la part perso, et c'est le N+1 qui le fixe. Elle ne change
 * jamais le total du périmètre. Vide, elle redevient une proposition.
 *
 * Écrite sur la ligne du mois ; si la ligne n'existe pas encore, elle naît
 * avec l'objectif de périmètre en vigueur (l'ancien rythme arrondi, origine
 * ARRONDI), pour qu'une part perso n'efface pas un objectif.
 */
export async function fixerPartPerso(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string } | null>> {
  const analyse = schemaPartPerso.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refusPermission = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refusPermission) return refusPermission;
  if (!contexte.utilisateurId) return echecDroit("Personne n'est connecté.");
  // La part perso de quelqu'un d'autre : les Founders seulement (tous les
  // niveaux). Les autres choisissent la leur, et rien d'autre.
  const moi = analyse.data.utilisateurId ?? contexte.utilisateurId;
  if (moi !== contexte.utilisateurId) {
    if (!fixeATousLesNiveaux(contexte)) {
      return echecDroit("On ne choisit que sa propre part perso. Celle-ci relève de la personne.");
    }
  }
  const personne = await lirePersonne(moi);
  if (!personne) return echecIntrouvable("Cette personne n'existe plus.");
  if (!personne.actif) return echecDroit("Cette personne n'est plus active : on ne lui fixe plus d'objectif.");
  if (personne.horsPilotageCommercial) {
    return echecDroit("Cette personne est hors pilotage commercial : elle ne reçoit pas d'objectif commercial.");
  }

  const { periodicite, debutPeriode, indicateur } = analyse.data;
  // 18/12/2026 : aussi au trimestre et à l'année, divisée dans les mois.
  if (!estDebutDePeriode(debutPeriode, periodicite)) return echec("La date de début ne commence pas la période demandée.");
  if (!(await aUneEquipeCommerciale(moi))) {
    return echec("Sans équipe, l'objectif est la part perso : c'est le responsable qui le fixe.");
  }
  let valeur: bigint | null = null;
  if (analyse.data.cible !== null) {
    if (!/^\d{1,9}$/.test(analyse.data.cible)) {
      return echec("Un objectif est un nombre entier : par exemple 8.", { cible: ["Nombre entier attendu."] });
    }
    valeur = BigInt(analyse.data.cible);
  }

  if (periodicite === "SEMAINE") {
    if (cleJour(bornesPeriode(debutPeriode, "SEMAINE").fin) < cleJour(maintenant)) {
      return echec("Cette semaine est passée : son objectif ne change plus.");
    }
    const { annee } = moisDeLaSemaine(debutPeriode);
    const charges = await chargerObjectifs([moi], [annee]);
    const existant = charges.get(`${moi}|${indicateur}`)?.find((o) => o.annee === annee) ?? null;
    const ligne = existant?.hebdomadaires.get(debutPeriode);
    if (ligne && ligne.partPerso === valeur) return reussite({ id: ligne.id });
    if (!ligne && valeur === null) return reussite(null);
    const id = await db.$transaction(async (transaction) => {
      const objectifId = existant?.id ?? (await creerObjectifAnnuel(transaction, moi, annee, indicateur, contexte));
      const donnees = { partPerso: valeur, partPersoFixeeParId: contexte.utilisateurId };
      if (ligne) {
        const avant = await transaction.objectifHebdomadaire.findUniqueOrThrow({ where: { id: ligne.id } });
        const apres = await transaction.objectifHebdomadaire.update({ where: { id: ligne.id }, data: donnees });
        await journaliserModification(transaction, "OBJECTIF_HEBDO", ligne.id, avant, apres, contexte);
        return ligne.id;
      }
      const creee = await transaction.objectifHebdomadaire.create({
        data: { objectifId, semaine: debutPeriode, valeur: null, ...donnees },
      });
      await journaliserCreation(transaction, "OBJECTIF_HEBDO", creee.id, contexte);
      return creee.id;
    });
    signalerActivite();
    return reussite({ id });
  }

  const premier = moisDuJour(debutPeriode);
  const [charges, cal] = await Promise.all([chargerObjectifs([moi], [premier.annee]), lireCalendrier()]);
  const existant = charges.get(`${moi}|${indicateur}`)?.find((o) => o.annee === premier.annee) ?? null;

  // Le mois (ou jusqu'en décembre) : tapé pour lui-même. Le trimestre et
  // l'année : le reste réparti dans les mois libres (`moisADiviser`).
  let parts: { mois: number; valeur: bigint | null }[];
  let origine: "SAISIE" | "DIVISION";
  if (periodicite === "TRIMESTRE" || periodicite === "ANNEE") {
    const periode = { periodicite, debut: debutPeriode };
    const divises = moisADiviser(
      periode,
      valeur,
      maintenant,
      (m) => !partTapeePourLuiMeme(existant?.mensuels.get(m)),
      (m) => existant?.mensuels.get(m)?.originePartPerso === "DIVISION" && existant?.mensuels.get(m)?.partPerso !== null,
      valeur === null ? new Map() : await valeursDesMois(moi, indicateur, periode, "PERSO", maintenant),
    );
    if ("refus" in divises) return echec(divises.refus);
    parts = divises;
    origine = "DIVISION";
  } else {
    const vises = analyse.data.jusquALaFinDeLAnnee
      ? moisDeLAnnee(premier.annee).filter((m) => m.mois >= premier.mois)
      : [premier];
    const moisCourant = moisDuJour(cleJour(maintenant));
    const ouverts = vises.filter((m) => rangDuMois(m) >= rangDuMois(moisCourant));
    if (ouverts.length === 0) return echec("Cette période est passée : son objectif ne change plus.");
    parts = ouverts.map((m) => ({ mois: m.mois, valeur }));
    origine = "SAISIE";
  }
  const aEcrire = parts.filter((m) => {
    const ligne = existant?.mensuels.get(m.mois);
    if (!ligne) return m.valeur !== null;
    return ligne.partPerso !== m.valeur || (m.valeur !== null && (ligne.originePartPerso ?? "SAISIE") !== origine);
  });
  if (aEcrire.length === 0) return reussite(existant ? { id: existant.id } : null);

  const id = await db.$transaction(async (transaction) => {
    const objectifId = existant?.id ?? (await creerObjectifAnnuel(transaction, moi, premier.annee, indicateur, contexte));
    for (const m of aEcrire) {
      const ligne = existant?.mensuels.get(m.mois);
      const donnees = {
        partPerso: m.valeur,
        partPersoFixeeParId: contexte.utilisateurId,
        originePartPerso: m.valeur === null ? null : origine,
      };
      if (ligne) {
        const avant = await transaction.objectifMensuel.findUniqueOrThrow({ where: { id: ligne.id } });
        const apres = await transaction.objectifMensuel.update({ where: { id: ligne.id }, data: donnees });
        await journaliserModification(transaction, "OBJECTIF_MENSUEL", ligne.id, avant, apres, contexte);
        continue;
      }
      // La ligne naît avec l'objectif de périmètre en vigueur : l'ancien
      // rythme arrondi s'il y en a un, sinon rien (une étape proposée).
      const enVigueur = existant ? objectifDuMois(existant, indicateur, m.mois, cal) : null;
      const creee = await transaction.objectifMensuel.create({
        data: {
          objectifId,
          mois: m.mois,
          valeur: enVigueur?.valeur ?? null,
          origine: enVigueur ? "ARRONDI" : "SAISIE",
          ...donnees,
        },
      });
      await journaliserCreation(transaction, "OBJECTIF_MENSUEL", creee.id, contexte);
    }
    return objectifId;
  });
  signalerActivite();
  return reussite({ id });
}

async function creerObjectifAnnuel(
  transaction: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  utilisateurId: string,
  annee: number,
  indicateur: string,
  contexte: Contexte,
): Promise<string> {
  const cree = await transaction.objectifAnnuel.create({ data: { utilisateurId, annee, indicateur } });
  await journaliserCreation(transaction, "OBJECTIF_ANNUEL", cree.id, contexte);
  return cree.id;
}

/**
 * Lot « Variable » : un objectif d'ETP qui ne dépasse pas le niveau ACTUEL du
 * périmètre rend la croissance organique incalculable — (fin − début) ÷
 * (objectif − début) n'a plus de sens. On l'enregistre (c'est peut-être un
 * objectif de maintien), mais on le dit tout de suite plutôt qu'à la fin du
 * trimestre, sous la forme d'un « objectif non applicable ».
 */
async function avertissementEtp(utilisateurId: string, valeurCentiemes: number, maintenant: Date): Promise<string | null> {
  const membres = await descendanceDe(utilisateurId);
  const debut = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  const fin = new Date(debut);
  fin.setHours(23, 59, 59, 999);
  const etp = await lireEtpEnMission(
    { total: false, utilisateurIds: membres, societes: "TOUTES", partages: [] },
    { debut, fin },
  );
  const actuel = etp.ensemble.etpCentiemes;
  if (valeurCentiemes > actuel) return null;
  const enEtp = (centiemes: number) => (centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  return `Objectif enregistré, mais il ne dépasse pas le niveau actuel (${enEtp(actuel)} ETP en mission) : la croissance organique du variable sera « objectif non applicable ».`;
}

/**
 * « Reconduire l'année précédente » (lot 16) : pour chaque objectif que l'on
 * PEUT fixer, chaque mois de la nouvelle année reprend l'objectif du MÊME
 * mois de l'année qui finit — un objectif saisonnier reste saisonnier. Un
 * objectif déjà posé sur la nouvelle année n'est jamais remplacé, et un mois
 * déjà passé ne se remplit pas.
 */
/**
 * RECONDUIRE LA PART PERSO d'une personne qui a une équipe (23/12/2026) : son
 * périmètre sur l'entonnoir est une SOMME, c'est sa part perso qui porte son
 * objectif à elle. Par `fixerPartPerso`, donc avec ses droits (soi-même, ou
 * un Founder) et son journal ; un mois qui a déjà sa part ne change pas.
 * Rend le nombre de mois écrits.
 */
async function reconduirePartPerso(
  p: { utilisateurId: string; indicateur: string; annee: number; parts: { mois: number; partPerso: bigint }[]; dejaFixees: ReadonlySet<number> },
  contexte: Contexte,
  maintenant: Date,
): Promise<number> {
  let ecrits = 0;
  for (const { mois, partPerso } of p.parts) {
    if (p.dejaFixees.has(mois)) continue;
    const resultat = await fixerPartPerso(
      {
        utilisateurId: p.utilisateurId,
        periodicite: "MOIS",
        debutPeriode: `${p.annee}-${String(mois).padStart(2, "0")}-01`,
        indicateur: p.indicateur,
        cible: String(partPerso),
      },
      contexte,
      maintenant,
    );
    if (resultat.succes && resultat.donnees) ecrits += 1;
  }
  return ecrits;
}

export async function reconduireObjectifsAnneePrecedente(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ reconduits: number; dejaFixes: number; sansEchelle: number }>> {
  const analyse = schemaReconductionObjectifs.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusPermission = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refusPermission) return refusPermission;

  const { annee } = analyse.data;
  const moisCourant = moisDuJour(cleJour(maintenant));
  if (annee < moisCourant.annee) return echec(`L'année ${annee} est close : ses objectifs ne se modifient plus.`);

  const anciens = await db.objectifAnnuel.findMany({
    where: { annee: annee - 1 },
    select: { utilisateurId: true, indicateur: true, utilisateur: { select: { id: true, responsableId: true, actif: true, horsPilotageCommercial: true } } },
  });
  const ids = [...new Set(anciens.map((ancien) => ancien.utilisateurId))];
  const [charges, cal, arbre] = await Promise.all([chargerObjectifs(ids, [annee - 1, annee]), lireCalendrier(), chargerArbreCascade()]);

  let reconduits = 0;
  let dejaFixes = 0;
  for (const ancien of anciens) {
    if (refusFixation(contexte, ancien.utilisateur)) continue;
    const objectifs = charges.get(`${ancien.utilisateurId}|${ancien.indicateur}`) ?? [];
    const avant = objectifs.find((o) => o.annee === annee - 1);
    const deja = objectifs.find((o) => o.annee === annee);
    if (!avant) continue;
    if (estColonneCascade(ancien.indicateur) && arbre.n1.has(ancien.utilisateurId) && (arbre.n1.get(ancien.utilisateurId) ?? []).length > 0) {
      // Une équipe : son périmètre est une somme, sa PART PERSO se reconduit.
      const parts = moisDeLAnnee(annee)
        .filter((m) => rangDuMois(m) >= rangDuMois(moisCourant))
        .map((m) => ({ mois: m.mois, partPerso: avant.mensuels.get(m.mois)?.partPerso ?? null }))
        .filter((m): m is { mois: number; partPerso: bigint } => m.partPerso !== null);
      const dejaFixees = new Set([...(deja?.mensuels ?? new Map()).entries()].filter(([, l]) => l.partPerso !== null).map(([m]) => m));
      if (parts.length > 0 && dejaFixees.size > 0) dejaFixes += 1;
      else if ((await reconduirePartPerso({ utilisateurId: ancien.utilisateurId, indicateur: ancien.indicateur, annee, parts, dejaFixees }, contexte, maintenant)) > 0) reconduits += 1;
      continue;
    }
    if (deja && moisDeLAnnee(annee).some((m) => objectifDuMois(deja, ancien.indicateur, m.mois, cal) !== null)) {
      dejaFixes += 1;
      continue;
    }
    const lus = moisDeLAnnee(annee)
      .filter((m) => rangDuMois(m) >= rangDuMois(moisCourant))
      .map((m) => ({ mois: m.mois, lu: objectifDuMois(avant, ancien.indicateur, m.mois, cal) }))
      .filter((m) => m.lu !== null);
    if (lus.length === 0) continue;
    await ecrireMois(
      {
        utilisateurId: ancien.utilisateurId,
        annee,
        indicateur: ancien.indicateur,
        mois: lus.map(({ mois, lu }) => ({ mois, valeur: lu!.valeur })),
        prospectsSeulement: lus[lus.length - 1].lu!.prospectsSeulement,
        origine: "SAISIE",
      },
      contexte,
    );
    reconduits += 1;
  }

  if (reconduits > 0) signalerActivite();
  // `sansEchelle` n'a plus d'objet depuis le lot 16 : chaque mois a sa valeur.
  return reussite({ reconduits, dejaFixes, sansEchelle: 0 });
}

/**
 * « RECONDUIRE LE MOIS PRÉCÉDENT » (audit « moins de clics », ligne 11,
 * décision de Louis du 10/12/2026) : pour chaque objectif que l'on PEUT
 * fixer (`refusFixation` : ses N-1 directs, ou tous pour un Founder), le
 * mois affiché reprend la valeur du mois d'avant — décembre pour janvier.
 * Mêmes garde-fous que la reconduction annuelle : un mois qui a DÉJÀ un
 * objectif n'est jamais remplacé, un mois passé ne se remplit pas, rien en
 * « voir comme » (`exigerPermission`), chaque ligne journalisée
 * (`ecrireMois`). Les étapes du milieu restent PROPOSÉES par les taux
 * (règle 33) : on ne recopie que ce qui avait été posé.
 */
export async function reconduireObjectifsMoisPrecedent(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ reconduits: number; dejaFixes: number }>> {
  const analyse = schemaReconductionMois.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusPermission = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refusPermission) return refusPermission;

  const cible = moisDuJour(analyse.data.debutPeriode);
  if (rangDuMois(cible) < rangDuMois(moisDuJour(cleJour(maintenant)))) {
    return echec("Ce mois est passé : ses objectifs ne changent plus.");
  }
  const source = cible.mois === 1 ? { annee: cible.annee - 1, mois: 12 } : { annee: cible.annee, mois: cible.mois - 1 };

  const anciens = await db.objectifAnnuel.findMany({
    where: { annee: source.annee },
    select: { utilisateurId: true, indicateur: true, utilisateur: { select: { id: true, responsableId: true, actif: true, horsPilotageCommercial: true } } },
  });
  const ids = [...new Set(anciens.map((ancien) => ancien.utilisateurId))];
  const [charges, cal, arbre] = await Promise.all([chargerObjectifs(ids, [source.annee, cible.annee]), lireCalendrier(), chargerArbreCascade()]);

  let reconduits = 0;
  let dejaFixes = 0;
  for (const ancien of anciens) {
    if (!ancien.utilisateur.actif || refusFixation(contexte, ancien.utilisateur)) continue;
    const objectifs = charges.get(`${ancien.utilisateurId}|${ancien.indicateur}`) ?? [];
    const avant = objectifs.find((o) => o.annee === source.annee);
    if (estColonneCascade(ancien.indicateur) && (arbre.n1.get(ancien.utilisateurId) ?? []).length > 0) {
      // Une équipe : son périmètre est une somme, sa PART PERSO se reconduit.
      const partPerso = avant?.mensuels.get(source.mois)?.partPerso ?? null;
      if (partPerso === null) continue;
      const ligneCible = objectifs.find((o) => o.annee === cible.annee)?.mensuels.get(cible.mois);
      if (ligneCible && ligneCible.partPerso !== null) {
        dejaFixes += 1;
        continue;
      }
      const ecrits = await reconduirePartPerso(
        { utilisateurId: ancien.utilisateurId, indicateur: ancien.indicateur, annee: cible.annee, parts: [{ mois: cible.mois, partPerso }], dejaFixees: new Set() },
        contexte,
        maintenant,
      );
      if (ecrits > 0) reconduits += 1;
      continue;
    }
    const lu = avant ? objectifDuMois(avant, ancien.indicateur, source.mois, cal) : null;
    if (!lu) continue;
    // Une ligne du mois, même VIDÉE à la main, est une décision : on ne la
    // remplit pas par-dessus.
    const deja = objectifs.find((o) => o.annee === cible.annee);
    if (deja && (deja.mensuels.has(cible.mois) || objectifDuMois(deja, ancien.indicateur, cible.mois, cal) !== null)) {
      dejaFixes += 1;
      continue;
    }
    await ecrireMois(
      {
        utilisateurId: ancien.utilisateurId,
        annee: cible.annee,
        indicateur: ancien.indicateur,
        mois: [{ mois: cible.mois, valeur: lu.valeur }],
        prospectsSeulement: lu.prospectsSeulement,
        origine: "SAISIE",
      },
      contexte,
    );
    reconduits += 1;
  }

  if (reconduits > 0) signalerActivite();
  return reussite({ reconduits, dejaFixes });
}

// -----------------------------------------------------------------------------
//  Le suivi : ce qui a été fait, personnellement et dans le périmètre
// -----------------------------------------------------------------------------

/** Ce qui a été fait, en unité de l'indicateur (comme la cible). */
export type Realise = {
  personnel: number | null;
  perimetre: number | null;
  /** Pourquoi il n'y a pas de chiffre, ou jusqu'où il est arrêté. */
  note: string | null;
  /** Ce qui manque pour calculer la marge réelle (coûts non renseignés). */
  manquants: CoutManquant[];
};

/**
 * Ce que ces personnes ont produit sur un indicateur d'activité, tel qu'un
 * OBJECTIF le compte : « prospects seulement » ne retient que les P+ et RDV
 * étiquetés prospect. PURE, et seul endroit qui le sait : l'écran des
 * objectifs, le tableau de bord et « Ma journée » passent par elle.
 */
export function compterPourObjectif(
  evenements: readonly EvenementActivite[],
  personneIds: readonly string[],
  indicateur: string,
  prospectsSeulement: boolean,
): number {
  return retenirPourObjectif(evenements, personneIds, indicateur, prospectsSeulement).length;
}

/**
 * L'objectif « CV envoyés » porte la valeur `CV_ENVOYE` (règle 14) ; le fait
 * qu'il compte s'appelle `SHOOTE` dans les indicateurs d'activité. La
 * correspondance n'est écrite qu'ici.
 */
function evenementDeLObjectif(indicateur: string): string {
  return indicateur === "CV_ENVOYE" ? "SHOOTE" : indicateur;
}

/**
 * Les faits que `compterPourObjectif` compte — la même règle, écrite une
 * fois. Exportée pour la courbe des jauges, qui compte ces faits à plusieurs
 * dates : filtrer une fois puis borner donne exactement les mêmes nombres
 * que refiltrer tout à chaque date, sans repasser sur tous les faits.
 */
export function retenirPourObjectif(
  evenements: readonly EvenementActivite[],
  personneIds: readonly string[],
  indicateur: string,
  prospectsSeulement: boolean,
): EvenementActivite[] {
  return evenements.filter(
    (e) =>
      e.personneId !== null &&
      personneIds.includes(e.personneId) &&
      e.indicateur === evenementDeLObjectif(indicateur) &&
      (!prospectsSeulement || e.nature === "PROSPECT"),
  );
}

const ACTIVITE: readonly string[] = ["COLD_CALL", "P_PLUS", "RDV", "BESOIN", "CV_ENVOYE", "RT", "R_PLUS", "D_PLUS"];

/** « à fin octobre 2026 ». */
function libelleArret(date: Date): string {
  return `à fin ${date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}`;
}

/**
 * Ce que chaque personne a produit sur la période, indicateur par
 * indicateur, lu là où chaque chiffre se calcule. Le périmètre lu est celui
 * de qui regarde, sans les accès partagés (règle 32).
 *
 * Exportée pour le tableau de bord, qui lit les mêmes réalisés.
 */
export async function lireRealise(p: {
  contexte: Contexte;
  personnes: readonly string[];
  cascade: (id: string) => string[];
  debut: Date;
  fin: Date;
  indicateurs: readonly string[];
  maintenant?: Date;
}) {
  const { debut, fin, indicateurs } = p;
  const perimetre = await perimetreDe(p.contexte, { partages: false });
  const veut = (indicateur: string) => indicateurs.includes(indicateur);

  const [evenements, etp, croissance, marge] = await Promise.all([
    indicateurs.some((i) => ACTIVITE.includes(i))
      ? lireEvenementsActivite(perimetre, { debut, fin })
      : Promise.resolve([] as EvenementActivite[]),
    veut("ETP") ? lireEtpEnMission(perimetre, { debut, fin, maintenant: p.maintenant }) : Promise.resolve(null),
    veut("CROISSANCE") ? lireCroissanceOrganique(perimetre, { debut, fin }) : Promise.resolve(null),
    veut("MARGE_REELLE")
      ? lireMargeReelle({ du: debut, au: fin, utilisateurIds: p.personnes }, p.contexte, p.maintenant)
      : Promise.resolve(null),
  ]);

  // LE CA : par le seul service qui le calcule, un appel par personne, comme
  // l'explorateur — une agrégation réécrite ici donnerait un autre total.
  const ca = new Map<string, number>();
  if (veut("CA")) {
    await Promise.all(
      p.personnes.map(async (id) => {
        const chiffres = await lireChiffresFinanciers(
          { portee: "groupe", proprietaireId: id, du: debut, au: fin },
          p.contexte,
          p.maintenant,
          SANS_ACTIVITE,
        );
        ca.set(id, chiffres.caRealiseCentimes);
      }),
    );
  }

  // Q4 : LES OBJECTIFS QUALITÉ sont des niveaux — une moyenne ne s'additionne
  // pas. On les MESURE pour la personne seule et pour son périmètre (sa
  // cascade), par le seul service qui les calcule (règle 21).
  const qualite = new Map<string, { personnel: MesuresQualite; perimetre: MesuresQualite }>();
  if (indicateurs.some(estIndicateurQualite)) {
    await Promise.all(
      p.personnes.map(async (id) => {
        const [personnel, equipe] = await Promise.all([
          mesurerQualite({ porteurs: [id], debut, fin, maintenant: p.maintenant }),
          mesurerQualite({ porteurs: p.cascade(id), debut, fin, maintenant: p.maintenant }),
        ]);
        qualite.set(id, { personnel, perimetre: equipe });
      }),
    );
  }

  const personnel = (id: string, indicateur: string, prospectsSeulement: boolean): number | null => {
    switch (indicateur) {
      case "CA":
        return ca.get(id) ?? null;
      case "ETP":
        return etp?.parPersonne.get(id)?.etpCentiemes ?? 0;
      case "CROISSANCE":
        return croissance?.get(id) ?? 0;
      default:
        return ACTIVITE.includes(indicateur) ? compterPourObjectif(evenements, [id], indicateur, prospectsSeulement) : null;
    }
  };

  const realise = (id: string, indicateur: string, prospectsSeulement: boolean): Realise => {
    if (estIndicateurQualite(indicateur)) {
      const mesures = qualite.get(id);
      return {
        personnel: mesures ? valeurPourObjectif(mesures.personnel, indicateur) : null,
        perimetre: mesures ? valeurPourObjectif(mesures.perimetre, indicateur) : null,
        note: null,
        manquants: [],
      };
    }
    if (indicateur === "MARGE_REELLE") {
      if (!marge || !marge.visible) {
        return { personnel: null, perimetre: null, note: "masquée — réservée à qui voit les coûts", manquants: [] };
      }
      if (!marge.arreteAu) return { personnel: null, perimetre: null, note: "aucun mois clos", manquants: [] };
      const membres = p.cascade(id);
      const manquants = membres.flatMap((membre) => marge.parPersonne.get(membre)?.manquants ?? []);
      const sien = marge.parPersonne.get(id);
      const margeDe = (ligne: typeof sien) => (ligne ? ligne.caFactureCentimes - ligne.coutsCentimes : 0);
      const arret = libelleArret(marge.arreteAu);
      if (manquants.length > 0) {
        return {
          personnel: sien && sien.manquants.length === 0 ? margeDe(sien) : null,
          perimetre: null,
          note: `coûts non renseignés (${arret})`,
          manquants,
        };
      }
      return {
        personnel: margeDe(sien),
        perimetre: membres.reduce((total, membre) => total + margeDe(marge.parPersonne.get(membre)), 0),
        note: marge.arreteAu < fin ? arret : null,
        manquants: [],
      };
    }
    const lui = personnel(id, indicateur, prospectsSeulement);
    if (lui === null) return { personnel: null, perimetre: null, note: null, manquants: [] };
    const total = p
      .cascade(id)
      .reduce((somme, membre) => somme + (personnel(membre, indicateur, prospectsSeulement) ?? 0), 0);
    return { personnel: lui, perimetre: total, note: null, manquants: [] };
  };

  /** Le détail des ETP : salariés / freelances, croissance nette. */
  const detailEtp = (id: string, toutLePerimetre: boolean): EtpEnMission | null => {
    if (!etp) return null;
    const membres = toutLePerimetre ? p.cascade(id) : [id];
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

  return { realise, detailEtp, evenements, marge };
}

// -----------------------------------------------------------------------------
//  Lecture : l'écran « Fixer les objectifs »
// -----------------------------------------------------------------------------

/**
 * Les objectifs d'une période, à son échelle, pour soi et toute sa
 * descendance : la cible, ce qui a été réparti, la part de chacun, ce qui a
 * été fait, d'où vient la valeur (« saisi : 8 / mois ») et ce que chacun
 * peut changer.
 *
 * LES PERSONNES NE SONT PAS CLOISONNÉES PAR SOCIÉTÉ (règle 17) : on voit les
 * objectifs de qui est sous soi dans la pyramide.
 */
export async function lireObjectifs(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const analyse = schemaPeriodeObjectifs.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { periodicite, debutPeriode } = analyse.data;
  if (!estDebutDePeriode(debutPeriode, periodicite)) {
    return echec("La période demandée ne commence pas au bon jour.");
  }
  const indicateurs = INDICATEURS_OBJECTIF.filter((indicateur) =>
    indicateurAPeriodicite(indicateur.valeur, periodicite),
  ).map((indicateur) => indicateur.valeur as string);
  const { debut, fin } = bornesPeriode(debutPeriode, periodicite);
  const finPeriode = cleJour(fin);

  // LOT 16 : un objectif se fixe par MOIS. Un mois passé garde le sien ; une
  // semaine n'en a pas ; le trimestre et l'année en sont la somme — seul un
  // stock (ETP en mission, niveau qualité) s'y fixe, le même pour chaque mois.
  const annee = Number(debutPeriode.slice(0, 4));
  const moisCourant = moisDuJour(cleJour(maintenant));
  // LOT C : une semaine a de nouveau son objectif, un flux en nombre entier ;
  // passée (dimanche avant aujourd'hui), elle ne change plus.
  const close =
    periodicite === "SEMAINE"
      ? finPeriode < cleJour(maintenant)
        ? "Semaine passée : son objectif ne change plus."
        : null
      : rangDuMois(moisDuJour(finPeriode)) < rangDuMois(moisCourant)
        ? "Période passée : son objectif ne change plus."
        : null;
  const saisissables =
    close !== null
      ? []
      : indicateurs.filter((indicateur) =>
          periodicite === "SEMAINE"
            ? natureObjectif(indicateur) !== "STOCK"
            : periodicite === "MOIS" || natureObjectif(indicateur) === "STOCK",
        );

  const cal = await lireCalendrier();
  const vide = {
    periodicite,
    debutPeriode,
    libelle: libellePeriode(debutPeriode, periodicite),
    precedente: periodePrecedente(debutPeriode, periodicite),
    joursOuvres: cal.joursOuvres(debutPeriode, finPeriode),
    close,
    annee,
    indicateurs,
    saisissables,
    personnes: [],
    objectifs: [],
    alertes: [],
  };
  if (!contexte.utilisateurId) return reussite(vide);

  // Toute la pyramide en UNE requête, puis la descente en mémoire.
  const tous = await db.utilisateur.findMany({
    where: { anonymiseLe: null },
    select: {
      id: true,
      prenom: true,
      nom: true,
      responsableId: true,
      actif: true,
      intitulePoste: true,
      horsPilotageCommercial: true,
    },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
  const n1Reels = new Map<string, string[]>();
  for (const personne of tous) {
    if (!personne.responsableId || !personne.actif) continue;
    n1Reels.set(personne.responsableId, [...(n1Reels.get(personne.responsableId) ?? []), personne.id]);
  }
  // HORS PILOTAGE COMMERCIAL (11/12/2026) : transparent, comme au tableau de
  // bord — ni ligne ni objectif, ses rattachés remontent à son responsable.
  const n1Directs = n1SansHorsPilotage(
    n1Reels,
    new Set(tous.filter((personne) => personne.horsPilotageCommercial).map((personne) => personne.id)),
  );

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
    lireObjectifsSurPeriode({ utilisateurIds: ids, debut: debutPeriode, fin: finPeriode, indicateurs, calendrier: cal }),
    lireRealise({ contexte, personnes: ids, cascade, debut, fin, indicateurs, maintenant }),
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
      // Rien ne s'écrit en « voir comme » : les cases et les boutons non plus.
      peutFixer:
        close === null &&
        !contexte.observateur &&
        refusFixation(contexte, {
          id,
          responsableId: fiche.responsableId,
          actif: fiche.actif,
          horsPilotageCommercial: fiche.horsPilotageCommercial,
        }) === null,
      // Les ETP se suivent aussi sans objectif : c'est la croissance.
      etp: indicateurs.includes("ETP")
        ? { personnel: suivi.detailEtp(id, false)!, perimetre: suivi.detailEtp(id, true)! }
        : null,
    };
  });

  // LES COÛTS MANQUANTS SE SAISISSENT SUR LA FICHE DU CONSULTANT (lot
  // « Blocages d'administration ») : chacun devient un lien, pour qui a la
  // permission de saisir un coût, sinon le nom de qui le peut. Une seule
  // résolution pour toute la grille, par consultant et par mois.
  const realises = new Map(
    reparts.map((objectif) => [
      `${objectif.utilisateurId}:${objectif.indicateur}`,
      suivi.realise(objectif.utilisateurId, objectif.indicateur, objectif.prospectsSeulement),
    ]),
  );
  const tousManquants = [...new Map([...realises.values()].flatMap((r) => r.manquants).map((m) => [m.libelle, m])).values()];
  const resolus = await resoudreManques(
    tousManquants.map((m) => manque("MARGE_COUT_NON_RENSEIGNE", `le coût de ${m.libelle}`, { ficheId: m.candidatId })),
    contexte,
  );
  const resoluDe = new Map(tousManquants.map((m, i) => [m.libelle, resolus[i]]));
  const manquesDe = (realise: Realise): ManqueAffiche[] =>
    realise.manquants.map((m) => resoluDe.get(m.libelle)).filter((m): m is ManqueAffiche => m !== undefined);

  return reussite({
    ...vide,
    personnes,
    objectifs: reparts.map((objectif) => {
      const lu = objectifs.find(
        (o) => o.utilisateurId === objectif.utilisateurId && o.indicateur === objectif.indicateur,
      )!;
      return {
        ...objectif,
        aDesN1: (n1Directs.get(objectif.utilisateurId) ?? []).length > 0,
        fixePar: lu.fixePar,
        saisie: lu.saisie,
        proposee: lu.proposee ?? false,
        // Une PROPOSITION (lot C) n'est la décision de personne : l'arrondi
        // au-dessus de chaque n-1 la ferait « dépasser » sans raison.
        depasse: objectif.depasse && !lu.proposee,
        explication: explicationObjectif({
          indicateur: objectif.indicateur,
          cible: objectif.cible,
          saisie: lu.saisie,
          periodicite,
          debutPeriode,
          joursOuvres: vide.joursOuvres,
        }),
        realise: realises.get(`${objectif.utilisateurId}:${objectif.indicateur}`)!,
        manquesMarge: manquesDe(realises.get(`${objectif.utilisateurId}:${objectif.indicateur}`)!),
      };
    }),
    alertes: reparts.filter(
      (objectif) =>
        objectif.depasse &&
        !objectifs.find((o) => o.utilisateurId === objectif.utilisateurId && o.indicateur === objectif.indicateur)?.proposee,
    ),
  });
}

export type ObjectifsDeLaPeriode = Extract<
  Awaited<ReturnType<typeof lireObjectifs>>,
  { succes: true }
>["donnees"];
