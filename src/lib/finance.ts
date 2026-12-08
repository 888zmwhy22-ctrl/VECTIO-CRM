/**
 * =============================================================================
 *  Les chiffres financiers (calculs purs)
 * =============================================================================
 *  Comme `missions.ts` et `business.ts` : aucune requête, aucune dépendance à
 *  Next.js. On donne à ces fonctions les lignes déjà lues, elles rendent des
 *  nombres — et elles se testent sur un jeu de données écrit à la main.
 *
 *  UN CHIFFRE NE SE CALCULE QU'À UN ENDROIT (règle 21). Ce fichier EST cet
 *  endroit pour tout ce qui vient de l'argent : CA facturé, CA réalisé, CA
 *  prévisionnel, marges, encours, DSO, taux d'occupation. Le service de
 *  pilotage lit les lignes et appelle ces fonctions ; aucun écran ne refait un
 *  total. Trois écrans qui recalculeraient chacun leur CA finiraient par en
 *  afficher trois différents, et personne ne saurait lequel croire.
 *
 *  DEUX UNITÉS, ET IL NE FAUT JAMAIS LES MÉLANGER (règle 27) :
 *
 *    · les MONTANTS venus des outils financiers sont en CENTIMES
 *      (`montantHtCentimes`) ;
 *    · les TJM et coûts journaliers SAISIS dans le CRM sont en EUROS entiers
 *      (`Mission.tjmVendu`), parce qu'un tarif à la journée ne s'est jamais
 *      négocié au centime.
 *
 *  Les deux se rencontrent dans le CA réalisé, et la conversion est écrite une
 *  seule fois, dans `caDunJour`. C'est exactement le genre de détail qui fait
 *  qu'un chiffre d'affaires est faux d'un facteur cent sans que rien ne
 *  proteste.
 *
 *  UN CHIFFRE INCONNU N'EST JAMAIS ZÉRO. Toutes ces fonctions distinguent
 *  « rien à compter » de « on ne sait pas » : un coût manquant, un CRA non
 *  ventilé, une facture non rapprochée sont RENDUS À PART, jamais noyés dans
 *  un total. C'est le principe que `cumulerMarges` applique déjà à la marge,
 *  généralisé : l'un appelle une saisie, l'autre une négociation, et un total
 *  qui les confond est flatteur et faux.
 * =============================================================================
 */

import { finQuiFaitFoi, joursEntre, tjmEnVigueur } from "@/lib/missions";
import { STATUTS_FACTURE_COMPTES, type Remuneration } from "@/lib/referentiels";
import { decalerMois, type Mois } from "@/lib/finance/valeurs";
import { calendrier, type Calendrier } from "@/lib/calendrier";
import { cleJour } from "@/lib/periodes";
import type { CoteHno, TypeHno } from "@/lib/referentiels";

// -----------------------------------------------------------------------------
//  Les mois et les jours ouvrés
// -----------------------------------------------------------------------------

/**
 * Les bornes d'un mois « AAAA-MM », en heure LOCALE.
 *
 * MINUIT LOCAL, et pas UTC : un mois construit en UTC commence le 31 du mois
 * précédent à 22 heures pour un lecteur français. Une mission qui s'arrête le
 * 31 août se retrouverait alors à couvrir un jour de septembre, et le CRA de
 * septembre lui serait attribué. C'est le même piège que `joursEntre` corrige
 * pour les durées.
 */
export function bornesDuMois(mois: Mois): { debut: Date; fin: Date } {
  const [annee, numero] = mois.split("-").map(Number);
  return {
    debut: new Date(annee, numero - 1, 1),
    // Le 0e jour du mois suivant, c'est le dernier du mois courant.
    fin: new Date(annee, numero, 0, 23, 59, 59, 999),
  };
}

/**
 * Les mois « AAAA-MM » que traverse une période, bornes incluses.
 *
 * SERT À LIRE LES CRA, qui ne connaissent que des mois : demander « du 15 mars
 * au 10 mai » doit charger mars, avril et mai en entier. Un CRA à cheval ne se
 * découpe pas — l'outil de paie ne dit pas quels jours du mois ont été
 * travaillés —, et la période est donc arrondie au mois pour tout ce qui vient
 * de la paie. La définition le dit.
 */
export function moisEntre(du: Date, au: Date): Mois[] {
  const mois: Mois[] = [];
  const curseur = new Date(du.getFullYear(), du.getMonth(), 1);
  const dernier = new Date(au.getFullYear(), au.getMonth(), 1);

  while (curseur <= dernier) {
    mois.push(
      `${curseur.getFullYear()}-${String(curseur.getMonth() + 1).padStart(2, "0")}`,
    );
    curseur.setMonth(curseur.getMonth() + 1);
  }

  return mois;
}

/**
 * Nombre de jours OUVRÉS entre deux dates, bornes incluses : week-ends ET
 * JOURS FÉRIÉS retirés (lot « Finance au jour et HNO », 07/12/2026).
 *
 * Jusque-là les fériés restaient comptés — le prévisionnel était un majorant
 * assumé, faute de calendrier. Le calendrier existe (`src/lib/calendrier.ts`,
 * fériés calculés, lundi de Pentecôte réglable) : le CRA théorique et le prévu
 * le suivent, et un 25 décembre ne produit plus de chiffre d'affaires.
 */
export function joursOuvresEntre(du: Date, au: Date, cal: Calendrier = calendrier()): number {
  if (au < du) return 0;
  return cal.joursOuvres(cleJour(du), cleJour(au));
}

// -----------------------------------------------------------------------------
//  Convertir un TJM en centimes
// -----------------------------------------------------------------------------

/**
 * Le chiffre d'affaires de `joursCentiemes` jours à `tjmEuros` par jour, en
 * CENTIMES.
 *
 * ÉCRITE UNE SEULE FOIS, et c'est tout son intérêt. Le TJM est en euros
 * entiers, la quantité en centièmes de jour, le résultat en centimes :
 *
 *     tjm €/jour × 100 → centimes/jour
 *     joursCentiemes / 100 → jours
 *     ⇒ centimes = tjm × 100 × joursCentiemes / 100 = tjm × joursCentiemes
 *
 * Les deux cents s'annulent, et c'est précisément ce qui rend le calcul
 * exact : aucune division, donc aucun arrondi. Quelqu'un qui « simplifierait »
 * en multipliant par 100 une fois de trop se tromperait d'un facteur cent sur
 * tout un tableau de bord.
 */
export function caDunJour(tjmEuros: number, joursCentiemes: number): number {
  return tjmEuros * joursCentiemes;
}

// -----------------------------------------------------------------------------
//  Les heures non ouvrées (lot « Finance au jour et HNO »)
// -----------------------------------------------------------------------------

/** Une majoration HNO d'une mission (`majorations_hno`). */
export type MajorationPourCalcul = {
  cote: CoteHno | string;
  type: TypeHno | string;
  /** AUCUNE | POURCENT | MONTANT. */
  mode: string;
  /** POURCENT : centièmes de % ; MONTANT : centimes (par jour, heure ou astreinte). */
  valeur: number;
};

/** Les quantités HNO d'un mois, en CENTIÈMES de leur unité (jours, heures, astreintes). */
export type QuantitesHno = Partial<Record<TypeHno, number>>;

/** Heures par jour quand aucun paramètre financier n'en dit plus (décision de Louis : 7). */
export const HEURES_PAR_JOUR_PAR_DEFAUT_CENTIEMES = 700;

/**
 * CE QUE VALENT DES HNO, côté VENTE (base = TJM vendu) ou ACHAT (base = coût
 * journalier), en CENTIMES — `null` si la base manque là où il la faut.
 *
 *   · un SAMEDI ou un DIMANCHE / FÉRIÉ travaillé = la base + la majoration
 *     (en % de la base, ou montant fixe par jour) ;
 *   · une heure de NUIT = la base ÷ heures par jour + la majoration (en %, ou
 *     montant fixe par heure) ;
 *   · une ASTREINTE = son forfait seul (en % de la base, ou montant fixe).
 *
 * Sans majoration saisie, un samedi vaut la base et une astreinte rien : tout
 * est facultatif, et une mission sans HNO ne demande rien. UN SEUL ARRONDI
 * par type, à la fin (règle 27).
 */
