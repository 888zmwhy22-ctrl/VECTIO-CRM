/**
 * =============================================================================
 *  L'information RGPD d'un candidat sourcé — les règles pures (lot 10e)
 * =============================================================================
 *  ARTICLE 14 : une personne dont on obtient les données AILLEURS QUE CHEZ
 *  ELLE (un CV trouvé sur un job board, un profil LinkedIn) doit en être
 *  informée dans le mois — source, finalité, durée, droits, contact.
 *
 *  JAMAIS D'ENVOI AUTOMATIQUE (décision du propriétaire) : l'adresse lue dans
 *  un CV peut être fausse, et un email parti ne se rattrape pas. On montre un
 *  aperçu, une personne clique. Faute d'envoi au bout d'un mois, la fiche
 *  passe en alerte — calculée à l'affichage, jamais réveillée (règle 20).
 *
 *  Fonctions pures, testées sans base.
 * =============================================================================
 */

import { addMonths } from "date-fns";
import { DUREE_CONSERVATION_MOIS } from "@/lib/conservation";

/** Le délai de l'article 14 : un mois après la collecte. */
export const DELAI_INFORMATION_MOIS = 1;

export function echeanceInformation(dateCollecte: Date): Date {
  return addMonths(dateCollecte, DELAI_INFORMATION_MOIS);
}

export type EtatInformationRgpd = "NON_CONCERNE" | "ENVOYEE" | "A_ENVOYER" | "EN_RETARD";

/**
 * Où en est l'information d'un candidat. « Non concerné » : la fiche n'a pas
 * d'échéance (créée avant le lot 10e, ou par un autre chemin que le
 * sourcing) — on ne met pas tout l'historique en alerte d'un coup.
 */
export function etatInformationRgpd(
  candidat: {
    informationRgpdAvantLe: Date | null;
    informationRgpdEnvoyeeLe: Date | null;
    anonymiseLe?: Date | null;
  },
  maintenant: Date = new Date(),
): EtatInformationRgpd {
  if (candidat.anonymiseLe) return "NON_CONCERNE";
  if (candidat.informationRgpdEnvoyeeLe) return "ENVOYEE";
  if (!candidat.informationRgpdAvantLe) return "NON_CONCERNE";
  return candidat.informationRgpdAvantLe < maintenant ? "EN_RETARD" : "A_ENVOYER";
}

/**
 * Le modèle livré. Il dit les cinq choses que l'article 14 exige : la source,
 * la finalité, la durée, les droits, le contact. Le COSMIC FOUNDER le
 * reformule à l'écran ; les repères entre doubles accolades sont remplacés à
 * l'envoi.
 */
export const MODELE_INFORMATION_PAR_DEFAUT = {
  objet: "Vos données personnelles chez Vectio",
  corps: `Bonjour {{prenom}},

Nous avons échangé récemment au sujet d'opportunités professionnelles. Pour pouvoir vous recontacter, nous avons enregistré vos coordonnées et votre parcours dans notre outil de suivi des candidats.

Source des données : {{source}}.
Finalité : vous proposer des postes ou des missions correspondant à votre profil, et suivre nos échanges.
Durée de conservation : {{duree}} après notre dernier échange, sauf si vous nous demandez de les garder plus longtemps.

Vous pouvez à tout moment accéder à vos données, les faire rectifier, vous opposer à leur traitement ou en demander l'effacement, en écrivant à : {{contact}}.
Vous pouvez aussi adresser une réclamation à la CNIL (www.cnil.fr).

Bien cordialement,
{{expediteur}}`,
} as const;

export type ValeursInformation = {
  prenom: string;
  nom: string;
  source: string;
  contact: string;
  expediteur: string;
};

/** « 24 mois » s'écrit « 2 ans » : c'est ainsi que la personne le lira. */
export function dureeLisible(mois: number = DUREE_CONSERVATION_MOIS): string {
  if (mois % 12 === 0) return mois === 12 ? "1 an" : `${mois / 12} ans`;
  return `${mois} mois`;
}

/**
 * Remplit le modèle. Un repère inconnu est laissé tel quel : mieux vaut un
 * « {{societe}} » visible dans l'aperçu, que l'on corrige, qu'un trou
 * silencieux dans un email parti.
 */
export function remplirModele(texte: string, valeurs: ValeursInformation): string {
  const table: Record<string, string> = {
    prenom: valeurs.prenom,
    nom: valeurs.nom,
    source: valeurs.source,
    duree: dureeLisible(),
    contact: valeurs.contact,
    expediteur: valeurs.expediteur,
  };
  return texte.replace(/\{\{\s*(\w+)\s*\}\}/g, (tout, cle: string) => table[cle] ?? tout);
}
