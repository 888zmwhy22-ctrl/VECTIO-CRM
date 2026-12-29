/**
 * LA DISPONIBILITÉ D'UN CANDIDAT (29/12/2026, décision de Louis).
 *
 * Elle se saisit d'abord en DÉLAI (« Sous 3 mois »), avec une date précise
 * facultative. Les calculs qui ont besoin d'une date — filtres « disponible
 * sous 30 jours », correspondances d'un besoin, suivi, tri — la lisent ICI, et
 * nulle part ailleurs (règle 21) :
 *
 * - la date PRÉCISE (`disponibleLe`) prime, exacte ;
 * - sinon le délai donne une date INDICATIVE : le jour où le délai a été
 *   saisi (`delaiDisponibilitePoseLe`) + ses jours. Compter depuis la saisie,
 *   pas depuis aujourd'hui, garde la date stable : « sous 1 mois » dit le
 *   1er décembre reste « vers le 31/12 » le 15 décembre ;
 * - sans l'un ni l'autre : AUCUNE date, jamais un zéro ni « aujourd'hui ».
 *
 * La règle s'écrit DEUX fois, et il le faut : `disponibiliteDe` en mémoire,
 * `clauseDisponibleAvant` en SQL (une liste ne charge pas deux cents fiches
 * pour les filtrer). Un test les confronte sur les mêmes données.
 */
import type { Prisma } from "@/generated/prisma/client";
import { addDays, subDays } from "date-fns";
import { DELAIS_DISPONIBILITE, type DelaiDisponibilite } from "@/lib/referentiels";
import { formaterDate } from "@/lib/utils";

export type ChampsDisponibilite = {
  disponibleLe: Date | null;
  delaiDisponibilite: string | null;
  delaiDisponibilitePoseLe: Date | null;
};

export type Disponibilite = {
  /** La date à utiliser dans un calcul, ou `null` s'il n'y en a aucune. */
  date: Date | null;
  /** Vrai quand la date est dérivée d'un délai : à dire « ≈ ». */
  approximative: boolean;
  /** Le délai saisi, s'il y en a un (même quand une date précise prime). */
  delai: DelaiDisponibilite | null;
};

function entreeDuDelai(valeur: string | null | undefined) {
  return DELAIS_DISPONIBILITE.find((entree) => entree.valeur === valeur) ?? null;
}

export function disponibiliteDe(candidat: ChampsDisponibilite): Disponibilite {
  const delai = entreeDuDelai(candidat.delaiDisponibilite);
  if (candidat.disponibleLe) return { date: candidat.disponibleLe, approximative: false, delai: delai?.valeur ?? null };
  if (delai && candidat.delaiDisponibilitePoseLe) {
    return { date: addDays(candidat.delaiDisponibilitePoseLe, delai.jours), approximative: true, delai: delai.valeur };
  }
  // Un délai sans date de saisie (donnée ancienne, API d'avant) : on le dit,
  // on n'invente pas de date.
  return { date: null, approximative: false, delai: delai?.valeur ?? null };
}

/** Disponible à cette date (incluse) ? `null` quand rien n'est renseigné. */
export function disponibleAvant(candidat: ChampsDisponibilite, limite: Date): boolean {
  const { date } = disponibiliteDe(candidat);
  return date !== null && date <= limite;
}

/**
 * Le jumeau SQL de `disponibleAvant` : la date précise, OU — sans elle — un
 * délai saisi assez tôt (saisie + jours ≤ limite ⇔ saisie ≤ limite − jours).
 * Un ensemble à inclure, jamais une négation (règle 17).
 */
export function clauseDisponibleAvant(limite: Date): Prisma.CandidatWhereInput {
  return {
    OR: [
      { disponibleLe: { lte: limite } },
      ...DELAIS_DISPONIBILITE.map((delai) => ({
        disponibleLe: null,
        delaiDisponibilite: delai.valeur,
        delaiDisponibilitePoseLe: { lte: subDays(limite, delai.jours) },
      })),
    ],
  };
}

/**
 * Ce que l'écran affiche : « Sous 3 mois · ≈ 15/03/2027 », « 12/01/2027 »,
 * « Immédiate », ou `null` si rien n'est renseigné.
 */
export function libelleDisponibilite(candidat: ChampsDisponibilite): string | null {
  const dispo = disponibiliteDe(candidat);
  const delai = entreeDuDelai(dispo.delai);
  if (dispo.date && !dispo.approximative) return formaterDate(dispo.date);
  if (!delai) return null;
  if (delai.valeur === "IMMEDIATE" || !dispo.date) return delai.libelle;
  const prefixe = delai.valeur === "AU_DELA_6_MOIS" ? "≈ pas avant le" : "≈";
  return `${delai.libelle} · ${prefixe} ${formaterDate(dispo.date)}`;
}

/**
 * Une disponibilité est-elle renseignée ? Une date OU un délai suffit (le
 * rappel « disponibilité à renseigner » de l'EC1 lit ceci).
 */
export function disponibiliteRenseignee(candidat: Pick<ChampsDisponibilite, "disponibleLe" | "delaiDisponibilite">): boolean {
  return Boolean(candidat.disponibleLe) || entreeDuDelai(candidat.delaiDisponibilite) !== null;
}

/** Les champs à sélectionner pour juger une disponibilité. */
export const CHAMPS_DISPONIBILITE = {
  disponibleLe: true,
  delaiDisponibilite: true,
  delaiDisponibilitePoseLe: true,
} as const;
