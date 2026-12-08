/**
 * =============================================================================
 *  Le coût journalier d'un consultant — calcul pur
 * =============================================================================
 *  Corrections terrain V1, point 4. Écrit UNE fois, pour la fiche mission
 *  (coût et marge, point 8) et pour la moulinette TJM à venir : deux calculs
 *  du même coût finiraient par diverger d'un arrondi (règle 21).
 *
 *  SALARIÉ :
 *    coût chargé       = brut annuel × (1 + charges patronales)
 *    coût complet      = coût chargé × (1 + frais de structure)
 *    jours facturables = SAISIS dans les paramètres (plus déduits des jours
 *                        ouvrés et des congés depuis le 03/12/2026)
 *    coût journalier   = (coût complet + transport mensuel × 12
 *                         + frais annuels de la moulinette) ÷ jours facturables
 *                        + frais par jour (tickets restaurant, transport, mutuelle)
 *                        + frais de mission par jour (moulinette)
 *  FREELANCE, PORTAGE : le coût journalier EST le TJM d'achat.
 *
 *  ENTIERS SEULEMENT (règle 27) : montants en centimes, taux en centièmes de
 *  pour cent. Le produit de trois facteurs dépasserait la précision d'un
 *  nombre JavaScript : il se calcule en `BigInt`, arrondi une seule fois, à la
 *  fin — un arrondi par étape ferait dériver le résultat de quelques centimes.
 *
 *  `null` plutôt qu'un zéro quand on ne sait pas : un coût inconnu n'est jamais
 *  une marge nulle (règle 18). Chaque résultat porte son DÉTAIL : la
 *  moulinette doit pouvoir expliquer d'où vient son chiffre.
 * =============================================================================
 */

import { remunerationDe } from "@/lib/referentiels";

/** Une version des paramètres, telle qu'elle est en base. */
export type ParametresCout = {
  dateEffet: string;
  tauxChargesCentiemes: number;
  tauxStructureCentiemes: number;
  joursFacturablesParAn: number;
  ticketsRestaurantCentimesParJour: number;
  transportCentimesParJour: number;
  mutuelleCentimesParJour: number;
  /** Lot « Moulinette TJM » : le pass de transport, payé au MOIS. */
  transportCentimesParMois: number;
};

/**
 * Ce que la moulinette ajoute au cas qu'on simule (Louis : « ils entrent dans
 * le coût »). Annuels SANS coefficient : une formation ou une prime
 * d'expérience versée n'est pas un salaire brut, elle ne porte ni les charges
 * ni la structure — choix signalé à Louis, réversible ici seulement.
 */
export type FraisSupplementaires = {
  formationCentimesParAn?: number;
  primeExperienceCentimesParAn?: number;
  fraisMissionCentimesParJour?: number;
};

export type DetailCout = {
  /** Le brut annuel de départ, en centimes. */
  brutAnnuelCentimes: number;
  /** Brut × (1 + charges), en centimes. */
  coutChargeCentimes: number;
  /** Coût chargé × (1 + structure), en centimes. */
  coutCompletCentimes: number;
  joursFacturables: number;
  fraisParJourCentimes: number;
  /** Transport mensuel × 12 + formation + prime d'expérience, en centimes. */
  fraisAnnuelsCentimes: number;
  /** La version des paramètres appliquée. */
  dateEffetParametres: string;
};

export type CoutJournalier =
  | { connu: true; centimes: number; origine: "SALAIRE"; detail: DetailCout }
  | { connu: true; centimes: number; origine: "TJM_ACHAT" }
  | { connu: false; raison: "SALAIRE_INCONNU" | "PARAMETRES_ABSENTS" | "JOURS_INVALIDES" | "TJM_INCONNU" | "CONTRAT_INCONNU" };

const DIX_MILLE = BigInt(10_000);

/** Arrondi au plus proche d'une division entière positive. */
function diviserArrondi(numerateur: bigint, denominateur: bigint): bigint {
  return (numerateur * BigInt(2) + denominateur) / (denominateur * BigInt(2));
}

