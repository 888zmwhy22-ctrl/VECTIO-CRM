/**
 * =============================================================================
 *  Missions — marge et échéances (calculs purs)
 * =============================================================================
 *  Comme `archivage.ts`, `entite.ts` et `perimetre.ts` : aucune requête, aucune
 *  dépendance à Next.js. Rien que des calculs, utilisables par les services
 *  comme par les pages, et testables sans base de données.
 *
 *  LA MARGE EST LE CHIFFRE LE PLUS REGARDÉ DU CRM. Elle est donc calculée ICI,
 *  à un seul endroit : l'écran, l'API et l'assistant IA du lot 6 doivent
 *  annoncer le même nombre. Une marge recalculée dans un composant finirait
 *  par diverger d'un arrondi, et personne ne saurait lequel croire.
 * =============================================================================
 */

import { STATUTS_MISSION, type StatutMission } from "@/lib/referentiels";

/**
 * Statuts qui pèsent dans le prévisionnel : une mission « À démarrer » compte
 * dans le CA à venir (section 3 bis de la vision), une mission en cours dans
 * le CA réalisé. Terminée ou annulée, elle ne compte plus pour l'avenir.
 */
export const STATUTS_MISSION_ACTIFS: readonly string[] = ["A_DEMARRER", "EN_COURS"];

/** Vrai si la mission produit encore, ou produira. */
export function estActive(statut: string): boolean {
  return STATUTS_MISSION_ACTIFS.includes(statut);
}

export type Marge = {
  /** Marge journalière en euros, ou `null` si le coût n'est pas connu. */
  parJour: number | null;
  /** Part du TJM vendu qui reste en marge, en %. */
  pourcent: number | null;
  /**
   * Vrai quand le coût n'est pas encore renseigné. À distinguer d'une marge de
   * zéro : « inconnue » appelle une saisie, « nulle » appelle une négociation.
   */
  coutInconnu: boolean;
};

/**
 * Marge d'une mission : TJM vendu − coût journalier complet (glossaire de
 * `docs/VISION.md`).
 *
 * UNE MARGE NÉGATIVE N'EST PAS UNE ERREUR et n'est donc pas ramenée à zéro :
 * elle arrive (un consultant coûteux placé pour garder un client), et c'est
 * exactement ce qu'un tableau de bord doit montrer.
 */
export function calculerMarge(mission: {
  tjmVendu: number | null;
  coutJournalier: number | null;
}): Marge {
  const { tjmVendu, coutJournalier } = mission;

  if (coutJournalier === null || coutJournalier === undefined || tjmVendu === null) {
    return { parJour: null, pourcent: null, coutInconnu: true };
  }

  const parJour = tjmVendu - coutJournalier;
  return {
    parJour,
    // Un TJM vendu à zéro ne permet aucun pourcentage : on ne divise pas.
    pourcent: tjmVendu === 0 ? null : Math.round((parJour / tjmVendu) * 100),
    coutInconnu: false,
  };
}

/**
 * Marge cumulée d'un ensemble de missions, par jour.
 *
 * LES MISSIONS AU COÛT INCONNU SONT COMPTÉES À PART, jamais à zéro : un total
 * qui les inclurait silencieusement afficherait une marge flatteuse et fausse.
 * L'écran peut alors dire « 1 240 €/j sur 8 missions, 2 au coût non renseigné ».
 */
export function cumulerMarges(
  missions: readonly { tjmVendu: number | null; coutJournalier: number | null }[],
): { tjmVendu: number; marge: number; sansCout: number } {
  let tjm = 0;
  let marge = 0;
  let sansCout = 0;

  for (const mission of missions) {
    tjm += mission.tjmVendu ?? 0;
    const calcul = calculerMarge(mission);
    if (calcul.coutInconnu) sansCout += 1;
    else marge += calcul.parJour ?? 0;
  }

  return { tjmVendu: tjm, marge, sansCout };
}

