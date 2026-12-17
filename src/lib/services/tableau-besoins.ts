/**
 * =============================================================================
 *  Service — RT & besoins en colonnes (lot 10d)
 * =============================================================================
 *  Six colonnes : Besoin ouvert → Shooté → RT → R+ → Démarré (D+) → Perdu /
 *  abandonné. Chacune annonce son nombre, son montant mensuel (tarif × 20
 *  jours) et son montant pondéré par la probabilité réglée de l'étape.
 *
 *  LECTURE SEULE, ET C'EST VOULU. Une colonne ne se CHOISIT pas : depuis le
 *  lot 10a, l'étape d'un besoin se calcule d'après ses positionnements et ses
 *  missions (`recalculerStatutBesoin`). Glisser une carte déclenche donc
 *  l'écriture qui fait réellement avancer l'affaire — envoyer un CV, faire un
 *  RT, obtenir un R+, enregistrer un D+, clore avec un motif — par les
 *  services qui existaient déjà, avec leurs règles de passage, leurs droits
 *  et leur journal. Ce fichier n'en réécrit aucune : il prépare seulement ce
 *  que l'écran doit savoir pour proposer le bon geste.
 *
 *  LES CHIFFRES ne se calculent pas ici (règle 21) : le tarif d'un besoin et
 *  le total d'une colonne viennent de `src/lib/business.ts`, les alertes de
 *  `src/lib/rythme.ts`, les probabilités du réglage du pilotage.
 *
 *  LES COLONNES FINALES SONT BORNÉES : un besoin démarré ou clos depuis plus
 *  de trente jours n'y figure plus — sans quoi elles grossiraient sans fin et
 *  noieraient ce qui se joue. Leur nombre est annoncé, et « anciens » les
 *  rend toutes.
 * =============================================================================
 */

import { subDays } from "date-fns";
import { db } from "@/lib/db";
import { ACTIF, filtreArchives, lireVueArchives } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import { filtreBesoins, ficheDansSonPerimetrePropre, type Perimetre } from "@/lib/perimetre";
import {
  MOTIFS_CLOTURE_BESOIN,
  STATUTS_BESOIN,
  STATUTS_BESOIN_ACTIFS,
  STATUTS_BESOIN_CLOS,
  libelle,
} from "@/lib/referentiels";
import {
  probabiliteDuStatut,
  tarifDuBesoin,
  totalDeColonne,
} from "@/lib/business";
import { alertesDuBesoin, type AlerteBesoin } from "@/lib/rythme";
import { contientTexte, nomComplet } from "@/lib/utils";
import { schemaTableauBesoins } from "@/lib/validations";
import { echecValidation, reussite, type Contexte } from "@/lib/services/contexte";
import { piecesDuDPlus, type PiecesDuDPlus } from "@/lib/services/missions";
import { perimetreDe } from "@/lib/services/perimetre";
import { lirePonderations } from "@/lib/services/reglages-pilotage";
import { porteesChoisissables } from "@/lib/services/tableau-de-bord";
import type { Prisma } from "@/generated/prisma/client";

/** Les six colonnes, dans l'ordre du pipeline. « CLOS » réunit Perdu et Abandonné. */
export const COLONNES_BESOINS = ["OUVERT", "SHOOTE", "RT", "R_PLUS", "D_PLUS", "CLOS"] as const;
export type ColonneBesoins = (typeof COLONNES_BESOINS)[number];

/** Au-delà, un besoin démarré ou clos quitte sa colonne (il reste dans « anciens »). */
export const JOURS_COLONNES_FINALES = 30;

/** Valeur du filtre BM pour « moi seul ». Vide = moi et toute mon équipe. */
export const BM_MOI = "moi";

/** La référence lisible d'un besoin : « B-0041 ». Écrite une fois. */
export function referenceBesoin(numero: number): string {
  return `B-${String(numero).padStart(4, "0")}`;
}

