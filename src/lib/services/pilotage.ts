/**
 * =============================================================================
 *  Service — Le pilotage (les trois tableaux de bord)
 * =============================================================================
 *  Trois écrans, les mêmes chiffres. L'ingénieur d'affaires regarde les siens,
 *  le responsable d'agence ceux de son équipe avec le détail par personne, la
 *  direction ceux du groupe avec la comparaison des agences et des entités.
 *
 *  UN SEUL SERVICE, ET C'EST LE POINT : trois écrans qui recalculeraient
 *  chacun leur CA finiraient par afficher trois chiffres différents, et
 *  personne ne saurait lequel croire. Au lot 6, l'API et l'assistant IA
 *  appelleront les mêmes fonctions.
 *
 *  TOUT EST CLOISONNÉ PAR PÉRIMÈTRE (règle 17). La direction a un périmètre
 *  total, donc le même code lui donne le groupe entier sans cas particulier.
 *
 *  LES FILTRES s'ajoutent au périmètre, ils ne l'élargissent jamais : choisir
 *  un ingénieur d'affaires restreint à lui, il ne donne pas accès à son
 *  portefeuille si l'on n'y avait pas déjà droit.
 * =============================================================================
 */

import { eachWeekOfInterval, endOfDay, endOfWeek, startOfWeek, subWeeks } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { construireEntonnoir, MARCHES_ENTONNOIR, pipelinePondere, SELECTION_TARIF_BESOIN } from "@/lib/business";
import { lirePonderations } from "@/lib/services/reglages-pilotage";
import { filtreBesoinsParPortee, filtreTachesParPortee, type Portee } from "@/lib/entite";
import {
  caFacture,
  calculerMarges,
  caPrevisionnel,
  caRealise,
  dso,
  dureeMoyenneMission,
  encoursClient,
  joursOuvresEntre,
  moisEntre,
  tauxOccupation,
  tauxRenouvellement,
  tjmMoyen,
  ventilerCra,
  imputerCoutsReels,
  bornesDuMois,
  previsionMensuelle,
  previsionSurPeriodes,
  joursPrevusDuMois,
  compteDansLesChiffres,
  resultatsExploitation,
  sommeConnue,
  type CoutManquant,
  type MotifNonVentile,
  type PrevisionAnnuelle,
  type QuantitesHno,
  type MajorationPourCalcul,
  valoriserHno,
  chargesAuProrata,
  productionSurPeriodes,
  type ChargesDuMois,
  type CraDeMission,
  type ProductionDePeriode,
  caDunJour,
} from "@/lib/finance";
import type { Prisma } from "@/generated/prisma/client";
import type { Calendrier } from "@/lib/calendrier";
import { calculerMarge, cumulerMarges, finQuiFaitFoi, joursEntre, PALIERS_ALERTE_FIN, tjmEnVigueur } from "@/lib/missions";
import { coutJournalierDe, parametresPourLeMois, RAISONS_COUT_INCONNU, salaireAuMois, type CoutJournalier } from "@/lib/cout-employeur";
import { cleJour } from "@/lib/periodes";
import {
  ecrireDateFin,
  lireDateFin,
  lirePlage,
  lireVue,
  memePeriode,
  periodesFinance,
  vueEnMoisEntiers,
  type PeriodeFinance,
  type VueFinance,
} from "@/lib/periodes-finance";
import { lireHeuresParJour, lireVersionsParametresFinanciers, parametresFinanciersAu } from "@/lib/services/parametres-financiers";
import { lireCalendrier } from "@/lib/services/calendrier";
import { ficheFinanciereDe, porteursDesMissionsActives, visibiliteFinanciere, visibiliteFinanciereDe } from "@/lib/services/visibilite";
import { ficheDansSonPerimetrePropre } from "@/lib/perimetre";
import {
  intersection,
  perimetreRestreint,
  filtreBesoins,
  filtreMissions,
  type Perimetre,
} from "@/lib/perimetre";
import { remunerationDe, STATUTS_BESOIN_ACTIFS, type FiltreNature } from "@/lib/referentiels";
import { decalerMois, moisDe, type Mois } from "@/lib/finance/valeurs";
import { nomComplet } from "@/lib/utils";
import { echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { fonctionActive, refusFonctionEteinte } from "@/lib/interrupteurs";
import { societesPorteusesDe } from "@/lib/services/societes";
import { peutVoirCouts, refusSansFinance, voitLaFinance } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";
import {
  decompterActivite,
  lireEvenementsActivite,
  type DecompteActivite,
} from "@/lib/services/indicateurs";
import { listerRendezVousAConclure } from "@/lib/services/activites";
import { sansCraEnDouble } from "@/lib/finance/cra-en-double";

/** Nombre de semaines affichées par défaut dans l'entonnoir. */
export const SEMAINES_PAR_DEFAUT = 8;

export type FiltresPilotage = {
  portee: Portee;
  /** Restreint à une agence, à l'intérieur du périmètre. */
  agenceId?: string | null;
  /** Restreint à un ingénieur d'affaires, à l'intérieur du périmètre. */
  proprietaireId?: string | null;
  semaines?: number;
  /** Lot 10a : P+ et RDV des prospects, des clients, ou des deux. */
  nature?: FiltreNature | null;
};

// -----------------------------------------------------------------------------
//  L'entonnoir, par semaine
// -----------------------------------------------------------------------------

export type SemaineEntonnoir = {
  /** Lundi de la semaine. */
  debut: Date;
  parMarche: Record<string, number>;
};

/**
 * L'entonnoir Cold call → P+ → RDV → RT → R+ → D+, en volumes et par semaine.
 *
 * CHAQUE MARCHE COMPTE UN OBJET DIFFÉRENT — des échanges, des
 * positionnements, des missions — et chacun porte sa propre date d'étape :
 * `dateActivite`, `creeLe`, `rPlusLe`, `demarrageReelLe`. C'est ce qui permet
 * de dater l'entonnoir sans rien recalculer.
 */
export async function lireEntonnoir(filtres: FiltresPilotage, contexte: Contexte, maintenant = new Date()) {
  const perimetreComplet = await perimetreDe(contexte, { partages: false });
  const perimetre = perimetreRestreint(perimetreComplet, filtres.proprietaireId);
  const semaines = filtres.semaines ?? SEMAINES_PAR_DEFAUT;

  // La semaine COMMENCE LE LUNDI : `weekStartsOn: 1`. Par défaut date-fns
  // démarre le dimanche, ce qui couperait chaque semaine commerciale en deux.
  const debut = startOfWeek(subWeeks(maintenant, semaines - 1), { weekStartsOn: 1 });
  const fin = endOfWeek(maintenant, { weekStartsOn: 1 });

  // LOT 10a : les marches se comptent dans `indicateurs.ts`, et nulle part
  // ailleurs. L'entonnoir n'en garde que les six qu'il affiche ; les besoins
  // et les CV envoyés y sont comptés aussi, mais servent aux objectifs.
  const evenements = await lireEvenementsActivite(perimetre, {
    debut,
    fin,
    portee: filtres.portee,
    agenceId: filtres.agenceId,
    nature: filtres.nature,
  });

  const parSemaine = new Map<number, Record<string, number>>();
  const bornes = eachWeekOfInterval({ start: debut, end: fin }, { weekStartsOn: 1 });
  for (const lundi of bornes) parSemaine.set(lundi.getTime(), {});

  const prospects: Record<string, number> = {};
  for (const evenement of evenements) {
    if (!MARCHES_ENTONNOIR.some((marche) => marche.valeur === evenement.indicateur)) continue;
    const lundi = startOfWeek(evenement.date, { weekStartsOn: 1 }).getTime();
    const semaine = parSemaine.get(lundi);
    if (!semaine) continue;
    semaine[evenement.indicateur] = (semaine[evenement.indicateur] ?? 0) + 1;
    if (evenement.nature === "PROSPECT") {
      prospects[evenement.indicateur] = (prospects[evenement.indicateur] ?? 0) + 1;
    }
  }

  const total: Record<string, number> = {};
  for (const semaine of parSemaine.values()) {
    for (const [marche, nombre] of Object.entries(semaine)) {
      total[marche] = (total[marche] ?? 0) + nombre;
    }
  }

  return {
    semaines: bornes.map((lundi) => ({
      debut: lundi,
      parMarche: parSemaine.get(lundi.getTime()) ?? {},
    })),
    entonnoir: construireEntonnoir(total, prospects),
    depuis: debut,
  };
}

export type Entonnoir = Awaited<ReturnType<typeof lireEntonnoir>>;

// -----------------------------------------------------------------------------
//  Les chiffres du placement
// -----------------------------------------------------------------------------

/**
 * CA et marge en cours, missions actives, fins proches, intercontrat,
 * pipeline pondéré. Tout ce que les trois écrans affichent, en un appel.
 */
export async function lireChiffres(filtres: FiltresPilotage, contexte: Contexte, maintenant = new Date()) {
  const perimetreComplet = await perimetreDe(contexte, { partages: false });
  const perimetre = perimetreRestreint(perimetreComplet, filtres.proprietaireId);

  const besoinsDeLaPortee = filtreBesoinsParPortee(filtres.portee);
  const agence = filtres.agenceId ? { agenceId: filtres.agenceId } : {};
  const dansLePerimetre = { ...ACTIF, ...besoinsDeLaPortee, ...filtreMissions(perimetre), ...agence };

  /**
   * L'AGENCE SE FILTRE DE DEUX FAÇONS, et les confondre fausse la comparaison.
   *
   * Une MISSION porte son agence (`agenceId`) : c'est elle qui facture, et
   * elle survit au déplacement de son porteur. Un BESOIN et un CONSULTANT,
   * eux, n'en portent aucune — ils appartiennent à une agence par la personne
   * qui les suit. Sans cette distinction, le pipeline et le taux
   * d'intercontrat étaient IDENTIQUES pour toutes les agences, puisqu'aucun
   * filtre ne s'y appliquait.
   */
  const perimetreDeLAgence = filtres.agenceId
    ? intersection(
        perimetre,
        (
          await db.utilisateur.findMany({
            where: { agenceId: filtres.agenceId },
            select: { id: true },
          })
        ).map((membre) => membre.id),
      )
    : perimetre;

  const [enCours, aDemarrer, besoinsActifs, consultants] = await Promise.all([
    db.mission.findMany({
      where: { ...dansLePerimetre, statut: "EN_COURS" },
      select: {
        candidatId: true,
        tjmVendu: true,
        coutJournalier: true,
        finPrevueLe: true,
        finReelleLe: true,
        agenceId: true,
        entite: true,
        proprietaireId: true,
        renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
      },
    }),
    db.mission.findMany({
      where: { ...dansLePerimetre, statut: "A_DEMARRER" },
      select: { candidatId: true, tjmVendu: true, coutJournalier: true, demarragePrevuLe: true, demarrageReelLe: true },
    }),
    db.besoin.findMany({
      where: {
        ...ACTIF,
        ...besoinsDeLaPortee,
        ...filtreBesoins(perimetreDeLAgence),
        statut: { in: STATUTS_BESOIN_ACTIFS },
      },
      select: SELECTION_TARIF_BESOIN,
    }),
    /**
     * Consultants du périmètre : ceux qui ont au moins une mission suivie ici.
     *
     * LA PORTÉE S'APPLIQUE ICI AUSSI, pour la même raison que l'agence juste
     * au-dessus. Sans elle, la colonne « intercontrat » du tableau « Par
     * entité » ne pouvait PAS varier : les deux marques recevaient le même
     * ensemble de consultants, donc le même taux, et la comparaison ne
     * comparait rien — un lecteur en concluait que le vivier est identique des
     * deux côtés, ce que le tableau était incapable de lui dire. Le filtre
     * d'agence, lui, était bien posé : c'est l'asymétrie qui trompait.
     *
     * Ce qui est borné, c'est l'ENSEMBLE des consultants comptés, jamais le
     * calcul de leur occupation : celui-ci porte toujours sur TOUTES leurs
     * missions (le `select` ci-dessous n'a aucun filtre de périmètre), parce
     * qu'un consultant pris ailleurs est pris pour tout le monde — règle 19.
     */
    db.candidat.findMany({
      where: {
        ...ACTIF,
        anonymiseLe: null,
        statut: "CONSULTANT",
        missions: {
          some: {
            ...ACTIF,
            ...besoinsDeLaPortee,
            ...filtreMissions(perimetreDeLAgence),
            ...agence,
          },
        },
      },
      select: {
        id: true,
        missions: {
          where: { ...ACTIF, statut: { in: ["A_DEMARRER", "EN_COURS", "TERMINEE"] } },
          select: {
            demarragePrevuLe: true,
            demarrageReelLe: true,
            finPrevueLe: true,
            finReelleLe: true,
            renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
          },
        },
      },
    }),
  ]);

  // Le coût CALCULÉ complète un coût vide, pour qui voit le salaire.
  const coutsCalcules = await coutsCalculesVisibles(
    [...enCours, ...aDemarrer].filter((mission) => mission.coutJournalier === null).map((mission) => mission.candidatId),
    contexte,
    maintenant,
  );
  const cumul = cumulerMarges(avecCoutCalcule(enCours, coutsCalcules));
  // Le CA prévisionnel inclut les missions « À démarrer » (section 3 bis) :
  // le client a dit oui, c'est du chiffre d'affaires engagé.
  const cumulAVenir = cumulerMarges(avecCoutCalcule(aDemarrer, coutsCalcules));

  // Fins de mission par palier : 30, 60, 90 jours.
  const finsParPalier = Object.fromEntries(PALIERS_ALERTE_FIN.map((palier) => [palier, 0]));
  for (const mission of enCours) {
    const fin = mission.finReelleLe ?? finQuiFaitFoi(mission);
    if (!fin) continue;
    // En jours de CALENDRIER : deux fois par an, un jour fait 23 ou 25
    // heures, et une fin « dans 30 jours » basculait d'un palier à l'autre
    // pour cette seule raison.
    const jours = joursEntre(maintenant, fin);
    // Le palier le plus serré qui s'applique : une fin à 20 jours compte
    // dans « 30 jours », pas dans les trois à la fois.
    const palier = [...PALIERS_ALERTE_FIN].sort((a, b) => a - b).find((seuil) => jours <= seuil);
    if (palier !== undefined && jours >= 0) finsParPalier[palier] += 1;
  }

  // Taux d'intercontrat : part des consultants du périmètre sans mission en
  // cours aujourd'hui. Calculé sur TOUTES leurs missions (règle 19).
  const libres = consultants.filter(
    (consultant) =>
      !consultant.missions.some((mission) => {
        const debut = mission.demarrageReelLe ?? mission.demarragePrevuLe;
        const fin = mission.finReelleLe ?? finQuiFaitFoi(mission);
        return debut <= maintenant && (fin === null || fin > maintenant);
      }),
  ).length;

  return {
    missionsEnCours: enCours.length,
    missionsADemarrer: aDemarrer.length,
    caParJour: cumul.tjmVendu,
    margeParJour: cumul.marge,
    missionsSansCout: cumul.sansCout,
    caAVenirParJour: cumulAVenir.tjmVendu,
    /** Démarrages prévus déjà passés, sans D+ enregistré. */
    demarragesEnRetard: aDemarrer.filter(
      (mission) => mission.demarrageReelLe === null && mission.demarragePrevuLe < maintenant,
    ).length,
    finsParPalier,
    consultants: consultants.length,
    enIntercontrat: libres,
    tauxIntercontrat: consultants.length === 0 ? 0 : Math.round((libres / consultants.length) * 100),
    besoinsActifs: besoinsActifs.length,
    pipelinePondere: pipelinePondere(besoinsActifs, await lirePonderations()),
  };
}

export type ChiffresPilotage = Awaited<ReturnType<typeof lireChiffres>>;

// -----------------------------------------------------------------------------
//  Le détail par personne, par agence, par entité
// -----------------------------------------------------------------------------

/**
 * Les mêmes chiffres, déclinés par ingénieur d'affaires du périmètre.
 *
 * C'est ce qui distingue l'écran du responsable d'agence de celui de son
 * équipe : les mêmes indicateurs, plus le détail de qui porte quoi.
 */
export async function lireDetailParPersonne(
  filtres: FiltresPilotage,
  contexte: Contexte,
  maintenant = new Date(),
) {
  const perimetre = await perimetreDe(contexte, { partages: false });

  const personnes = await db.utilisateur.findMany({
    where: perimetre.total ? { actif: true } : { id: { in: [...perimetre.utilisateurIds] }, actif: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: { id: true, prenom: true, nom: true, agence: { select: { id: true, nom: true } } },
  });

  // Une requête par personne : sur une organisation de quelques dizaines de
  // collaborateurs, c'est sans effet mesurable, et le code reste lisible.
  const lignes = await Promise.all(
    personnes.map(async (personne) => ({
      personne,
      chiffres: await lireChiffres({ ...filtres, proprietaireId: personne.id }, contexte, maintenant),
    })),
  );

  // On n'affiche pas les collaborateurs sans aucune activité de placement :
  // une liste de zéros masquerait les lignes qui comptent.
  return lignes.filter(
    ({ chiffres }) =>
      chiffres.missionsEnCours + chiffres.missionsADemarrer + chiffres.besoinsActifs > 0,
  );
}

/** Les mêmes chiffres, par agence : la comparaison que regarde la direction. */
export async function lireDetailParAgence(
  filtres: FiltresPilotage,
  contexte: Contexte,
  maintenant = new Date(),
) {
  const agences = await db.agence.findMany({
    where: { actif: true },
    orderBy: [{ entite: "asc" }, { nom: "asc" }],
    select: { id: true, nom: true, entite: true },
  });

  return Promise.all(
    agences.map(async (agence) => ({
      agence,
      chiffres: await lireChiffres({ ...filtres, agenceId: agence.id }, contexte, maintenant),
    })),
  );
}

/** Les mêmes chiffres, par entité : MISTRAL d'un côté, CONSULTING de l'autre. */
export async function lireDetailParEntite(
  filtres: FiltresPilotage,
  contexte: Contexte,
  maintenant = new Date(),
) {
  const entites: Portee[] = ["mistral", "consulting"];

  return Promise.all(
    entites.map(async (entite) => ({
      entite,
      chiffres: await lireChiffres({ ...filtres, portee: entite }, contexte, maintenant),
    })),
  );
}

// -----------------------------------------------------------------------------
//  Les actions du jour
// -----------------------------------------------------------------------------

/**
 * Ce qu'un ingénieur d'affaires doit traiter aujourd'hui : ses tâches dues ou
 * en retard, et ses RT en attente de réponse.
 *
 * SES tâches, pas celles de son équipe : c'est un écran d'action, pas de
 * pilotage. Un responsable voit les siennes ici et celles de son équipe dans
 * le détail par personne.
 */
export async function lireActionsDuJour(
  filtres: FiltresPilotage,
  contexte: Contexte,
  maintenant = new Date(),
) {
  const moi = filtres.proprietaireId ?? contexte.utilisateurId;
  if (!moi) return { taches: [], rtEnAttente: [], rendezVousAConclure: [] };

  const [taches, rtEnAttente, rendezVousAConclure] = await Promise.all([
    db.tache.findMany({
      where: {
        ...ACTIF,
        ...filtreTachesParPortee(filtres.portee),
        assigneAId: moi,
        statut: "A_FAIRE",
        echeanceLe: { lte: endOfDay(maintenant) },
      },
      orderBy: { echeanceLe: "asc" },
      take: 10,
      include: {
        contact: { select: { id: true, prenom: true, nom: true } },
        compte: { select: { id: true, nom: true } },
        besoin: { select: { id: true, titre: true } },
        candidat: { select: { id: true, prenom: true, nom: true } },
        assigneA: { select: { prenom: true, nom: true } },
      },
    }),
    db.positionnement.findMany({
      where: {
        ...ACTIF,
        etape: "RT",
        besoin: { is: { ...ACTIF, ...filtreBesoinsParPortee(filtres.portee) } },
        OR: [{ proprietaireId: moi }, { besoin: { is: { proprietaireId: moi } } }],
      },
      orderBy: { creeLe: "asc" },
      take: 10,
      include: {
        candidat: { select: { id: true, prenom: true, nom: true } },
        besoin: { select: { id: true, titre: true, compte: { select: { nom: true } } } },
      },
    }),
    // LOT 10a — LA RELANCE DU LENDEMAIN : « Ton RDV a-t-il eu lieu ? ». La
    // question ne se pose qu'à son auteur, jamais sur la journée d'un autre.
    moi === contexte.utilisateurId ? listerRendezVousAConclure(contexte, maintenant) : Promise.resolve([]),
  ]);

  return {
    taches,
    rtEnAttente: rtEnAttente.map((positionnement) => ({
      ...positionnement,
      // Même raison : ramener les deux bornes à minuit ne suffit pas si l'une
      // des journées de l'intervalle ne fait pas 24 heures. Le RT a sa date
      // depuis le lot 10a ; il peut avoir suivi l'envoi du CV de loin.
      joursDAttente: joursEntre(positionnement.rtLe ?? positionnement.creeLe, maintenant),
    })),
    rendezVousAConclure,
  };
}

export type ActionsDuJour = Awaited<ReturnType<typeof lireActionsDuJour>>;

// -----------------------------------------------------------------------------
//  Les chiffres financiers (lot 7)
// -----------------------------------------------------------------------------

/** Les colonnes dont les calculs financiers ont besoin, et pas une de plus. */
const CHAMPS_FACTURE = {
  statut: true,
  absenteDepuisLe: true,
  echeanceLe: true,
  montantHtCentimes: true,
  montantTtcCentimes: true,
  montantPayeCentimes: true,
  missionId: true,
} as const;

const CHAMPS_MISSION = {
  id: true,
  compteId: true,
  statut: true,
  tjmVendu: true,
  coutJournalier: true,
  demarragePrevuLe: true,
  demarrageReelLe: true,
  finPrevueLe: true,
  finReelleLe: true,
  renouvellements: {
    where: ACTIF,
    select: { prendEffetLe: true, finPrevueLe: true, tjmVendu: true, signeLe: true },
  },
  // Lot « Finance au jour et HNO » : les HNO suivent le CA et la marge.
  astreintesPlanifiees: true,
  majorationsHno: { select: { cote: true, type: true, mode: true, valeur: true } },
} as const;

/** Les lignes HNO d'un CRA, telles que la base les rend, en quantités par type. */
const SELECTION_HNO_CRA = { select: { type: true, quantiteCentiemes: true } } as const;
function quantitesHno(lignes: readonly { type: string; quantiteCentiemes: number }[] | undefined): QuantitesHno | undefined {
  if (!lignes || lignes.length === 0) return undefined;
  const quantites: QuantitesHno = {};
  for (const ligne of lignes) quantites[ligne.type as keyof QuantitesHno] = ligne.quantiteCentiemes;
  return quantites;
}

/**
 * La fenêtre d'un tableau de bord financier.
 *
 * EXPLICITE, SANS VALEUR PAR DÉFAUT, et c'est volontaire : « le chiffre
 * d'affaires » ne veut rien dire sans période, et un défaut implicite — le
 * mois ? l'année ? — produirait deux écrans annonçant deux montants sans que
 * personne ne sache lequel répond à sa question. Les fonctions
 * `bornesDuMoisDe` et `bornesDeLAnnee` donnent les deux fenêtres courantes.
 */
export type FiltresFinanciers = FiltresPilotage & {
  du: Date;
  au: Date;
  /**
   * Restreint aux affaires de ces comptes, et seulement à elles.
   *
   * UN SEUL MÉCANISME POUR QUATRE DIMENSIONS de l'explorateur — client, groupe
   * client, secteur, et demain ce qu'on voudra. C'est l'appelant qui sait
   * traduire « le groupe BNP » ou « le secteur banque » en une liste de
   * comptes ; ce service ne connaît que des identifiants. Quatre filtres
   * distincts auraient quadruplé la surface à relire à chaque ajout.
   *
   * COMME TOUS LES FILTRES, ILS RESTREIGNENT : un tableau vide ne rend rien,
   * il n'ouvre pas tout (règle 21). C'est exactement ce qu'il faut quand une
   * dimension n'a aucune valeur.
   */
  compteIds?: readonly string[] | null;
  /** Même mécanisme, côté consultants. */
  candidatIds?: readonly string[] | null;
  /**
   * LOT 10b — restreint aux affaires de ces personnes (une équipe du tableau
   * de bord), à l'intérieur du périmètre : un seul appel pour toute une
   * équipe, au lieu d'un par personne additionné ensuite.
   */
  utilisateurIds?: readonly string[] | null;
};

export type ChiffresFinanciers = {
  periode: { du: Date; au: Date; joursOuvres: number };

  /**
   * Lot 10a : cold calls, P+, RDV, besoins, CV envoyés, RT, R+ et D+ de la
   * période, comptés par `indicateurs.ts` — le seul endroit qui les compte.
   */
  activite: DecompteActivite;

  /** Ce qui est sorti en facture sur la période. */
  caFactureHtCentimes: number;
  caFactureTtcCentimes: number;
  facturesComptees: number;
  /**
   * Chiffre d'affaires facturé qu'aucune mission ne porte encore. `null` pour
   * qui n'a pas la lecture totale : dans un périmètre restreint ces factures
   * ne sont pas visibles, et afficher « 0 » laisserait croire qu'il n'y en a
   * pas. L'écran de rapprochement est là pour les traiter.
   */
  caNonAffecteHtCentimes: number | null;

  /** Ce qui a été travaillé, valorisé au TJM en vigueur. */
  caRealiseCentimes: number;
  joursProduitsCentiemes: number;
  joursNonVentilesCentiemes: number;
  craNonVentiles: Record<MotifNonVentile, number>;

  /** Ce que les missions en cours produiront d'ici leur fin prévue. */
  caPrevisionnelCentimes: number;
  /** Le pipeline pondéré des besoins ouverts, en euros par jour. */
  pipelinePondereParJour: number;

  margeTheoriqueCentimes: number;
  margeTheoriquePourcent: number | null;
  /** `null` sans le droit de voir les rémunérations (règle 19). */
  margeReelleCentimes: number | null;
  margeReellePourcent: number | null;
  moisSansCoutReel: number | null;

  encoursCentimes: number;
  encoursEchuCentimes: number;
  encoursParTranche: Record<string, number>;
  facturesEnRetard: number;
  retardLePlusAncienJours: number | null;
  dso: number | null;

  consultants: number;
  tauxOccupation: number | null;
  tjmMoyen: number | null;
  dureeMoyenneMissionJours: number | null;
  missionsTerminees: number;
  tauxRenouvellement: number | null;
  missionsAEcheance: number;
};

/** Les mêmes chiffres, lus sans les décomptes d'activité (`{ activite: false }`). */

export type ChiffresSansActivite = Omit<ChiffresFinanciers, "activite"> & { activite: null };

/**
 * L'option des écrans qui ne lisent que l'argent : comparaisons par agence,
 * société et personne de l'onglet Finance, CA des jauges, des objectifs et des
 * challenges. L'explorateur et l'API, eux, lisent l'activité.
 */
export const SANS_ACTIVITE = { activite: false } as const;

/**
 * Tous les chiffres financiers d'une période, pour un périmètre.
 *
 * UN SEUL APPEL, et c'est ce qui garantit la cohérence : les trois tableaux de
 * bord de l'étape suivante, l'explorateur d'indicateurs et l'API liront les
 * mêmes nombres, calculés une fois (règle 21).
 *
 * LA VENTILATION DES CRA EST CALCULÉE SUR TOUTES LES MISSIONS DU CONSULTANT,
 * puis le CA n'est compté que sur celles du périmètre. Les deux ne se
 * contredisent pas, c'est la règle 19 : savoir qu'un consultant avait DEUX
 * missions ce mois-là est une information RH, qui ne doit pas dépendre de qui
 * regarde — sinon un lecteur au périmètre étroit n'en verrait qu'une, croirait
 * la ventilation certaine, et s'attribuerait des jours travaillés chez un
 * autre client.
 */
/**
 * LA PORTE PUBLIQUE des chiffres financiers (API, serveur MCP) depuis le
 * lot 15 : `VOIR_FINANCE` d'abord. `lireChiffresFinanciers` reste le calcul
 * que relisent les objectifs, le variable et les challenges — chacun avec sa
 * propre règle de visibilité.
 */
export async function consulterChiffresFinanciers(
  filtres: FiltresFinanciers,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ChiffresFinanciers>> {
  const refus = refusSansFinance(contexte);
  if (refus) return refus;
  return reussite(await lireChiffresFinanciers(filtres, contexte, maintenant));
}

export async function lireChiffresFinanciers(
  filtres: FiltresFinanciers,
  contexte: Contexte,
  maintenant?: Date,
): Promise<ChiffresFinanciers>;
/**
 * SANS L'ACTIVITÉ (audit du 16/11/2026) : les décomptes d'activité ne servent
 * qu'à l'explorateur et à l'API, et les relire coûtait dix requêtes — dont un
 * balayage des échanges — à CHAQUE appel. L'onglet Finance, les jauges de CA
 * et leur courbe hebdomadaire en faisaient jusqu'à une dizaine par écran pour
 * n'en lire que le CA. Tous les autres chiffres sont calculés exactement de
 * la même façon ; `activite` vaut `null`, jamais un zéro qu'on pourrait
 * croire.
 */
export async function lireChiffresFinanciers(
  filtres: FiltresFinanciers,
  contexte: Contexte,
  maintenant: Date | undefined,
  options: { activite: false },
): Promise<ChiffresSansActivite>;
export async function lireChiffresFinanciers(
  filtres: FiltresFinanciers,
  contexte: Contexte,
  maintenant: Date = new Date(),
  options: { activite?: boolean } = {},
): Promise<ChiffresFinanciers | ChiffresSansActivite> {
  const avecActivite = options.activite !== false;
  const perimetreComplet = await perimetreDe(contexte, { partages: false });
  const restreint = perimetreRestreint(perimetreComplet, filtres.proprietaireId);
  const perimetre = filtres.utilisateurIds ? intersection(restreint, filtres.utilisateurIds) : restreint;
  const voitLesCouts = peutVoirCouts(contexte);
  // LES FACTURES NON AFFECTÉES n'ont ni mission ni société : on ne sait pas
  // laquelle elles concernent. Depuis le lot 9d, seul le périmètre TOTAL —
  // portée groupe ET rattachement au Groupe — les voit (règle 32) : un
  // Directeur Mistral ne lit pas le chiffre d'affaires non affecté de
  // Consulting.
  const voitTout = perimetreComplet.total;

  const surLaPeriode = { gte: filtres.du, lte: filtres.au };
  const moisDeLaPeriode = moisEntre(filtres.du, filtres.au);
  // `compteIds` et `candidatIds` s'AJOUTENT au périmètre : ils le croisent,
  // ils ne le remplacent pas (règle 21).
  const surLesComptes = filtres.compteIds ? { compteId: { in: [...filtres.compteIds] } } : {};
  const surLesConsultants = filtres.candidatIds
    ? { candidatId: { in: [...filtres.candidatIds] } }
    : {};

  const missionsDuPerimetre = {
    ...ACTIF,
    ...filtreBesoinsParPortee(filtres.portee),
    ...(filtres.agenceId ? { agenceId: filtres.agenceId } : {}),
    ...filtreMissions(perimetre),
    ...surLesComptes,
    ...surLesConsultants,
  };

  // LOT 10a : les décomptes d'activité de la même période, dans le même
  // périmètre et sous les mêmes filtres — c'est ce qui permet à
  // l'explorateur de les découper comme le CA, sans rien agréger lui-même.
  const activite = !avecActivite
    ? null
    : lireEvenementsActivite(perimetre, {
        debut: filtres.du,
        fin: filtres.au,
        portee: filtres.portee,
        agenceId: filtres.agenceId,
        nature: filtres.nature,
        compteIds: filtres.compteIds,
        candidatIds: filtres.candidatIds,
      });

  const [factures, nonAffectees, missions, consultants] = await Promise.all([
    /**
     * LE PÉRIMÈTRE D'UNE FACTURE PASSE PAR SA MISSION, et c'est le MÊME filtre
     * que celui des missions — pas une clause reconstruite à côté.
     *
     * Les deux ont d'abord été écrits séparément, et la seconde version a
     * oublié les restrictions par compte et par consultant : l'explorateur
     * affichait alors le même chiffre d'affaires en face de chaque client. Un
     * filtre dupliqué finit toujours par diverger ; celui-ci n'existe plus
     * qu'une fois.
     *
     * Conséquence voulue : `mission: { is: … }` est FAUX quand il n'y a pas de
     * mission, donc une facture non rapprochée n'entre dans aucun périmètre —
     * exactement la règle d'une fiche sans propriétaire (règle 17). Elle est
     * comptée à part, juste en dessous.
     */
    db.factureClient.findMany({
      where: {
        absenteDepuisLe: null,
        emiseLe: surLaPeriode,
        mission: { is: missionsDuPerimetre },
      },
      select: CHAMPS_FACTURE,
    }),
    // Les factures que personne ne porte encore : une requête à part, et
    // seulement pour qui a la lecture totale.
    voitTout
      ? db.factureClient.findMany({
          where: {
            absenteDepuisLe: null,
            emiseLe: surLaPeriode,
            missionId: null,
            // Une facture non rapprochée n'a pas de mission, donc pas
            // d'agence ni d'entité : seul le compte permet de la restreindre.
            // Un découpage par consultant n'en montre donc aucune, et c'est
            // juste — on ne sait pas qui l'a produite.
            ...surLesComptes,
            ...(filtres.candidatIds ? { id: { in: [] } } : {}),
          },
          select: CHAMPS_FACTURE,
        })
      : Promise.resolve([]),
    db.mission.findMany({ where: missionsDuPerimetre, select: CHAMPS_MISSION }),
    // Les consultants du périmètre : ceux dont au moins une mission y est
    // suivie. Avec TOUTES leurs missions, pour la ventilation (règle 19).
    db.candidat.findMany({
      where: {
        ...ACTIF,
        anonymiseLe: null,
        statut: "CONSULTANT",
        missions: { some: missionsDuPerimetre },
      },
      select: { id: true, missions: { where: ACTIF, select: CHAMPS_MISSION } },
    }),
  ]);

  const consultantIds = consultants.map((consultant) => consultant.id);

  const [cra, couts, besoinsActifs] = await Promise.all([
    consultantIds.length === 0
      ? Promise.resolve([])
      : db.craMensuel.findMany({
          where: { candidatId: { in: consultantIds }, mois: { in: moisDeLaPeriode } },
          select: {
            mois: true,
            candidatId: true,
            quantiteCentiemes: true,
            unite: true,
            statut: true, missionId: true,
            sourceExterne: true,
            hno: SELECTION_HNO_CRA,
          },
        }).then(sansCraEnDouble),
    // LE COÛT RÉEL NE SE LIT MÊME PAS sans le droit : masquer après coup
    // laisserait le chiffre traverser le serveur et, un jour, un journal
    // d'erreur (règle 19).
    !voitLesCouts || consultantIds.length === 0
      ? Promise.resolve([])
      : db.coutConsultant.findMany({
          where: { candidatId: { in: consultantIds }, mois: { in: moisDeLaPeriode } },
          select: { candidatId: true, mois: true, coutCentimes: true },
        }),
    db.besoin.findMany({
      where: {
        ...ACTIF,
        ...filtreBesoinsParPortee(filtres.portee),
        ...filtreBesoins(perimetre),
        ...surLesComptes,
        // Un besoin n'a pas de consultant : découper le pipeline par
        // consultant n'a pas de sens, et rendre zéro est la bonne réponse.
        ...(filtres.candidatIds ? { id: { in: [] } } : {}),
        statut: { in: STATUTS_BESOIN_ACTIFS },
      },
      select: SELECTION_TARIF_BESOIN,
    }),
  ]);

  // Le coût CALCULÉ complète un coût vide, pour qui voit le salaire
  // (corrections terrain V1) — c'est le coût de repli de la marge.
  const coutsCalcules = voitLesCouts
    ? await coutsCalculesVisibles(consultantIds, contexte, maintenant)
    : new Map<string, number>();

  // Chaque CRA est ventilé sur TOUTES les missions de son consultant…
  const missionsParConsultant = new Map(
    consultants.map((consultant) => [
      consultant.id,
      avecCoutCalcule(
        consultant.missions.map((mission) => ({ ...mission, candidatId: consultant.id })),
        coutsCalcules,
      ),
    ]),
  );
  const idsDuPerimetre = new Set(missions.map((mission) => mission.id));

  const ventiles = cra
    .map((ligne) =>
      ventilerCra({ ...ligne, hno: quantitesHno(ligne.hno) }, missionsParConsultant.get(ligne.candidatId ?? "") ?? []),
    )
    // … puis le CA ne retient que les missions du périmètre. Une ligne
    // ventilée hors périmètre n'est pas « non ventilée » : elle n'est
    // simplement pas à nous, et elle sort du calcul sans être signalée.
    .filter((ligne) => ligne.mission === null || idsDuPerimetre.has(ligne.mission.id));

  const heuresParJourCentiemes = (await lireHeuresParJour())(moisDe(filtres.au));
  const realise = caRealise(ventiles, { heuresParJourCentiemes });
  const marges = calculerMarges(ventiles, couts, { heuresParJourCentiemes });
  const facture = caFacture(factures);
  const encours = encoursClient(factures, maintenant);
  const joursOuvres = joursOuvresEntre(filtres.du, filtres.au, await lireCalendrier());

  // Le prévisionnel part de MAINTENANT : ce qui est déjà travaillé est du
  // réalisé, pas du prévisionnel, et les additionner compterait deux fois.
  const previsionnel = caPrevisionnel(missions, {
    du: maintenant > filtres.du ? maintenant : filtres.du,
    au: filtres.au,
  });

  const duree = dureeMoyenneMission(missions);
  const renouvellement = tauxRenouvellement(missions, { du: filtres.du, au: filtres.au });

  return {
    periode: { du: filtres.du, au: filtres.au, joursOuvres },

    caFactureHtCentimes: facture.htCentimes,
    caFactureTtcCentimes: facture.ttcCentimes,
    facturesComptees: facture.nombre,
    caNonAffecteHtCentimes: voitTout ? caFacture(nonAffectees).htCentimes : null,

    caRealiseCentimes: realise.centimes,
    joursProduitsCentiemes: realise.joursCentiemes,
    joursNonVentilesCentiemes: realise.joursNonVentilesCentiemes,
    craNonVentiles: realise.nonVentiles,

    caPrevisionnelCentimes: previsionnel.centimes,
    pipelinePondereParJour: pipelinePondere(besoinsActifs, await lirePonderations()),

    margeTheoriqueCentimes: marges.theoriqueCentimes,
    margeTheoriquePourcent: marges.theoriquePourcent,
    margeReelleCentimes: voitLesCouts ? marges.reelleCentimes : null,
    margeReellePourcent: voitLesCouts ? marges.reellePourcent : null,
    moisSansCoutReel: voitLesCouts ? marges.moisSansCoutReel : null,

    encoursCentimes: encours.totalCentimes,
    encoursEchuCentimes: encours.echuCentimes,
    encoursParTranche: encours.parTranche,
    facturesEnRetard: encours.facturesEnRetard,
    retardLePlusAncienJours: encours.plusAncienJours,
    // Le nombre de jours de la période, bornes incluses : « du 1er au
    // 31 octobre » en compte 31, pas 30.
    dso: dso(encours.totalCentimes, facture.ttcCentimes, joursEntre(filtres.du, filtres.au) + 1),

    consultants: consultants.length,
    // Les jours NON ventilés comptent dans l'occupation : ils ont bien été
    // travaillés, on ne sait simplement pas pour quel client.
    tauxOccupation: tauxOccupation(
      realise.joursCentiemes + realise.joursNonVentilesCentiemes,
      joursOuvres,
      consultants.length,
    ),
    tjmMoyen: tjmMoyen(ventiles),
    dureeMoyenneMissionJours: duree.jours,
    missionsTerminees: duree.nombre,
    tauxRenouvellement: renouvellement.pourcent,
    missionsAEcheance: renouvellement.aEcheance,

    activite: activite ? decompterActivite(await activite) : null,
  } as ChiffresFinanciers | ChiffresSansActivite;
}

// -----------------------------------------------------------------------------
//  La marge RÉELLE du périmètre (lot « Objectifs : cohérence »)
// -----------------------------------------------------------------------------

export type MargeReelle =
  | { visible: false }
  | {
      visible: true;
      /** Dernier jour compté : la fin du dernier mois clos, ou `null` s'il n'y en a aucun. */
      arreteAu: Date | null;
      parPersonne: Map<string, { caFactureCentimes: number; coutsCentimes: number; manquants: CoutManquant[] }>;
    };

/**
 * CA FACTURÉ − COÛT RÉEL DES CONSULTANTS, INTERCONTRAT COMPRIS, par porteur
 * (définition : `docs/VISION.md`, section 4 bis ; imputation :
 * `imputerCoutsReels`). C'est l'objectif de marge — la marge THÉORIQUE et
 * l'ancienne « marge réelle » de `lireChiffresFinanciers` (CA réalisé, sans
 * intercontrat) restent des indicateurs à part.
 *
 * ARRÊTÉE AU DERNIER MOIS CLOS : la paie du mois en cours n'existe pas
 * encore, et la compter vide ferait une marge de 100 %. La période en cours
 * se lit donc « à fin octobre », jamais en partiel silencieux.
 *
 * DEUX CONDITIONS, comme tout coût (règle 19) : la permission de voir les
 * coûts, et le périmètre de qui regarde — sans les accès partagés (règle 32).
 * Sans la permission, rien n'est lu : masquer après coup laisserait le
 * chiffre traverser le serveur.
 */
export async function lireMargeReelle(
  filtres: { du: Date; au: Date; utilisateurIds: readonly string[]; portee?: Portee },
  contexte: Contexte,
  maintenant = new Date(),
): Promise<MargeReelle> {
  if (!peutVoirCouts(contexte)) return { visible: false };
  const perimetre = intersection(await perimetreDe(contexte, { partages: false }), filtres.utilisateurIds);
  return calculerMargeReelle({ ...filtres, perimetre }, maintenant);
}

/**
 * LE CALCUL de la marge réelle, sans contrôle d'accès : `lireMargeReelle`
 * décide qui la VOIT, et le variable (`services/variables.ts`) la calcule
 * pour le périmètre d'une personne quel que soit qui regarde — sa prime ne
 * peut pas dépendre du lecteur. Un seul calcul pour les deux (règle 21).
 * Hors du catalogue d'API : sans contexte, il n'applique aucun droit.
 */
/**
 * VARIABLE SANS CRA (décision de Louis du 08/12/2026) : le variable passe les
 * jours qu'il retient — corrigés, CRA, factures, sinon théoriques — et la
 * marge se calcule SUR CES JOURS : CA = jours × TJM en vigueur, coût = ces
 * mêmes jours × le coût journalier, faute de paie. Fourni par
 * `services/jours-variable.ts`, en paramètre pour ne pas créer de cycle.
 */
export type JoursDuVariablePourMarge = (
  missions: readonly MissionPourJoursVariable[],
) => Promise<Map<string, readonly { mois: Mois; centiemes: number }[]>>;
export type MissionPourJoursVariable = {
  id: string;
  candidatId: string;
  statut: string;
  demarrageReelLe: Date | null;
  finReelleLe: Date | null;
  tauxOccupation: number | null;
  tjmVendu: number;
  renouvellements: readonly { prendEffetLe: Date; tjmVendu: number | null; signeLe: Date | null; finPrevueLe?: Date | null }[];
};

export async function calculerMargeReelle(
  filtres: { du: Date; au: Date; utilisateurIds: readonly string[]; portee?: Portee; perimetre: Perimetre },
  maintenant = new Date(),
  joursDuVariable?: JoursDuVariablePourMarge,
): Promise<MargeReelle & { visible: true }> {
  const finDernierMoisClos = bornesDuMois(decalerMois(moisDe(maintenant), -1)).fin;
  const arreteAu = filtres.au < finDernierMoisClos ? filtres.au : finDernierMoisClos;
  if (arreteAu < filtres.du) return { visible: true, arreteAu: null, parPersonne: new Map() };

  const perimetre = filtres.perimetre;
  const missionsDuPerimetre = {
    ...ACTIF,
    ...(filtres.portee ? filtreBesoinsParPortee(filtres.portee) : {}),
    ...filtreMissions(perimetre),
  };
  const mois = moisEntre(filtres.du, arreteAu);

  const [factures, consultants] = await Promise.all([
    db.factureClient.findMany({
      where: { absenteDepuisLe: null, emiseLe: { gte: filtres.du, lte: arreteAu }, mission: { is: missionsDuPerimetre } },
      select: { ...CHAMPS_FACTURE, mission: { select: { proprietaireId: true } } },
    }),
    // Les consultants dont une mission est dans le périmètre, avec TOUTES leurs
    // missions démarrées : la mission de référence d'un mois peut être portée
    // par quelqu'un d'autre, et alors le coût n'est pas à nous.
    db.candidat.findMany({
      where: {
        anonymiseLe: null,
        missions: {
          some: { ...missionsDuPerimetre, demarrageReelLe: { not: null }, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } },
        },
      },
      select: {
        id: true,
        prenom: true,
        nom: true,
        typeContrat: true,
        propositionContrat: true,
        salaireAnnuelCentimes: true,
        propositionTjm: true,
        missions: {
          where: { ...ACTIF, demarrageReelLe: { not: null }, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } },
          select: {
            proprietaireId: true,
            demarrageReelLe: true,
            finReelleLe: true,
            coutJournalier: true,
            majorationsHno: { select: { cote: true, type: true, mode: true, valeur: true } },
          },
        },
      },
    }),
  ]);
  const ids = consultants.map((consultant) => consultant.id);

  const [paie, saisis, cra, versionsParametres, historiqueSalaires] = await Promise.all([
    // Les mois APRÈS la période aussi : une paie ultérieure prouve qu'un
    // consultant en intercontrat est toujours salarié.
    db.coutConsultant.findMany({
      where: { candidatId: { in: ids }, mois: { gte: decalerMois(mois[0], -1) } },
      select: { candidatId: true, mois: true, coutCentimes: true },
    }),
    // Lot « Variable » : les coûts SAISIS à la main, pour les mois que la paie
    // ne couvre pas. La paie l'emporte toujours : c'est elle qui fait foi.
    db.coutSaisi.findMany({
      where: { candidatId: { in: ids }, mois: { gte: decalerMois(mois[0], -1) } },
      select: { candidatId: true, mois: true, coutCentimes: true },
    }),
    db.craMensuel
      .findMany({
        where: { candidatId: { in: ids }, mois: { in: mois } },
        select: { candidatId: true, mois: true, quantiteCentiemes: true, statut: true, missionId: true, sourceExterne: true, hno: SELECTION_HNO_CRA },
      })
      .then(sansCraEnDouble),
    // Corrections terrain V1 (décision du 02/12/2026) : à défaut de paie et de
    // coût saisi, le coût CALCULÉ — avec les paramètres et le salaire de CE
    // mois-là, pour qu'aucun changement ultérieur ne refasse un mois passé.
    lireVersionsParametresFinanciers(),
    db.journalModification.findMany({
      where: { objet: "CANDIDAT", objetId: { in: ids }, champ: "salaireAnnuelCentimes" },
      select: { objetId: true, nouvelleValeur: true, creeLe: true },
    }),
  ]);

  const salaires = new Map<string, { le: Date; centimes: number | null }[]>();
  for (const ligne of historiqueSalaires) {
    const valeur = ligne.nouvelleValeur === null ? null : Number(ligne.nouvelleValeur);
    salaires.set(ligne.objetId, [
      ...(salaires.get(ligne.objetId) ?? []),
      { le: ligne.creeLe, centimes: valeur !== null && Number.isInteger(valeur) ? valeur : null },
    ]);
  }
  const parId = new Map(consultants.map((consultant) => [consultant.id, consultant]));
  const coutJournalierCalcule = (candidatId: string, leMois: Mois): number | null => {
    const consultant = parId.get(candidatId);
    if (!consultant) return null;
    const { debut, fin } = bornesDuMois(leMois);
    const cout = coutJournalierDe(
      {
        ...consultant,
        salaireAnnuelCentimes: salaireAuMois(salaires.get(candidatId) ?? [], consultant.salaireAnnuelCentimes, fin),
      },
      parametresPourLeMois(versionsParametres, cleJour(debut)),
    );
    return cout.connu ? cout.centimes : null;
  };

  const payes = new Set(paie.map((cout) => `${cout.candidatId}:${cout.mois}`));
  const couts = [...paie, ...saisis.filter((cout) => !payes.has(`${cout.candidatId}:${cout.mois}`))];

  const porteurs = new Set(filtres.utilisateurIds);
  // Le variable : CA et jours viennent des jours qu'il retient (voir plus haut).
  const parJours = joursDuVariable ? await margeSurLesJoursDuVariable(missionsDuPerimetre, mois, porteurs, joursDuVariable) : null;
  const craEffectifs = parJours
    ? [
        ...cra,
        ...parJours.cra.filter((ligne) => !cra.some((c) => c.candidatId === ligne.candidatId && c.mois === ligne.mois && c.statut === "VALIDE")),
      ]
    : cra;
  const imputes = imputerCoutsReels({
    consultants: consultants.map((consultant) => ({
      id: consultant.id,
      nom: nomComplet(consultant.prenom, consultant.nom),
      remuneration: remunerationDe(consultant.propositionContrat ?? consultant.typeContrat),
      missions: consultant.missions.map((mission) => ({ ...mission, demarrageReelLe: mission.demarrageReelLe as Date })),
    })),
    mois,
    couts,
    cra: craEffectifs.map((ligne) => ({ ...ligne, hno: "hno" in ligne ? quantitesHno(ligne.hno) : undefined })),
    porteurs,
    coutJournalierCalcule,
    heuresParJour: await lireHeuresParJour(),
  });

  const parPersonne = new Map<string, { caFactureCentimes: number; coutsCentimes: number; manquants: CoutManquant[] }>();
  for (const id of filtres.utilisateurIds) {
    const impute = imputes.get(id);
    parPersonne.set(id, {
      caFactureCentimes: 0,
      coutsCentimes: impute?.coutsCentimes ?? 0,
      manquants: impute?.manquants ?? [],
    });
  }
  if (parJours) {
    for (const [porteur, centimes] of parJours.caParPorteur) {
      if (parPersonne.has(porteur)) parPersonne.get(porteur)!.caFactureCentimes += centimes;
    }
    return { visible: true, arreteAu, parPersonne };
  }
  for (const facture of factures) {
    const porteur = facture.mission?.proprietaireId;
    if (!porteur || !parPersonne.has(porteur)) continue;
    parPersonne.get(porteur)!.caFactureCentimes += caFacture([facture]).htCentimes;
  }
  return { visible: true, arreteAu, parPersonne };
}

/**
 * La marge du variable sur ses jours : le CA de chaque porteur (jours × TJM en
 * vigueur le dernier jour du mois) et, par consultant et par mois, des jours
 * « validés » qui tiennent lieu de CRA pour le coût. Un mois sans aucun jour
 * ne compte rien.
 */
async function margeSurLesJoursDuVariable(
  missionsDuPerimetre: Prisma.MissionWhereInput,
  mois: readonly Mois[],
  porteurs: ReadonlySet<string>,
  joursDuVariable: JoursDuVariablePourMarge,
): Promise<{ caParPorteur: Map<string, number>; cra: { candidatId: string; mois: Mois; quantiteCentiemes: number; statut: string; missionId: string }[] }> {
  const missions = await db.mission.findMany({
    orderBy: { id: "asc" },
    where: { ...missionsDuPerimetre, demarrageReelLe: { not: null }, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } },
    select: {
      id: true,
      candidatId: true,
      proprietaireId: true,
      statut: true,
      demarrageReelLe: true,
      finReelleLe: true,
      tauxOccupation: true,
      tjmVendu: true,
      renouvellements: { where: ACTIF, select: { prendEffetLe: true, finPrevueLe: true, tjmVendu: true, signeLe: true } },
    },
  });
  const jours = await joursDuVariable(missions);
  const dansLaPeriode = new Set(mois);
  const caParPorteur = new Map<string, number>();
  const parConsultant = new Map<string, { candidatId: string; mois: Mois; quantiteCentiemes: number; statut: string; missionId: string }>();
  for (const mission of missions) {
    for (const ligne of jours.get(mission.id) ?? []) {
      if (!dansLaPeriode.has(ligne.mois)) continue;
      if (mission.proprietaireId && porteurs.has(mission.proprietaireId)) {
        const tjm = tjmEnVigueur(mission, bornesDuMois(ligne.mois).fin);
        caParPorteur.set(mission.proprietaireId, (caParPorteur.get(mission.proprietaireId) ?? 0) + caDunJour(tjm, ligne.centiemes));
      }
      const cle = `${mission.candidatId}:${ligne.mois}`;
      const deja = parConsultant.get(cle);
      parConsultant.set(cle, {
        candidatId: mission.candidatId,
        mois: ligne.mois,
        quantiteCentiemes: (deja?.quantiteCentiemes ?? 0) + ligne.centiemes,
        statut: "VALIDE",
        missionId: deja?.missionId ?? mission.id,
      });
    }
  }
  return { caParPorteur, cra: [...parConsultant.values()] };
}