/**
 * La date de fin qui fait foi : celle du dernier renouvellement SIGNÉ, sinon
 * celle de la mission.
 *
 * POURQUOI « SIGNÉ » SEULEMENT : les alertes de fin de mission (90 / 60 / 30
 * jours) servent à déclencher la négociation du renouvellement. Les faire
 * taire sur un avenant en cours de discussion reviendrait à supprimer
 * l'alerte au moment précis où elle est utile.
 */
export function finQuiFaitFoi(mission: {
  finPrevueLe: Date | null;
  renouvellements?: readonly { finPrevueLe: Date; signeLe: Date | null }[];
}): Date | null {
  const signes = (mission.renouvellements ?? []).filter(
    (renouvellement) => renouvellement.signeLe !== null,
  );
  if (signes.length === 0) return mission.finPrevueLe;

  const plusLointaine = signes.reduce((tardive, renouvellement) =>
    renouvellement.finPrevueLe > tardive.finPrevueLe ? renouvellement : tardive,
  ).finPrevueLe;

  // Un avenant ne raccourcit pas une mission : on garde la date la plus
  // lointaine entre la mission et ses avenants signés.
  if (!mission.finPrevueLe) return plusLointaine;
  return plusLointaine > mission.finPrevueLe ? plusLointaine : mission.finPrevueLe;
}

/**
 * Le TJM qui s'applique à une DATE donnée : celui du dernier avenant SIGNÉ qui
 * a pris effet, sinon celui de la mission.
 *
 * POURQUOI CE N'EST PAS `mission.tjmVendu` : un renouvellement se négocie
 * souvent avec une revalorisation. Facturer les jours de mars au tarif
 * d'origine sous-estime le chiffre d'affaires réalisé, et l'écart grandit à
 * chaque avenant — jusqu'au jour où le CA calculé par le CRM et celui de la
 * comptabilité ne se ressemblent plus.
 *
 * SIGNÉ ET PRIS EFFET, les deux : un avenant négocié mais non signé n'est pas
 * un tarif (même raison que `finQuiFaitFoi`), et un avenant signé en janvier
 * qui prend effet en avril ne change rien aux jours de février. Un avenant qui
 * prolonge sans changer le tarif laisse `tjmVendu` vide : il ne compte pas ici.
 */
export function tjmEnVigueur(
  mission: {
    tjmVendu: number;
    renouvellements?: readonly {
      prendEffetLe: Date;
      tjmVendu: number | null;
      signeLe: Date | null;
    }[];
  },
  date: Date,
): number {
  const applicables = (mission.renouvellements ?? []).filter(
    (avenant) =>
      avenant.signeLe !== null && avenant.tjmVendu !== null && avenant.prendEffetLe <= date,
  );

  if (applicables.length === 0) return mission.tjmVendu;

  // Le plus RÉCEMMENT entré en vigueur : deux avenants peuvent se succéder
  // dans la même mission, et c'est le dernier qui vaut.
  return applicables.reduce((tardif, avenant) =>
    avenant.prendEffetLe > tardif.prendEffetLe ? avenant : tardif,
  ).tjmVendu!;
}

/** Un jour en millisecondes, pour compter les durées en jours. */
const JOUR_MS = 24 * 60 * 60 * 1000;

