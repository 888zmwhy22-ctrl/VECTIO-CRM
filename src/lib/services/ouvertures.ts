/**
 * =============================================================================
 *  Service — Les ouvertures de compte (lot 9b)
 * =============================================================================
 *  « Louis a ouvert le compte : NOVA RETAIL. » Ce service lit les ouvertures,
 *  pour l'annonce diffusée en direct comme pour l'historique consultable.
 *
 *  AUCUNE ÉCRITURE ICI, et c'est voulu : l'ouverture naît au D+, dans la
 *  transaction de `demarrerMission` (règle 18 — une mission naît d'un besoin,
 *  et une ouverture naît d'un D+). Exposer une création fabriquerait des
 *  ouvertures sans mission, donc des annonces sans affaire.
 *
 *  L'ANNONCE SUIT LA SOCIÉTÉ DU COMPTE (audit du 16/11/2026). Une ouverture
 *  est une nouvelle d'équipe commerciale : on la reçoit si l'on est d'une
 *  des sociétés du compte, ou rattaché au Groupe — qui voit déjà toutes les
 *  sociétés. Avant, le nom d'un nouveau client de Consulting partait chez
 *  chaque collaborateur de Mistral, alors que le compte lui-même ne se lit
 *  que dans sa société (règle 32). Le réglage « annoncer à tout le groupe »
 *  (`ParametresPilotage`, faux par défaut) rend l'ancien comportement.
 *
 *  LA RÈGLE EST ÉCRITE UNE FOIS, en deux formes côte à côte : une fonction
 *  pour une ouverture déjà lue (le direct), une clause Prisma pour une liste
 *  (le rattrapage et l'historique). Les trois chemins la suivent, sans quoi
 *  la reconnexion rejouerait ce que le direct avait tu.
 * =============================================================================
 */