// -----------------------------------------------------------------------------
//  Les mêmes chiffres, déclinés
// -----------------------------------------------------------------------------
//
//  TROIS DÉCLINAISONS, UNE SEULE SOURCE. Chacune rappelle
//  `lireChiffresFinanciers` avec un filtre de plus — comme `lireDetailParAgence`
//  le fait depuis le lot 5 pour les chiffres du placement. Une requête groupée
//  serait plus rapide ; elle finirait par afficher un total d'agence qui ne
//  tombe pas sur le total du groupe, et personne ne saurait lequel croire
//  (règle 21).
//
//  LES FILTRES S'AJOUTENT AU PÉRIMÈTRE, ils ne l'élargissent jamais : un
//  responsable d'agence qui ouvre la comparaison des agences ne voit que celles
//  où il a des missions. C'est `lireChiffresFinanciers` qui s'en charge, et ces
//  trois fonctions n'ont donc rien à vérifier elles-mêmes.
// -----------------------------------------------------------------------------

/** Les chiffres financiers, agence par agence : la comparaison de la direction. */
export async function lireFinancesParAgence(
  filtres: FiltresFinanciers,
  contexte: Contexte,
  maintenant = new Date(),
) {
  // Lot 15 : la finance est réservée (`VOIR_FINANCE`).
  if (!voitLaFinance(contexte)) return [];
  const agences = await db.agence.findMany({
    where: { actif: true },
    orderBy: [{ entite: "asc" }, { nom: "asc" }],
    select: { id: true, nom: true, entite: true },
  });

  return Promise.all(
    agences.map(async (agence) => ({
      agence,
      chiffres: await lireChiffresFinanciers(
        { ...filtres, agenceId: agence.id },
        contexte,
        maintenant,
        SANS_ACTIVITE,
      ),
    })),
  );
}