export function valoriserHno(p: {
  quantites: QuantitesHno | null | undefined;
  majorations: readonly MajorationPourCalcul[] | null | undefined;
  cote: CoteHno;
  /** La base journalière en CENTIMES (TJM ou coût × 100), `null` si inconnue. */
  baseCentimes: number | null;
  heuresParJourCentiemes?: number;
}): number | null {
  if (!p.quantites) return 0;
  const heures = p.heuresParJourCentiemes && p.heuresParJourCentiemes > 0 ? p.heuresParJourCentiemes : HEURES_PAR_JOUR_PAR_DEFAUT_CENTIEMES;
  let total = 0;
  for (const [type, quantite] of Object.entries(p.quantites) as [TypeHno, number | undefined][]) {
    if (!quantite) continue;
    const majoration = p.majorations?.find((m) => m.cote === p.cote && m.type === type && m.mode !== "AUCUNE");
    const pourcent = majoration?.mode === "POURCENT" ? majoration.valeur : 0;
    const fixe = majoration?.mode === "MONTANT" ? majoration.valeur : 0;
    if (type === "ASTREINTE") {
      if (pourcent > 0) {
        if (p.baseCentimes === null) return null;
        total += Math.round((p.baseCentimes * pourcent * quantite) / (10_000 * 100));
      } else {
        total += Math.round((fixe * quantite) / 100);
      }
      continue;
    }
    if (p.baseCentimes === null) return null;
    if (type === "NUIT") {
      // base × (1 + %) ÷ heures par jour × heures, plus le fixe par heure.
      total += Math.round(
        (p.baseCentimes * (10_000 + pourcent) * quantite) / (10_000 * heures) + (fixe * quantite) / 100,
      );
      continue;
    }
    total += Math.round((p.baseCentimes * (10_000 + pourcent) * quantite) / (10_000 * 100) + (fixe * quantite) / 100);
  }
  return total;
}

// -----------------------------------------------------------------------------
//  Le CA facturé, l'encours, le DSO
// -----------------------------------------------------------------------------

export type FacturePourChiffres = {
  statut: string;
  absenteDepuisLe: Date | null;
  echeanceLe: Date | null;
  montantHtCentimes: number;
  montantTtcCentimes: number;
  montantPayeCentimes: number;
  /** `null` quand la facture n'est pas rapprochée d'une mission. */
  missionId: string | null;
};

/**
 * Une facture compte-t-elle dans les chiffres ?
 *
 * NI BROUILLON, NI ANNULÉE, NI ABSENTE. Un brouillon n'est pas une créance —
 * le fournisseur ne l'a pas émis. Une annulée a été reprise par un avoir. Une
 * « absente » a disparu de chez le fournisseur et ne doit plus peser, sans
 * pour autant être effacée (règle 26).
 */
export function compteDansLesChiffres(facture: {
  statut: string;
  absenteDepuisLe: Date | null;
}): boolean {
  return facture.absenteDepuisLe === null && STATUTS_FACTURE_COMPTES.includes(facture.statut);
}

export type CaFacture = {
  htCentimes: number;
  ttcCentimes: number;
  nombre: number;
  /**
   * Part du HT portée par des factures qui ne sont rattachées à AUCUNE
   * mission. Rendue à part, jamais fondue dans le total : c'est le « Non
   * affecté » de l'écran, et c'est ce qui dit combien de rapprochement reste
   * à faire avant de croire le détail par client.
   */
  nonAffecteHtCentimes: number;
};

export function caFacture(factures: readonly FacturePourChiffres[]): CaFacture {
  let htCentimes = 0;
  let ttcCentimes = 0;
  let nombre = 0;
  let nonAffecteHtCentimes = 0;

  for (const facture of factures) {
    if (!compteDansLesChiffres(facture)) continue;
    htCentimes += facture.montantHtCentimes;
    ttcCentimes += facture.montantTtcCentimes;
    nombre += 1;
    if (facture.missionId === null) nonAffecteHtCentimes += facture.montantHtCentimes;
  }

  return { htCentimes, ttcCentimes, nombre, nonAffecteHtCentimes };
}

/** Les tranches d'ancienneté d'une créance, en jours de retard. */
export const TRANCHES_RETARD: readonly number[] = [30, 60, 90];

export type Encours = {
  /** Reste à encaisser sur les factures qui comptent, en centimes TTC. */
  totalCentimes: number;
  /** La part dont l'échéance est passée. */
  echuCentimes: number;
  /** Le reste à encaisser par tranche d'ancienneté : 30, 60, 90, au-delà. */
  parTranche: Record<string, number>;
  /** Nombre de factures échues non soldées. */
  facturesEnRetard: number;
  /** Âge de la créance la plus ancienne, en jours. */
  plusAncienJours: number | null;
};

/**
 * L'encours client, et son ancienneté.
 *
 * LE RESTE À ENCAISSER, pas le montant de la facture : une facture réglée pour
 * moitié pèse pour sa moitié. Qonto prévient que `amount_paid` vaut zéro sur
 * une facture marquée payée à la main — le connecteur le corrige déjà en
 * reportant le total (voir `fichier-facturation.ts`), sinon des factures
 * réglées apparaîtraient ici.
 *
 * UNE FACTURE SANS ÉCHÉANCE N'EST PAS EN RETARD : elle est dans l'encours, pas
 * dans le retard. La déclarer échue sur sa date d'émission inventerait un
 * délai de paiement que personne n'a convenu.
 *
 * Les durées en JOURS CIVILS (`joursEntre`) : une créance « de 30 jours » ne
 * doit pas en afficher 31 le lendemain d'un changement d'heure.
 */
export function encoursClient(
  factures: readonly FacturePourChiffres[],
  maintenant: Date,
): Encours {
  const parTranche: Record<string, number> = { "30": 0, "60": 0, "90": 0, "plus": 0 };
  let totalCentimes = 0;
  let echuCentimes = 0;
  let facturesEnRetard = 0;
  let plusAncienJours: number | null = null;

  for (const facture of factures) {
    if (!compteDansLesChiffres(facture)) continue;

    const reste = facture.montantTtcCentimes - facture.montantPayeCentimes;
    if (reste <= 0) continue;

    totalCentimes += reste;

    if (!facture.echeanceLe || facture.echeanceLe >= maintenant) continue;

    const retard = joursEntre(facture.echeanceLe, maintenant);
    echuCentimes += reste;
    facturesEnRetard += 1;
    if (plusAncienJours === null || retard > plusAncienJours) plusAncienJours = retard;

    const tranche = TRANCHES_RETARD.find((seuil) => retard <= seuil);
    parTranche[tranche === undefined ? "plus" : String(tranche)] += reste;
  }

  return { totalCentimes, echuCentimes, parTranche, facturesEnRetard, plusAncienJours };
}

/**
 * Le DSO : en combien de jours, en moyenne, un client paie.
 *
 * DÉFINITION RETENUE, et il en existe plusieurs — c'est pourquoi elle est
 * écrite ici et dans `docs/VISION.md` plutôt que laissée à l'interprétation :
 *
 *     DSO = encours TTC ÷ CA TTC de la période × nombre de jours de la période
 *
 * C'est la méthode « simple », celle que lit un dirigeant. Elle suppose un
 * chiffre d'affaires régulier sur la période : sur un mois creux suivi d'un
 * mois chargé, elle exagère. La méthode « par épuisement » serait plus juste
 * mais demande un historique de plusieurs mois, et un chiffre qu'on ne sait
 * pas expliquer ne sert à rien.
 *
 * `null` SANS CHIFFRE D'AFFAIRES : diviser par zéro donnerait l'infini, et
 * afficher « 0 jour » laisserait croire que tout le monde paie comptant.
 */
export function dso(
  encoursTtcCentimes: number,
  caTtcCentimes: number,
  joursDeLaPeriode: number,
): number | null {
  if (caTtcCentimes <= 0 || joursDeLaPeriode <= 0) return null;
  return Math.round((encoursTtcCentimes / caTtcCentimes) * joursDeLaPeriode);
}

// -----------------------------------------------------------------------------
//  Ventiler un CRA sur les missions du consultant
// -----------------------------------------------------------------------------

export type MissionPourChiffres = {
  id: string;
  compteId: string;
  statut: string;
  tjmVendu: number;
  coutJournalier: number | null;
  demarragePrevuLe: Date;
  demarrageReelLe: Date | null;
  finPrevueLe: Date | null;
  finReelleLe: Date | null;
  renouvellements: readonly {
    prendEffetLe: Date;
    finPrevueLe: Date;
    tjmVendu: number | null;
    signeLe: Date | null;
  }[];
  /** Lot « Finance au jour et HNO » : ses majorations, et ses astreintes planifiées par mois. */
  majorationsHno?: readonly MajorationPourCalcul[];
  astreintesPlanifiees?: number | null;
};

