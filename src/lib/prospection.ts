/**
 * =============================================================================
 *  Ce qu'on ne démarche plus (lot 9b)
 * =============================================================================
 *  UN COMPTE OUVERT NE RETOURNE PAS EN PROSPECTION. Au premier D+, le compte
 *  et tous ses contacts quittent les listes de prospection, et ils ne peuvent
 *  plus y être ajoutés — ni à la main, ni par import.
 *
 *  LA RÈGLE EST ÉCRITE ICI, UNE FOIS, parce qu'elle a DEUX portes : la case à
 *  cocher d'une fiche contact (`basculerContactDansListe`) et le moteur
 *  d'import, qui rattache des centaines de lignes d'un coup. Écrite deux fois,
 *  elle aurait divergé — et c'est l'import qui l'aurait perdue, parce qu'un
 *  fichier réintroduit en silence ce qu'on croyait sorti.
 *
 *  DEUX CONDITIONS, ET NON UNE. L'ouverture (`ouvertures_de_compte`) est le
 *  FAIT : ce compte a eu un D+. Le statut, lui, se saisit à la main — on peut
 *  marquer une entreprise « client » sans qu'aucune mission n'ait démarré, et
 *  il serait absurde de la démarcher à froid pour autant. On ferme donc sur
 *  l'un OU l'autre.
 *
 *  PAS DE REQUÊTE PAR LIGNE : la fonction prend une LISTE d'identifiants et
 *  répond en une fois. Un import de deux mille contacts ne doit pas faire deux
 *  mille allers-retours pour poser la même question.
 *
 *  Ce fichier ne dépend pas de Next.js : il sert aux services comme au moteur
 *  d'import.
 * =============================================================================
 */

import type { Prisma } from "@/generated/prisma/client";

/** Statuts qui ferment un compte au démarchage à froid. */
const STATUTS_FERMES: readonly string[] = ["CLIENT", "CLIENT_INACTIF"];

/** Client Prisma ou transaction : la question se pose dans les deux. */
type ClientLecture = Pick<Prisma.TransactionClient, "compte">;

/**
 * Parmi les comptes proposés, ceux qu'on ne démarche plus — par identifiant,
 * avec leur nom pour que le refus puisse le citer.
 *
 * Un identifiant absent de la réponse est un compte encore prospectable.
 */
export async function comptesFermesAuDemarchage(
  client: ClientLecture,
  compteIds: readonly string[],
): Promise<Map<string, string>> {
  const utiles = [...new Set(compteIds.filter(Boolean))];
  if (utiles.length === 0) return new Map();

  const comptes = await client.compte.findMany({
    where: {
      id: { in: utiles },
      // L'ensemble à INCLURE, jamais une négation : `NOT (… IN …)` vaut NULL
      // sur une colonne vide et perdrait des lignes (règle 17).
      OR: [{ statut: { in: [...STATUTS_FERMES] } }, { ouverture: { isNot: null } }],
    },
    select: { id: true, nom: true },
  });

  return new Map(comptes.map((compte) => [compte.id, compte.nom]));
}

/**
 * Le refus, écrit une fois pour les deux portes.
 *
 * IL DIT POURQUOI ET QUOI FAIRE À LA PLACE : « refusé » tout court ferait
 * recommencer, ou pire, créer une seconde liste pour contourner.
 */
export function refusDeProspection(nomDuCompte: string): string {
  return `« ${nomDuCompte} » est un compte client : ses contacts ne se démarchent plus à froid. Passez par un échange ou un rendez-vous plutôt que par une liste de prospection.`;
}
