/**
 * =============================================================================
 *  Le verrou du passé validé (lot « Variable »)
 * =============================================================================
 *  Un mois de variable validé ne se rouvre jamais. Ce qui le changerait — un
 *  poste ou une version de barème qui prendrait effet dedans — est donc
 *  refusé : on le date après, et la régularisation fait le reste.
 *
 *  Un fichier à part, lu par `postes.ts`, `baremes.ts` et `paie-variable.ts` :
 *  le mettre dans ce dernier ferait tourner les imports en rond. Pour la même
 *  raison, il tient aussi les REPRISES en cours, que la validation déduit et
 *  que « Mon variable » annonce.
 * =============================================================================
 */

import { db } from "@/lib/db";
import type { Mois } from "@/lib/finance/valeurs";

/** Le dernier mois validé, « AAAA-MM », ou rien. */
export async function dernierMoisValide(): Promise<Mois | null> {
  const derniere = await db.validationVariable.findFirst({ orderBy: { mois: "desc" }, select: { mois: true } });
  return derniere?.mois ?? null;
}

/**
 * Le refus d'une règle qui prendrait effet dans un mois déjà validé : elle
 * changerait ce qui a été payé. `null` si la date est libre.
 */
export async function refusDansLePasseValide(jour: string, quoi: string): Promise<string | null> {
  const dernier = await dernierMoisValide();
  if (!dernier || jour.slice(0, 7) > dernier) return null;
  const libelle = new Date(`${dernier}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return `Le variable est validé jusqu'à ${libelle} : ${quoi} ne peut prendre effet qu'après. Un mois validé ne se rouvre pas.`;
}

/** Une version de barème a-t-elle déjà servi à une ligne payée ? */
export async function baremeDejaPaye(baremeId: string): Promise<boolean> {
  return (await db.ligneVariableValidee.count({ where: { baremeId } })) > 0;
}

// -----------------------------------------------------------------------------
//  Les reprises décidées (lues par la validation ET par « Mon variable »)
// -----------------------------------------------------------------------------

/** Une reprise décidée, et ce qu'il en reste à déduire. */
export type RepriseEnCours = { id: string; utilisateurId: string; libelle: string; motif: string; montantCentimes: number; resteCentimes: number };

/** Les reprises décidées « Reprendre » de ces personnes, avec ce qu'il reste à déduire. */
export async function reprisesEnCours(utilisateurIds?: readonly string[]): Promise<RepriseEnCours[]> {
  const reprises = await db.repriseVariable.findMany({
    where: { decision: "REPRENDRE", ...(utilisateurIds ? { utilisateurId: { in: [...utilisateurIds] } } : {}) },
    orderBy: [{ decideLe: "asc" }, { id: "asc" }],
  });
  const deduit = await db.ligneVariableValidee.groupBy({
    by: ["cle"],
    where: { cle: { in: reprises.map((reprise) => `REPRISE:${reprise.id}`) } },
    _sum: { montantCentimes: true },
  });
  const parCle = new Map(deduit.map((ligne) => [ligne.cle, -(ligne._sum.montantCentimes ?? 0)]));
  return reprises
    .map((reprise) => ({
      id: reprise.id,
      utilisateurId: reprise.utilisateurId,
      libelle: reprise.libelle,
      motif: reprise.motif,
      montantCentimes: reprise.montantCentimes,
      resteCentimes: reprise.montantCentimes - (parCle.get(`REPRISE:${reprise.id}`) ?? 0),
    }))
    .filter((reprise) => reprise.resteCentimes > 0);
}