/**
 * Pourquoi un CRA n'a pas pu être attribué à une mission.
 *
 * ILS SONT NOMMÉS, parce qu'ils n'appellent pas la même réaction : « plusieurs
 * missions » demande une décision humaine à l'écran de rapprochement,
 * « aucune mission » révèle une mission oubliée dans le CRM, et « compté en
 * heures » attend qu'on fixe une convention de conversion.
 */
export const MOTIFS_NON_VENTILE = [
  "AUCUNE_MISSION",
  "PLUSIEURS_MISSIONS",
  "UNITE_NON_JOURS",
  "CONSULTANT_INCONNU",
] as const;

export type MotifNonVentile = (typeof MOTIFS_NON_VENTILE)[number];

export type CraPourChiffres = {
  mois: Mois;
  candidatId: string | null;
  quantiteCentiemes: number;
  unite: string;
  statut: string;
  /** Lot 17 : un CRA SAISI porte sa mission ; une ligne de Payfit, non. */
  missionId?: string | null;
  /** Lot « Finance au jour et HNO » : ses heures non ouvrées, en centièmes. */
  hno?: QuantitesHno;
};

export type CraVentile = {
  cra: CraPourChiffres;
  /** La mission à laquelle ces jours se rattachent, ou `null`. */
  mission: MissionPourChiffres | null;
  /** Le TJM en vigueur sur ce mois, en euros. */
  tjmEuros: number | null;
  motifNonVentile: MotifNonVentile | null;
};

/**
 * Attribue les jours d'un CRA à une mission.
 *
 * C'EST ICI QUE SE RÈGLE LE TROU LE PLUS GÊNANT DE TOUT LE LOT. L'outil de
 * paie rend un total par personne et par mois, sans jamais dire pour quel
 * client (voir règle 26). La ventilation n'est donc pas une donnée reçue :
 * c'est une déduction, et elle n'est faite que lorsqu'elle est CERTAINE —
 * quand le consultant n'avait qu'une mission ce mois-là, ce qui est le cas
 * très majoritaire.
 *
 * DEUX MISSIONS LE MÊME MOIS NE SE PARTAGENT PAS À L'AVEUGLE : répartir
 * 20 jours en 10 et 10 parce qu'il y a deux missions produirait un CA réalisé
 * par client entièrement inventé. On rend donc « non ventilé », l'écran de
 * rapprochement le montre, et une personne tranche.
 *
 * LE TJM EST CELUI EN VIGUEUR AU MOIS CONCERNÉ (`tjmEnVigueur`), pas celui
 * d'origine : un avenant signé revalorise, et facturer mars au tarif de
 * janvier sous-estime le réalisé.
 */
export function ventilerCra(
  cra: CraPourChiffres,
  /** Toutes les missions du consultant, quel que soit le périmètre (règle 19). */
  missions: readonly MissionPourChiffres[],
): CraVentile {
  const sans = (motif: MotifNonVentile): CraVentile => ({
    cra,
    mission: null,
    tjmEuros: null,
    motifNonVentile: motif,
  });

  if (!cra.candidatId) return sans("CONSULTANT_INCONNU");
  // Un temps en heures est remonté tel quel : la conversion en jours demande
  // une convention que le CRM n'invente pas (règle 26, `UNITES_TEMPS`).
  if (cra.unite !== "JOURS") return sans("UNITE_NON_JOURS");

  const { debut, fin } = bornesDuMois(cra.mois);

  // LOT 17 — UN CRA SAISI DIT SA MISSION : on ne la devine pas. Il a été
  // tapé sur la ligne de cette mission, dans l'espace Finance.
  if (cra.missionId) {
    const designee = missions.find((mission) => mission.id === cra.missionId);
    if (designee) return { cra, mission: designee, tjmEuros: tjmEnVigueur(designee, fin), motifNonVentile: null };
  }

  const couvrantes = missions.filter((mission) => {
    // Une mission annulée avant démarrage n'a occupé personne (règle 19).
    if (mission.statut === "ANNULEE_AVANT_DEMARRAGE") return false;

    const debutMission = mission.demarrageReelLe ?? mission.demarragePrevuLe;
    const finMission = mission.finReelleLe ?? finQuiFaitFoi(mission);

    // Chevauchement avec le mois, bornes incluses.
    return debutMission <= fin && (finMission === null || finMission >= debut);
  });

  if (couvrantes.length === 0) return sans("AUCUNE_MISSION");
  if (couvrantes.length > 1) return sans("PLUSIEURS_MISSIONS");

  const mission = couvrantes[0];
  return {
    cra,
    mission,
    // Le tarif du mois : on l'évalue à la FIN du mois, qui est la date à
    // laquelle on facture ce qui vient d'être travaillé.
    tjmEuros: tjmEnVigueur(mission, fin),
    motifNonVentile: null,
  };
}

/**
 * Les HNO d'une ligne de CRA ventilée, valorisées côté VENTE (au TJM du mois)
 * ou ACHAT (au coût journalier de la mission) ; `null` si la base manque.
 */
function hnoDeLaLigne(ligne: CraVentile, cote: "VENTE" | "ACHAT", heuresParJourCentiemes?: number): number | null {
  if (!ligne.cra.hno || !ligne.mission) return 0;
  const base =
    cote === "VENTE"
      ? ligne.tjmEuros === null
        ? null
        : ligne.tjmEuros * 100
      : ligne.mission.coutJournalier === null
        ? null
        : ligne.mission.coutJournalier * 100;
  return valoriserHno({
    quantites: ligne.cra.hno,
    majorations: ligne.mission.majorationsHno,
    cote,
    baseCentimes: base,
    heuresParJourCentiemes,
  });
}

export type CaRealise = {
  /** Jours × TJM, en centimes. */
  centimes: number;
  /** Jours effectivement produits et attribués, en centièmes. */
  joursCentiemes: number;
  /** Jours que l'on n'a pas su attribuer, en centièmes : jamais comptés à zéro. */
  joursNonVentilesCentiemes: number;
  /** Combien de lignes de CRA n'ont pas pu être attribuées, et pourquoi. */
  nonVentiles: Record<MotifNonVentile, number>;
};

/**
 * Le CA RÉALISÉ : les jours réellement travaillés, valorisés au TJM vendu.
 *
 * À NE PAS CONFONDRE AVEC LE CA FACTURÉ, et l'écart entre les deux est l'un
 * des contrôles les plus utiles du lot (étape suivante) : du réalisé sans
 * facturé, c'est une facture oubliée ; du facturé sans réalisé, c'est un CRA
 * manquant ou une facture en trop.
 *
 * SEULS LES CRA VALIDÉS, par défaut : un CRA encore « saisi » n'est pas passé
 * en paie et peut changer. Le paramètre permet de regarder les deux, parce que
 * le réalisé provisoire du mois en cours intéresse aussi.
 */
export function caRealise(
  ventiles: readonly CraVentile[],
  { inclureSaisis = false, heuresParJourCentiemes }: { inclureSaisis?: boolean; heuresParJourCentiemes?: number } = {},
): CaRealise {
  const nonVentiles = Object.fromEntries(
    MOTIFS_NON_VENTILE.map((motif) => [motif, 0]),
  ) as Record<MotifNonVentile, number>;

  let centimes = 0;
  let joursCentiemes = 0;
  let joursNonVentilesCentiemes = 0;

  for (const ligne of ventiles) {
    if (!inclureSaisis && ligne.cra.statut !== "VALIDE") continue;

    if (ligne.motifNonVentile !== null || ligne.tjmEuros === null) {
      nonVentiles[ligne.motifNonVentile ?? "AUCUNE_MISSION"] += 1;
      joursNonVentilesCentiemes += ligne.cra.quantiteCentiemes;
      continue;
    }

    centimes += caDunJour(ligne.tjmEuros, ligne.cra.quantiteCentiemes) + hnoDeLaLigne(ligne, "VENTE", heuresParJourCentiemes)!;
    joursCentiemes += ligne.cra.quantiteCentiemes;
  }

  return { centimes, joursCentiemes, joursNonVentilesCentiemes, nonVentiles };
}

// -----------------------------------------------------------------------------
//  Les marges
// -----------------------------------------------------------------------------

