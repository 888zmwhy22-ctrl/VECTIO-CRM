/**
 * =============================================================================
 *  Service — Le calendrier des jours ouvrés (lot « Objectifs : cohérence »)
 * =============================================================================
 *  Les fériés se CALCULENT (`src/lib/calendrier.ts`). Une seule chose se
 *  règle : le lundi de Pentecôte, férié par défaut, travaillé là où
 *  l'entreprise en fait sa journée de solidarité (décision B du 16/11/2026).
 *
 *  ANNÉE PAR ANNÉE, ET VERROUILLÉ UNE FOIS PASSÉ : changer le statut d'un
 *  lundi déjà passé changerait les jours ouvrés de mai, donc l'objectif de
 *  semaines closes. Les objectifs annuels déjà saisis gardent le rythme
 *  calculé avec le calendrier d'alors (il est figé en base) : régler la
 *  Pentecôte avant qu'elle arrive décale leur total d'un jour au plus, et
 *  l'écran le dit.
 *
 *  Réservé à `REGLER_PILOTAGE`, comme les autres réglages qui changent ce
 *  qu'on attend de chacun. Journalisé.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { cleDeLecture, unParRendu } from "@/lib/lecture-par-rendu";
import { calendrier, decalerJours, dimancheDePaques, type Calendrier } from "@/lib/calendrier";
import { cleJour } from "@/lib/periodes";
import { schemaPentecote } from "@/lib/validations";
import { echec, echecValidation, reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { journaliserModification } from "@/lib/services/journal";

/** Le calendrier tel que réglé : une lecture, sans droit — tout le monde a des objectifs. */
export async function lireCalendrier(): Promise<Calendrier> {
  // Lu une fois par rendu (11/12/2026) : plusieurs blocs d'une page le relisaient.
  const annees = await unParRendu(cleDeLecture("calendrier"), () =>
    db.calendrierAnnee.findMany({ select: { annee: true, lundiPentecoteFerie: true } }),
  );
  const parAnnee = new Map(annees.map((ligne) => [ligne.annee, ligne.lundiPentecoteFerie]));
  return calendrier({ lundiPentecoteFerie: (annee) => parAnnee.get(annee) ?? true });
}

/** Le lundi de Pentecôte d'une année, « AAAA-MM-JJ ». */
export function lundiDePentecote(annee: number): string {
  return decalerJours(dimancheDePaques(annee), 50);
}

/** L'année en cours et la suivante : ce qu'on peut encore régler. */
export async function lireReglagesPentecote(maintenant = new Date()) {
  const anneeCourante = maintenant.getFullYear();
  const annees = [anneeCourante, anneeCourante + 1];
  const lignes = await db.calendrierAnnee.findMany({ where: { annee: { in: annees } } });
  const aujourdhui = cleJour(maintenant);
  return annees.map((annee) => {
    const lundi = lundiDePentecote(annee);
    return {
      annee,
      lundi,
      ferie: lignes.find((ligne) => ligne.annee === annee)?.lundiPentecoteFerie ?? true,
      verrouille: lundi < aujourdhui,
    };
  });
}

export async function reglerPentecote(
  entree: unknown,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<{ annee: number; lundiPentecoteFerie: boolean }>> {
  const analyse = schemaPentecote.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "REGLER_PILOTAGE");
  if (refus) return refus;

  const { annee, lundiPentecoteFerie } = analyse.data;
  if (lundiDePentecote(annee) < cleJour(maintenant)) {
    return echec(
      `Le lundi de Pentecôte ${annee} est passé : le changer réécrirait les objectifs de semaines closes.`,
    );
  }

  await db.$transaction(async (transaction) => {
    const actuel = await transaction.calendrierAnnee.findUnique({ where: { annee } });
    const modifie = await transaction.calendrierAnnee.upsert({
      where: { annee },
      create: { annee, lundiPentecoteFerie, modifieParId: contexte.utilisateurId },
      update: { lundiPentecoteFerie, modifieParId: contexte.utilisateurId },
    });
    // Une ligne absente valait « férié » : c'est l'« avant » d'une création.
    await journaliserModification(
      transaction,
      "CALENDRIER",
      String(annee),
      actuel ?? { annee, lundiPentecoteFerie: true, modifieParId: null },
      modifie,
      contexte,
    );
  });
  return reussite({ annee, lundiPentecoteFerie });
}
