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

/** Ce qu'une annonce affiche, et rien de plus. */
export type Ouverture = {
  id: string;
  compteId: string;
  compteNom: string;
  /** Qui a fait le D+. Vide si sa fiche a disparu depuis. */
  parQui: string | null;
  ouvertLe: Date;
};

const CHAMPS = {
  id: true,
  compteId: true,
  ouvertLe: true,
  compte: { select: { nom: true, entite: true } },
  ouvertPar: { select: { prenom: true, nom: true } },
} as const;

type LigneLue = {
  id: string;
  compteId: string;
  ouvertLe: Date;
  compte: { nom: string; entite: string };
  ouvertPar: { prenom: string; nom: string } | null;
};

/**
 * Le PRÉNOM seul, et c'est volontaire : « Louis a ouvert le compte » se lit
 * comme une nouvelle qu'un collègue annonce, « Louis Dubarry a ouvert le
 * compte » comme une ligne de journal. On est entre nous.
 */
function presenter(ligne: LigneLue): Ouverture {
  return {
    id: ligne.id,
    compteId: ligne.compteId,
    compteNom: ligne.compte.nom,
    parQui: ligne.ouvertPar?.prenom ?? null,
    ouvertLe: ligne.ouvertLe,
  };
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
  return reussite(presenter(ligne));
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

  return lignes.map(presenter);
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

  return liste(lignes.map(presenter), total, bornes);
}