export type Marges = {
  /** CA réalisé − coût journalier SAISI dans le CRM, en centimes. */
  theoriqueCentimes: number;
  theoriquePourcent: number | null;
  /** CA réalisé − coût employeur RÉEL de l'outil de paie, en centimes. */
  reelleCentimes: number | null;
  reellePourcent: number | null;
  /** Mois de CRA dont le coût réel n'est pas connu : comptés à part. */
  moisSansCoutReel: number;
  /** Mois de CRA dont le coût journalier du CRM n'est pas renseigné. */
  moisSansCoutSaisi: number;
};

export type CoutPourChiffres = {
  candidatId: string | null;
  mois: Mois;
  coutCentimes: number;
};

/**
 * Les deux marges, et pourquoi il en faut deux.
 *
 *   · La marge THÉORIQUE est celle que le commercial a vendue : TJM moins le
 *     coût journalier qu'on a saisi sur la mission. C'est elle qui sert à
 *     négocier, et elle est connue dès le R+.
 *   · La marge RÉELLE est celle que l'entreprise a faite : le même CA, moins
 *     ce que la paie a réellement coûté ce mois-là. Elle n'est connue qu'après
 *     la paie, et elle intègre les primes, les charges, les absences.
 *
 * L'écart entre les deux est l'information : il dit si l'on vend au bon prix.
 * N'en afficher qu'une seule rendrait la question impossible.
 *
 * LES MOIS SANS COÛT SONT COMPTÉS À PART, jamais à zéro — exactement comme
 * `cumulerMarges` traite un coût journalier inconnu. Un coût réel manquant
 * (le mois n'est pas encore passé en paie) donnerait une marge de 100 %, qui
 * est le genre de chiffre qu'on croit avant de le vérifier.
 */
export function calculerMarges(
  ventiles: readonly CraVentile[],
  couts: readonly CoutPourChiffres[],
  { inclureSaisis = false, heuresParJourCentiemes }: { inclureSaisis?: boolean; heuresParJourCentiemes?: number } = {},
): Marges {
  // Un coût est propre à (consultant, mois) : c'est tout ce que l'outil de
  // paie sait dire.
  const coutParMoisEtConsultant = new Map<string, number>();
  for (const cout of couts) {
    if (!cout.candidatId) continue;
    const cle = `${cout.candidatId}:${cout.mois}`;
    coutParMoisEtConsultant.set(cle, (coutParMoisEtConsultant.get(cle) ?? 0) + cout.coutCentimes);
  }

  let caCentimes = 0;
  let coutSaisiCentimes = 0;
  let caAvecCoutReelCentimes = 0;
  let coutReelCentimes = 0;
  let moisSansCoutReel = 0;
  let moisSansCoutSaisi = 0;
  let unCoutReelConnu = false;

  for (const ligne of ventiles) {
    if (!inclureSaisis && ligne.cra.statut !== "VALIDE") continue;
    if (ligne.motifNonVentile !== null || ligne.mission === null || ligne.tjmEuros === null) {
      continue;
    }

    const ca = caDunJour(ligne.tjmEuros, ligne.cra.quantiteCentiemes) + (hnoDeLaLigne(ligne, "VENTE", heuresParJourCentiemes) ?? 0);
    caCentimes += ca;

    const hnoAchat = hnoDeLaLigne(ligne, "ACHAT", heuresParJourCentiemes);
    if (ligne.mission.coutJournalier === null || hnoAchat === null) {
      moisSansCoutSaisi += 1;
    } else {
      coutSaisiCentimes += caDunJour(ligne.mission.coutJournalier, ligne.cra.quantiteCentiemes) + hnoAchat;
    }

    const coutReel = ligne.cra.candidatId
      ? coutParMoisEtConsultant.get(`${ligne.cra.candidatId}:${ligne.cra.mois}`)
      : undefined;

    if (coutReel === undefined) {
      moisSansCoutReel += 1;
      continue;
    }

    unCoutReelConnu = true;
    // LE CA DE CE MOIS-LÀ SEULEMENT : comparer un CA complet à un coût
    // partiel afficherait une marge flatteuse et fausse.
    caAvecCoutReelCentimes += ca;
    coutReelCentimes += coutReel;
  }

  const theoriqueCentimes = caCentimes - coutSaisiCentimes;
  const reelleCentimes = unCoutReelConnu ? caAvecCoutReelCentimes - coutReelCentimes : null;

  return {
    theoriqueCentimes,
    theoriquePourcent: caCentimes === 0 ? null : Math.round((theoriqueCentimes / caCentimes) * 100),
    reelleCentimes,
    reellePourcent:
      reelleCentimes === null || caAvecCoutReelCentimes === 0
        ? null
        : Math.round((reelleCentimes / caAvecCoutReelCentimes) * 100),
    moisSansCoutReel,
    moisSansCoutSaisi,
  };
}

// -----------------------------------------------------------------------------
//  Le prévisionnel
// -----------------------------------------------------------------------------

/**
 * Le CA que les missions en cours et à démarrer produiront d'ici leur fin
 * prévue, sur la fenêtre demandée.
 *
 * MAJORANT ASSUMÉ : jours ouvrés × TJM, sans retirer les congés ni les jours
 * fériés (voir `joursOuvresEntre`). Le prévisionnel sert à dimensionner
 * l'effort commercial — « combien me manque-t-il ? » —, pas à promettre un
 * encaissement. Une estimation dont on connaît le biais vaut mieux qu'une
 * estimation fausse dont on ne sait rien.
 *
 * UNE MISSION SANS FIN CONNUE EST COMPTÉE JUSQU'À LA FIN DE LA FENÊTRE : elle
 * produit jusqu'à nouvel ordre, et l'écarter sous-estimerait le prévisionnel
 * précisément sur les missions les plus solides.
 */
export function caPrevisionnel(
  missions: readonly MissionPourChiffres[],
  { du, au }: { du: Date; au: Date },
): { centimes: number; joursOuvres: number } {
  let centimes = 0;
  let joursOuvres = 0;

  for (const mission of missions) {
    if (mission.statut !== "EN_COURS" && mission.statut !== "A_DEMARRER") continue;
    const part = productionSur(mission, du, au);
    if (!part) continue;
    joursOuvres += part.joursOuvres;
    centimes += caDunJour(part.tjmEuros, part.joursOuvres * 100);
  }

  return { centimes, joursOuvres };
}

/**
 * CE QU'UNE MISSION PRODUIT SUR UNE FENÊTRE — la règle du prévisionnel, écrite
 * UNE fois pour `caPrevisionnel` et `previsionMensuelle` : jours ouvrés entre
 * son démarrage (réel, sinon prévu) et sa fin (réelle, sinon celle qui fait
 * foi, sinon la fin de la fenêtre), au TJM en vigueur à la fin de la
 * fenêtre. `null` si elle ne produit rien dessus.
 */
function productionSur(
  mission: MissionPourChiffres,
  du: Date,
  au: Date,
  cal: Calendrier = calendrier(),
): { joursOuvres: number; tjmEuros: number; sansFin: boolean } | null {
  const debut = mission.demarrageReelLe ?? mission.demarragePrevuLe;
  const fin = mission.finReelleLe ?? finQuiFaitFoi(mission);
  const depuis = debut > du ? debut : du;
  const jusqua = fin !== null && fin < au ? fin : au;
  const ouvres = joursOuvresEntre(depuis, jusqua, cal);
  if (ouvres === 0) return null;
  return { joursOuvres: ouvres, tjmEuros: tjmEnVigueur(mission, jusqua), sansFin: fin === null };
}

/** Un mois du prévisionnel (lot 16). */
export type PrevisionDuMois = {
  /** 1 à 12. */
  mois: number;
  caCentimes: number;
  /** La marge brute des missions dont le coût est CONNU. */
  margeCentimes: number;
  /** Le CA des missions sans coût connu : il n'entre pas dans la marge. */
  caSansCoutCentimes: number;
  /** Lot 17 : les jours ouvrés prévus, en centièmes — l'occupation prévue. */
  joursCentiemes: number;
};

export type PrevisionAnnuelle = {
  mois: PrevisionDuMois[];
  caCentimes: number;
  margeCentimes: number;
  caSansCoutCentimes: number;
  /** Missions de l'année dont le coût est inconnu. */
  missionsSansCout: number;
  /** Missions en cours ou à démarrer sans fin connue, comptées jusqu'au 31 décembre. */
  missionsSansFin: number;
  missions: number;
};