import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { lireParametresPilotage } from "@/lib/services/reglages-pilotage";
import { bornesPage, liste } from "@/lib/services/liste";
import { echecIntrouvable, reussite, type Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";
import { ficheVisible, type Perimetre } from "@/lib/perimetre";
import { nomComplet } from "@/lib/utils";
import { compterOuverturesDeLaSociete } from "@/lib/services/indicateurs";

/** Ce qu'une annonce affiche, et rien de plus. */
export type Ouverture = {
  id: string;
  compteId: string;
  compteNom: string;
  /** Qui a fait le D+ (son prénom). Vide si sa fiche a disparu depuis. */
  parQui: string | null;
  ouvertLe: Date;
  /**
   * Le BM qui porte la mission née de ce D+, nom complet (corrections
   * terrain V1). Un collaborateur n'est pas une donnée cloisonnée : son nom
   * se lit déjà dans l'organigramme.
   */
  porteur: string | null;
  /**
   * Le consultant qui démarre — SEULEMENT pour qui voit la mission. Une
   * personne en mission ne se lit que dans le périmètre de sa mission
   * (règle 17, le vivier) : l'annonce ne doit pas l'apprendre à toute la
   * société. Les autres lisent « un consultant ».
   */
  consultant: string | null;
  /** Le démarrage réel de la mission. */
  demarreLe: Date | null;
  /**
   * Lot K : les comptes ouverts par la société du compte depuis le 1er janvier
   * de l'année de cette ouverture, elle comprise. `null` hors de l'annonce
   * (l'historique n'en a pas besoin).
   */
  comptesOuvertsAnnee: number | null;
};

const CHAMPS = {
  id: true,
  compteId: true,
  ouvertLe: true,
  compte: { select: { nom: true, entite: true } },
  ouvertPar: { select: { prenom: true, nom: true } },
  mission: {
    select: {
      proprietaireId: true,
      entite: true,
      compteId: true,
      demarrageReelLe: true,
      proprietaire: { select: { prenom: true, nom: true } },
      candidat: { select: { prenom: true, nom: true } },
    },
  },
} as const;

type LigneLue = Prisma.OuvertureDeCompteGetPayload<{ select: typeof CHAMPS }>;

function presenter(ligne: LigneLue, perimetre: Perimetre): Ouverture {
  const mission = ligne.mission;
  return {
    id: ligne.id,
    compteId: ligne.compteId,
    compteNom: ligne.compte.nom,
    parQui: ligne.ouvertPar?.prenom ?? null,
    ouvertLe: ligne.ouvertLe,
    porteur: mission?.proprietaire ? nomComplet(mission.proprietaire.prenom, mission.proprietaire.nom) : null,
    consultant:
      mission && ficheVisible(perimetre, mission) ? nomComplet(mission.candidat.prenom, mission.candidat.nom) : null,
    demarreLe: mission?.demarrageReelLe ?? null,
    comptesOuvertsAnnee: null,
  };
}

/** Lot K : le compteur de l'annonce, par `indicateurs.ts` (règle 21). */
async function avecCompteur(ouverture: Ouverture, entite: string): Promise<Ouverture> {
  const annee = ouverture.ouvertLe.getFullYear();
  const periode = { gte: new Date(annee, 0, 1), lte: ouverture.ouvertLe };
  return { ...ouverture, comptesOuvertsAnnee: await compterOuverturesDeLaSociete(entite, periode) };
}

/**
 * Qui reçoit l'annonce d'une ouverture : la société du compte, le Groupe, ou
 * tout le monde si le réglage le demande. Pure : testée sans base.
 */
export function recoitLOuverture(
  contexte: Pick<Contexte, "societes">,
  entiteDuCompte: string,
  annoncerAuGroupe: boolean,
): boolean {
  if (annoncerAuGroupe || contexte.societes.toutLeGroupe) return true;
  return contexte.societes.codes.includes(entiteDuCompte);
}

/** La même règle, en clause Prisma sur `OuvertureDeCompte`. */
export function clauseOuverturesRecues(
  contexte: Pick<Contexte, "societes">,
  annoncerAuGroupe: boolean,
): Prisma.OuvertureDeCompteWhereInput {
  if (annoncerAuGroupe || contexte.societes.toutLeGroupe) return {};
  return { compte: { is: { entite: { in: [...contexte.societes.codes] } } } };
}

async function annoncerAuGroupe(): Promise<boolean> {
  return (await lireParametresPilotage()).annoncerOuverturesAuGroupe;
}

/** Une ouverture précise, pour l'annonce que le bus vient de signaler. */
export async function lireOuverture(id: string, contexte: Contexte) {
  const [ligne, auGroupe] = await Promise.all([
    db.ouvertureDeCompte.findUnique({ where: { id }, select: CHAMPS }),
    annoncerAuGroupe(),
  ]);
  // Une ouverture qui ne nous est pas annoncée répond comme une ouverture
  // inexistante : le flux n'a rien à dire, et ne dit pas pourquoi.
  if (!ligne || !recoitLOuverture(contexte, ligne.compte.entite, auGroupe)) {
    return echecIntrouvable("Cette ouverture n'existe plus.");
  }
  return reussite(await avecCompteur(presenter(ligne, await perimetreDe(contexte)), ligne.compte.entite));
}

/**
 * Les ouvertures postérieures à celle-ci, de la plus ancienne à la plus
 * récente.
 *
 * C'EST LE RATTRAPAGE DE LA RECONNEXION. Azure coupe un flux resté silencieux
 * trop longtemps ; `EventSource` se reconnecte seul, en renvoyant le dernier
 * identifiant reçu dans l'en-tête `Last-Event-ID`. On rejoue alors ce qui
 * s'est passé pendant la coupure — sans cette fonction, une ouverture tombée
 * dans l'intervalle serait perdue pour tous ceux qui n'ont rien rechargé.
 *
 * LA BORNE EST UNE DATE, pas un identifiant : `cuid()` n'est pas ordonnable.
 * À égalité de date — deux D+ dans la même milliseconde —, l'identifiant
 * départage, ce qui rend la reprise stable.
 */
export async function ouverturesDepuis(id: string | null, contexte: Contexte, maximum = 20) {
  const recues = clauseOuverturesRecues(contexte, await annoncerAuGroupe());
  const depuis = id
    ? await db.ouvertureDeCompte.findUnique({
        where: { id },
        select: { ouvertLe: true, id: true },
      })
    : null;

  const lignes = await db.ouvertureDeCompte.findMany({
    where: {
      AND: [
        recues,
        depuis
          ? {
              OR: [
                { ouvertLe: { gt: depuis.ouvertLe } },
                { ouvertLe: depuis.ouvertLe, id: { gt: depuis.id } },
              ],
            }
          : // Sans repère, on ne rejoue RIEN : quelqu'un qui ouvre le CRM ce
            // matin n'a pas à recevoir les annonces d'hier soir en rafale. Le
            // direct commence à la connexion ; le passé est dans l'historique.
            { id: "" },
      ],
    },
    orderBy: [{ ouvertLe: "asc" }, { id: "asc" }],
    take: maximum,
    select: CHAMPS,
  });

  const perimetre = await perimetreDe(contexte);
  return Promise.all(lignes.map((ligne) => avecCompteur(presenter(ligne, perimetre), ligne.compte.entite)));
}

/**
 * Ce qui a été ouvert DEPUIS un instant — le rattrapage d'un écran sorti de
 * veille, d'après le repère « t:… » du flux (`lireCurseurDuFlux`). Même
 * filtre de destinataires que le direct ; les plus récentes si elles sont
 * plus nombreuses que `maximum`, rendues dans l'ordre où elles sont arrivées.
 */
export async function ouverturesDepuisLe(instant: Date, contexte: Contexte, maximum = 20) {
  const recues = clauseOuverturesRecues(contexte, await annoncerAuGroupe());
  const lignes = await db.ouvertureDeCompte.findMany({
    where: { AND: [recues, { ouvertLe: { gt: instant } }] },
    orderBy: [{ ouvertLe: "desc" }, { id: "desc" }],
    take: maximum,
    select: CHAMPS,
  });
  const perimetre = await perimetreDe(contexte);
  return Promise.all(lignes.reverse().map((ligne) => avecCompteur(presenter(ligne, perimetre), ligne.compte.entite)));
}

/**
 * L'historique des ouvertures, du plus récent au plus ancien.
 *
 * Le même filtre que l'annonce : on ne retrouve dans l'historique que les
 * ouvertures qu'on aurait reçues en direct.
 */
export async function listerOuvertures(
  filtres: { page?: number | null; parPage?: number | null },
  contexte: Contexte,
) {
  const bornes = bornesPage(filtres);
  const where = clauseOuverturesRecues(contexte, await annoncerAuGroupe());

  const [total, lignes] = await Promise.all([
    db.ouvertureDeCompte.count({ where }),
    db.ouvertureDeCompte.findMany({
      where,
      orderBy: [{ ouvertLe: "desc" }, { id: "desc" }],
      skip: bornes.skip,
      take: bornes.take,
      select: CHAMPS,
    }),
  ]);

  const perimetre = await perimetreDe(contexte);
  return liste(lignes.map((ligne) => presenter(ligne, perimetre)), total, bornes);
}

/**
 * L'ouverture née du D+ de cette mission, s'il y en a une et qu'on la reçoit.
 *
 * C'EST CE QUI MONTRE L'ANNONCE À SON AUTEUR (corrections terrain V1) : le
 * panneau du D+ la reçoit dans la réponse de son propre geste, sans dépendre
 * du flux en direct. Les autres écrans, eux, la reçoivent par le flux.
 */
export async function lireOuvertureDeLaMission(missionId: string, contexte: Contexte): Promise<Ouverture | null> {
  const ligne = await db.ouvertureDeCompte.findUnique({ where: { missionId }, select: { id: true } });
  if (!ligne) return null;
  const lue = await lireOuverture(ligne.id, contexte);
  return lue.succes ? lue.donnees : null;
}
