/**
 * =============================================================================
 *  Service — les animations (lot G, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Une image, un GIF ou une courte vidéo par événement — R+, D+, ouverture
 *  de compte —, déposés par qui porte `GERER_ANIMATIONS` (les deux Founders).
 *
 *  - UNE ANIMATION PAR ÉVÉNEMENT (lot I, décision de Louis du 08/12/2026) :
 *    Louis la CRÉE (événement, titre, fichier) et la SUPPRIME lui-même. En
 *    créer une sur un événement qui en a déjà une est REFUSÉ — on supprime
 *    d'abord. « Supprimer » RETIRE (`retireLe`) : rien ne s'efface (règle 8),
 *    tout se journalise (objet `ANIMATION`, règle 9), et l'animation retirée
 *    reste listée. Sans animation, l'événement ne montre rien.
 *  - Le contenu est contrôlé par `verifierMediaAnimation` (taille, format,
 *    signature, programme déguisé), AVANT toute écriture.
 *  - Interrupteur `ANIMATIONS` (règle 40) : éteint, rien ne se dépose, rien ne
 *    se montre, et le média est « introuvable ».
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { fonctionActive, refusFonctionEteinte } from "@/lib/interrupteurs";
import { EVENEMENTS_ANIMATION, valeursAutorisees, type EvenementAnimation } from "@/lib/referentiels";
import { palierNouveau, verifierMediaAnimation, type AnimationsActives } from "@/lib/animations";
import { ACTIF } from "@/lib/archivage";
import { cleJour } from "@/lib/periodes";
import { premiersPaliers } from "@/lib/variable";
import { descendanceDe } from "@/lib/services/perimetre";
import { echec, echecEtat, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";

const SANS_CONTENU = {
  id: true,
  evenement: true,
  titre: true,
  nomFichier: true,
  typeMime: true,
  tailleOctets: true,
  retireLe: true,
  creeLe: true,
  deposePar: { select: { prenom: true, nom: true } },
} as const;

/**
 * L'animation de chaque événement, SANS son contenu, pour le gabarit. Sans
 * contexte : savoir qu'une animation existe n'apprend rien à personne, et le
 * média lui-même ne se lit qu'en étant connecté (`lireMediaAnimation`).
 */
export async function lireAnimationsActives(): Promise<AnimationsActives> {
  if (!fonctionActive("ANIMATIONS")) return {};
  const actives = await db.animation.findMany({
    where: { retireLe: null },
    orderBy: { creeLe: "desc" },
    select: { id: true, evenement: true, typeMime: true },
  });
  const parEvenement: AnimationsActives = {};
  for (const animation of actives) {
    const evenement = animation.evenement as EvenementAnimation;
    if (!parEvenement[evenement]) parEvenement[evenement] = { id: animation.id, typeMime: animation.typeMime };
  }
  return parEvenement;
}

export type LigneAnimation = {
  id: string;
  evenement: string;
  titre: string | null;
  nomFichier: string;
  typeMime: string;
  tailleOctets: number;
  retireLe: Date | null;
  creeLe: Date;
  deposePar: { prenom: string; nom: string } | null;
};

/** L'écran d'administration : l'animation active de chaque événement, et les précédentes. */
export async function listerAnimations(contexte: Contexte): Promise<ResultatService<LigneAnimation[]>> {
  const eteinte = refusFonctionEteinte("ANIMATIONS");
  if (eteinte) return eteinte;
  if (!aLaPermission(contexte, "GERER_ANIMATIONS")) return echecIntrouvable("Cette page n'existe pas.");
  return reussite(await db.animation.findMany({ where: { supprimeLe: null }, orderBy: { creeLe: "desc" }, select: SANS_CONTENU, take: 60 }));
}

const schemaDepot = z.object({
  evenement: z.enum(valeursAutorisees(EVENEMENTS_ANIMATION), { message: "Choisissez l'événement." }),
  titre: z.string().trim().min(1, "Donnez un titre à l'animation.").max(80, "80 caractères au plus."),
});

/**
 * Crée l'animation d'un événement. Un événement qui en a déjà une est refusé
 * (lot I) : on la supprime d'abord. La vérification est refaite DANS la
 * transaction, pour que deux dépôts simultanés n'en laissent pas deux.
 */
export async function deposerAnimation(
  entree: unknown,
  fichier: { nom: string; tailleOctets: number; contenu: ArrayBuffer | Uint8Array },
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("ANIMATIONS");
  if (eteinte) return eteinte;
  const analyse = schemaDepot.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_ANIMATIONS");
  if (refus) return refus;

  const contenu = fichier.contenu instanceof Uint8Array ? fichier.contenu : new Uint8Array(fichier.contenu);
  const verifie = verifierMediaAnimation({ nom: fichier.nom, tailleOctets: fichier.tailleOctets, contenu });
  if (!verifie.ok) return echec(verifie.message, { fichier: [verifie.message] });
  const { media } = verifie;
  const { evenement, titre } = analyse.data;
  const libelleEvenement = EVENEMENTS_ANIMATION.find((e) => e.valeur === evenement)?.libelle ?? evenement;
  const dejaUne = `« ${libelleEvenement} » a déjà une animation : supprimez-la d'abord, un événement n'en a qu'une.`;

  const creee = await db.$transaction(async (transaction) => {
    if (await transaction.animation.count({ where: { evenement, retireLe: null } })) return null;
    const animation = await transaction.animation.create({
      data: {
        evenement,
        titre,
        nomFichier: media.nom,
        typeMime: media.typeMime,
        tailleOctets: media.tailleOctets,
        contenu: Buffer.from(media.contenu),
        deposeParId: contexte.utilisateurId,
      },
      select: { id: true, evenement: true, titre: true, nomFichier: true, tailleOctets: true },
    });
    await journaliserCreation(transaction, "ANIMATION", animation.id, contexte);
    await journaliserModification(transaction, "ANIMATION", animation.id, {}, animation, contexte);
    return animation;
  });
  if (!creee) return echecEtat(dejaUne, { evenement: [dejaUne] });
  return reussite({ id: creee.id });
}