/**
 * LE CA ET LA MARGE BRUTE PRÉVISIONNELS, MOIS PAR MOIS (lot 16, décision de
 * Louis du 07/12/2026). Pour chaque mois de l'année, ce que les missions
 * produisent — terminées comprises, pour les mois passés : l'onglet montre
 * l'année entière —, par la même règle que `caPrevisionnel`
 * (`productionSur`). La marge brute = (TJM − coût journalier) × jours.
 *
 * UN COÛT INCONNU N'EST JAMAIS COMPTÉ ZÉRO (règle 18) : la mission sort de la
 * marge, son CA est compté à part (`caSansCoutCentimes`) et l'écran le dit.
 * Une marge partielle qui se présenterait comme entière mentirait.
 */
export function previsionMensuelle(missions: readonly MissionPourChiffres[], annee: number): PrevisionAnnuelle {
  const periodes = Array.from({ length: 12 }, (_, i) => ({
    du: new Date(annee, i, 1),
    au: new Date(annee, i + 1, 0, 23, 59, 59, 999),
  }));
  const parPeriode = previsionSurPeriodes(missions, periodes);
  const mois: PrevisionDuMois[] = parPeriode.periodes.map((ligne, i) => ({ mois: i + 1, ...ligne }));
  const somme = (cle: "caCentimes" | "margeCentimes" | "caSansCoutCentimes") =>
    mois.reduce((total, ligne) => total + ligne[cle], 0);
  return {
    mois,
    caCentimes: somme("caCentimes"),
    margeCentimes: somme("margeCentimes"),
    caSansCoutCentimes: somme("caSansCoutCentimes"),
    missionsSansCout: parPeriode.missionsSansCout,
    missionsSansFin: parPeriode.missionsSansFin,
    missions: parPeriode.missions,
  };
}

/**
 * LE MÊME PRÉVU SUR DES PÉRIODES QUELCONQUES (Finance v2) : jours, semaines,
 * mois, trimestres… La règle est celle de `previsionMensuelle`, qui l'appelle
 * avec ses douze mois, et c'est `productionSurPeriodes` sans CRA : un seul
 * calcul (règle 21). Les périodes ne doivent pas se chevaucher, sinon un jour
 * serait compté deux fois.
 */
export function previsionSurPeriodes(
  missions: readonly MissionPourChiffres[],
  periodes: readonly { du: Date; au: Date }[],
  options: OptionsProduction = {},
): {
  periodes: Omit<PrevisionDuMois, "mois">[];
  missionsSansCout: number;
  missionsSansFin: number;
  missions: number;
} {
  const resultat = productionSurPeriodes(missions, periodes, options);
  return {
    periodes: resultat.periodes.map(({ caCentimes, margeCentimes, caSansCoutCentimes, joursCentiemes }) => ({
      caCentimes,
      margeCentimes,
      caSansCoutCentimes,
      joursCentiemes,
    })),
    missionsSansCout: resultat.missionsSansCout,
    missionsSansFin: resultat.missionsSansFin,
    missions: resultat.missions,
  };
}

/** Un CRA réel d'une mission pour un mois : ses jours et ses HNO, en centièmes. */
export type CraDeMission = { joursCentiemes: number; hno?: QuantitesHno };

export type OptionsProduction = {
  /** Le calendrier des jours ouvrés (fériés). Par défaut : Pentecôte fériée. */
  cal?: Calendrier;
  /** Heures par jour d'un mois, en centièmes, pour les heures de nuit. */
  heuresParJour?: (mois: Mois) => number;
  /**
   * Les CRA RÉELS, par « missionId:AAAA-MM ». Présents, ils REMPLACENT le CRA
   * théorique de leur mois ; absents, tout est théorique (le prévu).
   */
  cra?: ReadonlyMap<string, CraDeMission>;
  /** Le dernier instant compté (fin d'aujourd'hui) : rien au-delà. Absent = toute la période. */
  jusqua?: Date | null;
};

/** Une période de production : réelle là où un CRA existe, estimée ailleurs. */
export type ProductionDePeriode = {
  caCentimes: number;
  /** Marge des missions dont le coût est connu. */
  margeCentimes: number;
  /** CA des missions dont le coût est inconnu : hors de la marge, jamais un coût nul. */
  caSansCoutCentimes: number;
  joursCentiemes: number;
  /** La part du CA venue du CRA THÉORIQUE (estimée) ; le reste vient d'un CRA réel. */
  caEstimeCentimes: number;
  /** Au moins une mission-mois estimée / réelle sur la période. */
  estime: boolean;
  reel: boolean;
};

const STATUTS_QUI_PRODUISENT = new Set(["EN_COURS", "A_DEMARRER", "TERMINEE"]);

/**
 * LE CRA THÉORIQUE, ET LE CRA RÉEL QUI LE REMPLACE (lot « Finance au jour et
 * HNO », décisions de Louis du 07/12/2026). Pour chaque mission et chaque
 * mois d'une période :
 *
 *   · un CRA RÉEL existe → ses jours × le TJM en vigueur, plus ses HNO
 *     valorisées (`valoriserHno`), côté vente pour le CA, côté achat pour le
 *     coût. Sur une période plus courte que le mois (jour, semaine), il est
 *     réparti AU PRORATA DES JOURS OUVRÉS du mois ;
 *   · sinon → le CRA THÉORIQUE : chaque jour ouvré de la mission (fériés
 *     exclus), au TJM vendu et au coût journalier, plus les astreintes
 *     PLANIFIÉES du mois (au prorata). Les autres HNO n'entrent qu'avec le
 *     CRA réel.
 *
 * UN COÛT INCONNU N'EST JAMAIS ZÉRO (règle 18) : le CA de la mission va dans
 * `caSansCoutCentimes`, hors de la marge. Un arrondi par mission et par mois.
 */