/** Les frais d'un jour travaillé, en centimes. */
export function fraisParJour(parametres: ParametresCout): number {
  return (
    parametres.ticketsRestaurantCentimesParJour + parametres.transportCentimesParJour + parametres.mutuelleCentimesParJour
  );
}

/**
 * Les frais d'une ANNÉE qui ne dépendent pas des jours : transport mensuel,
 * formation, prime d'expérience. Ajoutés AVANT la division, pour un seul
 * arrondi (règle 27).
 */
export function fraisAnnuels(parametres: ParametresCout, frais: FraisSupplementaires = {}): number {
  return (
    parametres.transportCentimesParMois * 12 + (frais.formationCentimesParAn ?? 0) + (frais.primeExperienceCentimesParAn ?? 0)
  );
}

/** Le coût journalier d'un SALARIÉ, depuis son brut annuel. */
export function coutJournalierSalarie(
  brutAnnuelCentimes: number | null,
  parametres: ParametresCout | null,
  supplementaires: FraisSupplementaires = {},
): CoutJournalier {
  if (brutAnnuelCentimes === null) return { connu: false, raison: "SALAIRE_INCONNU" };
  if (!parametres) return { connu: false, raison: "PARAMETRES_ABSENTS" };
  const joursFacturables = parametres.joursFacturablesParAn;
  if (joursFacturables <= 0) return { connu: false, raison: "JOURS_INVALIDES" };

  const brut = BigInt(brutAnnuelCentimes);
  const charges = DIX_MILLE + BigInt(parametres.tauxChargesCentiemes);
  const structure = DIX_MILLE + BigInt(parametres.tauxStructureCentiemes);
  const annuels = fraisAnnuels(parametres, supplementaires);

  const coutCharge = diviserArrondi(brut * charges, DIX_MILLE);
  const coutComplet = diviserArrondi(brut * charges * structure, DIX_MILLE * DIX_MILLE);
  const echelle = DIX_MILLE * DIX_MILLE;
  const parJourHorsFrais = diviserArrondi(
    brut * charges * structure + BigInt(annuels) * echelle,
    echelle * BigInt(joursFacturables),
  );
  const frais = fraisParJour(parametres) + (supplementaires.fraisMissionCentimesParJour ?? 0);

  return {
    connu: true,
    origine: "SALAIRE",
    centimes: Number(parJourHorsFrais) + frais,
    detail: {
      brutAnnuelCentimes,
      coutChargeCentimes: Number(coutCharge),
      coutCompletCentimes: Number(coutComplet),
      joursFacturables,
      fraisParJourCentimes: frais,
      fraisAnnuelsCentimes: annuels,
      dateEffetParametres: parametres.dateEffet,
    },
  };
}

/** Le coût journalier d'un payé au TJM : son TJM d'achat, en euros → centimes. */
export function coutJournalierAuTjm(tjmAchatEuros: number | null): CoutJournalier {
  if (tjmAchatEuros === null) return { connu: false, raison: "TJM_INCONNU" };
  return { connu: true, origine: "TJM_ACHAT", centimes: tjmAchatEuros * 100 };
}

/**
 * La version en vigueur à une date : la plus récente dont la date d'effet est
 * passée. `versions` dans n'importe quel ordre ; `jour` au format « AAAA-MM-JJ ».
 */
export function parametresEnVigueur<T extends { dateEffet: string }>(versions: readonly T[], jour: string): T | null {
  let retenue: T | null = null;
  for (const version of versions) {
    if (version.dateEffet <= jour && (retenue === null || version.dateEffet > retenue.dateEffet)) retenue = version;
  }
  return retenue;
}