/** Minuit local du jour d'une date. */
function minuitLocal(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Nombre de JOURS DE CALENDRIER entre deux dates, négatif si `jusquA` précède
 * `depuis`. Tout le comptage de jours du CRM passe par ici.
 *
 * POURQUOI PAS UNE SOUSTRACTION DIVISÉE PAR 24 HEURES : parce qu'un jour ne
 * fait pas toujours 24 heures, et parce qu'une date n'est pas un instant. Les
 * deux défauts se sont manifestés pour de vrai, à trois jours d'intervalle :
 *
 *   - « maintenant » est une heure de la journée, la fin d'une mission est une
 *     date à minuit. En comparant les deux directement, le même intercontrat
 *     annonçait 20 jours le matin et 21 le soir.
 *   - deux fois par an, un jour fait 23 ou 25 heures. Le dernier dimanche
 *     d'octobre, une fin de mission « dans 40 jours » en annonçait 41 dès que
 *     l'intervalle enjambait le passage à l'heure d'hiver.
 *
 * Ramener les deux bornes à minuit laisse un écart entier à une heure près,
 * que l'arrondi au plus proche rattrape. Un nombre que l'on lit ne doit
 * dépendre ni de l'heure à laquelle on le regarde, ni de la saison.
 */
export function joursEntre(depuis: Date, jusquA: Date): number {
  return Math.round(
    (minuitLocal(jusquA).getTime() - minuitLocal(depuis).getTime()) / JOUR_MS,
  );
}

/**
 * La date qui tombe `jours` jours CIVILS avant `date`, à la même heure.
 *
 * MÊME RAISON QUE `joursEntre`, dans l'autre sens : retirer `n × 24 heures`
 * décale l'heure d'une heure deux fois par an, et peut faire changer de JOUR.
 * Une fin de mission au 1er juin moins 90 × 24 heures tombe le 2 mars à
 * 23 heures, au lieu du 3 mars à minuit — l'alerte est posée un jour trop
 * tôt, et s'affiche à une heure que personne n'a choisie.
 *
 * `setDate` compte en jours de calendrier et conserve l'heure locale : c'est
 * ce qu'on veut dire quand on écrit « 90 jours avant la fin ».
 */
export function reculerDe(date: Date, jours: number): Date {
  const resultat = new Date(date);
  resultat.setDate(resultat.getDate() - jours);
  return resultat;
}

// -----------------------------------------------------------------------------
//  Alertes de fin de mission
// -----------------------------------------------------------------------------

/**
 * Les trois paliers d'alerte, en jours avant la fin (section 6 du lot 5).
 *
 * POURQUOI TROIS ET PAS UN : 90 jours, c'est le moment d'ouvrir la discussion
 * avec le client ; 60, celui de la relancer ; 30, celui de chercher la mission
 * suivante si elle n'aboutit pas. Une seule alerte obligerait à choisir entre
 * prévenir trop tôt — on oublie — et trop tard — on subit.
 */
export const PALIERS_ALERTE_FIN: readonly number[] = [90, 60, 30];

/** Dans combien de jours cette date tombe-t-elle, à partir d'aujourd'hui ? */
export function joursAvant(date: Date, depuis: Date): number {
  return joursEntre(depuis, date);
}

/**
 * Une mission « À démarrer » dont la date prévue est passée sans D+.
 *
 * C'est l'alerte la plus utile des trois : un consultant que le client attend
 * et qui n'a pas commencé, ou un D+ que personne n'a enregistré — dans les
 * deux cas, c'est du chiffre d'affaires qui ne tourne pas.
 */
export function demarrageEnRetard(
  mission: { statut: string; demarragePrevuLe: Date; demarrageReelLe: Date | null },
  maintenant: Date,
): boolean {
  return (
    mission.statut === "A_DEMARRER" &&
    mission.demarrageReelLe === null &&
    mission.demarragePrevuLe < maintenant
  );
}

// -----------------------------------------------------------------------------
//  Occupation d'un consultant, et intercontrat
// -----------------------------------------------------------------------------

/**
 * Période d'occupation d'un consultant : une mission, réduite à ses dates.
 *
 * POURQUOI SI PEU DE CHAMPS, et c'est le point important : savoir qu'un
 * consultant est OCCUPÉ n'est pas une information commerciale. Un ingénieur
 * d'affaires doit le savoir même quand la mission est portée par une autre
 * équipe, sinon il proposera quelqu'un de déjà placé. Le client, le TJM et la
 * marge, eux, restent cloisonnés (règle 17).
 */
export type Occupation = {
  debut: Date;
  /** `null` pour une mission sans fin connue : elle occupe jusqu'à nouvel ordre. */
  fin: Date | null;
};

export type Intercontrat = {
  debut: Date;
  /** `null` quand rien ne suit : l'intercontrat court toujours. */
  fin: Date | null;
  jours: number | null;
};

/**
 * Les périodes d'intercontrat d'un consultant : les trous entre ses missions.
 *
 * LES MISSIONS SONT D'ABORD FUSIONNÉES, parce qu'elles se chevauchent plus
 * souvent qu'on ne croit — un consultant peut être à mi-temps sur deux
 * clients, ou démarrer la suivante avant d'avoir fini la précédente. Compter
 * un intercontrat entre deux missions qui se recouvrent serait une erreur
 * d'affichage difficile à expliquer.
 *
 * Les missions ANNULÉES avant démarrage n'entrent jamais ici : elles n'ont
 * occupé personne. C'est à l'appelant de ne pas les transmettre.
 */
export function calculerIntercontrats(
  occupations: readonly Occupation[],
  /** Au-delà de cette date, on ne regarde plus : en général aujourd'hui. */
  jusquA: Date,
): Intercontrat[] {
  const triees = [...occupations].sort((a, b) => a.debut.getTime() - b.debut.getTime());
  if (triees.length === 0) return [];

  // 1. Fusionner ce qui se chevauche ou se touche.
  const fusionnees: Occupation[] = [];
  for (const occupation of triees) {
    const derniere = fusionnees[fusionnees.length - 1];
    if (derniere && (derniere.fin === null || derniere.fin >= occupation.debut)) {
      // Une mission sans fin absorbe tout ce qui suit : on ne sait pas quand
      // elle libère la personne.
      if (derniere.fin !== null) {
        derniere.fin =
          occupation.fin === null || occupation.fin > derniere.fin ? occupation.fin : derniere.fin;
      }
      continue;
    }
    fusionnees.push({ debut: occupation.debut, fin: occupation.fin });
  }

  // 2. Les trous entre deux périodes consécutives.
  const trous: Intercontrat[] = [];
  for (let index = 0; index < fusionnees.length - 1; index += 1) {
    const fin = fusionnees[index].fin;
    if (fin === null) break;
    const debutSuivante = fusionnees[index + 1].debut;
    if (debutSuivante <= fin) continue;

    trous.push({
      debut: fin,
      fin: debutSuivante,
      jours: joursEntre(fin, debutSuivante),
    });
  }

  // 3. L'intercontrat EN COURS : la dernière mission est finie, rien ne suit.
  const derniere = fusionnees[fusionnees.length - 1];
  if (derniere.fin !== null && derniere.fin < jusquA) {
    trous.push({
      debut: derniere.fin,
      fin: null,
      jours: joursEntre(derniere.fin, jusquA),
    });
  }

  return trous;
}

/** Vrai si le consultant est occupé à cette date. */
export function estOccupeLe(occupations: readonly Occupation[], date: Date): boolean {
  return occupations.some(
    (occupation) => occupation.debut <= date && (occupation.fin === null || occupation.fin > date),
  );
}

/** Libellé court d'un statut, pour les messages de service. */
export function libelleStatutMission(statut: StatutMission | string): string {
  return STATUTS_MISSION.find((entree) => entree.valeur === statut)?.libelle ?? statut;
}

/**
 * L'AVANCEMENT D'UNE MISSION, pour la frise de sa fiche (10/12/2026) : du
 * démarrage (réel, sinon prévu) à la fin qui fait foi, en jours CIVILS
 * (`joursEntre`). Sans fin connue, aucune proportion n'est inventée : la frise
 * dit seulement depuis combien de jours la mission court.
 */
export type AvancementMission =
  | { etat: "A_VENIR"; joursAvantDebut: number }
  | { etat: "EN_COURS"; pourcentage: number; joursEcoules: number; joursRestants: number }
  | { etat: "SANS_FIN"; joursEcoules: number }
  | { etat: "TERMINEE" };

export function avancementMission(
  debut: Date,
  fin: Date | null,
  aujourdhui: Date,
): AvancementMission {
  const ecoules = joursEntre(debut, aujourdhui);
  if (ecoules < 0) return { etat: "A_VENIR", joursAvantDebut: -ecoules };
  if (!fin) return { etat: "SANS_FIN", joursEcoules: ecoules };
  const total = joursEntre(debut, fin);
  if (total <= 0 || ecoules >= total) return { etat: "TERMINEE" };
  return {
    etat: "EN_COURS",
    pourcentage: Math.round((ecoules / total) * 100),
    joursEcoules: ecoules,
    joursRestants: total - ecoules,
  };
}