export function productionSurPeriodes(
  missions: readonly MissionPourChiffres[],
  periodes: readonly { du: Date; au: Date }[],
  options: OptionsProduction = {},
): { periodes: ProductionDePeriode[]; missionsSansCout: number; missionsSansFin: number; missions: number } {
  const cal = options.cal ?? calendrier();
  const heuresDe = options.heuresParJour ?? (() => HEURES_PAR_JOUR_PAR_DEFAUT_CENTIEMES);
  const ouvres = (du: Date, au: Date) => (au < du ? 0 : joursOuvresEntre(du, au, cal));
  const lignes: ProductionDePeriode[] = periodes.map(() => ({
    caCentimes: 0,
    margeCentimes: 0,
    caSansCoutCentimes: 0,
    joursCentiemes: 0,
    caEstimeCentimes: 0,
    estime: false,
    reel: false,
  }));
  const sansCout = new Set<string>();
  const sansFin = new Set<string>();
  const comptees = new Set<string>();
  const plusTard = (a: Date, b: Date) => (a > b ? a : b);
  const plusTot = (a: Date, b: Date) => (a < b ? a : b);

  for (const mission of missions) {
    if (mission.statut === "ANNULEE_AVANT_DEMARRAGE") continue;
    const debutMission = mission.demarrageReelLe ?? mission.demarragePrevuLe;
    const finMission = mission.finReelleLe ?? finQuiFaitFoi(mission);
    const produit = STATUTS_QUI_PRODUISENT.has(mission.statut);

    periodes.forEach((periode, i) => {
      const au = options.jusqua && options.jusqua < periode.au ? options.jusqua : periode.au;
      if (au < periode.du) return;
      const ligne = lignes[i];
      for (const mois of moisEntre(periode.du, au)) {
        const { debut, fin } = bornesDuMois(mois);
        const reel = options.cra?.get(`${mission.id}:${mois}`);
        const tjm = tjmEnVigueur(mission, finMission !== null && finMission < fin ? finMission : fin);
        const coutCentimes = mission.coutJournalier === null ? null : mission.coutJournalier * 100;
        const heures = heuresDe(mois);

        let part: number;
        let ca: number;
        let cout: number | null;
        let jours: number;
        if (reel) {
          // LE CRA RÉEL DU MOIS, réparti sur la part de la période qui tombe
          // dans ce mois — au prorata de ses jours ouvrés.
          const joursDuMois = ouvres(debut, fin);
          const joursDansLaPeriode = ouvres(plusTard(periode.du, debut), plusTot(au, fin));
          part = joursDuMois > 0 ? joursDansLaPeriode / joursDuMois : periode.du <= debut && au >= fin ? 1 : 0;
          if (part === 0) continue;
          const venteHno = valoriserHno({ quantites: reel.hno, majorations: mission.majorationsHno, cote: "VENTE", baseCentimes: tjm * 100, heuresParJourCentiemes: heures });
          const achatHno = valoriserHno({ quantites: reel.hno, majorations: mission.majorationsHno, cote: "ACHAT", baseCentimes: coutCentimes, heuresParJourCentiemes: heures });
          jours = reel.joursCentiemes;
          ca = caDunJour(tjm, jours) + (venteHno ?? 0);
          cout = coutCentimes === null || achatHno === null ? null : caDunJour(mission.coutJournalier as number, jours) + achatHno;
          ligne.reel = true;
        } else {
          if (!produit) continue;
          // LE CRA THÉORIQUE : les jours ouvrés de la mission dans la fenêtre.
          const depuis = plusTard(plusTard(periode.du, debut), debutMission);
          const jusqua = finMission === null ? plusTot(au, fin) : plusTot(plusTot(au, fin), finMission);
          const joursFenetre = ouvres(depuis, jusqua);
          if (joursFenetre === 0) continue;
          const joursMoisMission = ouvres(
            plusTard(debut, debutMission),
            finMission === null ? fin : plusTot(fin, finMission),
          );
          part = joursMoisMission > 0 ? joursFenetre / joursMoisMission : 0;
          const astreintes: QuantitesHno = { ASTREINTE: (mission.astreintesPlanifiees ?? 0) * 100 };
          const venteHno = valoriserHno({ quantites: astreintes, majorations: mission.majorationsHno, cote: "VENTE", baseCentimes: tjm * 100 }) ?? 0;
          const achatHno = valoriserHno({ quantites: astreintes, majorations: mission.majorationsHno, cote: "ACHAT", baseCentimes: coutCentimes });
          jours = joursFenetre * 100;
          ca = caDunJour(tjm, jours) + Math.round(venteHno * part);
          cout =
            coutCentimes === null || achatHno === null
              ? null
              : caDunJour(mission.coutJournalier as number, jours) + Math.round(achatHno * part);
          // Les jours et le CA sont déjà ceux de la fenêtre : la part ne sert
          // qu'aux astreintes, appliquée ci-dessus.
          part = 1;
          if (options.cra) ligne.estime = true;
          if (finMission === null && mission.statut !== "TERMINEE") sansFin.add(mission.id);
        }

        const caPart = Math.round(ca * part);
        comptees.add(mission.id);
        ligne.caCentimes += caPart;
        ligne.joursCentiemes += Math.round(jours * part);
        if (!reel) ligne.caEstimeCentimes += caPart;
        if (cout === null) {
          sansCout.add(mission.id);
          ligne.caSansCoutCentimes += caPart;
        } else {
          ligne.margeCentimes += caPart - Math.round(cout * part);
        }
      }
    });
  }
  return { periodes: lignes, missionsSansCout: sansCout.size, missionsSansFin: sansFin.size, missions: comptees.size };
}

// -----------------------------------------------------------------------------
//  Occupation, tarifs, durées
// -----------------------------------------------------------------------------

/**
 * Le taux d'occupation : la part des jours ouvrés d'une période réellement
 * produite par les consultants.
 *
 *     jours produits ÷ (jours ouvrés × nombre de consultants)
 *
 * SUR LE NOMBRE DE CONSULTANTS, pas sur ceux qui ont une mission : c'est tout
 * le propos. Un taux calculé sur les seuls consultants placés vaudrait
 * toujours 100 % et ne dirait rien. Celui-ci chute quand on recrute sans
 * placer, ce qui est exactement ce qu'un dirigeant veut voir.
 *
 * LES JOURS NON VENTILÉS SONT COMPTÉS ICI, à la différence du CA réalisé : ils
 * ont bien été travaillés, on ne sait simplement pas pour quel client. Les
 * exclure ferait baisser le taux d'occupation pour une raison qui n'a rien à
 * voir avec l'occupation.
 */
export function tauxOccupation(
  joursProduitsCentiemes: number,
  joursOuvres: number,
  nombreConsultants: number,
): number | null {
  if (joursOuvres <= 0 || nombreConsultants <= 0) return null;
  const capaciteCentiemes = joursOuvres * nombreConsultants * 100;
  return Math.round((joursProduitsCentiemes / capaciteCentiemes) * 100);
}

/**
 * Le TJM moyen des missions, pondéré par les JOURS PRODUITS.
 *
 * PONDÉRÉ, et non une moyenne des tarifs : une mission de deux jours à 900 €
 * ne doit pas tirer la moyenne autant qu'une mission de deux cents jours à
 * 520 €. La moyenne arithmétique des TJM répond à « à quel prix
 * vendons-nous ? », celle-ci à « à quel prix travaillons-nous ? » — c'est la
 * seconde qui explique le chiffre d'affaires.
 */
export function tjmMoyen(ventiles: readonly CraVentile[]): number | null {
  let joursCentiemes = 0;
  let centimes = 0;

  for (const ligne of ventiles) {
    if (ligne.tjmEuros === null) continue;
    joursCentiemes += ligne.cra.quantiteCentiemes;
    centimes += caDunJour(ligne.tjmEuros, ligne.cra.quantiteCentiemes);
  }

  if (joursCentiemes === 0) return null;
  // centimes ÷ jours = centimes/jour, ÷ 100 = euros/jour.
  return Math.round(centimes / joursCentiemes);
}

/**
 * Durée moyenne d'une mission, en jours civils.
 *
 * SUR LES MISSIONS TERMINÉES SEULEMENT. Une mission en cours n'a pas encore de
 * durée : l'inclure avec sa durée à ce jour tirerait la moyenne vers le bas
 * d'autant qu'on a signé récemment — et ferait baisser l'indicateur quand
 * l'activité augmente, ce qui est l'inverse de ce qu'on veut lire.
 */
export function dureeMoyenneMission(
  missions: readonly MissionPourChiffres[],
): { jours: number | null; nombre: number } {
  const terminees = missions.filter(
    (mission) => mission.statut === "TERMINEE" && mission.demarrageReelLe !== null,
  );

  if (terminees.length === 0) return { jours: null, nombre: 0 };

  const total = terminees.reduce((somme, mission) => {
    const fin = mission.finReelleLe ?? finQuiFaitFoi(mission);
    if (fin === null) return somme;
    return somme + joursEntre(mission.demarrageReelLe!, fin);
  }, 0);

  return { jours: Math.round(total / terminees.length), nombre: terminees.length };
}

/**
 * Taux de renouvellement : quand une mission arrive à son terme, la
 * prolonge-t-on ?
 *
 * LE DÉNOMINATEUR EST LA FIN D'ORIGINE, et c'est ce qui rend le chiffre
 * lisible. On compte les missions dont la date de fin INITIALE tombe dans la
 * période — celles qui avaient rendez-vous avec la décision — et l'on regarde
 * combien portent au moins un avenant SIGNÉ. Prendre toutes les missions au
 * dénominateur noierait le taux dans celles qui n'ont encore rien à décider.
 *
 * Un avenant en discussion ne compte pas (même règle que `finQuiFaitFoi`) :
 * tant qu'il n'est pas signé, la mission n'est pas renouvelée.
 */
export function tauxRenouvellement(
  missions: readonly MissionPourChiffres[],
  { du, au }: { du: Date; au: Date },
): { pourcent: number | null; aEcheance: number; renouvelees: number } {
  const aEcheance = missions.filter(
    (mission) =>
      mission.finPrevueLe !== null && mission.finPrevueLe >= du && mission.finPrevueLe <= au,
  );

  const renouvelees = aEcheance.filter((mission) =>
    mission.renouvellements.some((avenant) => avenant.signeLe !== null),
  );

  return {
    pourcent:
      aEcheance.length === 0 ? null : Math.round((renouvelees.length / aEcheance.length) * 100),
    aEcheance: aEcheance.length,
    renouvelees: renouvelees.length,
  };
}

// -----------------------------------------------------------------------------
//  Apparier une facture et un mois de CRA
// -----------------------------------------------------------------------------

export type FacturePourControle = FacturePourChiffres & {
  id: string;
  numero: string | null;
  emiseLe: Date;
  prestationDu: Date | null;
  prestationAu: Date | null;
};