/** Les mêmes, par entité : MISTRAL d'un côté, CONSULTING de l'autre. */
export async function lireFinancesParEntite(
  filtres: FiltresFinanciers,
  contexte: Contexte,
  maintenant = new Date(),
) {
  // Lot 15 : la finance est réservée (`VOIR_FINANCE`).
  if (!voitLaFinance(contexte)) return [];
  const entites: Portee[] = ["mistral", "consulting"];

  return Promise.all(
    entites.map(async (entite) => ({
      entite,
      chiffres: await lireChiffresFinanciers({ ...filtres, portee: entite }, contexte, maintenant, SANS_ACTIVITE),
    })),
  );
}

/**
 * Les mêmes, par ingénieur d'affaires du périmètre : ce qui distingue l'écran
 * d'un responsable d'agence de celui de son équipe.
 *
 * ON N'AFFICHE PAS LES COLLABORATEURS SANS CHIFFRE, comme
 * `lireDetailParPersonne` : une liste de zéros masquerait les lignes qui
 * comptent.
 */
export async function lireFinancesParPersonne(
  filtres: FiltresFinanciers,
  contexte: Contexte,
  maintenant = new Date(),
) {
  // Lot 15 : la finance est réservée (`VOIR_FINANCE`).
  if (!voitLaFinance(contexte)) return [];
  const perimetre = await perimetreDe(contexte, { partages: false });

  const personnes = await db.utilisateur.findMany({
    where: perimetre.total
      ? { actif: true }
      : { id: { in: [...perimetre.utilisateurIds] }, actif: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: { id: true, prenom: true, nom: true, agence: { select: { nom: true } } },
  });

  const lignes = await Promise.all(
    personnes.map(async (personne) => ({
      personne,
      chiffres: await lireChiffresFinanciers(
        { ...filtres, proprietaireId: personne.id },
        contexte,
        maintenant,
        SANS_ACTIVITE,
      ),
    })),
  );

  return lignes.filter(
    ({ chiffres }) =>
      chiffres.caFactureHtCentimes > 0 ||
      chiffres.caRealiseCentimes > 0 ||
      chiffres.encoursCentimes > 0,
  );
}

export type ClientChiffre = {
  compteId: string;
  nom: string;
  htCentimes: number;
  resteCentimes: number;
  factures: number;
};

/**
 * Les clients qui pèsent le plus, sur la période.
 *
 * LA RÉPARTITION SE FAIT EN MÉMOIRE, à partir des MÊMES factures et avec la
 * MÊME fonction de total (`caFacture`) que le chiffre global. Un `groupBy` SQL
 * serait plus court, mais il faudrait y recopier la règle « ni brouillon, ni
 * annulée, ni absente » — et le jour où cette règle change, le top clients
 * cesserait discrètement de correspondre au CA affiché juste au-dessus.
 *
 * LES FACTURES NON RAPPROCHÉES N'Y SONT PAS : elles n'ont pas de compte. Leur
 * montant se lit dans « CA non affecté », et l'écran renvoie vers
 * « À rapprocher ».
 */
export async function lireTopClients(
  filtres: FiltresFinanciers,
  contexte: Contexte,
  maintenant = new Date(),
  limite = 5,
): Promise<ClientChiffre[]> {
  if (!voitLaFinance(contexte)) return [];
  const perimetreComplet = await perimetreDe(contexte, { partages: false });
  const perimetre = perimetreRestreint(perimetreComplet, filtres.proprietaireId);

  const factures = await db.factureClient.findMany({
    where: {
      absenteDepuisLe: null,
      emiseLe: { gte: filtres.du, lte: filtres.au },
      mission: {
        is: {
          ...ACTIF,
          ...filtreBesoinsParPortee(filtres.portee),
          ...(filtres.agenceId ? { agenceId: filtres.agenceId } : {}),
          ...filtreMissions(perimetre),
          ...(filtres.compteIds ? { compteId: { in: [...filtres.compteIds] } } : {}),
        },
      },
    },
    select: {
      compteId: true,
      compte: { select: { nom: true } },
      statut: true,
      absenteDepuisLe: true,
      echeanceLe: true,
      montantHtCentimes: true,
      montantTtcCentimes: true,
      montantPayeCentimes: true,
      missionId: true,
    },
  });

  const parCompte = new Map<string, { nom: string; lignes: typeof factures }>();
  for (const facture of factures) {
    if (!facture.compteId) continue;
    const connu = parCompte.get(facture.compteId);
    if (connu) connu.lignes.push(facture);
    else parCompte.set(facture.compteId, { nom: facture.compte?.nom ?? "—", lignes: [facture] });
  }

  return [...parCompte.entries()]
    .map(([compteId, groupe]) => {
      const total = caFacture(groupe.lignes);
      const encours = encoursClient(groupe.lignes, maintenant);
      return {
        compteId,
        nom: groupe.nom,
        htCentimes: total.htCentimes,
        resteCentimes: encours.totalCentimes,
        factures: total.nombre,
      };
    })
    .filter((client) => client.htCentimes > 0)
    .sort((a, b) => b.htCentimes - a.htCentimes)
    .slice(0, limite);
}

// -----------------------------------------------------------------------------
//  Le coût CALCULÉ dans les tableaux de bord (corrections terrain V1)
// -----------------------------------------------------------------------------

/**
 * LE COÛT JOURNALIER CALCULÉ de chaque consultant, en EUROS par jour — l'unité
 * des coûts saisis sur une mission (règle 21) —, pour les seuls consultants
 * dont qui regarde voit le salaire (décision de Louis du 02/12/2026, règle 19).
 * Un coût calculé dit presque le salaire : pour les autres, la mission reste
 * « coût non renseigné », jamais un zéro.
 *
 * Le VARIABLE prend le même coût (saisi, sinon calculé), mais par son propre
 * chemin : `calculerMargeReelle` ne dépend pas de qui regarde, et calcule
 * chaque mois avec les paramètres et le salaire de CE mois-là.
 */
async function coutsCalculesVisibles(
  candidatIds: readonly string[],
  contexte: Contexte,
  maintenant: Date,
): Promise<Map<string, number>> {
  const couts = new Map<string, number>();
  if (candidatIds.length === 0) return couts;
  const visibilite = await visibiliteFinanciereDe(contexte);
  if (!visibilite.permise) return couts;

  const ids = [...new Set(candidatIds)];
  const [personnes, porteurs, parametres] = await Promise.all([
    db.candidat.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        proprietaireId: true,
        propositionContrat: true,
        typeContrat: true,
        salaireAnnuelCentimes: true,
        propositionTjm: true,
      },
    }),
    porteursDesMissionsActives(ids),
    parametresFinanciersAu(maintenant),
  ]);
  for (const personne of personnes) {
    if (!visibilite.pour({ proprietaireId: personne.proprietaireId, porteursDeMissions: porteurs.get(personne.id) ?? [] })) {
      continue;
    }
    const cout = coutJournalierDe(personne, parametres);
    // À l'euro près, comme un coût saisi : c'est l'unité des marges agrégées.
    if (cout.connu) couts.set(personne.id, Math.round(cout.centimes / 100));
  }
  return couts;
}

