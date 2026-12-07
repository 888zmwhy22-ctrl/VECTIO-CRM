/**
 * =============================================================================
 *  Service — activer Claude, sans livraison (lot 20)
 * =============================================================================
 *  DÉCISION DE LOUIS DU 07/12/2026 : le lot 20 est livré ÉTEINT, et c'est lui
 *  qui l'allume, depuis Administration › IA, SANS TOUCHER AU CODE — une
 *  exception voulue à la règle 40, où une fonction s'allume par un commit.
 *  Quatre bascules, séparées : le dossier de compétences, la détection des
 *  profils d'un besoin (le reclassement par Claude), et — lot 20 bis — les
 *  deux usages du lot 6, l'analyse de réunion et les actualités d'une
 *  entreprise. Poser la clé n'allume RIEN : chaque usage attend sa bascule.
 *
 *  TROIS CONDITIONS, et il faut les trois pour qu'un appel parte :
 *    · la BASCULE, posée par qui porte `ACTIVER_CLAUDE` (COSMIC FOUNDER seul),
 *      journalisée (objet PARAMETRES_PILOTAGE) ;
 *    · la CLÉ Anthropic posée au coffre et `IA_FOURNISSEUR=claude`
 *      (règle 23 : la configuration autorise la sortie des données) ;
 *    · le PLAFOND du mois non atteint (`services/ia.ts`).
 *  Une bascule allumée sans clé ne vaut rien : `etatActivationClaude` rend
 *  faux, et l'écran le dit.
 *
 *  CE FICHIER N'IMPORTE PAS `services/ia.ts` : le service du dossier de
 *  compétences le lit pour savoir s'il est ouvert, et ce service-là ne doit
 *  jamais toucher à l'IA (`tests/architecture.test.ts`).
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { fonctionActive } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import { echecEtat, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";
import { lireParametresPilotage } from "@/lib/services/reglages-pilotage";

const ID_GENERAL = "GENERAL";

/** Le paragraphe d'EXPLOITATION qui dit comment poser la clé. */
export const SECTION_CLE_ANTHROPIC = "docs/EXPLOITATION.md, § 4.9";

/**
 * La clé est-elle posée ? `IA_FOURNISSEUR=claude` ET une clé lisible — une
 * référence de coffre non résolue (le secret n'existe pas) vaut absence.
 */
export function cleAnthropicPosee(): boolean {
  return process.env.IA_FOURNISSEUR === "claude" && secretDeLEnvironnement("CLE_API_ANTHROPIC") !== null;
}

/** Les usages de Claude, chacun avec sa bascule (une colonne de `parametres_pilotage`). */
export const USAGES_CLAUDE = ["DOSSIER", "PROFILS", "REUNIONS", "ACTUALITES"] as const;
export type UsageClaude = (typeof USAGES_CLAUDE)[number];

const CHAMP_DE_L_USAGE = {
  DOSSIER: "claudeDossierActif",
  PROFILS: "claudeProfilsActif",
  REUNIONS: "claudeReunionsActif",
  ACTUALITES: "claudeActualitesActif",
} as const satisfies Record<UsageClaude, string>;

/** Ce que dit un refus quand l'usage n'est pas activé. */
export const LIBELLE_USAGE_CLAUDE: Record<UsageClaude, string> = {
  DOSSIER: "le dossier de compétences",
  PROFILS: "la détection des profils",
  REUNIONS: "l'analyse de réunion",
  ACTUALITES: "les actualités d'une entreprise",
};

type ParUsage = { dossier: boolean; profils: boolean; reunions: boolean; actualites: boolean };

export type EtatActivationClaude = {
  clePosee: boolean;
  /** Ce que le COSMIC FOUNDER a basculé, clé ou pas. */
  bascules: ParUsage;
} & ParUsage; /* Ce qui marche VRAIMENT : la bascule ET la clé. */

export async function etatActivationClaude(): Promise<EtatActivationClaude> {
  const parametres = await lireParametresPilotage();
  const clePosee = cleAnthropicPosee();
  const bascules: ParUsage = {
    dossier: parametres.claudeDossierActif,
    profils: parametres.claudeProfilsActif,
    reunions: parametres.claudeReunionsActif,
    actualites: parametres.claudeActualitesActif,
  };
  return {
    clePosee,
    bascules,
    dossier: clePosee && bascules.dossier,
    profils: clePosee && bascules.profils,
    reunions: clePosee && bascules.reunions,
    actualites: clePosee && bascules.actualites,
  };
}

/**
 * Le dossier de compétences est-il ouvert ? Par son interrupteur (éteint
 * partout depuis le lot 20), ou parce que Claude est actif pour lui : Louis
 * a voulu que le dossier reste fermé tant que l'IA l'est.
 */
export async function dossierCompetencesOuvert(): Promise<boolean> {
  if (fonctionActive("DOSSIER_COMPETENCES")) return true;
  return (await etatActivationClaude()).dossier;
}

const schemaActivation = z.object({
  usage: z.enum(USAGES_CLAUDE, { message: "Un usage de Claude : dossier, profils, réunions ou actualités." }),
  actif: z.boolean(),
});

/**
 * Allume ou éteint Claude pour un usage. Éteindre passe toujours ; allumer
 * exige la clé — sinon la bascule mentirait. Journalisé, dans la transaction.
 */
export async function basculerClaude(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<EtatActivationClaude>> {
  const analyse = schemaActivation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "ACTIVER_CLAUDE");
  if (refus) return refus;
  if (analyse.data.actif && !cleAnthropicPosee()) {
    return echecEtat(`Clé Anthropic absente : voir ${SECTION_CLE_ANTHROPIC}. Claude ne s'active pas sans elle.`);
  }

  const champ = CHAMP_DE_L_USAGE[analyse.data.usage];
  await db.$transaction(async (transaction) => {
    const actuel =
      (await transaction.parametresPilotage.findUnique({ where: { id: ID_GENERAL } })) ??
      (await transaction.parametresPilotage.create({ data: { id: ID_GENERAL } }));
    if (actuel[champ] === analyse.data.actif) return;
    const modifie = await transaction.parametresPilotage.update({
      where: { id: ID_GENERAL },
      data: { [champ]: analyse.data.actif, modifieParId: contexte.utilisateurId },
    });
    await journaliserModification(transaction, "PARAMETRES_PILOTAGE", ID_GENERAL, actuel, modifie, contexte);
  });
  return reussite(await etatActivationClaude());
}