/**
 * Cette facture règle-t-elle la prestation de ce mois ?
 *
 * DEUX RÈGLES, DANS CET ORDRE, et l'ordre compte :
 *
 *   1. SI LA FACTURE PORTE SA PÉRIODE DE PRESTATION, elle seule décide. Qonto
 *      la donne (`performance_start_date`), et c'est l'information la plus
 *      sûre qui existe : elle dit ce qui a été fait, pas quand on l'a écrit.
 *   2. SINON, on retombe sur la DATE D'ÉMISSION, acceptée sur le mois
 *      lui-même OU LE SUIVANT. Une prestation de septembre se facture presque
 *      toujours début octobre : n'accepter que septembre déclencherait une
 *      alerte « non facturé » sur toutes les prestations correctement
 *      facturées, et une alerte qui crie tout le temps ne se lit plus.
 *
 * On ne va pas au-delà du mois suivant : une facture de décembre pour une
 * prestation de septembre est justement l'anomalie qu'on veut voir.
 */
export function factureCouvreLeMois(facture: FacturePourControle, mois: Mois): boolean {
  const { debut, fin } = bornesDuMois(mois);

  if (facture.prestationDu || facture.prestationAu) {
    const du = facture.prestationDu ?? facture.prestationAu!;
    const au = facture.prestationAu ?? facture.prestationDu!;
    return du <= fin && au >= debut;
  }

  const moisEmission = `${facture.emiseLe.getFullYear()}-${String(
    facture.emiseLe.getMonth() + 1,
  ).padStart(2, "0")}`;

  return moisEmission === mois || moisEmission === decalerMois(mois, 1);
}

/**
 * De combien la facturation s'écarte-t-elle de ce qui a été travaillé ?
 *
 * LE SEUIL EST EN POURCENTAGE, AVEC UN PLANCHER EN EUROS. Le pourcentage seul
 * crierait sur une facture de 200 € dont il manque 15 ; le plancher seul
 * laisserait passer 400 € d'écart sur une facture de 50 000. Les deux
 * ensemble ne signalent que ce qui vaut un coup de téléphone.
 *
 * L'ÉCART VERS LE HAUT N'EST PAS FORCÉMENT UNE ERREUR, et le message doit le
 * dire : des frais de déplacement, une astreinte ou une prime de fin de
 * mission gonflent légitimement une facture au-delà des jours × TJM. L'écart
 * vers le BAS, lui, est de l'argent qu'on ne réclame pas — c'est le sens qui
 * doit attirer l'œil, et c'est pour cela que le signe est rendu.
 */
export const TOLERANCE_ECART_POURCENT_PAR_DEFAUT = 5;
export const PLANCHER_ECART_CENTIMES = 5_000;

export function toleranceEcartPourcent(): number {
  const brut = Number(process.env.FINANCE_TOLERANCE_ECART_POURCENT);
  return Number.isFinite(brut) && brut >= 0 ? brut : TOLERANCE_ECART_POURCENT_PAR_DEFAUT;
}

export type Ecart = {
  /** Facturé − attendu, en centimes. Négatif = sous-facturé. */
  centimes: number;
  pourcent: number | null;
  /** Vrai au-delà du seuil : c'est le seul champ sur lequel on alerte. */
  significatif: boolean;
  sousFacture: boolean;
};

export function ecartDeFacturation(
  attenduCentimes: number,
  factureCentimes: number,
  tolerancePourcent = toleranceEcartPourcent(),
): Ecart {
  const centimes = factureCentimes - attenduCentimes;
  const absolu = Math.abs(centimes);
  const pourcent =
    attenduCentimes === 0 ? null : Math.round((centimes / attenduCentimes) * 100);

  return {
    centimes,
    pourcent,
    significatif:
      absolu > PLANCHER_ECART_CENTIMES &&
      (attenduCentimes === 0 || absolu > (attenduCentimes * tolerancePourcent) / 100),
    sousFacture: centimes < 0,
  };
}

// -----------------------------------------------------------------------------
//  La marge RÉELLE du périmètre (lot « Objectifs : cohérence », décision D)
// -----------------------------------------------------------------------------
//
//  CA FACTURÉ − COÛT RÉEL DES CONSULTANTS, INTERCONTRAT COMPRIS. C'est la base
//  du variable des BUM, SBUM et Directeurs : elle ne se compte qu'entière.
//  Un coût qui manque rend la marge INCALCULABLE pour la période — jamais un
//  chiffre partiel, qui serait flatteur et faux (« coûts non renseignés »).
//
//  À QUI EST IMPUTÉ LE COÛT D'UN MOIS : au porteur de la mission en cours ce
//  mois-là (la plus récemment démarrée s'il y en a plusieurs) ; en
//  intercontrat, au porteur de sa DERNIÈRE mission terminée. Un consultant
//  jamais placé n'est imputé à personne.
//
//  QUEL COÛT : la paie du mois quand elle est connue (`couts_consultants`).
//  Sans elle, un freelance ou un porté coûte son coût journalier × les jours
//  de son CRA validé en mission, et rien en intercontrat ; un salarié en
//  mission sans paie est un coût MANQUANT. Un salarié en intercontrat sans
//  paie aussi — sauf si plus aucune paie ne le connaît ce mois-là ni ensuite
//  ni le mois d'avant : il a quitté l'entreprise, et ne coûte plus rien.

export type MissionPourImputation = {
  id?: string;
  proprietaireId: string | null;
  demarrageReelLe: Date;
  finReelleLe: Date | null;
  coutJournalier: number | null;
  /** Lot « Finance au jour et HNO » : le coût des HNO s'ajoute à celui des jours. */
  majorationsHno?: readonly MajorationPourCalcul[];
};

export type ConsultantPourImputation = {
  id: string;
  nom: string;
  remuneration: Remuneration | null;
  missions: readonly MissionPourImputation[];
};

/** La mission qui porte le coût d'un mois, et si le consultant y est en mission. */
export function missionDeReference(
  missions: readonly MissionPourImputation[],
  mois: Mois,
): { mission: MissionPourImputation; enMission: boolean } | null {
  const { debut, fin } = bornesDuMois(mois);
  const enCours = missions
    .filter((m) => m.demarrageReelLe <= fin && (m.finReelleLe === null || m.finReelleLe >= debut))
    .sort((a, b) => b.demarrageReelLe.getTime() - a.demarrageReelLe.getTime());
  if (enCours.length > 0) return { mission: enCours[0], enMission: true };
  const terminees = missions
    .filter((m) => m.finReelleLe !== null && m.finReelleLe < debut)
    .sort((a, b) => (b.finReelleLe as Date).getTime() - (a.finReelleLe as Date).getTime());
  return terminees.length > 0 ? { mission: terminees[0], enMission: false } : null;
}

