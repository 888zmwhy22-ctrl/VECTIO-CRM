/**
 * =============================================================================
 *  Les barèmes du variable : quelle version vaut quand, et ce qu'elle dit
 * =============================================================================
 *  FONCTIONS PURES, testées sans base. Trois questions, posées par le calcul
 *  du variable, la page des règles et l'administration, et écrites une fois :
 *
 *    1. Quelle version vaut tel jour ? Celle du D+ pour une prime de
 *       démarrage ; celle du PREMIER JOUR du trimestre pour une composante
 *       trimestrielle — une version créée en cours de trimestre ne vaut qu'à
 *       partir du suivant (les règles d'une période se connaissent à son
 *       début, jamais après).
 *    2. Quel palier est atteint ? Le plus haut, et lui seul.
 *    3. Que dit ce barème, en français ? La page des règles en est GÉNÉRÉE :
 *       un texte écrit à la main finirait par contredire le calcul.
 * =============================================================================
 */

import { TYPES_COMPOSANTE_VARIABLE, type TypeComposanteVariable } from "@/lib/referentiels";

export type PalierLu = { seuil: number; montantCentimes: number | null; tauxCentiemes: number | null };

export type ComposanteLue = {
  type: TypeComposanteVariable;
  active: boolean;
  montantCentimes: number | null;
  tauxCentiemes: number | null;
  seuilCentimes: number | null;
  joursAcquisition: number | null;
  delaiMois: number | null;
  seuilJours: number | null;
  /**
   * Lot B : la prime de D+ s'acquiert quand la mission atteint cette DURÉE,
   * en mois. Vide sur un barème d'avant : on reste aux jours travaillés.
   */
  moisAcquisition?: number | null;
  /** Lot B : l'écart entre deux paliers de consultants (5 → 5, 10, 15…). */
  pasConsultants?: number | null;
  paliers: PalierLu[];
};

export type BaremeLu = { id: string; posteId: string; dateEffet: string; composantes: ComposanteLue[] };

/** Les jours travaillés qui rendent une prime acquise, faute de réglage. */
export const JOURS_ACQUISITION_PAR_DEFAUT = 60;
/** Le délai de la confirmation de compte, faute de réglage. */
export const DELAI_CONFIRMATION_PAR_DEFAUT = 12;

/** Ce que chaque type lit. Le reste du formulaire est masqué, le reste de la ligne vide. */
export const CHAMPS_DU_TYPE: Record<
  TypeComposanteVariable,
  {
    montant?: true;
    taux?: true;
    seuil?: true;
    jours?: true;
    mois?: true;
    pas?: true;
    delai?: true;
    seuilJours?: true;
    paliers?: "NOMBRE" | "ATTEINTE";
  }
> = {
  PRIME_DEMARRAGE: { montant: true, mois: true, jours: true },
  PRIME_OUVERTURE: { montant: true },
  PRIME_CONFIRMATION: { montant: true, delai: true },
  BONUS_TRIMESTRIEL: { paliers: "NOMBRE" },
  MARGE_PERIMETRE: { taux: true, seuil: true },
  CROISSANCE_ORGANIQUE: { paliers: "ATTEINTE" },
  CROISSANCE_FINANCIERE: { paliers: "ATTEINTE" },
  TAUX_MARGE_MINIMAL: { taux: true },
  MODULATION_INTERCONTRAT: { seuilJours: true, taux: true },
  PALIER_CONSULTANTS: { montant: true, pas: true },
};

/**
 * LOT B — LES SEULES COMPOSANTES QUE L'ON COMPOSE ENCORE (décision de Louis
 * du 08/12/2026) : le Business Manager touche une prime par D+, une prime
 * d'ouverture de compte et une prime par palier de consultants. Les autres
 * types restent au référentiel pour relire les barèmes d'avant et leur
 * journal ; l'éditeur ne les propose plus.
 */
export const COMPOSANTES_PROPOSEES: readonly TypeComposanteVariable[] = ["PRIME_DEMARRAGE", "PRIME_OUVERTURE", "PALIER_CONSULTANTS"];

export const MOIS_ACQUISITION_PAR_DEFAUT = 3;
export const PAS_CONSULTANTS_PAR_DEFAUT = 5;

