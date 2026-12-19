/**
 * =============================================================================
 *  Service — l'annonce d'un R+ (lot K, décision de Louis du 08/12/2026)
 * =============================================================================
 *  « R+ ! » au centre de l'écran, chez l'auteur ET chez toute l'équipe. Ce
 *  service LIT seulement : le R+ s'écrit dans `changerEtapePositionnement`,
 *  qui signale le bus après son commit (règle 30).
 *
 *  QUI LA REÇOIT : la même règle que l'ouverture de compte (`recoitLOuverture`)
 *  — la société du besoin, le Groupe, ou tout le monde si le réglage
 *  « annoncer à tout le groupe » est actif. Une seule règle pour les deux
 *  annonces : sinon un R+ partirait là où l'ouverture qui le suit ne part pas.
 *
 *  CE QU'ELLE DIT, SELON QUI REGARDE :
 *   - le client et le BM, à tous ceux qui la reçoivent : un compte se lit dans
 *     toute sa société, et le nom d'un collaborateur n'est pas cloisonné ;
 *   - le candidat, à qui voit le besoin seulement (règle 17) ;
 *   - le TJM vendu, à qui voit les chiffres de la mission seulement
 *     (`chiffresDeMissionVisibles`, règles 19 et 55) — les autres lisent
 *     l'annonce sans le prix.
 *
 *  Le compteur « R+ du mois » vient d'`indicateurs.ts` (règle 21) : la même
 *  clause que la grille, sur toute la société, pour qu'il ne dépende pas du
 *  lecteur.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { cleJour } from "@/lib/periodes";
import type { AnnonceRPlus } from "@/lib/annonce-rplus";
import { ficheVisible } from "@/lib/perimetre";
import { nomComplet } from "@/lib/utils";
import { echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { compterOuverturesAuRPlusDeLaSociete, compterRPlusDeLaSociete, MISSION_QUI_OUVRE_LE_COMPTE } from "@/lib/services/indicateurs";
import { recoitLOuverture } from "@/lib/services/ouvertures";
import { perimetreDe } from "@/lib/services/perimetre";
import { lireParametresPilotage } from "@/lib/services/reglages-pilotage";
import { chiffresDeMissionVisibles } from "@/lib/services/visibilite";

/** Le mois civil (heure de Paris, fuseau imposé) qui contient cet instant. */
export function bornesDuMoisDe(instant: Date): { gte: Date; lte: Date } {
  const debut = new Date(instant.getFullYear(), instant.getMonth(), 1);
  const suivant = new Date(instant.getFullYear(), instant.getMonth() + 1, 1);
  return { gte: debut, lte: new Date(suivant.getTime() - 1) };
}

/**
 * L'annonce du R+ de ce positionnement, telle que CE lecteur doit la voir.
 * « Introuvable » si le positionnement n'est pas (ou plus) en R+, si l'annonce
 * ne lui est pas destinée, ou si les animations sont éteintes : le flux n'a
 * alors rien à dire, et ne dit pas pourquoi.
 */
export async function lireAnnonceRPlus(positionnementId: string, contexte: Contexte): Promise<ResultatService<AnnonceRPlus>> {
  const introuvable = echecIntrouvable("Ce R+ n'existe plus.");
  if (!contexte.utilisateurId) return introuvable;

  const [ligne, parametres] = await Promise.all([
    db.positionnement.findUnique({
      where: { id: positionnementId },
      select: {
        id: true,
        etape: true,
        etapeLe: true,
        rPlusLe: true,
        tjmVendu: true,
        demarragePrevuLe: true,
        archiveLe: true,
        supprimeLe: true,
        etapePar: { select: { prenom: true, nom: true } },
        candidat: { select: { prenom: true, nom: true } },
        besoin: {
          select: {
            proprietaireId: true,
            entite: true,
            compteId: true,
            proprietaire: { select: { prenom: true, nom: true } },
            compte: { select: { nom: true, entite: true, dejaClientAvantCrm: true } },
          },
        },
      },
    }),
    lireParametresPilotage(),
  ]);
  if (!ligne || ligne.etape !== "R_PLUS" || ligne.archiveLe || ligne.supprimeLe) return introuvable;
  if (!recoitLOuverture(contexte, ligne.besoin.entite, parametres.annoncerOuverturesAuGroupe)) return introuvable;

  const perimetre = await perimetreDe(contexte);
  const besoin = ligne.besoin;
  const qui = ligne.etapePar ?? besoin.proprietaire;
  const instant = ligne.etapeLe ?? ligne.rPlusLe ?? new Date(0);

  return reussite({
    id: `rplus:${ligne.id}:${instant.getTime()}`,
    positionnementId: ligne.id,
    bm: qui ? nomComplet(qui.prenom, qui.nom) : null,
    candidat: ficheVisible(perimetre, besoin) ? nomComplet(ligne.candidat.prenom, ligne.candidat.nom) : null,
    client: besoin.compte.nom,
    tjm: chiffresDeMissionVisibles(contexte, perimetre, besoin) ? ligne.tjmVendu : null,
    rPlusDuMois: await compterRPlusDeLaSociete(besoin.entite, bornesDuMoisDe(instant)),
    ouverture: await ouvertureAuRPlus(ligne.id, besoin.compteId, besoin.compte, ligne.demarragePrevuLe, instant),
  });
}

