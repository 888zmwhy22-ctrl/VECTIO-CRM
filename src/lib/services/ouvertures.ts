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
 *  L'OUVERTURE N'EST PAS CLOISONNÉE, et c'est une décision. Le nom d'un
 *  compte et la personne qui le suit sont partagés par tout le monde
 *  (règle 17) : une annonce ne révèle donc rien de plus que la fiche compte,
 *  que chacun peut déjà ouvrir. Et c'est tout l'intérêt — une ouverture de
 *  compte est une nouvelle du GROUPE, pas d'une équipe. La masquer à ceux qui
 *  ne sont pas dans le périmètre la viderait de son sens.
 * =============================================================================
 */

import { db } from "@/lib/db";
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
  compte: { select: { nom: true } },
  ouvertPar: { select: { prenom: true, nom: true } },
} as const;

type LigneLue = {
  id: string;
  compteId: string;
  ouvertLe: Date;
  compte: { nom: string };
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

/** Une ouverture précise, pour l'annonce que le bus vient de signaler. */
export async function lireOuverture(id: string) {
  const ligne = await db.ouvertureDeCompte.findUnique({ where: { id }, select: CHAMPS });
  if (!ligne) return echecIntrouvable("Cette ouverture n'existe plus.");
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
export async function ouverturesDepuis(id: string | null, maximum = 20) {
  const depuis = id
    ? await db.ouvertureDeCompte.findUnique({
        where: { id },
        select: { ouvertLe: true, id: true },
      })
    : null;

  const lignes = await db.ouvertureDeCompte.findMany({
    where: depuis
      ? {
          OR: [
            { ouvertLe: { gt: depuis.ouvertLe } },
            { ouvertLe: depuis.ouvertLe, id: { gt: depuis.id } },
          ],
        }
      : // Sans repère, on ne rejoue RIEN : quelqu'un qui ouvre le CRM ce matin
        // n'a pas à recevoir les annonces d'hier soir en rafale. Le direct
        // commence à la connexion ; le passé est dans l'historique.
        { id: "" },
    orderBy: [{ ouvertLe: "asc" }, { id: "asc" }],
    take: maximum,
    select: CHAMPS,
  });

  return lignes.map(presenter);
}

/**
 * L'historique des ouvertures, du plus récent au plus ancien.
 *
 * `contexte` n'est pas utilisé pour filtrer — voir l'en-tête : une ouverture
 * n'est pas cloisonnée. Il est reçu quand même, parce que c'est la règle du
 * catalogue d'API (règle 22) : une fonction de service qui n'en reçoit pas
 * ne peut pas y entrer, et celle-ci a vocation à être lue par l'API.
 */
export async function listerOuvertures(
  filtres: { page?: number | null; parPage?: number | null },
  _contexte: Contexte,
) {
  const bornes = bornesPage(filtres);

  const [total, lignes] = await Promise.all([
    db.ouvertureDeCompte.count(),
    db.ouvertureDeCompte.findMany({
      orderBy: [{ ouvertLe: "desc" }, { id: "desc" }],
      skip: bornes.skip,
      take: bornes.take,
      select: CHAMPS,
    }),
  ]);

  return liste(lignes.map(presenter), total, bornes);
}
