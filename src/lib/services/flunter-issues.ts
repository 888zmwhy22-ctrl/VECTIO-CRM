/**
 * =============================================================================
 *  Service — La correspondance des issues d'appel Flunter (Administration)
 * =============================================================================
 *  Décision de Louis du 08/12/2026 : l'issue qu'un BM choisit dans Flunter
 *  (« pas intéressé », « à rappeler »…) devient l'issue de l'appel dans le
 *  CRM. Flunter numérote ses issues et chaque organisation a les siennes :
 *  la correspondance se RÈGLE ici, une ligne par issue Flunter, commune au
 *  groupe et journalisée (objet `ISSUE_FLUNTER`). Tant qu'une issue n'est
 *  pas réglée, elle se déduit de son libellé (`issueParDefaut`), et l'écran
 *  dit « par défaut ».
 *
 *  Même permission que les phrases d'accroche (`GERER_MODELES_ACCROCHE`) :
 *  c'est le même écran, Administration › Aide à l'appel. Interrupteur
 *  `CONNEXION_FLUNTER`.
 * =============================================================================
 */

import { z } from "zod";
import { db } from "@/lib/db";
import { refusFonctionEteinte } from "@/lib/interrupteurs";
import { secretDeLEnvironnement } from "@/lib/finance/source";
import { lireIssuesFlunter, type LecteurFlunter } from "@/lib/flunter/appels";
import { ISSUES_REGLABLES, issueParDefaut, libelleDitRendezVous, libelleIssueFlunter } from "@/lib/flunter/issues";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { echecDroit, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";

export type LigneIssueFlunter = {
  valeur: number;
  /** La clé Flunter (« outcome.not_interested ») et sa traduction. */
  cle: string;
  libelle: string;
  active: boolean;
  /** L'issue du CRM retenue : réglée, sinon celle par défaut. Vide = aucune. */
  issue: string | null;
  parDefaut: boolean;
};

export type ReglageIssuesFlunter = {
  configure: boolean;
  /** Pourquoi la liste de Flunter n'a pas pu être lue, le cas échéant. */
  messageLecture: string | null;
  lignes: LigneIssueFlunter[];
};

/** L'écran de réglage : une LECTURE, qui laisse regarder en « voir comme ». */
export async function lireReglageIssuesFlunter(
  contexte: Contexte,
  options: { lire?: LecteurFlunter } = {},
): Promise<ResultatService<ReglageIssuesFlunter>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  if (!aLaPermission(contexte, "GERER_MODELES_ACCROCHE")) {
    return echecDroit("Votre habilitation ne permet pas de régler les issues d'appel Flunter.");
  }
  const reglees = await db.issueFlunter.findMany({ orderBy: { valeurFlunter: "asc" } });
  const parValeur = new Map(reglees.map((ligne) => [ligne.valeurFlunter, { cle: ligne.libelleFlunter, active: true }]));

  const cle = secretDeLEnvironnement("FLUNTER_CLE_API");
  let messageLecture: string | null = null;
  if (cle) {
    const lues = await lireIssuesFlunter(options.lire ?? (fetch as unknown as LecteurFlunter), cle);
    if (lues.succes) for (const issue of lues.donnees) parValeur.set(issue.valeur, { cle: issue.libelle, active: issue.active });
    else messageLecture = lues.message;
  }

  const regleesParValeur = new Map(reglees.map((ligne) => [ligne.valeurFlunter, ligne.issueAppel]));
  const lignes = [...parValeur.entries()]
    .sort(([a], [b]) => a - b)
    .map(([valeur, { cle: cleFlunter, active }]) => {
      const reglee = regleesParValeur.has(valeur);
      return {
        valeur,
        cle: cleFlunter,
        libelle: libelleIssueFlunter(cleFlunter),
        active,
        issue: reglee
          ? (regleesParValeur.get(valeur) ?? null)
          : (issueParDefaut(cleFlunter) ?? (libelleDitRendezVous(cleFlunter) ? "RDV_PRIS" : null)),
        parDefaut: !reglee,
      };
    });
  return reussite({ configure: cle !== null, messageLecture, lignes });
}

const AUCUNE = "AUCUNE";

const schemaReglage = z.object({
  lignes: z
    .array(
      z.object({
        valeur: z.coerce.number().int().min(0).max(1_000_000),
        cle: z.string().trim().min(1).max(200),
        issue: z.enum([AUCUNE, ...ISSUES_REGLABLES]),
      }),
    )
    .min(1, "Aucune issue à enregistrer.")
    .max(200),
});

/** Enregistre la correspondance de chaque issue ; journalisée, ligne par ligne. */
export async function enregistrerReglageIssuesFlunter(entree: unknown, contexte: Contexte): Promise<ResultatService<{ modifiees: number }>> {
  const eteinte = refusFonctionEteinte("CONNEXION_FLUNTER");
  if (eteinte) return eteinte;
  const analyse = schemaReglage.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_MODELES_ACCROCHE");
  if (refus) return refus;

  let modifiees = 0;
  await db.$transaction(async (transaction) => {
    for (const ligne of analyse.data.lignes) {
      const issueAppel = ligne.issue === AUCUNE ? null : ligne.issue;
      const actuelle = await transaction.issueFlunter.findUnique({ where: { valeurFlunter: ligne.valeur } });
      if (!actuelle) {
        await transaction.issueFlunter.create({ data: { valeurFlunter: ligne.valeur, libelleFlunter: ligne.cle, issueAppel } });
        await journaliserCreation(transaction, "ISSUE_FLUNTER", String(ligne.valeur), contexte);
        modifiees += 1;
        continue;
      }
      if (actuelle.issueAppel === issueAppel && actuelle.libelleFlunter === ligne.cle) continue;
      const modifiee = await transaction.issueFlunter.update({
        where: { valeurFlunter: ligne.valeur },
        data: { libelleFlunter: ligne.cle, issueAppel },
      });
      modifiees += (await journaliserModification(transaction, "ISSUE_FLUNTER", String(ligne.valeur), actuelle, modifiee, contexte)) > 0 ? 1 : 0;
    }
  });
  return reussite({ modifiees });
}
