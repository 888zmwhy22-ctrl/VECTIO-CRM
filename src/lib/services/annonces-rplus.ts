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
import type { AnnonceRPlus } from "@/lib/annonce-rplus";
import { fonctionActive } from "@/lib/interrupteurs";
import { ficheVisible } from "@/lib/perimetre";
import { nomComplet } from "@/lib/utils";
import { echecIntrouvable, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { compterRPlusDeLaSociete } from "@/lib/services/indicateurs";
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
  if (!fonctionActive("ANIMATIONS") || !contexte.utilisateurId) return introuvable;

  const [ligne, parametres] = await Promise.all([
    db.positionnement.findUnique({
      where: { id: positionnementId },
      select: {
        id: true,
        etape: true,
        etapeLe: true,
        rPlusLe: true,
        tjmVendu: true,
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
            compte: { select: { nom: true } },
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
  });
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
  if (!fonctionActive("ANIMATIONS") || !contexte.utilisateurId) return [];
  const lignes = await db.positionnement.findMany({
    where: { etape: "R_PLUS", archiveLe: null, supprimeLe: null, etapeLe: { gt: instant } },
    orderBy: [{ etapeLe: "desc" }, { id: "desc" }],
    take: maximum,
    select: { id: true, etapeLe: true },
  });
  const rendues: { instant: Date; annonce: AnnonceRPlus }[] = [];
  for (const ligne of lignes.reverse()) {
    const lue = await lireAnnonceRPlus(ligne.id, contexte);
    if (lue.succes && ligne.etapeLe) rendues.push({ instant: ligne.etapeLe, annonce: lue.donnees });
  }
  return rendues;
}