/** « 9/11 » : court, et identique sur le serveur et dans le navigateur. */
function jourMois(date: Date): string {
  return `${date.getDate()}/${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function colonneDuStatut(statut: string): ColonneBesoins {
  return STATUTS_BESOIN_CLOS.includes(statut) ? "CLOS" : (statut as ColonneBesoins);
}

// -----------------------------------------------------------------------------
//  Ce que l'écran reçoit
// -----------------------------------------------------------------------------

export type PositionnementDeCarte = {
  id: string;
  etape: string;
  candidat: string;
  /** Qui a positionné ce candidat, quand ce n'est pas le BM du besoin. */
  positionnePar: string | null;
  tjmVendu: number | null;
  demarragePrevuLe: Date | null;
};

export type MissionADemarrer = {
  id: string;
  /** Le R+ qui l'a fait naître : le retour arrière R+ → RT l'annule d'abord. */
  positionnementId: string | null;
  candidatId: string;
  candidat: string;
  demarragePrevuLe: Date;
  pieces: PiecesDuDPlus;
};

export type CarteBesoin = {
  id: string;
  reference: string;
  titre: string;
  compte: { id: string; nom: string };
  statut: string;
  colonne: ColonneBesoins;
  /** Tarif retenu (€/j) — le TJM vendu s'il y a un R+ visible, sinon le TJM haut. */
  tarif: number | null;
  tarifVendu: boolean;
  /** La ligne d'état : « 2 CV envoyés », « RT de X · retour attendu »… */
  etat: string;
  bm: { id: string; nom: string } | null;
  /** Ceux qui ont positionné un candidat sans être le BM (vente croisée). */
  positionnePar: string[];
  /** La prochaine action datée : tâche ouverte ou rendez-vous à venir. */
  prochaineAction: Date | null;
  /** Le repère d'une carte finale : « démarré le 9/11 », « clos le 3/11 ». */
  repere: string | null;
  /**
   * Ce que dit le pied de la carte : « relance 12/11 », ou le repère d'une
   * carte finale. Écrit ICI, sur le serveur : formaté dans le navigateur, il
   * pourrait différer du rendu serveur (le défaut corrigé le 13/11/2026).
   */
  relance: string | null;
  alertes: AlerteBesoin[];
  /** Les positionnements actifs, pour proposer le bon candidat au passage. */
  positionnements: PositionnementDeCarte[];
  /** Les missions « à démarrer » nées d'un R+, pour le D+. */
  missionsADemarrer: MissionADemarrer[];
  /** Une fiche archivée est en lecture seule : elle ne se déplace pas. */
  archive: boolean;
};

export type ColonneDuTableau = {
  colonne: ColonneBesoins;
  libelle: string;
  probabilite: number;
  mensuel: number;
  pondere: number;
  sansTarif: number;
  cartes: CarteBesoin[];
};

// -----------------------------------------------------------------------------
//  Lecture
// -----------------------------------------------------------------------------

/**
 * Le tableau « RT & besoins » de qui regarde, cloisonné par périmètre et par
 * société (règles 17 et 32). Les filtres BM et société S'AJOUTENT au
 * périmètre, ils ne l'élargissent jamais (règle 21).
 */
export async function lireTableauBesoins(entree: unknown, contexte: Contexte, maintenant = new Date()) {
  const analyse = schemaTableauBesoins.safeParse(entree ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  const filtres = analyse.data;

  const perimetre = await perimetreDe(contexte);
  const portees = porteesChoisissables(contexte);
  const portee: Portee =
    portees.find((option) => option.valeur === filtres.portee)?.valeur ?? portees[0]?.valeur ?? "groupe";
  const personnes = await personnesChoisissables(perimetre);

  // Le BM demandé doit être dans le périmètre : un identifiant tapé à la main
  // ne fait rien voir de plus, il ne fait rien voir du tout.
  const bm =
    filtres.bm === BM_MOI
      ? contexte.utilisateurId
      : filtres.bm && personnes.some((personne) => personne.valeur === filtres.bm)
        ? filtres.bm
        : null;

  const borne = subDays(maintenant, JOURS_COLONNES_FINALES);
  // Les archives restent consultables, en lecture seule (règle 8) : sur
  // elles, la borne des trente jours n'a pas de sens.
  const vue = lireVueArchives(filtres.archives);
  const toutes = filtres.anciens || vue !== "actifs";
  const base: Prisma.BesoinWhereInput = {
    ...filtreArchives(vue),
    ...filtreBesoinsParPortee(portee),
    ...filtreBesoins(perimetre),
    ...(bm ? { proprietaireId: bm } : {}),
    ...(filtres.recherche
      ? {
          OR: [
            { titre: contientTexte(filtres.recherche) },
            { competences: contientTexte(filtres.recherche) },
            { compte: { is: { nom: contientTexte(filtres.recherche) } } },
          ],
        }
      : {}),
  };
  // Un D+ se date par le démarrage RÉEL de sa mission, une clôture par sa
  // date de clôture. « Récent » se décide ici, et nulle part ailleurs.
  const recents: Prisma.BesoinWhereInput = {
    OR: [
      { statut: { in: STATUTS_BESOIN_ACTIFS } },
      { statut: "D_PLUS", missions: { some: { ...ACTIF, demarrageReelLe: { gte: borne } } } },
      { statut: { in: STATUTS_BESOIN_CLOS }, clotureLe: { gte: borne } },
    ],
  };

  const [besoins, anciens, ponderations, archives] = await Promise.all([
    db.besoin.findMany({
      where: toutes ? base : { AND: [base, recents] },
      orderBy: [{ priorite: "desc" }, { creeLe: "desc" }],
      select: {
        id: true,
        numero: true,
        titre: true,
        statut: true,
        entite: true,
        tjmMin: true,
        tjmMax: true,
        motifCloture: true,
        clotureLe: true,
        creeLe: true,
        archiveLe: true,
        proprietaireId: true,
        compte: { select: { id: true, nom: true } },
        proprietaire: { select: { id: true, prenom: true, nom: true } },
        positionnements: {
          where: ACTIF,
          orderBy: { creeLe: "asc" },
          select: {
            id: true,
            etape: true,
            tjmVendu: true,
            demarragePrevuLe: true,
            creeLe: true,
            rtLe: true,
            rPlusLe: true,
            refuseLe: true,
            proprietaireId: true,
            proprietaire: { select: { prenom: true, nom: true } },
            candidat: { select: { prenom: true, nom: true } },
          },
        },
        missions: {
          where: { ...ACTIF, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } },
          select: {
            id: true,
            statut: true,
            candidatId: true,
            positionnementId: true,
            demarragePrevuLe: true,
            demarrageReelLe: true,
            candidat: { select: { prenom: true, nom: true } },
          },
        },
      },
    }),
    toutes
      ? Promise.resolve(0)
      : db.besoin.count({ where: { AND: [base, { statut: { in: ["D_PLUS", ...STATUTS_BESOIN_CLOS] } }, { NOT: recents }] } }),
    lirePonderations(),
    // Lot J : « Voir les archivés (n) », avec les mêmes critères (la vue
    // posée par `base` est remplacée, clé pour clé).
    db.besoin.count({ where: { ...base, ...filtreArchives("archives") } }),
  ]);

  const ids = besoins.map((besoin) => besoin.id);
  const [echangesPasses, echangesAVenir, taches] = ids.length
    ? await Promise.all([
        db.activite.groupBy({
          by: ["besoinId"],
          where: { ...ACTIF, besoinId: { in: ids }, dateActivite: { lte: maintenant } },
          _max: { dateActivite: true },
        }),
        db.activite.groupBy({
          by: ["besoinId"],
          where: { ...ACTIF, besoinId: { in: ids }, dateActivite: { gt: maintenant } },
          _min: { dateActivite: true },
        }),
        db.tache.groupBy({
          by: ["besoinId"],
          where: { ...ACTIF, besoinId: { in: ids }, statut: "A_FAIRE" },
          _min: { echeanceLe: true },
        }),
      ])
    : [[], [], []];
  const dernierEchange = new Map(echangesPasses.map((ligne) => [ligne.besoinId, ligne._max.dateActivite]));
  const prochainEchange = new Map(echangesAVenir.map((ligne) => [ligne.besoinId, ligne._min.dateActivite]));
  const prochaineTache = new Map(taches.map((ligne) => [ligne.besoinId, ligne._min.echeanceLe]));

  const cartes: CarteBesoin[] = await Promise.all(
    besoins.map(async (besoin) => {
      // RÈGLE 32 : sur un besoin vu par un accès partagé, le TJM vendu reste
      // masqué — sauf celui qu'on a négocié soi-même.
      const chezSoi = ficheDansSonPerimetrePropre(perimetre, besoin);
      const visible = (proprietaireId: string | null) =>
        chezSoi || (proprietaireId !== null && proprietaireId === contexte.utilisateurId);
      const positionnements = besoin.positionnements.map((positionnement) => ({
        ...positionnement,
        tjmVendu: visible(positionnement.proprietaireId) ? positionnement.tjmVendu : null,
      }));

      const tjmVendus = positionnements
        .filter((positionnement) => positionnement.etape === "R_PLUS")
        .map((positionnement) => positionnement.tjmVendu);
      const tarif = tarifDuBesoin({ tjmMin: besoin.tjmMin, tjmMax: besoin.tjmMax, tjmVendus });

      const derniereAction = [
        besoin.creeLe,
        dernierEchange.get(besoin.id) ?? null,
        ...besoin.positionnements.flatMap((p) => [p.creeLe, p.rtLe, p.rPlusLe, p.refuseLe]),
      ]
        .filter((date): date is Date => date instanceof Date)
        .reduce((plusRecente, date) => (date > plusRecente ? date : plusRecente));
      const prochaineAction =
        [prochaineTache.get(besoin.id) ?? null, prochainEchange.get(besoin.id) ?? null]
          .filter((date): date is Date => date instanceof Date)
          .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

      const missionDemarree = besoin.missions
        .filter((mission) => mission.demarrageReelLe)
        .sort((a, b) => b.demarrageReelLe!.getTime() - a.demarrageReelLe!.getTime())[0];
      const aDemarrer = besoin.statut === "R_PLUS"
        ? await Promise.all(
            besoin.missions
              .filter((mission) => mission.statut === "A_DEMARRER")
              .map(async (mission) => ({
                id: mission.id,
                positionnementId: mission.positionnementId,
                candidatId: mission.candidatId,
                candidat: nomComplet(mission.candidat.prenom, mission.candidat.nom),
                demarragePrevuLe: mission.demarragePrevuLe,
                pieces: await piecesDuDPlus(mission),
              })),
          )
        : [];

      const positionnePar = [
        ...new Set(
          besoin.positionnements
            .filter((p) => p.proprietaireId && p.proprietaireId !== besoin.proprietaireId && p.proprietaire)
            .map((p) => nomComplet(p.proprietaire!.prenom, p.proprietaire!.nom)),
        ),
      ];

      return {
        id: besoin.id,
        reference: referenceBesoin(besoin.numero),
        titre: besoin.titre,
        compte: besoin.compte,
        statut: besoin.statut,
        colonne: colonneDuStatut(besoin.statut),
        tarif,
        tarifVendu: tjmVendus.some((tjm) => typeof tjm === "number" && tjm > 0),
        etat: ligneDEtat(besoin, positionnements, missionDemarree ?? null),
        bm: besoin.proprietaire
          ? { id: besoin.proprietaire.id, nom: nomComplet(besoin.proprietaire.prenom, besoin.proprietaire.nom) }
          : null,
        positionnePar,
        prochaineAction,
        repere:
          besoin.statut === "D_PLUS" && missionDemarree?.demarrageReelLe
            ? `démarré le ${jourMois(missionDemarree.demarrageReelLe)}`
            : STATUTS_BESOIN_CLOS.includes(besoin.statut) && besoin.clotureLe
              ? `clos le ${jourMois(besoin.clotureLe)}`
              : null,
        relance: prochaineAction ? `relance ${jourMois(prochaineAction)}` : null,
        alertes: alertesDuBesoin({ statut: besoin.statut, derniereAction, prochaineAction }, maintenant),
        positionnements: positionnements.map((p) => ({
          id: p.id,
          etape: p.etape,
          candidat: nomComplet(p.candidat.prenom, p.candidat.nom),
          positionnePar:
            p.proprietaireId && p.proprietaireId !== besoin.proprietaireId && p.proprietaire
              ? nomComplet(p.proprietaire.prenom, p.proprietaire.nom)
              : null,
          tjmVendu: p.tjmVendu,
          demarragePrevuLe: p.demarragePrevuLe,
        })),
        missionsADemarrer: aDemarrer,
        archive: besoin.archiveLe !== null,
      };
    }),
  );

  const retenues = filtres.reveiller ? cartes.filter((carte) => carte.alertes.length > 0) : cartes;

  const colonnes: ColonneDuTableau[] = COLONNES_BESOINS.map((colonne) => {
    const cartesDeLaColonne = retenues.filter((carte) => carte.colonne === colonne);
    const probabilite = colonne === "CLOS" ? 0 : probabiliteDuStatut(colonne, ponderations);
    return {
      colonne,
      libelle:
        colonne === "CLOS"
          ? "Perdu / abandonné"
          : colonne === "D_PLUS"
            ? "Démarré (D+)"
            : libelle(STATUTS_BESOIN, colonne),
      probabilite,
      ...totalDeColonne(cartesDeLaColonne, probabilite),
      cartes: cartesDeLaColonne,
    };
  });

  return reussite({
    colonnes,
    anciens,
    archives,
    filtres: {
      bm: filtres.bm === BM_MOI ? BM_MOI : bm,
      portee,
      reveiller: filtres.reveiller,
      recherche: filtres.recherche ?? null,
      anciens: filtres.anciens,
      vue,
    },
    options: { portees, personnes },
  });
}

export type TableauBesoins = Extract<Awaited<ReturnType<typeof lireTableauBesoins>>, { succes: true }>["donnees"];

/**
 * Les personnes qu'on peut choisir comme BM : les ACTIVES de son périmètre
 * (règle 31). Les personnes ne sont pas cloisonnées (règle 17), mais
 * proposer quelqu'un dont on ne voit aucun besoin n'aurait pas de sens.
 */
async function personnesChoisissables(perimetre: Perimetre) {
  const personnes = await db.utilisateur.findMany({
    where: {
      actif: true,
      ...(perimetre.total ? {} : { id: { in: [...perimetre.utilisateurIds] } }),
    },
    orderBy: [{ prenom: "asc" }, { nom: "asc" }],
    select: { id: true, prenom: true, nom: true },
  });
  return personnes.map((personne) => ({ valeur: personne.id, libelle: nomComplet(personne.prenom, personne.nom) }));
}

/**
 * Ce que dit la carte sous le nom du client : où en est l'affaire, en une
 * ligne. Le RT et le R+ nomment le candidat ; un R+ dit quand il démarre.
 */
function ligneDEtat(
  besoin: { statut: string; motifCloture: string | null },
  positionnements: { etape: string; candidat: { prenom: string; nom: string }; demarragePrevuLe: Date | null }[],
  missionDemarree: { demarrageReelLe: Date | null; candidat: { prenom: string; nom: string } } | null,
): string {
  const nom = (p: { candidat: { prenom: string; nom: string } }) => nomComplet(p.candidat.prenom, p.candidat.nom);
  const parEtape = (etape: string) => positionnements.filter((p) => p.etape === etape);
  switch (besoin.statut) {
    case "OUVERT":
      return positionnements.length === 0 ? "Aucun candidat positionné" : "Candidats refusés · à relancer";
    case "SHOOTE": {
      const envoyes = parEtape("SHOOTE").length;
      return envoyes === 0
        ? "CV refusés · nouveau profil à trouver"
        : `${envoyes} CV envoyé${envoyes > 1 ? "s" : ""} au client`;
    }
    case "RT": {
      const rt = parEtape("RT");
      return rt.length === 1 ? `RT de ${nom(rt[0])} · retour attendu` : `${rt.length} RT · retours attendus`;
    }
    case "R_PLUS": {
      const retenu = parEtape("R_PLUS")[0];
      if (!retenu) return "Candidat retenu";
      return retenu.demarragePrevuLe
        ? `${nom(retenu)} · démarre le ${jourMois(retenu.demarragePrevuLe)}`
        : `${nom(retenu)} · retenu`;
    }
    case "D_PLUS":
      return missionDemarree
        ? `${nomComplet(missionDemarree.candidat.prenom, missionDemarree.candidat.nom)} · en mission`
        : "En mission";
    default: {
      const etape = besoin.statut === "PERDU" ? "Perdu" : "Abandonné";
      return besoin.motifCloture
        ? `${etape} · ${libelle(MOTIFS_CLOTURE_BESOIN, besoin.motifCloture)}`
        : etape;
    }
  }
}

// -----------------------------------------------------------------------------
//  Vente croisée : prévenir le BM (lot 10d)
// -----------------------------------------------------------------------------

/** Sur combien de jours « Ma journée » rappelle ce que d'autres ont fait sur mes besoins. */
export const JOURS_AVIS_VENTE_CROISEE = 7;

export type AvisVenteCroisee = {
  date: Date;
  geste: "CV" | "RT";
  auteur: string;
  candidat: string;
  besoinId: string;
  reference: string;
  titre: string;
};

/**
 * Ce que D'AUTRES ont fait sur MES besoins ces sept derniers jours : un CV
 * envoyé ou un RT. Un recruteur peut présenter sur le besoin d'un collègue
 * de sa société (règle 32, vente croisée) ; le BM du besoin doit le savoir
 * sans aller le chercher.
 *
 * RIEN N'EST STOCKÉ (règle 20) : l'avis se lit dans le JOURNAL, qui dit déjà
 * qui a fait quoi et quand — une création de positionnement, ou son passage
 * en RT. L'auteur se lit là, pas dans le porteur du positionnement : un
 * candidat envoyé par Antoine puis présenté en RT par le BM lui-même ne doit
 * pas prévenir le BM de son propre geste.
 *
 * Lecture seule : passe en « voir comme », et montre alors les avis de la
 * personne regardée.
 */
export async function lireAvisVenteCroisee(contexte: Contexte, maintenant = new Date()): Promise<AvisVenteCroisee[]> {
  const moi = contexte.utilisateurId;
  if (!moi) return [];

  const lignes = await db.journalModification.findMany({
    where: {
      objet: "POSITIONNEMENT",
      creeLe: { gte: subDays(maintenant, JOURS_AVIS_VENTE_CROISEE) },
      OR: [{ action: "CREATION" }, { action: "MODIFICATION", champ: "etape", nouvelleValeur: "RT" }],
    },
    orderBy: { creeLe: "desc" },
    select: {
      objetId: true,
      action: true,
      creeLe: true,
      auteurId: true,
      auteur: { select: { prenom: true, nom: true } },
    },
  });
  // Les positionnements PASSÉS en RT après leur création — par qui que ce
  // soit, le BM compris : leur création était donc un simple envoi de CV.
  // Comparer les dates ne suffit pas : un CV envoyé puis présenté dans la
  // minute ressemblait à un RT d'emblée (vu en test, 13/11/2026).
  const passesEnRt = new Set(lignes.filter((ligne) => ligne.action === "MODIFICATION").map((ligne) => ligne.objetId));
  // Mes propres gestes ne me préviennent pas ; une ligne sans auteur (un
  // import, un script) ne prévient personne : on ne saurait pas dire qui.
  const avecAuteur = lignes.filter((ligne) => ligne.auteurId && ligne.auteurId !== moi && ligne.auteur);
  if (avecAuteur.length === 0) return [];

  const positionnements = await db.positionnement.findMany({
    where: {
      ...ACTIF,
      id: { in: [...new Set(avecAuteur.map((ligne) => ligne.objetId))] },
      besoin: { is: { ...ACTIF, proprietaireId: moi } },
    },
    select: {
      id: true,
      creeLe: true,
      rtLe: true,
      candidat: { select: { prenom: true, nom: true } },
      besoin: { select: { id: true, numero: true, titre: true } },
    },
  });
  const parId = new Map(positionnements.map((positionnement) => [positionnement.id, positionnement]));

  return avecAuteur.flatMap((ligne): AvisVenteCroisee[] => {
    const positionnement = parId.get(ligne.objetId);
    if (!positionnement) return [];
    // Une création est un RT quand le candidat a été présenté d'emblée :
    // `positionnerCandidat` pose alors le RT au même instant, et aucun
    // passage en RT ne suit au journal.
    const rtDEmblee =
      !passesEnRt.has(positionnement.id) &&
      positionnement.rtLe !== null &&
      Math.abs(positionnement.rtLe.getTime() - positionnement.creeLe.getTime()) < 60_000;
    return [
      {
        date: ligne.creeLe,
        geste: ligne.action === "CREATION" && !rtDEmblee ? "CV" : "RT",
        auteur: nomComplet(ligne.auteur!.prenom, ligne.auteur!.nom),
        candidat: nomComplet(positionnement.candidat.prenom, positionnement.candidat.nom),
        besoinId: positionnement.besoin.id,
        reference: referenceBesoin(positionnement.besoin.numero),
        titre: positionnement.besoin.titre,
      },
    ];
  });
}
