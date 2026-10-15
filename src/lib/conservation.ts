/**
 * =============================================================================
 *  Conservation des données d'un candidat (RGPD)
 * =============================================================================
 *  Repère CNIL retenu par le projet : les données d'un candidat non retenu se
 *  conservent 2 ans après le dernier contact, sauf consentement renouvelé.
 *
 *  CE FICHIER NE FAIT QUE CALCULER. Il ne décide de rien, n'efface rien, et ne
 *  déclenche rien : le propriétaire du projet a choisi de garder la main.
 *  L'outil signale une échéance ; seul un administrateur décide, depuis
 *  l'écran « Conservation des candidats », de renouveler, de prolonger avec
 *  un motif, ou d'anonymiser.
 *
 *  Fonctions pures : elles servent à la fiche, à la liste, au tableau de bord
 *  et à l'écran RGPD, et se testent sans base.
 * =============================================================================
 */

import { addDays, addMonths } from "date-fns";
import type { Prisma } from "@/generated/prisma/client";

/** Durée de conservation après le dernier contact, en mois. */
export const DUREE_CONSERVATION_MOIS = 24;

/** On prévient ce nombre de jours avant l'échéance : le temps d'agir. */
export const PREAVIS_CONSERVATION_JOURS = 60;

export type DonneesConservation = {
  dateCollecte: Date;
  dernierContactLe: Date | null;
  consentementLe: Date | null;
  conservationJusquau: Date | null;
  consultantDepuisLe: Date | null;
  anonymiseLe: Date | null;
};

/**
 * Date à laquelle la conservation arrive à échéance, ou `null` quand la
 * question ne se pose pas :
 *   - un consultant relève du contrat de travail, pas du vivier ;
 *   - une fiche anonymisée ne contient plus rien de personnel.
 *
 * Point de départ : le plus récent du dernier contact (ou de la collecte,
 * pour un candidat jamais contacté) et du dernier consentement. Une
 * prolongation motivée l'emporte si elle va plus loin.
 */
export function finDeConservation(candidat: DonneesConservation): Date | null {
  if (candidat.consultantDepuisLe || candidat.anonymiseLe) return null;

  const contact = candidat.dernierContactLe ?? candidat.dateCollecte;
  const depart =
    candidat.consentementLe && candidat.consentementLe > contact ? candidat.consentementLe : contact;
  const fin = addMonths(depart, DUREE_CONSERVATION_MOIS);

  return candidat.conservationJusquau && candidat.conservationJusquau > fin
    ? candidat.conservationJusquau
    : fin;
}

export type EtatConservation = "SANS_OBJET" | "EN_COURS" | "BIENTOT" | "ECHUE";

export function etatConservation(
  candidat: DonneesConservation,
  maintenant: Date = new Date(),
): EtatConservation {
  const fin = finDeConservation(candidat);
  if (!fin) return "SANS_OBJET";
  if (fin <= maintenant) return "ECHUE";
  if (fin <= addDays(maintenant, PREAVIS_CONSERVATION_JOURS)) return "BIENTOT";
  return "EN_COURS";
}

/**
 * Condition de base de données : « la conservation arrive à échéance au plus
 * tard à cette date ». C'est la traduction EXACTE de `finDeConservation` —
 * le plus récent de (dernier contact ou collecte, consentement) + 24 mois,
 * sauf prolongation plus lointaine — pour filtrer en base sans tout charger.
 *
 *   échéance ≤ D  ⟺  dernier contact (ou collecte) ≤ D − 24 mois
 *                  et consentement absent ou ≤ D − 24 mois
 *                  et prolongation absente ou ≤ D
 */
export function filtreEcheanceAvant(date: Date): Prisma.CandidatWhereInput {
  const limite = addMonths(date, -DUREE_CONSERVATION_MOIS);

  return {
    anonymiseLe: null,
    consultantDepuisLe: null,
    AND: [
      {
        OR: [
          { dernierContactLe: { lte: limite } },
          { dernierContactLe: null, dateCollecte: { lte: limite } },
        ],
      },
      { OR: [{ consentementLe: null }, { consentementLe: { lte: limite } }] },
      { OR: [{ conservationJusquau: null }, { conservationJusquau: { lte: date } }] },
    ],
  };
}