/** Les missions, leur coût vide complété par le coût calculé quand on le voit. */
function avecCoutCalcule<T extends { candidatId: string; coutJournalier: number | null }>(
  missions: readonly T[],
  couts: ReadonlyMap<string, number>,
): T[] {
  return missions.map((mission) =>
    mission.coutJournalier === null && couts.has(mission.candidatId)
      ? { ...mission, coutJournalier: couts.get(mission.candidatId)! }
      : mission,
  );
}

// -----------------------------------------------------------------------------
//  Le coût et la marge d'UNE mission (corrections terrain V1, point 8)
// -----------------------------------------------------------------------------

export type CoutEtMargeMission =
  | {
      /** Le coût journalier, en centimes, et d'où il vient. */
      cout: CoutJournalier & { connu: true };
      /** « SAISI » : posé à la main sur la mission ; sinon calculé. */
      saisi: boolean;
      /** Marge en centimes par jour, et en pour cent du TJM vendu. */
      marge: { parJourCentimes: number; pourcent: number | null };
    }
  | { cout: null; reserve: true }
  | { cout: null; reserve: false; raison: string };

/**
 * LE COÛT ET LA MARGE D'UNE MISSION, pour sa fiche. Écrit ICI, une fois
 * (règle 21) ; la marge elle-même vient de `calculerMarge` (règle 18), le coût
 * du calcul pur des paramètres financiers (`coutJournalierDe`, point 4).
 *
 *   · Un coût SAISI sur la mission prime : c'est une décision, et il se voit
 *     comme avant, dans le périmètre de la mission (règle 18).
 *   · Sinon le coût se CALCULE — salaire et paramètres pour un salarié, TJM
 *     d'achat pour un freelance. Ce coût dit presque le salaire : il ne se
 *     montre qu'à qui voit ce salaire (`visibiliteFinanciere`, règle 19 —
 *     porteur de la mission et sa ligne compris, point 5). Les autres lisent
 *     « réservé », jamais un zéro.
 *
 * `null` pour une mission qu'on ne peut pas lire, ou dont les chiffres sont
 * masqués par un accès partagé (règle 32) : c'est la fiche qui le dit.
 */