/**
 * CE R+ OUVRE-T-IL LE COMPTE ? (décisions de Louis du 08/12/2026) — oui si,
 * au moment de ce R+, le client n'avait AUCUNE AUTRE mission NON ANNULÉE (une
 * mission naît au R+, règle 18 ; une mission annulée avant démarrage est un R+
 * qui n'a pas abouti, et le compte reste « à ouvrir » —
 * `MISSION_QUI_OUVRE_LE_COMPTE`), s'il n'était pas client avant le CRM, et
 * s'il n'a pas d'ouverture consignée au D+. Jugé sur l'INSTANT de ce R+, pas
 * sur l'heure de lecture : la même annonce relue après un second R+ dit
 * encore « ouverture », et le second ne le dit pas. Un R+ REPRIS (même
 * positionnement, sa mission annulée gardée) se juge à son nouvel instant.
 *
 * La célébration seule bouge : l'ouverture CONSIGNÉE (attribution, sortie des
 * listes, prime du variable) reste au D+ (`faireDuCompteUnClient`, règles 29
 * et 39).
 */
async function ouvertureAuRPlus(
  positionnementId: string,
  compteId: string,
  compte: { entite: string; dejaClientAvantCrm: boolean },
  demarragePrevuLe: Date | null,
  instant: Date,
): Promise<AnnonceRPlus["ouverture"]> {
  if (compte.dejaClientAvantCrm) return null;
  const mission = await db.mission.findUnique({ where: { positionnementId }, select: { id: true, creeLe: true } });
  if (!mission) return null;
  const repere = instant.getTime() > 0 ? instant : mission.creeLe;
  const [anterieures, ouvertureConsignee] = await Promise.all([
    db.mission.count({
      where: { ...MISSION_QUI_OUVRE_LE_COMPTE, compteId, id: { not: mission.id }, creeLe: { lt: repere } },
    }),
    db.ouvertureDeCompte.count({ where: { compteId, ouvertLe: { lt: repere } } }),
  ]);
  if (anterieures > 0 || ouvertureConsignee > 0) return null;
  return {
    compteId,
    demarreLe: demarragePrevuLe ? demarragePrevuLe.toISOString() : null,
    comptesOuvertsAnnee: await compterOuverturesAuRPlusDeLaSociete(compte.entite, bornesDeLAnneeDe(instant)),
  };
}

/** L'année civile (heure de Paris) qui contient cet instant. */
function bornesDeLAnneeDe(instant: Date): { gte: Date; lte: Date } {
  const debut = new Date(instant.getFullYear(), 0, 1);
  const suivante = new Date(instant.getFullYear() + 1, 0, 1);
  return { gte: debut, lte: new Date(suivante.getTime() - 1) };
}

/**
 * Les R+ faits DEPUIS un instant, tels que ce lecteur doit les voir — le
 * rattrapage d'un écran sorti de veille (repère « t:… » du flux). Chacun
 * passe par `lireAnnonceRPlus` : mêmes destinataires, même masque que le
 * direct. Les plus récents si plus de `maximum`, dans l'ordre d'arrivée.
 */
export async function rPlusDepuisLe(
  instant: Date,
  contexte: Contexte,
  maximum = 20,
): Promise<{ instant: Date; annonce: AnnonceRPlus }[]> {
  if (!contexte.utilisateurId) return [];
  const candidates = await db.positionnement.findMany({
    where: { etape: "R_PLUS", archiveLe: null, supprimeLe: null, etapeLe: { gt: instant } },
    orderBy: [{ etapeLe: "desc" }, { id: "desc" }],
    // Large : les reprises écartées ci-dessous ne doivent pas manger la place.
    take: maximum * 5,
    select: { id: true, etapeLe: true, modifieLe: true },
  });
  // UNE REPRISE NE SE REJOUE PAS (placement éclair, 19/12/2026) : un R+
  // saisi APRÈS COUP, daté d'un jour passé, n'a jamais été annoncé en direct
  // et ne doit pas l'être au réveil d'un écran. Un R+ ordinaire est daté de
  // l'instant où il s'écrit : sa date d'étape tombe le jour de son écriture
  // (`modifieLe`). Seul un R+ RÉÉCRIT un autre jour échappe aussi au
  // rattrapage — il a été annoncé en direct le jour où il est arrivé.
  const lignes = candidates
    .filter((ligne) => ligne.etapeLe && cleJour(ligne.etapeLe) === cleJour(ligne.modifieLe))
    .slice(0, maximum);
  const rendues: { instant: Date; annonce: AnnonceRPlus }[] = [];
  for (const ligne of lignes.reverse()) {
    const lue = await lireAnnonceRPlus(ligne.id, contexte);
    if (lue.succes && ligne.etapeLe) rendues.push({ instant: ligne.etapeLe, annonce: lue.donnees });
  }
  return rendues;
}