/** « octobre 2026 ». */
function libelleMois(mois: Mois): string {
  const [annee, numero] = mois.split("-").map(Number);
  return new Date(annee, numero - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

/**
 * Un coût qui manque pour calculer une marge réelle : le consultant (c'est sur
 * sa fiche qu'il se saisit) et la phrase qui le nomme, « Nom — mois ».
 */
export type CoutManquant = { candidatId: string; libelle: string };

/**
 * Le coût réel imputé à chaque porteur, mois par mois, et ce qui manque pour
 * le connaître. PURE : les lectures sont faites par `lireMargeReelle`.
 */
export function imputerCoutsReels(p: {
  consultants: readonly ConsultantPourImputation[];
  mois: readonly Mois[];
  couts: readonly CoutPourChiffres[];
  cra: readonly { candidatId: string | null; mois: Mois; quantiteCentiemes: number; statut: string; hno?: QuantitesHno }[];
  porteurs: ReadonlySet<string>;
  /** Heures par jour d'un mois, en centièmes : les heures de nuit. */
  heuresParJour?: (mois: Mois) => number;
  /**
   * Le coût journalier CALCULÉ d'un consultant pour un mois, en CENTIMES
   * (corrections terrain V1, décision du 02/12/2026) : salaire du mois et
   * paramètres en vigueur ce mois-là, ou TJM d'achat. Ne sert qu'à défaut de
   * paie, de coût saisi du mois et de coût saisi sur la mission.
   */
  coutJournalierCalcule?: (candidatId: string, mois: Mois) => number | null;
}): Map<string, { coutsCentimes: number; manquants: CoutManquant[] }> {
  const paie = new Map<string, number>();
  for (const cout of p.couts) {
    if (!cout.candidatId) continue;
    const cle = `${cout.candidatId}:${cout.mois}`;
    paie.set(cle, (paie.get(cle) ?? 0) + cout.coutCentimes);
  }
  const moisPayes = (candidatId: string) =>
    p.couts.filter((cout) => cout.candidatId === candidatId).map((cout) => cout.mois);

  const resultat = new Map<string, { coutsCentimes: number; manquants: CoutManquant[] }>();
  const imputer = (porteur: string, centimes: number | null, manque: CoutManquant) => {
    const ligne = resultat.get(porteur) ?? { coutsCentimes: 0, manquants: [] };
    if (centimes === null) ligne.manquants.push(manque);
    else ligne.coutsCentimes += centimes;
    resultat.set(porteur, ligne);
  };

  for (const consultant of p.consultants) {
    for (const mois of p.mois) {
      const reference = missionDeReference(consultant.missions, mois);
      const porteur = reference?.mission.proprietaireId;
      if (!reference || !porteur || !p.porteurs.has(porteur)) continue;
      const manque = { candidatId: consultant.id, libelle: `${consultant.nom} — ${libelleMois(mois)}` };

      const payee = paie.get(`${consultant.id}:${mois}`);
      if (payee !== undefined) {
        imputer(porteur, payee, manque);
        continue;
      }
      // SANS PAIE : le coût de la mission — SAISI s'il existe, sinon CALCULÉ —
      // × les jours du CRA validé. Le même coût que les tableaux de bord
      // (décision du 02/12/2026), pour un salarié comme pour un freelance.
      const coutDesJours = () => {
        const cra = p.cra.find(
          (ligne) => ligne.candidatId === consultant.id && ligne.mois === mois && ligne.statut === "VALIDE",
        );
        if (!cra) return null;
        // Les HNO du CRA s'ajoutent au coût des jours, au même coût journalier.
        const avecHno = (baseCentimes: number, coutDesJours: number) => {
          const hno = valoriserHno({
            quantites: cra.hno,
            majorations: reference.mission.majorationsHno,
            cote: "ACHAT",
            baseCentimes,
            heuresParJourCentiemes: p.heuresParJour?.(mois),
          });
          return hno === null ? null : coutDesJours + hno;
        };
        if (reference.mission.coutJournalier !== null) {
          return avecHno(reference.mission.coutJournalier * 100, caDunJour(reference.mission.coutJournalier, cra.quantiteCentiemes));
        }
        const calcule = p.coutJournalierCalcule?.(consultant.id, mois) ?? null;
        return calcule === null ? null : avecHno(calcule, Math.round((calcule * cra.quantiteCentiemes) / 100));
      };
      if (consultant.remuneration === "TJM") {
        if (!reference.enMission) {
          imputer(porteur, 0, manque);
          continue;
        }
        imputer(porteur, coutDesJours(), { ...manque, libelle: `${manque.libelle} (CRA validé ou coût journalier)` });
        continue;
      }
      if (reference.enMission) {
        imputer(porteur, coutDesJours(), { ...manque, libelle: `${manque.libelle} (paie, ou CRA validé et coût journalier)` });
        continue;
      }
      // Intercontrat sans paie : encore salarié si une paie le connaît le
      // mois d'avant ou plus tard.
      const payes = moisPayes(consultant.id);
      const encoreLa = payes.some((m) => m > mois || m === decalerMois(mois, -1));
      imputer(porteur, encoreLa ? null : 0, { ...manque, libelle: `${manque.libelle} (paie, intercontrat)` });
    }
  }
  return resultat;
}

// -----------------------------------------------------------------------------
//  Lot 17 — de la marge à l'EBITDA et à l'EBIT
// -----------------------------------------------------------------------------

/** Les charges d'un mois d'une société ; un champ vide = « non saisi ». */
export type ChargesDuMois = {
  chargesExploitationCentimes: number | null;
  amortissementsCentimes: number | null;
  /** Le mois n'est pas saisi : ce sont les montants du dernier mois saisi (lot « Charges détaillées »). */
  proposees?: boolean;
};

/**
 * EBITDA ET EBIT, depuis une marge (prévue ou réelle) et les charges du mois
 * (décision de Louis du 07/12/2026) :
 *
 *     EBITDA = marge − charges d'exploitation (hors coût des consultants)
 *     EBIT   = EBITDA − dotations aux amortissements
 *
 * RIEN N'EST INVENTÉ : une marge inconnue, ou des charges non saisies,
 * donnent `null` — jamais un zéro qu'on croirait (règle 18).
 */
export function resultatsExploitation(
  margeCentimes: number | null,
  charges: ChargesDuMois | null,
): { ebitdaCentimes: number | null; ebitCentimes: number | null } {
  if (margeCentimes === null || !charges || charges.chargesExploitationCentimes === null) {
    return { ebitdaCentimes: null, ebitCentimes: null };
  }
  const ebitdaCentimes = margeCentimes - charges.chargesExploitationCentimes;
  return {
    ebitdaCentimes,
    ebitCentimes: charges.amortissementsCentimes === null ? null : ebitdaCentimes - charges.amortissementsCentimes,
  };
}

/** Additionne des montants dont certains sont inconnus : un seul inconnu rend le total inconnu. */
export function sommeConnue(valeurs: readonly (number | null)[]): number | null {
  let total = 0;
  for (const valeur of valeurs) {
    if (valeur === null) return null;
    total += valeur;
  }
  return total;
}

/**
 * LOT 17 — les jours qu'une mission doit produire sur un mois, en centièmes :
 * la colonne « jours prévus » de l'espace Finance. Même règle que le
 * prévisionnel (`productionSur`), pour que la ligne et le total disent la
 * même chose.
 */
export function joursPrevusDuMois(mission: MissionPourChiffres, mois: Mois): number {
  if (mission.statut !== "EN_COURS" && mission.statut !== "A_DEMARRER" && mission.statut !== "TERMINEE") return 0;
  const { debut, fin } = bornesDuMois(mois);
  const part = productionSur(mission, debut, fin);
  return part ? part.joursOuvres * 100 : 0;
}

/**
 * LES CHARGES D'UNE FENÊTRE (lot « Finance au jour et HNO ») : celles de
 * chaque mois, au PRORATA DE SES JOURS OUVRÉS couverts par la fenêtre — un
 * jour ouvré porte 1/20e des charges d'un mois de vingt jours ouvrés, un mois
 * entier les porte toutes. Un mois sans charges saisies reprend le DERNIER
 * mois saisi avant lui (la proposition de l'écran des charges, sans rien
 * écrire) et le résultat est dit « proposé » ; sans aucun mois saisi avant,
 * il est inconnu (`null`), jamais zéro.
 */
export function chargesAuProrata(
  saisies: ReadonlyMap<Mois, ChargesDuMois>,
  du: Date,
  au: Date,
  cal: Calendrier = calendrier(),
): { charges: ChargesDuMois; proposees: boolean } {
  if (au < du) return { charges: { chargesExploitationCentimes: 0, amortissementsCentimes: 0 }, proposees: false };
  const moisSaisis = [...saisies.keys()].sort();
  let exploitation: number | null = 0;
  let amortissements: number | null = 0;
  let proposees = false;
  for (const mois of moisEntre(du, au)) {
    let ligne = saisies.get(mois);
    if (!ligne || ligne.chargesExploitationCentimes === null) {
      const precedent = [...moisSaisis].reverse().find((m) => m < mois && saisies.get(m)?.chargesExploitationCentimes !== null);
      ligne = precedent ? saisies.get(precedent) : undefined;
      if (ligne) proposees = true;
    }
    if (ligne?.proposees) proposees = true;
    const { debut, fin } = bornesDuMois(mois);
    const joursDuMois = joursOuvresEntre(debut, fin, cal);
    const couverts = joursOuvresEntre(du > debut ? du : debut, au < fin ? au : fin, cal);
    const part = (montant: number | null | undefined) =>
      montant === null || montant === undefined ? null : joursDuMois === 0 ? 0 : Math.round((montant * couverts) / joursDuMois);
    const e = part(ligne?.chargesExploitationCentimes);
    const a = part(ligne?.amortissementsCentimes);
    exploitation = exploitation === null || e === null ? null : exploitation + e;
    amortissements = amortissements === null || a === null ? null : amortissements + a;
  }
  return { charges: { chargesExploitationCentimes: exploitation, amortissementsCentimes: amortissements }, proposees };
}