/**
 * LA VERSION QUI VAUT POUR UN MOIS DU VARIABLE (décision de Louis du
 * 02/12/2026) : celle en vigueur ce jour-là ; et pour les mois qui PRÉCÈDENT
 * la toute première version, cette PREMIÈRE version — comme le salaire, faute
 * d'antériorité, prend la première valeur connue. Sans cela, une première
 * saisie en décembre ne couvrirait aucun mois avant janvier.
 *
 * Les versions suivantes ne peuvent être datées que dans le futur : elles ne
 * touchent donc jamais un mois passé. Un mois déjà VALIDÉ ne bouge pas pour
 * autant : une prime qui devient due part en régularisation (règle 39).
 *
 * À NE PAS confondre avec `parametresEnVigueur`, qui dit ce qui vaut
 * AUJOURD'HUI (page des paramètres, fiche mission, tableaux de bord) : une
 * première version datée de demain n'y est pas encore « en vigueur ».
 */
export function parametresPourLeMois<T extends { dateEffet: string }>(versions: readonly T[], premierJour: string): T | null {
  const enVigueur = parametresEnVigueur(versions, premierJour);
  if (enVigueur || versions.length === 0) return enVigueur;
  return [...versions].sort((a, b) => a.dateEffet.localeCompare(b.dateEffet))[0];
}

/** Pourquoi un coût n'est pas connu, en clair, pour l'écran. */
export const RAISONS_COUT_INCONNU: Record<Extract<CoutJournalier, { connu: false }>["raison"], string> = {
  SALAIRE_INCONNU: "salaire non renseigné",
  PARAMETRES_ABSENTS: "paramètres financiers non saisis",
  JOURS_INVALIDES: "paramètres financiers incohérents (jours facturables)",
  TJM_INCONNU: "TJM d'achat non renseigné",
  CONTRAT_INCONNU: "statut du contrat inconnu",
};

/**
 * Le coût journalier d'une PERSONNE, selon la façon dont son contrat se paie
 * (`remunerationDe`, règle 35) : son salaire contractuel pour un salarié, son
 * TJM d'achat pour un freelance ou un porté. Le contrat signé (statut proposé
 * à la Propal) prime sur le statut recherché.
 */
export function coutJournalierDe(
  personne: {
    propositionContrat: string | null;
    typeContrat: string | null;
    salaireAnnuelCentimes: number | null;
    propositionTjm: number | null;
  },
  parametres: ParametresCout | null,
): CoutJournalier {
  switch (remunerationDe(personne.propositionContrat ?? personne.typeContrat)) {
    case "SALAIRE":
      return coutJournalierSalarie(personne.salaireAnnuelCentimes, parametres);
    case "TJM":
      return coutJournalierAuTjm(personne.propositionTjm);
    default:
      return { connu: false, raison: "CONTRAT_INCONNU" };
  }
}

/**
 * LE SALAIRE TEL QU'IL ÉTAIT UN MOIS DONNÉ (décision de Louis du 02/12/2026 :
 * un mois validé ne bouge jamais). `historique` est la suite des changements,
 * avec leur date — le journal des modifications : la valeur POSÉE
 * (`centimes`) et celle qu'elle a REMPLACÉE (`avant`). On prend la dernière
 * posée au plus tard le `jusquAu`. Sans aucune avant, c'est la valeur que le
 * PREMIER changement a remplacée — le salaire en vigueur ce mois-là
 * (correction de Louis du 08/12/2026 : avant, on prenait la valeur posée, et
 * un mois antérieur à une augmentation se calculait au nouveau salaire). Si
 * ce premier changement remplaçait un salaire VIDE (il n'était pas saisi), on
 * garde la première valeur connue : un coût inconnu ne s'invente pas, mais un
 * salaire saisi tard ne doit pas effacer la marge des mois d'avant. Sans
 * historique, l'actuel.
 */
export function salaireAuMois(
  historique: readonly { le: Date; centimes: number | null; avant?: number | null }[],
  actuel: number | null,
  jusquAu: Date,
): number | null {
  if (historique.length === 0) return actuel;
  const tries = [...historique].sort((a, b) => a.le.getTime() - b.le.getTime());
  const avant = tries.filter((entree) => entree.le <= jusquAu);
  if (avant.length > 0) return avant[avant.length - 1].centimes;
  return tries[0].avant ?? tries[0].centimes;
}
