/**
 * =============================================================================
 *  Service — « Signaler un problème » (lot 3b)
 * =============================================================================
 *  Un collaborateur décrit ce qui ne va pas, depuis « Mon profil » ou la
 *  bulle d'actions ; la direction le lit dans Administration › Problèmes
 *  signalés, et le marque traité.
 *
 *  CE QUE LE SERVEUR POSE LUI-MÊME, et jamais le formulaire : la personne
 *  (le contexte), la date (la base) et la version (celle du serveur qui
 *  reçoit). Le chemin vient du navigateur — c'est le seul à le connaître —,
 *  mais il est coupé de sa chaîne de requête ici, quoi qu'on envoie : une
 *  recherche y porte un nom ou un email.
 *
 *  Signaler n'exige aucune permission : tout le monde doit pouvoir dire
 *  qu'une chose ne marche pas, y compris qui n'a presque aucun droit. Le seul
 *  refus est celui du mode « voir comme » (`exigerEcriture`) — on signalerait
 *  sous le nom de la personne observée. Lire et traiter exigent
 *  `CONSULTER_SIGNALEMENTS`.
 *
 *  Aucune suppression (règle 8) : un signalement se marque traité, au
 *  journal. Le message est vidé par l'anonymisation d'un partant
 *  (`rgpd-utilisateurs.ts`).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { cheminSansRequete } from "@/lib/erreurs-serveur";
import { cadenceAcceptable } from "@/lib/limitation";
import { schemaSignalement } from "@/lib/validations";
import { aLaPermission, exigerEcriture, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import {
  echecCadence,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { nomComplet } from "@/lib/utils";

/** Au plus dix signalements par personne et par heure : un double-clic ou une boucle ne remplit pas la table. */
export const PLAFOND_SIGNALEMENTS = 10;
const FENETRE_SIGNALEMENTS_MS = 60 * 60 * 1000;

export async function signalerProbleme(
  entree: unknown,
  contexte: Contexte,
  options: { version?: string | null } = {},
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaSignalement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  if (!contexte.utilisateurId) return echecDroit("Connectez-vous pour signaler un problème.");

  const refus = exigerEcriture(contexte);
  if (refus) return refus;

  if (
    !cadenceAcceptable(
      `signalement:${contexte.utilisateurId}`,
      PLAFOND_SIGNALEMENTS,
      FENETRE_SIGNALEMENTS_MS,
    )
  ) {
    return echecCadence("Vous avez déjà envoyé plusieurs signalements cette heure-ci : ils sont bien arrivés.");
  }

  const auteurId = contexte.utilisateurId;
  const signalement = await db.$transaction(async (transaction) => {
    const cree = await transaction.signalement.create({
      data: {
        message: analyse.data.message,
        // Même règle que le journal des erreurs : jamais la chaîne de requête.
        chemin: cheminSansRequete(analyse.data.chemin).slice(0, 300),
        version: options.version ?? null,
        auteurId,
      },
      select: { id: true },
    });
    await journaliserCreation(transaction, "SIGNALEMENT", cree.id, contexte);
    return cree;
  });

  return reussite(signalement);
}

export type SignalementAffiche = {
  id: string;
  message: string;
  chemin: string;
  version: string | null;
  creeLe: Date;
  auteur: string | null;
  traiteLe: Date | null;
  traitePar: string | null;
};

const PERSONNE = { select: { prenom: true, nom: true } } as const;

/** Les signalements, les plus récents d'abord. `aTraiter` : seulement ceux qui attendent. */
export async function listerSignalements(
  contexte: Contexte,
  filtre: { aTraiter?: boolean } = {},
): Promise<ResultatService<SignalementAffiche[]>> {
  if (!aLaPermission(contexte, "CONSULTER_SIGNALEMENTS")) {
    return echecDroit("Votre habilitation ne permet pas de lire les problèmes signalés.");
  }

  const lignes = await db.signalement.findMany({
    where: filtre.aTraiter ? { traiteLe: null } : {},
    orderBy: { creeLe: "desc" },
    take: 200,
    include: { auteur: PERSONNE, traitePar: PERSONNE },
  });

  return reussite(
    lignes.map((ligne) => ({
      id: ligne.id,
      message: ligne.message,
      chemin: ligne.chemin,
      version: ligne.version,
      creeLe: ligne.creeLe,
      auteur: ligne.auteur ? nomComplet(ligne.auteur.prenom, ligne.auteur.nom) : null,
      traiteLe: ligne.traiteLe,
      traitePar: ligne.traitePar ? nomComplet(ligne.traitePar.prenom, ligne.traitePar.nom) : null,
    })),
  );
}

/** Le nombre de signalements qui attendent, pour la tuile d'administration. */
export async function compterSignalementsATraiter(contexte: Contexte): Promise<number | null> {
  if (!aLaPermission(contexte, "CONSULTER_SIGNALEMENTS")) return null;
  return db.signalement.count({ where: { traiteLe: null } });
}

export async function marquerSignalementTraite(
  id: string,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const refus = exigerPermission(contexte, "CONSULTER_SIGNALEMENTS");
  if (refus) return refus;

  // La fiche COMPLÈTE, relue avant d'écrire : c'est elle que le journal compare.
  const avant = await db.signalement.findUnique({ where: { id } });
  if (!avant) return echecIntrouvable("Ce signalement est introuvable.");
  if (avant.traiteLe) return echecEtat("Ce signalement est déjà marqué traité.");

  await db.$transaction(async (transaction) => {
    const apres = await transaction.signalement.update({
      where: { id },
      data: { traiteLe: maintenant, traiteParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "SIGNALEMENT", id, avant, apres, contexte);
  });

  return reussite({ id });
}
