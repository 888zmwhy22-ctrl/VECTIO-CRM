/**
 * =============================================================================
 *  Service — La correspondance des statuts de lead Flunter (Administration)
 * =============================================================================
 *  Décision de Louis du 10/12/2026 : le statut d'un lead chez Flunter
 *  (`contactStatuses` : « new », « in_progress », « Warm lead »…) se reflète
 *  sur le statut du contact dans le CRM (`flunter-retour.ts`). Chaque
 *  organisation a ses statuts : la correspondance se RÈGLE ici, sans code,
 *  une ligne par statut, commune au groupe et journalisée (objet
 *  `STATUT_FLUNTER`). Tant qu'un statut n'est pas réglé, il se déduit de son
 *  libellé (`statutParDefaut`) et l'écran dit « par défaut ».
 *
 *  Même permission et même écran que les issues d'appel
 *  (`GERER_MODELES_ACCROCHE`, Administration › Aide à l'appel). Interrupteur
 *  `CONNEXION_FLUNTER`.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import type { LecteurFlunter } from "@/lib/flunter/appels";
import { lirePreferencesFlunter } from "@/lib/flunter/preferences";
import { libelleStatutFlunter, ramenerInteresse, statutParDefaut, STATUTS_DEDUCTIBLES } from "@/lib/flunter/statuts";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { echecDroit, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";

/** Les statuts que Flunter livre à toute organisation : la liste s'affiche même sans clé. */
const STATUTS_DE_BASE = [
  { cle: "new", libelle: "new" },
  { cle: "in_progress", libelle: "in_progress" },
];

export type LigneStatutFlunter = {
  cle: string;
  libelle: string;
  active: boolean;
  /** Le statut du CRM retenu : réglé, sinon celui par défaut. Vide = ne rien changer. */
  statut: string | null;
  parDefaut: boolean;
};

export type ReglageStatutsFlunter = { configure: boolean; messageLecture: string | null; lignes: LigneStatutFlunter[] };

/** L'écran de réglage : une LECTURE. */
export async function lireReglageStatutsFlunter(
  contexte: Contexte,
  options: { lire?: LecteurFlunter } = {},
): Promise<ResultatService<ReglageStatutsFlunter>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  if (!aLaPermission(contexte, "GERER_MODELES_ACCROCHE")) {
    return echecDroit("Votre habilitation ne permet pas de régler les statuts de lead Flunter.");
  }
  const reglees = await db.statutFlunter.findMany({ orderBy: { cleFlunter: "asc" } });
  const parCle = new Map<string, { libelle: string; active: boolean }>(STATUTS_DE_BASE.map((s) => [s.cle, { libelle: s.libelle, active: true }]));
  for (const ligne of reglees) parCle.set(ligne.cleFlunter, { libelle: ligne.libelleFlunter, active: true });

  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  let messageLecture: string | null = null;
  if (cle) {
    const lues = await lirePreferencesFlunter(options.lire ?? (fetch as unknown as LecteurFlunter), cle);
    if (lues.succes) for (const statut of lues.donnees.statuts) parCle.set(statut.cle, { libelle: statut.libelle, active: statut.active });
    else messageLecture = lues.message;
  }

  const regleesParCle = new Map(reglees.map((ligne) => [ligne.cleFlunter, ligne.statutContact]));
  const lignes = [...parCle.entries()].map(([cleStatut, { libelle, active }]) => {
    const reglee = regleesParCle.has(cleStatut);
    return {
      cle: cleStatut,
      libelle: libelleStatutFlunter(cleStatut, libelle),
      active,
      statut: reglee ? ramenerInteresse(regleesParCle.get(cleStatut)) : statutParDefaut(cleStatut, libelle),
      parDefaut: !reglee,
    };
  });
  return reussite({ configure: cle !== null, messageLecture, lignes });
}

const AUCUN = "AUCUN";

const schemaReglage = z.object({
  lignes: z
    .array(
      z.object({
        cle: z.string().trim().min(1).max(200),
        libelle: z.string().trim().min(1).max(200),
        statut: z.enum([AUCUN, ...STATUTS_DEDUCTIBLES] as [string, ...string[]]),
      }),
    )
    .min(1, "Aucun statut à enregistrer.")
    .max(200),
});

/** Enregistre la correspondance de chaque statut ; journalisée, ligne par ligne. */
export async function enregistrerReglageStatutsFlunter(entree: unknown, contexte: Contexte): Promise<ResultatService<{ modifiees: number }>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  const analyse = schemaReglage.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_ACCROCHE");
  if (refus) return refus;

  let modifiees = 0;
  await db.$transaction(async (transaction) => {
    for (const ligne of analyse.data.lignes) {
      const statutContact = ligne.statut === AUCUN ? null : ligne.statut;
      const actuelle = await transaction.statutFlunter.findUnique({ where: { cleFlunter: ligne.cle } });
      if (!actuelle) {
        await transaction.statutFlunter.create({ data: { cleFlunter: ligne.cle, libelleFlunter: ligne.libelle, statutContact } });
        await journaliserCreation(transaction, "STATUT_FLUNTER", ligne.cle, contexte);
        modifiees += 1;
        continue;
      }
      if (actuelle.statutContact === statutContact && actuelle.libelleFlunter === ligne.libelle) continue;
      const modifiee = await transaction.statutFlunter.update({ where: { cleFlunter: ligne.cle }, data: { libelleFlunter: ligne.libelle, statutContact } });
      modifiees += (await journaliserModification(transaction, "STATUT_FLUNTER", ligne.cle, actuelle, modifiee, contexte)) > 0 ? 1 : 0;
    }
  });
  return reussite({ modifiees });
}
