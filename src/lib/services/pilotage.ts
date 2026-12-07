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
  type CoutManquant,
  type MotifNonVentile,
  type PrevisionAnnuelle,
} from "@/lib/finance";
import { calculerMarge, cumulerMarges, finQuiFaitFoi, joursEntre, PALIERS_ALERTE_FIN } from "@/lib/missions";
import { coutJournalierDe, parametresPourLeMois, RAISONS_COUT_INCONNU, salaireAuMois, type CoutJournalier } from "@/lib/cout-employeur";
import { cleJour } from "@/lib/periodes";
import { lireVersionsParametresFinanciers, parametresFinanciersAu } from "@/lib/services/parametres-financiers";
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
import { reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { peutVoirCouts, refusSansFinance, voitLaFinance } from "@/lib/services/droits";
import { perimetreDe } from "@/lib/services/perimetre";
import {
  decompterActivite,
  lireEvenementsActivite,
  type DecompteActivite,
} from "@/lib/services/indicateurs";
import { listerRendezVousAConclure } from "@/lib/services/activites";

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
} as const;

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
            statut: true,
          },
        }),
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
    .map((ligne) => ventilerCra(ligne, missionsParConsultant.get(ligne.candidatId ?? "") ?? []))
    // … puis le CA ne retient que les missions du périmètre. Une ligne
    // ventilée hors périmètre n'est pas « non ventilée » : elle n'est
    // simplement pas à nous, et elle sort du calcul sans être signalée.
    .filter((ligne) => ligne.mission === null || idsDuPerimetre.has(ligne.mission.id));

  const realise = caRealise(ventiles);
  const marges = calculerMarges(ventiles, couts);
  const facture = caFacture(factures);
  const encours = encoursClient(factures, maintenant);
  const joursOuvres = joursOuvresEntre(filtres.du, filtres.au);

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
export async function calculerMargeReelle(
  filtres: { du: Date; au: Date; utilisateurIds: readonly string[]; portee?: Portee; perimetre: Perimetre },
  maintenant = new Date(),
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
          select: { proprietaireId: true, demarrageReelLe: true, finReelleLe: true, coutJournalier: true },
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
    db.craMensuel.findMany({
      where: { candidatId: { in: ids }, mois: { in: mois } },
      select: { candidatId: true, mois: true, quantiteCentiemes: true, statut: true },
    }),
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
  const imputes = imputerCoutsReels({
    consultants: consultants.map((consultant) => ({
      id: consultant.id,
      nom: nomComplet(consultant.prenom, consultant.nom),
      remuneration: remunerationDe(consultant.propositionContrat ?? consultant.typeContrat),
      missions: consultant.missions.map((mission) => ({ ...mission, demarrageReelLe: mission.demarrageReelLe as Date })),
    })),
    mois,
    couts,
    cra,
    porteurs,
    coutJournalierCalcule,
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
  for (const facture of factures) {
    const porteur = facture.mission?.proprietaireId;
    if (!porteur || !parPersonne.has(porteur)) continue;
    parPersonne.get(porteur)!.caFactureCentimes += caFacture([facture]).htCentimes;
  }
  return { visible: true, arreteAu, parPersonne };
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
  if (!voitLaFinance(contexte)) return null;
  const perimetreComplet = await perimetreDe(contexte, { partages: false });
  const perimetre = perimetreRestreint(perimetreComplet, filtres.proprietaireId);
  const debutAnnee = new Date(filtres.annee, 0, 1);
  const finAnnee = new Date(filtres.annee, 11, 31, 23, 59, 59, 999);

  const missions = await db.mission.findMany({
    where: {
      ...ACTIF,
      ...filtreBesoinsParPortee(filtres.portee),
      ...(filtres.agenceId ? { agenceId: filtres.agenceId } : {}),
      statut: { in: ["A_DEMARRER", "EN_COURS", "TERMINEE"] },
      // Une mission qui commence après l'année, ou finie avant, n'y produit
      // rien : `previsionMensuelle` l'écarterait, la base le fait d'abord.
      // Jamais de `NOT` sur une date facultative : il ferait disparaître les
      // missions sans fin réelle (piège connu) — on écrit ce qu'on GARDE. Le
      // périmètre est un `AND` lui aussi : il entre dans la même liste.
      AND: [
        ...(filtreMissions(perimetre).AND ?? []),
        { OR: [{ demarrageReelLe: { lte: finAnnee } }, { demarrageReelLe: null, demarragePrevuLe: { lte: finAnnee } }] },
        { OR: [{ finReelleLe: null }, { finReelleLe: { gte: debutAnnee } }] },
      ],
    },
    select: { ...CHAMPS_MISSION, candidatId: true },
  });
  const coutsCalcules = await coutsCalculesVisibles(
    missions.filter((mission) => mission.coutJournalier === null).map((mission) => mission.candidatId),
    contexte,
    maintenant,
  );
  return { annee: filtres.annee, ...previsionMensuelle(avecCoutCalcule(missions, coutsCalcules), filtres.annee) };
}
