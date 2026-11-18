/**
 * =============================================================================
 *  Service — Les « Nouveautés » de chaque version (lot 3b)
 * =============================================================================
 *  Après une mise en production, la direction écrit trois lignes dans
 *  Administration › Nouveautés. Chacun les lit dans une bannière, une fois,
 *  puis la ferme.
 *
 *  LA CLÉ EST LA VERSION EN LIGNE, celle que le serveur porte
 *  (`versionCrm()`). La bannière ne s'affiche que si des lignes existent pour
 *  CETTE version : écrire en avance les nouveautés de la prochaine ne montre
 *  rien, et une version sans annonce ne montre rien non plus.
 *
 *  LA FERMETURE EST UN RÉGLAGE D'AFFICHAGE (`Utilisateur.nouveautesVues`),
 *  comme le thème : sa propre fiche seulement, rien en mode « voir comme »,
 *  et rien au journal. Les lignes elles-mêmes, elles, sont journalisées.
 *
 *  Rien ne s'affiche tout seul pendant qu'on travaille : la bannière est lue
 *  au rendu d'une page, jamais poussée (règles 20 et 30).
 * =============================================================================
 */

import { db } from "@/lib/db";
import { schemaNouveautes } from "@/lib/validations";
import { aLaPermission, exigerEcriture, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import {
  echecDroit,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { nomComplet } from "@/lib/utils";

export type Nouveautes = {
  version: string;
  lignes: string[];
};

function lignesDe(nouveaute: { ligne1: string; ligne2: string | null; ligne3: string | null }): string[] {
  return [nouveaute.ligne1, nouveaute.ligne2, nouveaute.ligne3].filter(
    (ligne): ligne is string => Boolean(ligne && ligne.trim()),
  );
}

/**
 * Les nouveautés à montrer à cette personne, ou `null` : personne de
 * connecté, aucune annonce pour la version en ligne, ou déjà fermée.
 */
export async function lireNouveautesAAfficher(
  contexte: Contexte,
  version: string,
): Promise<Nouveautes | null> {
  if (!contexte.utilisateurId) return null;

  const [personne, nouveaute] = await Promise.all([
    db.utilisateur.findUnique({
      where: { id: contexte.utilisateurId },
      select: { nouveautesVues: true },
    }),
    db.nouveaute.findUnique({ where: { version } }),
  ]);

  if (!personne || !nouveaute || personne.nouveautesVues === version) return null;

  const lignes = lignesDe(nouveaute);
  return lignes.length > 0 ? { version, lignes } : null;
}

/** Ferme la bannière de cette version, pour soi seulement. */
export async function fermerNouveautes(
  version: string,
  contexte: Contexte,
): Promise<ResultatService<null>> {
  if (!contexte.utilisateurId) return echecDroit("Connectez-vous d'abord.");

  const refus = exigerEcriture(contexte);
  if (refus) return refus;

  await db.utilisateur.update({
    where: { id: contexte.utilisateurId },
    data: { nouveautesVues: version.slice(0, 80) },
  });

  return reussite(null);
}

export type AnnonceEnregistree = {
  version: string;
  lignes: string[];
  modifieLe: Date;
  publieePar: string | null;
};

/** Pour l'écran d'administration : les annonces déjà écrites, les plus récentes d'abord. */
export async function listerNouveautes(
  contexte: Contexte,
): Promise<ResultatService<AnnonceEnregistree[]>> {
  if (!aLaPermission(contexte, "PUBLIER_NOUVEAUTES")) {
    return echecDroit("Votre habilitation ne permet pas d'écrire les nouveautés.");
  }

  const annonces = await db.nouveaute.findMany({
    orderBy: { creeLe: "desc" },
    take: 20,
    include: { publieePar: { select: { prenom: true, nom: true } } },
  });

  return reussite(
    annonces.map((annonce) => ({
      version: annonce.version,
      lignes: lignesDe(annonce),
      modifieLe: annonce.modifieLe,
      publieePar: annonce.publieePar ? nomComplet(annonce.publieePar.prenom, annonce.publieePar.nom) : null,
    })),
  );
}

/**
 * Écrit (ou réécrit) les trois lignes d'une version. Réécrire une annonce ne
 * la remontre PAS à qui l'a déjà fermée : la bannière se ferme par version,
 * et une coquille corrigée ne mérite pas d'interrompre tout le monde.
 */
export async function publierNouveautes(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ version: string }>> {
  const analyse = schemaNouveautes.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "PUBLIER_NOUVEAUTES");
  if (refus) return refus;

  const { version } = analyse.data;
  // Les lignes vides sont tassées vers le haut : « ligne 1 » est toujours lue.
  const [ligne1, ligne2 = null, ligne3 = null] = [
    analyse.data.ligne1,
    analyse.data.ligne2,
    analyse.data.ligne3,
  ].filter((ligne): ligne is string => ligne !== null);
  const donnees = { ligne1, ligne2, ligne3, publieeParId: contexte.utilisateurId };

  await db.$transaction(async (transaction) => {
    const avant = await transaction.nouveaute.findUnique({ where: { version } });
    if (!avant) {
      const creee = await transaction.nouveaute.create({ data: { version, ...donnees } });
      await journaliserCreation(transaction, "NOUVEAUTE", creee.id, contexte);
      return;
    }
    const apres = await transaction.nouveaute.update({ where: { version }, data: donnees });
    await journaliserModification(transaction, "NOUVEAUTE", avant.id, avant, apres, contexte);
  });

  return reussite({ version });
}