/** Les composantes dont la période est le trimestre. */
export const COMPOSANTES_TRIMESTRIELLES: readonly TypeComposanteVariable[] = [
  "BONUS_TRIMESTRIEL",
  "MARGE_PERIMETRE",
  "CROISSANCE_ORGANIQUE",
  "CROISSANCE_FINANCIERE",
  "MODULATION_INTERCONTRAT",
];

/**
 * La version en vigueur un jour « AAAA-MM-JJ » : la plus récente dont la date
 * d'effet ne le dépasse pas. `null` avant la première.
 */
export function baremeEnVigueur<B extends { dateEffet: string }>(versions: readonly B[], jour: string): B | null {
  let retenue: B | null = null;
  for (const version of versions) {
    if (version.dateEffet > jour) continue;
    if (!retenue || version.dateEffet > retenue.dateEffet) retenue = version;
  }
  return retenue;
}

/** Le premier jour « AAAA-MM-JJ » du trimestre qui contient ce jour. */
export function premierJourDuTrimestre(jour: string): string {
  const [annee, mois] = jour.split("-").map(Number);
  const premierMois = Math.floor((mois - 1) / 3) * 3 + 1;
  return `${annee}-${String(premierMois).padStart(2, "0")}-01`;
}

/** La version qui gouverne un trimestre : celle de son premier jour. */
export function baremeDuTrimestre<B extends { dateEffet: string }>(versions: readonly B[], jour: string): B | null {
  return baremeEnVigueur(versions, premierJourDuTrimestre(jour));
}

/** La composante ACTIVE d'un type, ou rien. Une composante désactivée ne paie pas. */
export function composanteActive(bareme: BaremeLu | null, type: TypeComposanteVariable): ComposanteLue | null {
  const composante = bareme?.composantes.find((ligne) => ligne.type === type);
  return composante?.active ? composante : null;
}

/** Le palier le plus haut atteint par cette valeur, et lui seul. */
export function palierAtteint(paliers: readonly PalierLu[], valeur: number): PalierLu | null {
  let retenu: PalierLu | null = null;
  for (const palier of paliers) {
    if (palier.seuil > valeur) continue;
    if (!retenu || palier.seuil > retenu.seuil) retenu = palier;
  }
  return retenu;
}

/** Le premier palier au-dessus de cette valeur : « plus que N pour le suivant ». */
export function palierSuivant(paliers: readonly PalierLu[], valeur: number): PalierLu | null {
  let retenu: PalierLu | null = null;
  for (const palier of paliers) {
    if (palier.seuil <= valeur) continue;
    if (!retenu || palier.seuil < retenu.seuil) retenu = palier;
  }
  return retenu;
}

// -----------------------------------------------------------------------------
//  Le barème en français — la page des règles et le journal
// -----------------------------------------------------------------------------

/** 150000 → « 1 500 € » ; 125050 → « 1 250,50 € ». */
export function euros(centimes: number): string {
  const enEuros = centimes / 100;
  return `${enEuros.toLocaleString("fr-FR", {
    minimumFractionDigits: Number.isInteger(enEuros) ? 0 : 2,
    maximumFractionDigits: 2,
  })} €`;
}

/** 250 → « 2,5 % ». */
export function pourcent(centiemes: number): string {
  return `${(centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
}

function libelleDuType(type: TypeComposanteVariable): string {
  return TYPES_COMPOSANTE_VARIABLE.find((entree) => entree.valeur === type)?.libelle ?? type;
}

function decrirePalier(palier: PalierLu, nature: "NOMBRE" | "ATTEINTE"): string {
  const condition =
    nature === "NOMBRE"
      ? `${palier.seuil} D+ acquis dans le trimestre`
      : `${pourcent(palier.seuil)} de l'objectif atteints`;
  const gain =
    palier.montantCentimes !== null
      ? euros(palier.montantCentimes)
      : palier.tauxCentiemes !== null
        ? `${pourcent(palier.tauxCentiemes)} de la marge du trimestre`
        : "rien";
  return `${condition} → ${gain}`;
}

