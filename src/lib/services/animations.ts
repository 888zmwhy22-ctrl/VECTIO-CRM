/**
 * =============================================================================
 *  Service — les animations (lot G, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Une image, un GIF ou une courte vidéo par événement — R+, D+, ouverture
 *  de compte —, déposés par qui porte `GERER_ANIMATIONS` (les deux Founders).
 *
 *  - La plus récente non retirée d'un événement fait foi. En déposer une
 *    nouvelle RETIRE la précédente, dans la même transaction ; rien ne se
 *    supprime (règle 8), tout se journalise (objet `ANIMATION`, règle 9).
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
import { verifierMediaAnimation, type AnimationsActives } from "@/lib/animations";
import { echec, echecIntrouvable, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";

const SANS_CONTENU = {
  id: true,
  evenement: true,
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
  return reussite(await db.animation.findMany({ orderBy: { creeLe: "desc" }, select: SANS_CONTENU, take: 60 }));
}

const schemaDepot = z.object({
  evenement: z.enum(valeursAutorisees(EVENEMENTS_ANIMATION), { message: "Choisissez l'événement : R+, D+ ou ouverture de compte." }),
});

/**
 * Dépose l'animation d'un événement. La précédente est retirée dans la même
 * transaction : un événement n'a jamais deux animations actives.
 */
export async function deposerAnimation(
  entree: unknown,
  fichier: { nom: string; tailleOctets: number; contenu: ArrayBuffer | Uint8Array },
  contexte: Contexte,
  maintenant: Date = new Date(),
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
  const { evenement } = analyse.data;

  const creee = await db.$transaction(async (transaction) => {
    const precedentes = await transaction.animation.findMany({
      where: { evenement, retireLe: null },
      select: { id: true, evenement: true, nomFichier: true, tailleOctets: true, retireLe: true },
    });
    for (const precedente of precedentes) {
      await transaction.animation.update({ where: { id: precedente.id }, data: { retireLe: maintenant } });
      await journaliserModification(transaction, "ANIMATION", precedente.id, precedente, { ...precedente, retireLe: maintenant }, contexte);
    }
    const animation = await transaction.animation.create({
      data: {
        evenement,
        nomFichier: media.nom,
        typeMime: media.typeMime,
        tailleOctets: media.tailleOctets,
        contenu: Buffer.from(media.contenu),
        deposeParId: contexte.utilisateurId,
      },
      select: { id: true, evenement: true, nomFichier: true, tailleOctets: true },
    });
    await journaliserCreation(transaction, "ANIMATION", animation.id, contexte);
    await journaliserModification(transaction, "ANIMATION", animation.id, {}, animation, contexte);
    return animation;
  });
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
  const animation = await db.animation.findUnique({ where: { id }, select: { typeMime: true, contenu: true, retireLe: true } });
  if (!animation) return echecIntrouvable("Cette animation n'existe plus.");
  if (animation.retireLe && !aLaPermission(contexte, "GERER_ANIMATIONS")) return echecIntrouvable("Cette animation n'existe plus.");
  return reussite({ typeMime: animation.typeMime, contenu: new Uint8Array(animation.contenu) });
}
