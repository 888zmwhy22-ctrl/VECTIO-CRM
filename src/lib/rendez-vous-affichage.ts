/**
 * CE QU'UNE CARTE D'ÉCHANGE DIT D'UN RENDEZ-VOUS (18/12/2026, décision de
 * Louis). Un seul badge d'état, coloré par son ton, et la date en évidence :
 * « RDV planifié — 13/09/2027 à 14h00 ». Le type (« Rendez-vous »), la marche
 * (« P+ ») et l'état (« Pris ») disaient trois fois la même chose. Pur.
 */

import { ETATS_RENDEZ_VOUS, lireReferentiel, type TonBadge } from "@/lib/referentiels";

/** « 13/09/2027 à 14h00 », à l'heure locale (Europe/Paris, règle 36). */
export function dateEtHeureDuRendezVous(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const deux = (n: number) => String(n).padStart(2, "0");
  return `${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()} à ${deux(d.getHours())}h${deux(d.getMinutes())}`;
}

export type RendezVousAffiche = { etat: string; libelle: string; ton: TonBadge; aide: string | undefined; date: string };

/** Le badge et la date d'un rendez-vous ; `null` pour un échange qui n'en est pas un. */
export function rendezVousAffiche(etatRendezVous: string | null | undefined, dateActivite: Date | string): RendezVousAffiche | null {
  if (!etatRendezVous) return null;
  const etat = lireReferentiel(ETATS_RENDEZ_VOUS, etatRendezVous);
  return { etat: etatRendezVous, libelle: etat.libelle, ton: etat.ton, aide: etat.aide, date: dateEtHeureDuRendezVous(dateActivite) };
}
