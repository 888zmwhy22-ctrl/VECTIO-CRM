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
import { construireEntonnoir, pipelinePondere } from "@/lib/business";
import { filtreBesoinsParPortee, filtreTachesParPortee, type Portee } from "@/lib/entite";
import { cumulerMarges, finQuiFaitFoi, joursEntre, PALIERS_ALERTE_FIN } from "@/lib/missions";
import {
  filtrePerimetre,
  filtrePerimetreAuteur,
  filtrePerimetrePositionnement,
  type Perimetre,
} from "@/lib/perimetre";
import { STATUTS_BESOIN_ACTIFS } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";

/** Nombre de semaines affichées par défaut dans l'entonnoir. */
export const SEMAINES_PAR_DEFAUT = 8;

export type FiltresPilotage = {
  portee: Portee;
  /** Restreint à une agence, à l'intérieur du périmètre. */
  agenceId?: string | null;
  /** Restreint à un ingénieur d'affaires, à l'intérieur du périmètre. */
  proprietaireId?: string | null;
  semaines?: number;
};

/**
 * Restreint un périmètre à une seule personne.
 *
 * ON NE REMPLACE PAS LE PÉRIMÈTRE, on l'intersecte : demander le tableau d'un
 * collègue hors de son équipe ne doit rien montrer, pas tout montrer.
 */
function perimetreRestreint(perimetre: Perimetre, proprietaireId: string | null | undefined): Perimetre {
  if (!proprietaireId) return perimetre;
  if (perimetre.total) return { total: false, utilisateurIds: [proprietaireId] };
  return {
    total: false,
    utilisateurIds: perimetre.utilisateurIds.includes(proprietaireId) ? [proprietaireId] : [],
  };
}

/** Croise un périmètre avec une liste d'identifiants : jamais une union. */
function intersection(perimetre: Perimetre, ids: readonly string[]): Perimetre {
  if (perimetre.total) return { total: false, utilisateurIds: [...ids] };
  return {
    total: false,
    utilisateurIds: perimetre.utilisateurIds.filter((id) => ids.includes(id)),
  };
}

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
  const perimetreComplet = await perimetreDe(contexte);
  const perimetre = perimetreRestreint(perimetreComplet, filtres.proprietaireId);
  const semaines = filtres.semaines ?? SEMAINES_PAR_DEFAUT;

  // La semaine COMMENCE LE LUNDI : `weekStartsOn: 1`. Par défaut date-fns
  // démarre le dimanche, ce qui couperait chaque semaine commerciale en deux.
  const debut = startOfWeek(subWeeks(maintenant, semaines - 1), { weekStartsOn: 1 });
  const fin = endOfWeek(maintenant, { weekStartsOn: 1 });

  const surLaPeriode = { gte: debut, lte: fin };
  const besoinsDeLaPortee = filtreBesoinsParPortee(filtres.portee);
  const agence = filtres.agenceId ? { agenceId: filtres.agenceId } : {};

  const [echanges, rt, rPlus, dPlus] = await Promise.all([
    db.activite.findMany({
      where: {
        ...ACTIF,
        ...filtrePerimetreAuteur(perimetre),
        etapeBusiness: { not: null },
        dateActivite: surLaPeriode,
      },
      select: { etapeBusiness: true, dateActivite: true },
    }),
    db.positionnement.findMany({
      where: {
        ...ACTIF,
        ...filtrePerimetrePositionnement(perimetre),
        besoin: { is: { ...ACTIF, ...besoinsDeLaPortee } },
        creeLe: surLaPeriode,
      },
      select: { creeLe: true },
    }),
    db.positionnement.findMany({
      where: {
        ...ACTIF,
        ...filtrePerimetrePositionnement(perimetre),
        besoin: { is: { ...ACTIF, ...besoinsDeLaPortee } },
        rPlusLe: surLaPeriode,
      },
      select: { rPlusLe: true },
    }),
    db.mission.findMany({
      where: {
        ...ACTIF,
        ...filtrePerimetre(perimetre),
        ...besoinsDeLaPortee,
        ...agence,
        demarrageReelLe: surLaPeriode,
      },
      select: { demarrageReelLe: true },
    }),
  ]);

  const parSemaine = new Map<number, Record<string, number>>();
  const bornes = eachWeekOfInterval({ start: debut, end: fin }, { weekStartsOn: 1 });
  for (const lundi of bornes) parSemaine.set(lundi.getTime(), {});

  const compter = (date: Date | null, marche: string) => {
    if (!date) return;
    const lundi = startOfWeek(date, { weekStartsOn: 1 }).getTime();
    const semaine = parSemaine.get(lundi);
    if (!semaine) return;
    semaine[marche] = (semaine[marche] ?? 0) + 1;
  };

  for (const echange of echanges) compter(echange.dateActivite, echange.etapeBusiness!);
  for (const ligne of rt) compter(ligne.creeLe, "RT");
  for (const ligne of rPlus) compter(ligne.rPlusLe, "R_PLUS");
  for (const ligne of dPlus) compter(ligne.demarrageReelLe, "D_PLUS");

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
    entonnoir: construireEntonnoir(total),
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
  const perimetreComplet = await perimetreDe(contexte);
  const perimetre = perimetreRestreint(perimetreComplet, filtres.proprietaireId);

  const besoinsDeLaPortee = filtreBesoinsParPortee(filtres.portee);
  const agence = filtres.agenceId ? { agenceId: filtres.agenceId } : {};
  const dansLePerimetre = { ...ACTIF, ...besoinsDeLaPortee, ...filtrePerimetre(perimetre), ...agence };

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
      select: { tjmVendu: true, coutJournalier: true, demarragePrevuLe: true, demarrageReelLe: true },
    }),
    db.besoin.findMany({
      where: {
        ...ACTIF,
        ...besoinsDeLaPortee,
        ...filtrePerimetre(perimetreDeLAgence),
        statut: { in: STATUTS_BESOIN_ACTIFS },
      },
      select: { statut: true, tjmMin: true, tjmMax: true, nbPostes: true },
    }),
    // Consultants du périmètre : ceux qui ont au moins une mission suivie ici.
    db.candidat.findMany({
      where: {
        ...ACTIF,
        anonymiseLe: null,
        statut: "CONSULTANT",
        missions: { some: { ...ACTIF, ...filtrePerimetre(perimetreDeLAgence), ...agence } },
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

  const cumul = cumulerMarges(enCours);
  // Le CA prévisionnel inclut les missions « À démarrer » (section 3 bis) :
  // le client a dit oui, c'est du chiffre d'affaires engagé.
  const cumulAVenir = cumulerMarges(aDemarrer);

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
    pipelinePondere: pipelinePondere(besoinsActifs),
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
  const perimetre = await perimetreDe(contexte);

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
  if (!moi) return { taches: [], rtEnAttente: [] };

  const [taches, rtEnAttente] = await Promise.all([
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
  ]);

  return {
    taches,
    rtEnAttente: rtEnAttente.map((positionnement) => ({
      ...positionnement,
      // Même raison : ramener les deux bornes à minuit ne suffit pas si l'une
      // des journées de l'intervalle ne fait pas 24 heures.
      joursDAttente: joursEntre(positionnement.creeLe, maintenant),
    })),
  };
}

export type ActionsDuJour = Awaited<ReturnType<typeof lireActionsDuJour>>;