/**
 * Ce que dit UNE composante, en phrases courtes. Une composante désactivée ne
 * dit rien : la page des règles ne parle que de ce qui paie.
 */
export function decrireComposante(composante: ComposanteLue): string[] {
  const champs = CHAMPS_DU_TYPE[composante.type];
  const phrases: string[] = [];
  switch (composante.type) {
    case "PRIME_DEMARRAGE":
      phrases.push(
        composante.moisAcquisition
          ? `${euros(composante.montantCentimes ?? 0)} par D+ dont la mission dure ${composante.moisAcquisition} mois, payé le mois qui suit la fin du trimestre où ils sont atteints.`
          : `${euros(composante.montantCentimes ?? 0)} par D+, acquis à ${composante.joursAcquisition ?? JOURS_ACQUISITION_PAR_DEFAUT} jours travaillés.`,
      );
      break;
    case "PRIME_OUVERTURE":
      phrases.push(`${euros(composante.montantCentimes ?? 0)} par compte ouvert, une fois pour toujours, si la première mission atteint sa durée.`);
      break;
    case "PALIER_CONSULTANTS":
      phrases.push(
        `${euros(composante.montantCentimes ?? 0)} chaque fois que ${composante.pasConsultants ?? PAS_CONSULTANTS_PAR_DEFAUT}, ${2 * (composante.pasConsultants ?? PAS_CONSULTANTS_PAR_DEFAUT)}, ${3 * (composante.pasConsultants ?? PAS_CONSULTANTS_PAR_DEFAUT)}… consultants sont en mission en même temps sur le périmètre, la première fois seulement.`,
      );
      break;
    case "PRIME_CONFIRMATION":
      phrases.push(
        `${euros(composante.montantCentimes ?? 0)} pour un second D+ sur le même compte dans les ${composante.delaiMois ?? DELAI_CONFIRMATION_PAR_DEFAUT} mois.`,
      );
      break;
    case "MARGE_PERIMETRE":
      phrases.push(
        composante.seuilCentimes
          ? `${pourcent(composante.tauxCentiemes ?? 0)} de la seule part de la marge du trimestre qui dépasse ${euros(composante.seuilCentimes)} — rien en dessous.`
          : `${pourcent(composante.tauxCentiemes ?? 0)} de la marge du trimestre.`,
      );
      break;
    case "TAUX_MARGE_MINIMAL":
      phrases.push(`Taux minimal : ${pourcent(composante.tauxCentiemes ?? 0)} (sans effet pour l'instant).`);
      break;
    case "MODULATION_INTERCONTRAT":
      phrases.push(
        `Au-delà de ${composante.seuilJours ?? 0} jours d'intercontrat dans le trimestre, bonus trimestriel réduit de ${pourcent(composante.tauxCentiemes ?? 0)}.`,
      );
      break;
    default:
      break;
  }
  if (champs.paliers) {
    const paliers = [...composante.paliers].sort((a, b) => a.seuil - b.seuil);
    if (paliers.length === 0) phrases.push("Aucun palier saisi.");
    for (const palier of paliers) phrases.push(decrirePalier(palier, champs.paliers));
  }
  return phrases;
}

/** Le barème entier, composante par composante, dans l'ordre du référentiel. */
export function decrireBareme(bareme: BaremeLu): { type: TypeComposanteVariable; libelle: string; phrases: string[] }[] {
  return TYPES_COMPOSANTE_VARIABLE.flatMap((entree) => {
    const composante = composanteActive(bareme, entree.valeur);
    if (!composante) return [];
    return [{ type: entree.valeur, libelle: libelleDuType(entree.valeur), phrases: decrireComposante(composante) }];
  });
}

/**
 * Le barème en une ligne, pour le journal : ce qu'on relira le jour où l'on
 * se demandera qui a changé une prime et quand. Tronqué à 500 caractères par
 * le journal, ce qui suffit à un barème.
 */
export function resumerBareme(bareme: BaremeLu): string {
  const parties = decrireBareme(bareme).map((ligne) => `${ligne.libelle} : ${ligne.phrases.join(" ")}`);
  return parties.length > 0 ? parties.join(" · ") : "Aucune composante active.";
}