/** Retire l'animation d'un événement : l'événement revient à son affichage ordinaire. */
export async function retirerAnimation(
  id: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const eteinte = refusFonctionEteinte("ANIMATIONS");
  if (eteinte) return eteinte;
  const refus = exigerPermission(contexte, "GERER_ANIMATIONS");
  if (refus) return refus;
  const animation = await db.animation.findUnique({
    where: { id },
    select: { id: true, evenement: true, nomFichier: true, tailleOctets: true, retireLe: true },
  });
  if (!animation) return echecIntrouvable("Cette animation n'existe plus.");
  if (animation.retireLe) return reussite({ id });
  await db.$transaction(async (transaction) => {
    await transaction.animation.update({ where: { id }, data: { retireLe: maintenant } });
    await journaliserModification(transaction, "ANIMATION", id, animation, { ...animation, retireLe: maintenant }, contexte);
  });
  return reussite({ id });
}

/**
 * Le média lui-même. Une animation ACTIVE se lit par toute personne
 * connectée — c'est elle qu'on lui montre ; une animation retirée, seulement
 * par qui gère les animations (l'historique de l'écran). Tout refus est un
 * « introuvable » (règle 10).
 */
export async function lireMediaAnimation(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<{ typeMime: string; contenu: Uint8Array }>> {
  const eteinte = refusFonctionEteinte("ANIMATIONS");
  if (eteinte) return eteinte;
  if (!contexte.utilisateurId) return echecIntrouvable("Cette animation n'existe plus.");
  const animation = await db.animation.findUnique({ where: { id, supprimeLe: null }, select: { typeMime: true, contenu: true, retireLe: true } });
  if (!animation) return echecIntrouvable("Cette animation n'existe plus.");
  if (animation.retireLe && !aLaPermission(contexte, "GERER_ANIMATIONS")) return echecIntrouvable("Cette animation n'existe plus.");
  return reussite({ typeMime: animation.typeMime, contenu: new Uint8Array(animation.contenu) });
}

// -----------------------------------------------------------------------------
//  Lot I : le palier de consultants en mission, célébré au D+ qui l'atteint
// -----------------------------------------------------------------------------

/** Les paliers célébrés : 5, 10, 15… consultants simultanément en mission. */
export const PAS_PALIER_ANIMATION = 5;

/**
 * Le palier que CE D+ fait atteindre, pour la première fois, à l'équipe de son
 * porteur (lui et toute sa descendance) — ou `null`. Le même calcul que le
 * variable (`premiersPaliers`, lot B), comparé avec et sans cette mission :
 * un D+ qui ne change rien au record ne célèbre rien. Une lecture, sans
 * contexte : elle ne rend qu'un nombre, après un D+ que le service a déjà
 * autorisé ; elle reste hors du catalogue d'API (règle 22).
 */
export async function palierAtteintAuDPlus(missionId: string, maintenant: Date = new Date()): Promise<number | null> {
  if (!fonctionActive("ANIMATIONS")) return null;
  const mission = await db.mission.findUnique({
    where: { id: missionId },
    select: { id: true, porteurAuDPlusId: true, proprietaireId: true, demarrageReelLe: true },
  });
  const porteur = mission?.porteurAuDPlusId ?? mission?.proprietaireId;
  if (!mission?.demarrageReelLe || !porteur) return null;
  const membres = await descendanceDe(porteur);
  const missions = await db.mission.findMany({
    where: { ...ACTIF, proprietaireId: { in: membres }, demarrageReelLe: { not: null }, statut: { not: "ANNULEE_AVANT_DEMARRAGE" } },
    select: { id: true, candidatId: true, demarrageReelLe: true, finReelleLe: true },
    orderBy: { id: "asc" },
  });
  const enJours = (liste: typeof missions) =>
    liste.map((m) => ({ candidatId: m.candidatId, debut: cleJour(m.demarrageReelLe!), fin: m.finReelleLe ? cleJour(m.finReelleLe) : null }));
  const aujourdhui = cleJour(maintenant);
  return palierNouveau(
    premiersPaliers({ missions: enJours(missions), pas: PAS_PALIER_ANIMATION, aujourdhui }),
    premiersPaliers({ missions: enJours(missions.filter((m) => m.id !== mission.id)), pas: PAS_PALIER_ANIMATION, aujourdhui }),
    cleJour(mission.demarrageReelLe),
  );
}