export async function lireCoutEtMargeMission(
  missionId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<CoutEtMargeMission | null> {
  const mission = await db.mission.findUnique({
    where: { id: missionId },
    select: {
      tjmVendu: true,
      coutJournalier: true,
      proprietaireId: true,
      entite: true,
      compteId: true,
      candidat: {
        select: {
          id: true,
          proprietaireId: true,
          propositionContrat: true,
          typeContrat: true,
          salaireAnnuelCentimes: true,
          propositionTjm: true,
        },
      },
    },
  });
  if (!mission) return null;
  const perimetre = await perimetreDe(contexte);
  // Accès partagé, ou hors périmètre : aucun chiffre (règle 32).
  if (!ficheDansSonPerimetrePropre(perimetre, mission)) return null;

  const tjmCentimes = mission.tjmVendu * 100;
  const avecMarge = (cout: CoutJournalier & { connu: true }, saisi: boolean): CoutEtMargeMission => {
    const marge = calculerMarge({ tjmVendu: tjmCentimes, coutJournalier: cout.centimes });
    return { cout, saisi, marge: { parJourCentimes: marge.parJour ?? 0, pourcent: marge.pourcent } };
  };

  if (mission.coutJournalier !== null) {
    return avecMarge({ connu: true, origine: "TJM_ACHAT", centimes: mission.coutJournalier * 100 }, true);
  }

  const visibilite = visibiliteFinanciere(contexte, perimetre);
  if (!visibilite.pour(await ficheFinanciereDe(mission.candidat))) return { cout: null, reserve: true };

  const cout = coutJournalierDe(mission.candidat, await parametresFinanciersAu(maintenant));
  if (!cout.connu) return { cout: null, reserve: false, raison: RAISONS_COUT_INCONNU[cout.raison] };
  return avecMarge(cout, false);
}

// -----------------------------------------------------------------------------
//  Le prévisionnel de l'année, mois par mois (lot 16)
// -----------------------------------------------------------------------------

/**
 * LE CA ET LA MARGE BRUTE PRÉVISIONNELS DE L'ANNÉE, MOIS PAR MOIS — l'onglet
 * Finance du tableau de bord. Réservé à `VOIR_FINANCE` (règle 55) : `null`
 * pour les autres, et l'écran n'affiche rien.
 *
 * Le calcul est `previsionMensuelle` (`src/lib/finance.ts`), même règle que
 * le CA prévisionnel de `lireChiffresFinanciers`. Le coût : celui SAISI sur
 * la mission, sinon le coût CALCULÉ pour qui voit le salaire (règle 19) ;
 * sinon il est inconnu, et la mission sort de la marge — jamais un zéro.
 * Le périmètre est celui des CHIFFRES, sans les accès partagés (règle 32).
 */
/** Le prévisionnel d'une année, tel que l'écran le reçoit. */
export type PrevisionFinanciere = PrevisionAnnuelle & { annee: number };

export async function lirePrevisionnelFinancier(
  filtres: { annee: number } & Pick<FiltresPilotage, "portee" | "agenceId" | "proprietaireId">,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<PrevisionFinanciere | null> {
  const missions = await missionsDuPrevu(
    { ...filtres, du: new Date(filtres.annee, 0, 1), au: new Date(filtres.annee, 11, 31, 23, 59, 59, 999) },
    contexte,
    maintenant,
  );
  if (!missions) return null;
  return { annee: filtres.annee, ...previsionMensuelle(missions, filtres.annee) };
}

/**
 * Le même prévu, sur des périodes quelconques (Finance v2) : mêmes missions,
 * même calcul (`previsionSurPeriodes`, que `previsionMensuelle` appelle).
 */
export async function lirePrevisionSurPeriodes(
  filtres: { periodes: readonly { du: Date; au: Date }[] } & Pick<FiltresPilotage, "portee" | "agenceId" | "proprietaireId">,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ReturnType<typeof previsionSurPeriodes> | null> {
  if (filtres.periodes.length === 0) return null;
  const missions = await missionsDuPrevu(
    { ...filtres, du: filtres.periodes[0].du, au: filtres.periodes[filtres.periodes.length - 1].au },
    contexte,
    maintenant,
  );
  if (!missions) return null;
  return previsionSurPeriodes(missions, filtres.periodes);
}

/** Les missions qui produisent entre `du` et `au`, avec leur coût calculé quand il est visible. */
async function missionsDuPrevu(
  filtres: { du: Date; au: Date } & Pick<FiltresPilotage, "portee" | "agenceId" | "proprietaireId">,
  contexte: Contexte,
  maintenant: Date,
) {
  if (!voitLaFinance(contexte)) return null;
  const perimetreComplet = await perimetreDe(contexte, { partages: false });
  const perimetre = perimetreRestreint(perimetreComplet, filtres.proprietaireId);
  const missions = await db.mission.findMany({
    where: {
      ...ACTIF,
      ...filtreBesoinsParPortee(filtres.portee),
      ...(filtres.agenceId ? { agenceId: filtres.agenceId } : {}),
      statut: { in: ["A_DEMARRER", "EN_COURS", "TERMINEE"] },
      // Une mission qui commence après la fenêtre, ou finie avant, n'y
      // produit rien : le calcul l'écarterait, la base le fait d'abord.
      // Jamais de `NOT` sur une date facultative : il ferait disparaître les
      // missions sans fin réelle (piège connu) — on écrit ce qu'on GARDE. Le
      // périmètre est un `AND` lui aussi : il entre dans la même liste.
      AND: [
        ...(filtreMissions(perimetre).AND ?? []),
        { OR: [{ demarrageReelLe: { lte: filtres.au } }, { demarrageReelLe: null, demarragePrevuLe: { lte: filtres.au } }] },
        { OR: [{ finReelleLe: null }, { finReelleLe: { gte: filtres.du } }] },
      ],
    },
    select: { ...CHAMPS_MISSION, candidatId: true },
  });
  const coutsCalcules = await coutsCalculesVisibles(
    missions.filter((mission) => mission.coutJournalier === null).map((mission) => mission.candidatId),
    contexte,
    maintenant,
  );
  return avecCoutCalcule(missions, coutsCalcules);
}

// -----------------------------------------------------------------------------
//  L'ESPACE FINANCE (lot 17, décisions de Louis du 07/12/2026)
// -----------------------------------------------------------------------------
//
//  UN ÉCRAN, TROIS BLOCS : l'année mois par mois (prévu et réel), les missions
//  du mois choisi (CRA et factures, saisis à la main ou venus des outils), et
//  les créances par client.
//
//  RIEN N'EST RECALCULÉ ICI (règle 21) : le prévu est `previsionMensuelle`, le
//  réel `lireChiffresFinanciers`, la marge réelle `lireMargeReelle` — appelés
//  une fois PAR SOCIÉTÉ et par mois. LE GROUPE EST LA SOMME DE SES SOCIÉTÉS,
//  et non un calcul de plus : c'est ce qui garantit que les lignes retombent
//  sur le total (contrôle 37 de `test:ecrans`).
//
//  UN INCONNU RESTE INCONNU (règle 18) : une marge à laquelle il manque un
//  coût est dite incomplète, et l'EBITDA qui en découlerait n'est pas calculé.
// -----------------------------------------------------------------------------

/** La sélection « toutes mes sociétés » du sélecteur. */
export const SOCIETE_GROUPE = "GROUPE";

/** Ce qu'on additionne d'une société à l'autre, avant de diviser. */
type BriquesDePeriode = {
  cle: string;
  /** La période est-elle commencée ? Une période future n'a ni réel ni estimé. */
  commence: boolean;
  /** La période est-elle close (finie avant le mois en cours) ? */
  clos: boolean;
  /** Faite de mois entiers ? La marge réelle « officielle » (lot 17) ne se lit qu'ainsi. */
  mensuel: boolean;
  // --- Le prévu : le CRA théorique sur toute la période ---
  caPrevuCentimes: number;
  margePrevueCentimes: number;
  /** CA prévu des missions sans coût connu : la marge prévue est alors incomplète. */
  caPrevuSansCoutCentimes: number;
  joursPrevusCentiemes: number;
  /** Jours ouvrés × consultants : le dénominateur de l'occupation. */
  capacitePrevueCentiemes: number;
  chargesPrevues: ChargesDuMois;
  chargesPrevuesProposees: boolean;
  // --- Le réel, ou l'estimé, jusqu'à aujourd'hui ---
  caReelCentimes: number;
  /** La part du CA réel venue du CRA théorique : estimée. */
  caReelEstimeCentimes: number;
  margeReelleCraCentimes: number;
  caReelSansCoutCentimes: number;
  joursReelsCentiemes: number;
  capaciteReelleCentiemes: number;
  /** Au moins une mission-mois sans CRA réel : la valeur est ESTIMÉE (CRA théorique). */
  estime: boolean;
  chargesReelles: ChargesDuMois;
  chargesReellesProposees: boolean;
  caFactureCentimes: number;
};

export type LigneEspaceFinance = {
  /** Clé de la période (« 2026-03 », « 2026-T1 », « 2026-S10 », « 2026-03-14 »…) ; « total » pour le total. */
  cle: string;
  libelle: string;
  commence: boolean;
  clos: boolean;
  mensuel: boolean;
  caPrevuCentimes: number;
  /** `null` : période non commencée. Réel là où un CRA existe, estimé (CRA théorique) ailleurs. */
  caRealiseCentimes: number | null;
  caFactureCentimes: number | null;
  margePrevueCentimes: number;
  margePrevueComplete: boolean;
  /** `null` : période non commencée. Incomplète (`margeReelleComplete`) si un coût manque. */
  margeReelleCentimes: number | null;
  margeReelleComplete: boolean;
  occupationPrevue: number | null;
  occupationReelle: number | null;
  /** Les valeurs réelles sont-elles (au moins en partie) ESTIMÉES — CRA théorique ? */
  reelEstime: boolean;
  /** Charges inconnues (aucun mois saisi avant) : pas d'EBITDA. */
  chargesSaisies: boolean;
  /**
   * Le Groupe : les sociétés laissées HORS de son EBITDA et de son EBIT, faute
   * de charges saisies. Leur EBITDA n'est pas compté zéro, il est absent, et
   * l'écran les nomme. Vide pour une société seule.
   */
  ebitdaHors: string[];
  /** Les charges viennent-elles du dernier mois saisi plutôt que du mois lui-même ? */
  chargesPrevuesProposees: boolean;
  chargesReellesProposees: boolean;
  ebitdaPrevuCentimes: number | null;
  ebitPrevuCentimes: number | null;
  ebitdaReelCentimes: number | null;
  ebitReelCentimes: number | null;
};

export type MissionDuMoisFinance = {
  id: string;
  entite: string;
  /** Le D+ est fait : avant lui, ni CRA ni facture. */
  demarree: boolean;
  consultant: string;
  client: string;
  joursPrevusCentiemes: number;
  tjmVendu: number | null;
  /** Le CRA saisi pour cette mission, s'il existe. */
  cra: { id: string; joursCentiemes: number; recu: boolean; valide: boolean; hno: QuantitesHno } | null;
  /**
   * Le HT proposé pour une nouvelle facture : jours du CRA (ou prévus) × TJM
   * vendu, plus les HNO du CRA valorisées côté vente — par le calcul de
   * `finance.ts`, jamais dans l'écran (règle 21). `null` sans TJM.
   */
  htProposeCentimes: number | null;
  /** Les jours remontés de Payfit pour ce consultant, tous clients confondus : en lecture seule. */
  craPayfit: { joursCentiemes: number; valide: boolean } | null;
  factures: {
    id: string;
    numero: string | null;
    source: string;
    htCentimes: number;
    tauxTva: string;
    ttcCentimes: number;
    emiseLe: Date;
    echeanceLe: Date | null;
    envoyeeLe: Date | null;
    payeeLe: Date | null;
    reglementSource: string | null;
    statut: string;
  }[];
};

export type CreanceClient = {
  client: string;
  echuCentimes: number;
  nonEchuCentimes: number;
  factures: number;
};

export type EspaceFinance = {
  societes: { code: string; nom: string }[];
  societe: string;
  vue: VueFinance;
  plage: number;
  /** La date de fin demandée (ou aujourd'hui), « AAAA-MM-JJ ». */
  fin: string;
  /** La plage finit-elle par la période en cours ? (« 12 derniers mois ») */
  finitAujourdhui: boolean;
  periodes: LigneEspaceFinance[];
  total: LigneEspaceFinance;
  /**
   * Les index de la première et de la dernière période qui ont du réel (CRA
   * ou facture), −1 sinon : la courbe « Réel » commence et s'arrête là,
   * plutôt que de courir à zéro sur des mois où rien n'était encore saisi.
   */
  premierePeriodeReelle: number;
  dernierePeriodeReelle: number;
  missionsSansFin: number;
  voitLesCouts: boolean;
  creancesTotal: { echuCentimes: number; nonEchuCentimes: number };
  /**
   * FINANCE INDICATIVE (08/12/2026) : la saisie financière est mise de côté.
   * Aucun CRA, aucune facture, aucune créance : « Prévu » et « À date » (le
   * CRA théorique jusqu'à aujourd'hui) se calculent depuis le CRM seul.
   */
  indicative: boolean;
  /** La carte « Aujourd'hui » ; `null` sans aucune société lisible. */
  aujourdhui: AujourdhuiFinance | null;
};

export type SaisieFinance = {
  societes: { code: string; nom: string }[];
  societe: string;
  annee: number;
  mois: Mois;
  missions: MissionDuMoisFinance[];
  creances: CreanceClient[];
  creancesTotal: { echuCentimes: number; nonEchuCentimes: number };
};

/** Le taux de TVA d'une facture, retrouvé depuis ses montants (« 2000 » = 20 %). */
function tauxTvaDe(htCentimes: number, tvaCentimes: number): string {
  if (htCentimes <= 0) return "2000";
  const centiemes = Math.round((tvaCentimes / htCentimes) * 10000);
  return ["2000", "1000", "550", "0"].reduce((retenu, taux) =>
    Math.abs(Number(taux) - centiemes) < Math.abs(Number(retenu) - centiemes) ? taux : retenu,
  );
}

/** Le jour d'aujourd'hui, et le mois jusqu'à aujourd'hui : la carte « Aujourd'hui ». */
export type AujourdhuiFinance = {
  /** Aujourd'hui est-il un jour ouvré ? Sinon, rien ne se produit et l'écran le dit. */
  jourOuvre: boolean;
  /** Marge et EBITDA réservés à « voir toutes les rémunérations » : « — », et l'écran le dit. */
  reserve: boolean;
  margeCentimes: number | null;
  ebitdaCentimes: number | null;
  /** Les sociétés laissées hors de l'EBITDA du Groupe : aucune charge saisie. */
  ebitdaHors: string[];
  /** Depuis le 1er du mois, aujourd'hui compris. */
  caMoisCentimes: number;
  margeMoisCentimes: number | null;
  ebitdaMoisCentimes: number | null;
  /** Une part au moins est estimée (CRA théorique) ; elle l'est presque toujours pour le mois en cours. */
  estime: boolean;
  chargesProposees: boolean;
};

function versLigne(b: BriquesDePeriode, libelle: string, voitLesCouts: boolean): LigneEspaceFinance {
  const margePrevueComplete = b.caPrevuSansCoutCentimes === 0;
  const prevus = resultatsExploitation(margePrevueComplete ? b.margePrevueCentimes : null, b.chargesPrevues);
  // LA MARGE RÉELLE SE LIT SUR LES CRA, quelle que soit la vue (décision de
  // Louis du 07/12/2026, audit « Business first ») : CRA réel là où il
  // existe, théorique ailleurs. Un mois clos la lisait auparavant sur le CA
  // FACTURÉ (`lireMargeReelle`) : sans facture saisie, elle était négative,
  // alors que la vue semaine du même mois était positive.
  const margeReelleComplete = b.caReelSansCoutCentimes === 0;
  // LA MARGE RÉELLE RESTE MASQUÉE à qui ne voit pas les rémunérations, même
  // estimée : elle dirait les coûts (règle 19, contrôle 3 de test:ecrans).
  const margeReelle = !b.commence || !voitLesCouts ? null : b.margeReelleCraCentimes;
  const reels = b.commence && voitLesCouts
    ? resultatsExploitation(margeReelleComplete ? margeReelle : null, b.chargesReelles)
    : { ebitdaCentimes: null, ebitCentimes: null };
  return {
    cle: b.cle,
    libelle,
    commence: b.commence,
    clos: b.clos,
    mensuel: b.mensuel,
    caPrevuCentimes: b.caPrevuCentimes,
    caRealiseCentimes: b.commence ? b.caReelCentimes : null,
    caFactureCentimes: b.commence ? b.caFactureCentimes : null,
    margePrevueCentimes: b.margePrevueCentimes,
    margePrevueComplete,
    margeReelleCentimes: margeReelle,
    margeReelleComplete,
    occupationPrevue: b.capacitePrevueCentiemes > 0 ? Math.round((b.joursPrevusCentiemes / b.capacitePrevueCentiemes) * 100) : null,
    occupationReelle:
      b.commence && b.capaciteReelleCentiemes > 0 ? Math.round((b.joursReelsCentiemes / b.capaciteReelleCentiemes) * 100) : null,
    reelEstime: b.commence && b.estime,
    chargesSaisies: b.chargesPrevues.chargesExploitationCentimes !== null,
    ebitdaHors: [],
    chargesPrevuesProposees: b.chargesPrevuesProposees,
    chargesReellesProposees: b.commence && b.chargesReellesProposees,
    ebitdaPrevuCentimes: prevus.ebitdaCentimes,
    ebitPrevuCentimes: prevus.ebitCentimes,
    ebitdaReelCentimes: reels.ebitdaCentimes,
    ebitReelCentimes: reels.ebitCentimes,
  };
}

/** Additionne les briques de plusieurs sociétés (une même période) : un inconnu le reste. */
function additionnerBriques(liste: readonly BriquesDePeriode[]): BriquesDePeriode {
  const [premiere] = liste;
  const somme = (champ: keyof BriquesDePeriode) => liste.reduce((total, b) => total + (b[champ] as number), 0);
  const charges = (champ: "chargesPrevues" | "chargesReelles"): ChargesDuMois => ({
    chargesExploitationCentimes: sommeConnue(liste.map((b) => b[champ].chargesExploitationCentimes)),
    amortissementsCentimes: sommeConnue(liste.map((b) => b[champ].amortissementsCentimes)),
  });
  return {
    cle: premiere.cle,
    commence: premiere.commence,
    clos: premiere.clos,
    mensuel: premiere.mensuel,
    caPrevuCentimes: somme("caPrevuCentimes"),
    margePrevueCentimes: somme("margePrevueCentimes"),
    caPrevuSansCoutCentimes: somme("caPrevuSansCoutCentimes"),
    joursPrevusCentiemes: somme("joursPrevusCentiemes"),
    capacitePrevueCentiemes: somme("capacitePrevueCentiemes"),
    chargesPrevues: charges("chargesPrevues"),
    chargesPrevuesProposees: liste.some((b) => b.chargesPrevuesProposees),
    caReelCentimes: somme("caReelCentimes"),
    caReelEstimeCentimes: somme("caReelEstimeCentimes"),
    margeReelleCraCentimes: somme("margeReelleCraCentimes"),
    caReelSansCoutCentimes: somme("caReelSansCoutCentimes"),
    joursReelsCentiemes: somme("joursReelsCentiemes"),
    capaciteReelleCentiemes: somme("capaciteReelleCentiemes"),
    estime: liste.some((b) => b.estime),
    chargesReelles: charges("chargesReelles"),
    chargesReellesProposees: liste.some((b) => b.chargesReellesProposees),
    caFactureCentimes: somme("caFactureCentimes"),
  };
}

/** Les charges saisies d'une société, par mois : la base de `chargesAuProrata`. */
async function chargesSaisiesDe(societe: string, jusquAu: Mois): Promise<Map<Mois, ChargesDuMois>> {
  const lignes = await db.chargesMensuelles.findMany({ where: { entite: societe, mois: { lte: jusquAu } } });
  return new Map(
    lignes.map((ligne) => [
      ligne.mois as Mois,
      { chargesExploitationCentimes: ligne.chargesExploitationCentimes, amortissementsCentimes: ligne.amortissementsCentimes },
    ]),
  );
}

/**
 * La production d'UNE société sur des périodes : le prévu (CRA théorique) et
 * le réel ou estimé (CRA réel là où il existe, jusqu'à la fin d'aujourd'hui).
 * Un seul calcul, `productionSurPeriodes` (règle 21). `null` sans la finance.
 */
async function productionDeLaSociete(
  societe: string,
  periodes: readonly { du: Date; au: Date }[],
  contexte: Contexte,
  maintenant: Date,
  options: { cal: Calendrier; heuresParJour: (mois: Mois) => number },
) {
  const du = periodes.reduce((min, p) => (p.du < min ? p.du : min), periodes[0].du);
  const au = periodes.reduce((max, p) => (p.au > max ? p.au : max), periodes[0].au);
  const missions = await missionsDuPrevu(
    { du, au, portee: societe as Portee, agenceId: null, proprietaireId: null },
    contexte,
    maintenant,
  );
  if (!missions) return null;
  const ids = new Set(missions.map((mission) => mission.id));
  const candidats = [...new Set(missions.map((mission) => mission.candidatId))];
  // FINANCE INDICATIVE (08/12/2026) : tant que la saisie financière est mise
  // de côté, « à date » est le CRA THÉORIQUE seul — aucun CRA lu, saisi ou
  // remonté. Les chiffres ne viennent que du CRM.
  const lignes = !fonctionActive("FINANCE_SAISIE") ? [] : await db.craMensuel.findMany({
    where: {
      mois: { in: moisEntre(du, au) },
      unite: "JOURS",
      OR: [{ missionId: { in: [...ids] } }, { missionId: null, candidatId: { in: candidats } }],
    },
    select: { missionId: true, candidatId: true, mois: true, quantiteCentiemes: true, unite: true, statut: true, sourceExterne: true, hno: SELECTION_HNO_CRA },
  }).then(sansCraEnDouble);
  // Un CRA SAISI porte sa mission ; une ligne de Payfit se ventile (règle 26).
  const parCandidat = new Map<string, typeof missions>();
  for (const mission of missions) parCandidat.set(mission.candidatId, [...(parCandidat.get(mission.candidatId) ?? []), mission]);
  const cra = new Map<string, CraDeMission>();
  for (const ligne of lignes) {
    const missionId =
      ligne.missionId ?? ventilerCra({ ...ligne, mois: ligne.mois as Mois, hno: undefined }, parCandidat.get(ligne.candidatId ?? "") ?? []).mission?.id;
    if (!missionId || !ids.has(missionId)) continue;
    const cle = `${missionId}:${ligne.mois}`;
    const deja = cra.get(cle);
    cra.set(cle, {
      joursCentiemes: (deja?.joursCentiemes ?? 0) + ligne.quantiteCentiemes,
      hno: quantitesHno(ligne.hno) ?? deja?.hno,
    });
  }
  return {
    prevu: productionSurPeriodes(missions, periodes, options),
    reel: productionSurPeriodes(missions, periodes, { ...options, cra, jusqua: endOfDay(maintenant) }),
    saisies: await chargesSaisiesDe(societe, moisDe(au)),
  };
}

/** Les périodes d'UNE société : le seul endroit qui appelle les calculs. */
async function briquesDeLaSociete(
  societe: string,
  periodes: readonly PeriodeFinance[],
  mensuel: boolean,
  contexte: Contexte,
  maintenant: Date,
  options: { cal: Calendrier; heuresParJour: (mois: Mois) => number },
): Promise<{ briques: BriquesDePeriode[]; missionsSansFin: number; aujourdhui: BriquesDuJour | null }> {
  const portee = societe as Portee;
  const debutMoisCourant = bornesDuMois(moisDe(maintenant)).debut;
  const finDuJour = endOfDay(maintenant);
  const debutDuJour = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  // Deux fenêtres de plus pour la carte « Aujourd'hui » : le jour, et le mois à date.
  const fenetres = [...periodes, { du: debutDuJour, au: finDuJour }, { du: debutMoisCourant, au: finDuJour }];
  const production = await productionDeLaSociete(societe, fenetres, contexte, maintenant, options);
  const saisies = production?.saisies ?? new Map<Mois, ChargesDuMois>();
  const vide: ProductionDePeriode = { caCentimes: 0, margeCentimes: 0, caSansCoutCentimes: 0, joursCentiemes: 0, caEstimeCentimes: 0, estime: false, reel: false };

  const briques = await Promise.all(
    periodes.map(async (periode, i): Promise<BriquesDePeriode> => {
      const commence = periode.du <= maintenant;
      const clos = periode.au < debutMoisCourant;
      const auReel = periode.au < finDuJour ? periode.au : finDuJour;
      // Le CA facturé et le nombre de consultants (dénominateur de l'occupation).
      const chiffres = await lireChiffresFinanciers(
        { portee, agenceId: null, proprietaireId: null, du: periode.du, au: periode.au } as FiltresFinanciers,
        contexte,
        maintenant,
        SANS_ACTIVITE,
      );
      const prevu = production?.prevu.periodes[i] ?? vide;
      const reel = production?.reel.periodes[i] ?? vide;
      const chargesPrevues = chargesAuProrata(saisies, periode.du, periode.au, options.cal);
      const chargesReelles = commence
        ? chargesAuProrata(saisies, periode.du, auReel, options.cal)
        : { charges: { chargesExploitationCentimes: null, amortissementsCentimes: null }, proposees: false };
      const consultants = chiffres.consultants;
      return {
        cle: periode.cle,
        commence,
        clos,
        mensuel,
        caPrevuCentimes: prevu.caCentimes,
        margePrevueCentimes: prevu.margeCentimes,
        caPrevuSansCoutCentimes: prevu.caSansCoutCentimes,
        joursPrevusCentiemes: prevu.joursCentiemes,
        capacitePrevueCentiemes: joursOuvresEntre(periode.du, periode.au, options.cal) * consultants * 100,
        chargesPrevues: chargesPrevues.charges,
        chargesPrevuesProposees: chargesPrevues.proposees,
        caReelCentimes: reel.caCentimes,
        caReelEstimeCentimes: reel.caEstimeCentimes,
        margeReelleCraCentimes: reel.margeCentimes,
        caReelSansCoutCentimes: reel.caSansCoutCentimes,
        joursReelsCentiemes: reel.joursCentiemes,
        capaciteReelleCentiemes: commence ? joursOuvresEntre(periode.du, auReel, options.cal) * consultants * 100 : 0,
        estime: reel.estime,
        chargesReelles: chargesReelles.charges,
        chargesReellesProposees: chargesReelles.proposees,
        caFactureCentimes: chiffres.caFactureHtCentimes,
      };
    }),
  );

  const jour = production?.reel.periodes[periodes.length];
  const mois = production?.reel.periodes[periodes.length + 1];
  const aujourdhui: BriquesDuJour | null =
    jour && mois
      ? {
          jour,
          mois,
          chargesJour: chargesAuProrata(saisies, debutDuJour, finDuJour, options.cal),
          chargesMois: chargesAuProrata(saisies, debutMoisCourant, finDuJour, options.cal),
        }
      : null;
  return { briques, missionsSansFin: production?.prevu.missionsSansFin ?? 0, aujourdhui };
}

type BriquesDuJour = {
  jour: ProductionDePeriode;
  mois: ProductionDePeriode;
  chargesJour: { charges: ChargesDuMois; proposees: boolean };
  chargesMois: { charges: ChargesDuMois; proposees: boolean };
};

/** La carte « Aujourd'hui » : la somme des sociétés, puis EBITDA = marge − charges au prorata. */
function carteAujourdhui(
  liste: readonly (BriquesDuJour & { nom: string })[],
  jourOuvre: boolean,
  voitLesCouts: boolean,
): AujourdhuiFinance | null {
  if (liste.length === 0) return null;
  const somme = (cle: "jour" | "mois", champ: keyof ProductionDePeriode, parmi: readonly BriquesDuJour[] = liste) =>
    parmi.reduce((total, b) => total + (b[cle][champ] as number), 0);
  const complete = (cle: "jour" | "mois", parmi: readonly BriquesDuJour[] = liste) => somme(cle, "caSansCoutCentimes", parmi) === 0;
  // Masquées comme la marge réelle du tableau (règle 19).
  const margeJour = voitLesCouts && complete("jour") ? somme("jour", "margeCentimes") : null;
  const margeMois = voitLesCouts && complete("mois") ? somme("mois", "margeCentimes") : null;
  // L'EBITDA du Groupe est la somme de celui des sociétés QUI ONT des
  // charges ; les autres sont nommées (`ebitdaHors`), jamais comptées zéro.
  const avecCharges = liste.filter((b) => b.chargesMois.charges.chargesExploitationCentimes !== null);
  const ebitda = (cle: "jour" | "mois", charges: "chargesJour" | "chargesMois") => {
    if (!voitLesCouts || avecCharges.length === 0 || !complete(cle, avecCharges)) return null;
    return somme(cle, "margeCentimes", avecCharges) - avecCharges.reduce((t, b) => t + (b[charges].charges.chargesExploitationCentimes ?? 0), 0);
  };
  return {
    jourOuvre,
    reserve: !voitLesCouts,
    margeCentimes: margeJour,
    ebitdaCentimes: ebitda("jour", "chargesJour"),
    ebitdaHors: avecCharges.length > 0 ? liste.filter((b) => !avecCharges.includes(b)).map((b) => b.nom) : [],
    caMoisCentimes: somme("mois", "caCentimes"),
    margeMoisCentimes: margeMois,
    ebitdaMoisCentimes: ebitda("mois", "chargesMois"),
    estime: liste.some((b) => b.jour.estime || b.mois.estime),
    chargesProposees: liste.some((b) => b.chargesJour.proposees || b.chargesMois.proposees),
  };
}

/**
 * L'EBITDA et l'EBIT du Groupe (audit « Business first », 07/12/2026) : la
 * somme de ceux des sociétés QUI ONT des charges. Avant, une seule société
 * sans charges rendait tout le Groupe « — ». Une société sans charges est
 * NOMMÉE (`ebitdaHors`) ; une société dont un coût manque garde l'EBITDA du
 * Groupe inconnu — on ne l'écarte pas en silence.
 */
function avecEbitdaPartiel(groupe: LigneEspaceFinance, parSociete: readonly { nom: string; ligne: LigneEspaceFinance }[]): LigneEspaceFinance {
  if (parSociete.length < 2) return groupe;
  const avecCharges = parSociete.filter((s) => s.ligne.chargesSaisies);
  if (avecCharges.length === 0 || avecCharges.length === parSociete.length) return groupe;
  const sommeDe = (champ: "ebitdaPrevuCentimes" | "ebitPrevuCentimes" | "ebitdaReelCentimes" | "ebitReelCentimes") =>
    sommeConnue(avecCharges.map((s) => s.ligne[champ]));
  return {
    ...groupe,
    chargesSaisies: true,
    chargesPrevuesProposees: avecCharges.some((s) => s.ligne.chargesPrevuesProposees),
    chargesReellesProposees: avecCharges.some((s) => s.ligne.chargesReellesProposees),
    ebitdaHors: parSociete.filter((s) => !s.ligne.chargesSaisies).map((s) => s.nom),
    ebitdaPrevuCentimes: sommeDe("ebitdaPrevuCentimes"),
    ebitPrevuCentimes: sommeDe("ebitPrevuCentimes"),
    ebitdaReelCentimes: sommeDe("ebitdaReelCentimes"),
    ebitReelCentimes: sommeDe("ebitReelCentimes"),
  };
}

/**
 * L'espace Finance : réservé à `VOIR_FINANCE` (règle 55), derrière
 * l'interrupteur `ESPACE_FINANCE`. Une vue, une plage, une date de fin
 * (`src/lib/periodes-finance.ts`) ; une ligne par période. Les saisies se
 * lisent par `lireSaisieFinance` et s'écrivent par `services/finance-saisie.ts`.
 *
 * LOT « FINANCE AU JOUR ET HNO » : toutes les vues ont tous les indicateurs.
 * Le réel est le CRA réel là où il existe, le CRA THÉORIQUE ailleurs — et
 * alors dit « estimé » ; les charges se répartissent au prorata des jours
 * ouvrés du mois.
 */
export async function lireEspaceFinance(
  demande: { societe?: string | null; vue?: string | null; plage?: string | null; fin?: string | null },
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<EspaceFinance>> {
  const refus = refusFonctionEteinte("ESPACE_FINANCE") ?? refusSansFinance(contexte);
  if (refus) return refus;

  const choix = await choisirSocieteFinance(demande.societe, contexte);
  if (!choix.succes) return choix;
  const { societes, societe, codes } = choix.donnees;

  const vue = lireVue(demande.vue ?? undefined);
  const plage = lirePlage(vue, demande.plage ?? undefined);
  const fin = lireDateFin(demande.fin ?? undefined) ?? maintenant;
  const periodes = periodesFinance(vue, plage, fin);
  const mensuel = vueEnMoisEntiers(vue);

  const [cal, heuresParJour] = await Promise.all([lireCalendrier(), lireHeuresParJour()]);
  const voitLesCouts = peutVoirCouts(contexte);
  const parSociete = await Promise.all(
    codes.map((code) =>
      briquesDeLaSociete(code, periodes, mensuel, contexte, maintenant, { cal, heuresParJour }),
    ),
  );

  // LE GROUPE EST LA SOMME DE SES SOCIÉTÉS, période par période.
  const briquesDuGroupe = periodes.map((_, i) => additionnerBriques(parSociete.map((s) => s.briques[i])));
  const nomDe = (code: string) => societes.find((s) => s.code === code)?.nom ?? code;
  const lignes = briquesDuGroupe.map((briques, i) =>
    avecEbitdaPartiel(
      versLigne(briques, periodes[i].libelle, voitLesCouts),
      codes.map((code, k) => ({ nom: nomDe(code), ligne: versLigne(parSociete[k].briques[i], "", voitLesCouts) })),
    ),
  );

  // LE TOTAL EST LA SOMME DES LIGNES : le prévu sur toutes, le réel sur les
  // périodes commencées. Un inconnu dans une ligne rend le total inconnu.
  const commencees = lignes.filter((ligne) => ligne.commence);
  const sommeDes = (liste: readonly LigneEspaceFinance[], champ: keyof LigneEspaceFinance) =>
    liste.length === 0 ? null : sommeConnue(liste.map((ligne) => ligne[champ] as number | null));
  const tousLesJours = (champ: "joursPrevusCentiemes" | "capacitePrevueCentiemes" | "joursReelsCentiemes" | "capaciteReelleCentiemes", liste: readonly BriquesDePeriode[]) =>
    liste.reduce((total, b) => total + b[champ], 0);
  const commenceesB = briquesDuGroupe.filter((b) => b.commence);
  const capacitePrevue = tousLesJours("capacitePrevueCentiemes", briquesDuGroupe);
  const capaciteReelle = tousLesJours("capaciteReelleCentiemes", commenceesB);
  const total: LigneEspaceFinance = {
    cle: "total",
    libelle: "Total",
    commence: commencees.length > 0,
    clos: lignes.every((ligne) => ligne.clos),
    mensuel,
    caPrevuCentimes: lignes.reduce((t, l) => t + l.caPrevuCentimes, 0),
    caRealiseCentimes: sommeDes(commencees, "caRealiseCentimes"),
    caFactureCentimes: sommeDes(commencees, "caFactureCentimes"),
    margePrevueCentimes: lignes.reduce((t, l) => t + l.margePrevueCentimes, 0),
    margePrevueComplete: lignes.every((l) => l.margePrevueComplete),
    margeReelleCentimes: sommeDes(commencees, "margeReelleCentimes"),
    margeReelleComplete: commencees.every((l) => l.margeReelleComplete),
    occupationPrevue: capacitePrevue > 0 ? Math.round((tousLesJours("joursPrevusCentiemes", briquesDuGroupe) / capacitePrevue) * 100) : null,
    occupationReelle: capaciteReelle > 0 ? Math.round((tousLesJours("joursReelsCentiemes", commenceesB) / capaciteReelle) * 100) : null,
    reelEstime: commencees.some((l) => l.reelEstime),
    chargesSaisies: lignes.every((l) => l.chargesSaisies),
    ebitdaHors: [...new Set(lignes.flatMap((l) => l.ebitdaHors))],
    chargesPrevuesProposees: lignes.some((l) => l.chargesPrevuesProposees),
    chargesReellesProposees: commencees.some((l) => l.chargesReellesProposees),
    ebitdaPrevuCentimes: sommeDes(lignes, "ebitdaPrevuCentimes"),
    ebitPrevuCentimes: sommeDes(lignes, "ebitPrevuCentimes"),
    ebitdaReelCentimes: sommeDes(commencees, "ebitdaReelCentimes"),
    ebitReelCentimes: sommeDes(commencees, "ebitReelCentimes"),
  };

  const aDuReel = (b: BriquesDePeriode) => b.commence && (b.caReelCentimes > 0 || b.caFactureCentimes > 0);
  const premierePeriodeReelle = briquesDuGroupe.findIndex(aDuReel);
  const dernierePeriodeReelle = briquesDuGroupe.findLastIndex((b) => b.commence);

  // Finance indicative : sans factures, pas de créances à montrer.
  const indicative = !fonctionActive("FINANCE_SAISIE");
  const creances = indicative
    ? { total: { echuCentimes: 0, nonEchuCentimes: 0 } }
    : await lireCreancesClients(codes, societe === SOCIETE_GROUPE, contexte, maintenant);
  const jours = parSociete
    .map((s, k) => (s.aujourdhui ? { nom: nomDe(codes[k]), ...s.aujourdhui } : null))
    .filter((b): b is BriquesDuJour & { nom: string } => b !== null);

  return reussite({
    societes,
    societe,
    vue,
    plage,
    fin: ecrireDateFin(fin),
    finitAujourdhui: memePeriode(vue, fin, maintenant),
    periodes: lignes,
    total,
    premierePeriodeReelle,
    dernierePeriodeReelle,
    missionsSansFin: parSociete.reduce((n, s) => n + s.missionsSansFin, 0),
    voitLesCouts,
    creancesTotal: creances.total,
    indicative,
    aujourdhui: carteAujourdhui(jours, cal.estOuvre(cleJour(maintenant)), voitLesCouts),
  });
}

/**
 * La page « Saisie » de l'espace Finance : les missions d'un mois (CRA,
 * factures) et les créances par client. Mêmes portes que l'espace ; écrire
 * demande en plus `SAISIR_FINANCE` (`services/finance-saisie.ts`).
 */
export async function lireSaisieFinance(
  demande: { societe?: string | null; annee: number; mois: number },
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<SaisieFinance>> {
  // Finance indicative (08/12/2026) : la page « Saisie » est mise de côté.
  const refus = refusFonctionEteinte("ESPACE_FINANCE") ?? refusFonctionEteinte("FINANCE_SAISIE") ?? refusSansFinance(contexte);
  if (refus) return refus;
  const choix = await choisirSocieteFinance(demande.societe, contexte);
  if (!choix.succes) return choix;
  const { societes, societe, codes } = choix.donnees;
  const mois: Mois = `${demande.annee}-${String(demande.mois).padStart(2, "0")}`;
  const [missions, creances] = await Promise.all([
    lireMissionsDuMoisFinance(codes, mois, contexte),
    lireCreancesClients(codes, societe === SOCIETE_GROUPE, contexte, maintenant),
  ]);
  return reussite({
    societes,
    societe,
    annee: demande.annee,
    mois,
    missions,
    creances: creances.parClient,
    creancesTotal: creances.total,
  });
}

/** La société demandée, le Groupe (plusieurs sociétés), ou l'unique société de la personne. */
async function choisirSocieteFinance(
  demandee: string | null | undefined,
  contexte: Contexte,
): Promise<ResultatService<{ societes: { code: string; nom: string }[]; societe: string; codes: string[] }>> {
  const societes = await societesPorteusesDe(contexte);
  if (societes.length === 0) return echecIntrouvable("Vous n'êtes rattaché à aucune société.");
  const societe =
    demandee === SOCIETE_GROUPE || societes.some((s) => s.code === demandee)
      ? (demandee as string)
      : societes.length > 1
        ? SOCIETE_GROUPE
        : societes[0].code;
  const codes = societe === SOCIETE_GROUPE ? societes.map((s) => s.code) : [societe];
  return reussite({ societes, societe, codes });
}

/** Jours × TJM vendu, plus les HNO valorisées côté vente ; `null` sans TJM. */
function htProposeDuMois(
  mission: { tjmVendu: number | null; majorationsHno: readonly MajorationPourCalcul[] },
  joursCentiemes: number,
  hno: QuantitesHno | undefined,
  heuresParJourCentiemes: number,
): number | null {
  if (mission.tjmVendu === null) return null;
  const base = Math.round((joursCentiemes * mission.tjmVendu) / 100) * 100;
  const majore = valoriserHno({
    quantites: hno,
    majorations: mission.majorationsHno,
    cote: "VENTE",
    baseCentimes: mission.tjmVendu * 100,
    heuresParJourCentiemes,
  });
  return base + (majore ?? 0);
}

async function lireMissionsDuMoisFinance(
  codes: readonly string[],
  mois: Mois,
  contexte: Contexte,
): Promise<MissionDuMoisFinance[]> {
  const perimetre = await perimetreDe(contexte, { partages: false });
  const { debut, fin } = bornesDuMois(mois);
  const missions = await db.mission.findMany({
    where: {
      ...ACTIF,
      entite: { in: [...codes] },
      statut: { in: ["A_DEMARRER", "EN_COURS", "TERMINEE"] },
      ...filtreMissions(perimetre),
    },
    select: {
      ...CHAMPS_MISSION,
      entite: true,
      candidatId: true,
      candidat: { select: { prenom: true, nom: true } },
      compte: { select: { nom: true } },
    },
  });
  const ids = missions.map((mission) => mission.id);
  const [cras, factures] = await Promise.all([
    db.craMensuel.findMany({
      where: { mois, OR: [{ missionId: { in: ids } }, { missionId: null, candidatId: { in: missions.map((m) => m.candidatId) } }] },
      select: {
        id: true,
        missionId: true,
        candidatId: true,
        quantiteCentiemes: true,
        statut: true,
        recuLe: true,
        sourceExterne: true,
        hno: SELECTION_HNO_CRA,
      },
    }),
    db.factureClient.findMany({
      where: {
        missionId: { in: ids },
        absenteDepuisLe: null,
        OR: [
          { prestationDu: { gte: debut, lte: fin } },
          { prestationDu: null, emiseLe: { gte: debut, lte: fin } },
        ],
      },
      orderBy: { emiseLe: "asc" },
    }),
  ]);

  const heuresParJour = (await lireHeuresParJour())(mois);
  const lignes: MissionDuMoisFinance[] = [];
  // UN CRA DE PAYFIT S'AFFICHE UNE FOIS (audit « Business first ») : il ne dit
  // pas sa mission, et le consultant qui en a deux ce mois-là le voyait sur
  // les deux — dont une terminée, à zéro jour prévu. Il va sur celle qui a le
  // plus de jours prévus.
  const missionDuPayfit = new Map<string, { id: string; jours: number }>();
  for (const mission of missions) {
    const jours = joursPrevusDuMois(mission, mois);
    const retenue = missionDuPayfit.get(mission.candidatId);
    if (!retenue || jours > retenue.jours) missionDuPayfit.set(mission.candidatId, { id: mission.id, jours });
  }
  for (const mission of missions) {
    const jours = joursPrevusDuMois(mission, mois);
    const cra = cras.find((c) => c.missionId === mission.id);
    const payfit =
      missionDuPayfit.get(mission.candidatId)?.id === mission.id
        ? cras.filter((c) => c.missionId === null && c.candidatId === mission.candidatId)
        : [];
    const sesFactures = factures.filter((f) => f.missionId === mission.id);
    if (jours === 0 && !cra && payfit.length === 0 && sesFactures.length === 0) continue;
    lignes.push({
      id: mission.id,
      entite: mission.entite,
      // Fin de mois (audit Business first) : une mission sans D+ ne se valide ni ne se facture.
      demarree: mission.statut !== "A_DEMARRER",
      consultant: nomComplet(mission.candidat.prenom, mission.candidat.nom),
      client: mission.compte.nom,
      joursPrevusCentiemes: jours,
      // Derrière `VOIR_FINANCE` : le TJM vendu y est le métier (règle 55).
      tjmVendu: mission.tjmVendu,
      cra: cra
        ? {
            id: cra.id,
            joursCentiemes: cra.quantiteCentiemes,
            recu: cra.recuLe !== null,
            valide: cra.statut === "VALIDE",
            hno: quantitesHno(cra.hno) ?? {},
          }
        : null,
      htProposeCentimes: htProposeDuMois(mission, cra?.quantiteCentiemes ?? jours, quantitesHno(cra?.hno), heuresParJour),
      craPayfit:
        payfit.length === 0
          ? null
          : {
              joursCentiemes: payfit.reduce((n, c) => n + c.quantiteCentiemes, 0),
              valide: payfit.every((c) => c.statut === "VALIDE"),
            },
      factures: sesFactures.map((f) => ({
        id: f.id,
        numero: f.numero,
        source: f.sourceExterne,
        htCentimes: f.montantHtCentimes,
        tauxTva: tauxTvaDe(f.montantHtCentimes, f.montantTvaCentimes),
        ttcCentimes: f.montantTtcCentimes,
        emiseLe: f.emiseLe,
        echeanceLe: f.echeanceLe,
        envoyeeLe: f.envoyeeLe,
        payeeLe: f.payeeLe,
        reglementSource: f.reglementSource,
        statut: f.statut,
      })),
    });
  }
  return lignes.sort((a, b) => a.client.localeCompare(b.client, "fr") || a.consultant.localeCompare(b.consultant, "fr"));
}

async function lireCreancesClients(
  codes: readonly string[],
  groupe: boolean,
  contexte: Contexte,
  maintenant: Date,
): Promise<{ parClient: CreanceClient[]; total: { echuCentimes: number; nonEchuCentimes: number } }> {
  const perimetre = await perimetreDe(contexte, { partages: false });
  const champs = {
    statut: true,
    absenteDepuisLe: true,
    echeanceLe: true,
    montantTtcCentimes: true,
    montantPayeCentimes: true,
    tiersExterneNom: true,
    compte: { select: { nom: true } },
  } as const;
  const [rattachees, nonAffectees] = await Promise.all([
    db.factureClient.findMany({
      where: {
        absenteDepuisLe: null,
        statut: { in: ["A_PAYER"] },
        mission: { is: { ...ACTIF, entite: { in: [...codes] }, ...filtreMissions(perimetre) } },
      },
      select: champs,
    }),
    // Une facture qu'aucune mission ne porte n'a pas de société : elle n'entre
    // que dans la vue Groupe, et seulement pour qui voit tout (règle 32).
    groupe && perimetre.total
      ? db.factureClient.findMany({ where: { absenteDepuisLe: null, statut: { in: ["A_PAYER"] }, missionId: null }, select: champs })
      : Promise.resolve([]),
  ]);

  const parClient = new Map<string, CreanceClient>();
  const total = { echuCentimes: 0, nonEchuCentimes: 0 };
  for (const facture of [...rattachees, ...nonAffectees]) {
    if (!compteDansLesChiffres(facture)) continue;
    const reste = facture.montantTtcCentimes - facture.montantPayeCentimes;
    if (reste <= 0) continue;
    const client = facture.compte?.nom ?? `${facture.tiersExterneNom ?? "Client inconnu"} (non affecté)`;
    const ligne = parClient.get(client) ?? { client, echuCentimes: 0, nonEchuCentimes: 0, factures: 0 };
    const echu = facture.echeanceLe !== null && facture.echeanceLe < maintenant;
    if (echu) {
      ligne.echuCentimes += reste;
      total.echuCentimes += reste;
    } else {
      ligne.nonEchuCentimes += reste;
      total.nonEchuCentimes += reste;
    }
    ligne.factures += 1;
    parClient.set(client, ligne);
  }
  return {
    parClient: [...parClient.values()].sort((a, b) => b.echuCentimes - a.echuCentimes || a.client.localeCompare(b.client, "fr")),
    total,
  };
}
