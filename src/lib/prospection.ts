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
import { ACTIF } from "@/lib/archivage";
import { STATUTS_MISSION } from "@/lib/referentiels";

/** Statuts qui ferment un compte au démarchage à froid. */
const STATUTS_FERMES: readonly string[] = ["CLIENT", "CLIENT_INACTIF"];

/** Les missions qui font un client : toutes, sauf celles annulées avant démarrage. */
const MISSIONS_QUI_FONT_UN_CLIENT: string[] = STATUTS_MISSION.map((s) => s.valeur as string).filter(
  (statut) => statut !== "ANNULEE_AVANT_DEMARRAGE",
);

/**
 * LE CLIENT, DÉFINI UNE FOIS (lot 14, décision 4 de Louis) : un D+, « déjà
 * client avant le CRM », une mission non annulée, ou le statut « Client » /
 * « Client inactif ». Le compte LUI-MÊME : une filiale cliente ne rend pas
 * client tout le groupe. Jumeau en mémoire : `compteClientPourLeDemarchage`
 * (`src/lib/reservation-contact.ts`), confronté par un test.
 *
 * `compteEstClient` (business.ts) garde sa propre définition, FIGÉE à la prise
 * (règle 33) : elle compte des objectifs passés, celle-ci décide qui on appelle.
 */
export const CLAUSE_COMPTE_CLIENT: Prisma.CompteWhereInput = {
  OR: [
    { ouverture: { isNot: null } },
    { dejaClientAvantCrm: true },
    { statut: { in: [...STATUTS_FERMES] } },
    { missions: { some: { archiveLe: null, statut: { in: MISSIONS_QUI_FONT_UN_CLIENT } } } },
  ],
};

/**
 * LE COMPTE LIBRE (décision de Louis du 08/12/2026) : ni archivé, ni attribué,
 * ni client. Tout le monde le voit et l'appelle, dans TOUT le groupe ; personne
 * ne le prend pour soi — seuls les Founders attribuent (`attribuerComptes`).
 * Appeler un de ses contacts ne lui donne pas de porteur.
 *
 * La négation de `CLAUSE_COMPTE_CLIENT` est sûre ici : elle ne porte que sur
 * des colonnes NON NULLES et des relations, jamais sur une colonne vide qui
 * ferait valoir NULL au `NOT` (règle 17).
 */
export const CLAUSE_COMPTE_LIBRE: Prisma.CompteWhereInput = {
  archiveLe: null,
  proprietaireId: null,
  NOT: CLAUSE_COMPTE_CLIENT,
};

/** Le contact LIBRE : sans porteur, chez un compte libre. */
export const CLAUSE_CONTACT_LIBRE: Prisma.ContactWhereInput = {
  proprietaireId: null,
  compte: { is: CLAUSE_COMPTE_LIBRE },
};

/** Parmi ces comptes, les LIBRES — en une requête, pour une liste comme pour une fiche. */
export async function comptesLibres(client: ClientLecture, compteIds: readonly (string | null | undefined)[]): Promise<Set<string>> {
  const utiles = [...new Set(compteIds.filter((id): id is string => !!id))];
  if (utiles.length === 0) return new Set();
  const libres = await client.compte.findMany({
    where: { id: { in: utiles }, ...CLAUSE_COMPTE_LIBRE },
    select: { id: true },
  });
  return new Set(libres.map((compte) => compte.id));
}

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
      // La définition unique du client (lot 14) : D+, déjà client, mission, statut.
      ...CLAUSE_COMPTE_CLIENT,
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

/**
 * Une relance OUVERTE : à faire, non archivée. Une seule définition, que lisent
 * la sélection du mode appel (« Aujourd'hui », « À relancer ») et la
 * réservation (une relance à venir prolonge le suivi, règle 54).
 */
export const RELANCE_OUVERTE = { ...ACTIF, statut: "A_FAIRE" } as const;
