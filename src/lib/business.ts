/**
 * =============================================================================
 *  L'entonnoir business — quelle marche, pour quel échange
 * =============================================================================
 *  Cold call → P+ → RDV → RT → R+ → D+ (docs/VISION.md, section 3 bis).
 *
 *  Ce fichier ne décide que des TROIS PREMIÈRES marches, celles qui viennent
 *  d'un échange consigné. Les trois suivantes se déduisent des
 *  positionnements et des missions.
 *
 *  AUCUNE REQUÊTE ICI, comme dans `perimetre.ts` et `missions.ts` : la règle
 *  reçoit ce qu'elle doit savoir et renvoie une marche. Elle se teste donc
 *  sans base de données, et c'est le service qui va lire le statut du compte.
 * =============================================================================
 */

import type { EtapeBusiness, EtatRendezVous, NatureCompte } from "@/lib/referentiels";
import { calendrier, decalerJours, type Calendrier } from "@/lib/calendrier";
import { cleJour } from "@/lib/periodes";

/**
 * UN COMPTE EST CLIENT s'il a eu au moins un D+ (son OUVERTURE, lot 9b), ou
 * s'il a été déclaré client avant le CRM (lot 10a). Rien d'autre : ni le
 * statut saisi sur la fiche, ni une impression.
 *
 * C'est la règle qui étiquette un rendez-vous « prospect » ou « client », et
 * qui décide qu'un appel sortant est un cold call. Elle est écrite UNE fois :
 * deux définitions de « client » finiraient par étiqueter le même rendez-vous
 * de deux façons selon l'écran.
 */
export function compteEstClient(compte: { ouvert: boolean; dejaClientAvantCrm: boolean } | null): boolean {
  return compte ? compte.ouvert || compte.dejaClientAvantCrm : false;
}

export function natureDuCompte(
  compte: { ouvert: boolean; dejaClientAvantCrm: boolean } | null,
): NatureCompte {
  return compteEstClient(compte) ? "CLIENT" : "PROSPECT";
}

/** Un rendez-vous business, quel que soit son canal. */
export function estUnRendezVous(type: string): boolean {
  return type === "RDV" || type === "VISIO";
}

/**
 * La marche d'entonnoir d'un échange, ou `null` s'il n'en est pas une.
 *
 * TROIS RÈGLES, et rien d'autre :
 *
 *   1. Un échange avec un CANDIDAT n'est jamais une marche business. C'est du
 *      recrutement, qui a son propre entonnoir.
 *   2. Un RENDEZ-VOUS (sur place ou en visio) est un P+ — chez un prospect
 *      comme chez un client, depuis le lot 10a. Il deviendra RDV quand il
 *      aura eu lieu (`etatRendezVous`), sans changer de marche stockée.
 *   3. Un APPEL SORTANT chez un compte qui n'est pas client est un COLD CALL.
 *      Un appel sortant à un client n'en est pas un : il n'y a plus rien à
 *      ouvrir. Un appel ENTRANT non plus — ce n'est pas nous qui prospectons.
 *
 * Un compte inconnu (échange sur un contact sans entreprise) est traité comme
 * un prospect : c'est le cas le plus fréquent en prospection pure, et c'est
 * l'hypothèse qui ne fait pas disparaître la marche de l'entonnoir.
 */
export function etapeBusinessDe(echange: {
  type: string;
  sens: string | null | undefined;
  compteClient: boolean;
  /** Vrai si l'échange porte sur un candidat. */
  surUnCandidat: boolean;
}): EtapeBusiness | null {
  if (echange.surUnCandidat) return null;

  if (estUnRendezVous(echange.type)) return "P_PLUS";

  if (echange.type === "APPEL" && echange.sens === "SORTANT" && !echange.compteClient) {
    return "COLD_CALL";
  }

  return null;
}

/**
 * LE STATUT QUE POSE UN RENDEZ-VOUS RÉALISÉ (décision de Louis du 16/12/2026 ;
 * depuis le 18/12/2026, « Rencontré » a sa valeur, RENCONTRE).
 *
 * « Rencontré » veut dire qu'on s'est VU : un rendez-vous pris ne
 * le pose plus, seul un rendez-vous réalisé le fait — conclu après coup
 * (`conclureRendezVous`) ou saisi d'emblée réalisé (`creerActivite`).
 *
 * LE STATUT NE FAIT QUE MONTER : « Rencontré » reste tel quel, et un refus
 * (« Pas intéressé ») reste un refus — on ne fait pas dire à un rendez-vous
 * ce que la personne a dit ensuite. `null` = ne rien changer.
 */
export function statutApresRendezVousRealise(statut: string): "RENCONTRE" | null {
  if (statut === "RENCONTRE" || statut === "PAS_INTERESSE") return null;
  return "RENCONTRE";
}

/** L'échelle du progrès d'un contact : Contacté → Intéressé → Rencontré. */
const RANG_DU_PROGRES: Record<string, number> = { A_CONTACTER: 0, CONTACTE: 1, NRP: 1, INTERESSE: 2, RENCONTRE: 3 };

/**
 * LE STATUT QUE POSE UN APPEL, DU MODE APPEL OU DE FLUNTER (18/12/2026).
 * Sur l'échelle Contacté → Intéressé → Rencontré, il ne fait jamais
 * REDESCENDRE : « Rappeler le… » (Contacté) ou un répondeur (Ne répond pas)
 * ne retirent rien à quelqu'un qu'on a déjà vu. Un refus, un numéro invalide
 * ou « Pas le bon interlocuteur » s'appliquent toujours. `null` = ne rien
 * changer.
 */
export function statutApresIssue(statutVoulu: string | null | undefined, actuel: string): string | null {
  if (!statutVoulu || statutVoulu === actuel) return null;
  const voulu = RANG_DU_PROGRES[statutVoulu];
  const atteint = RANG_DU_PROGRES[actuel];
  if (voulu !== undefined && atteint !== undefined && voulu < atteint) return null;
  return statutVoulu;
}

/**
 * L'état d'un rendez-vous qu'on vient de saisir.
 *
 * À VENIR, il est forcément PRIS : il n'a pas pu avoir lieu. PASSÉ, il est
 * RÉALISÉ par défaut — on consigne d'ordinaire un rendez-vous après l'avoir
 * tenu —, sauf si la saisie dit explicitement qu'il est seulement pris : la
 * relance du lendemain demandera alors ce qu'il en est.
 */
export function etatInitialRendezVous(
  dateRendezVous: Date,
  demande: EtatRendezVous | null | undefined,
  maintenant: Date,
): EtatRendezVous {
  if (dateRendezVous > maintenant) return "PRIS";
  return demande ?? "REALISE";
}

/**
 * Ce qu'exige chaque état. Le PRIS se pose en deux clics : on l'obtient au
 * téléphone, il n'y a encore rien à raconter. Le RÉALISÉ exige un compte
 * rendu et une prochaine action datée (section 3 bis) — c'est là que le
 * pilotage se nourrit.
 */
export function exigeCompteRenduEtAction(etat: string | null | undefined): boolean {
  return etat === "REALISE";
}

/**
 * LA PROCHAINE ACTION PAR DÉFAUT d'un rendez-vous réalisé (chantier
 * « Simplification », lot S3) : « Relancer », sept jours OUVRÉS plus tard, à
 * 9 h. Le RDV se conclut en un clic ; la relance existe quand même, et c'est
 * elle qui fait remonter le compte dans « À faire ».
 */
export const PROCHAINE_ACTION_PAR_DEFAUT = "Relancer";

export function echeanceParDefaut(maintenant: Date, cal: Calendrier = calendrier()): Date {
  let cle = cleJour(maintenant);
  for (let ouvres = 0; ouvres < 7; ) {
    cle = decalerJours(cle, 1);
    if (cal.estOuvre(cle)) ouvres += 1;
  }
  const [annee, mois, jour] = cle.split("-").map(Number);
  return new Date(annee, mois - 1, jour, 9, 0, 0, 0);
}

// -----------------------------------------------------------------------------
//  Le statut d'un besoin (lot 10a)
// -----------------------------------------------------------------------------

/**
 * LE STATUT D'UN BESOIN SE CALCULE, et c'est le plus avancé qui gagne :
 *
 *   · une mission démarrée (D+)                       → D+ ;
 *   · un R+ dont la mission n'a pas été annulée       → R+ ;
 *   · un positionnement en RT                         → RT ;
 *   · au moins un CV parti (positionnement non archivé,
 *     refusé compris : le CV est bien parti)          → Shooté ;
 *   · rien                                            → Besoin ouvert.
 *
 * « Perdu » et « Abandonné » sont des DÉCISIONS : un besoin clos le reste,
 * jusqu'à ce qu'on le rouvre. Une seule exception, et c'est un fait : un D+
 * l'emporte sur tout — un consultant a démarré, l'affaire est faite.
 *
 * Écrite UNE fois. La migration du lot 10a la recopie en SQL pour la reprise,
 * et c'est la seule autre écriture.
 */
export function statutBesoinCalcule(besoin: {
  statut: string;
  positionnements: readonly { etape: string; archiveLe: Date | null; missionAnnulee: boolean }[];
  missionDemarree: boolean;
}): string {
  if (besoin.missionDemarree) return "D_PLUS";
  if (besoin.statut === "PERDU" || besoin.statut === "ANNULE") return besoin.statut;

  const actifs = besoin.positionnements.filter((positionnement) => !positionnement.archiveLe);
  if (actifs.some((positionnement) => positionnement.etape === "R_PLUS" && !positionnement.missionAnnulee)) {
    return "R_PLUS";
  }
  if (actifs.some((positionnement) => positionnement.etape === "RT")) return "RT";
  if (actifs.length > 0) return "SHOOTE";
  return "OUVERT";
}

// -----------------------------------------------------------------------------
//  L'entonnoir complet, des six marches
// -----------------------------------------------------------------------------

/**
 * Les six marches, dans l'ordre (docs/VISION.md, section 4).
 *
 * LES TROIS PREMIÈRES viennent des échanges consignés (`etapeBusiness`), les
 * trois dernières de l'état des positionnements et des missions. Elles ne se
 * mélangent donc pas dans la base — mais elles se lisent ensemble, et c'est
 * tout l'intérêt : c'est entre deux marches qu'on voit ce qui se perd.
 */
export const MARCHES_ENTONNOIR = [
  { valeur: "COLD_CALL", libelle: "Cold calls", aide: "Appels de prospection sortants." },
  { valeur: "P_PLUS", libelle: "P+", aide: "Rendez-vous pris, chez un prospect ou un client." },
  { valeur: "RDV", libelle: "RDV", aide: "Rendez-vous réalisés." },
  { valeur: "RT", libelle: "RT", aide: "Candidats présentés sur un besoin." },
  { valeur: "R_PLUS", libelle: "R+", aide: "Candidats retenus par le client." },
  { valeur: "D_PLUS", libelle: "D+", aide: "Démarrages effectifs." },
] as const;

export type MarcheEntonnoir = (typeof MARCHES_ENTONNOIR)[number]["valeur"];

export type MarcheComptee = {
  valeur: string;
  libelle: string;
  aide: string;
  nombre: number;
  /**
   * Pour P+ et RDV (lot 10a) : combien portaient l'étiquette « prospect ».
   * `null` pour les autres marches, qui n'en ont pas.
   */
  dontProspects: number | null;
  /** Part de la marche PRÉCÉDENTE arrivée jusqu'ici, en %. */
  tauxDePassage: number | null;
};

/**
 * L'entonnoir à partir du décompte de chaque marche.
 *
 * ATTENTION, CE N'EST PAS UN ENTONNOIR CUMULÉ comme celui du recrutement.
 * Là-bas, un candidat en EC2 est forcément passé par EC1, et l'on peut
 * remonter le cumul. Ici, chaque marche compte des OBJETS DIFFÉRENTS sur une
 * période donnée : des appels, des rendez-vous, des positionnements, des
 * démarrages. Un R+ de cette semaine peut venir d'un cold call du trimestre
 * dernier.
 *
 * Le taux affiché est donc un RAPPORT ENTRE DEUX VOLUMES de la même période,
 * pas un suivi de cohorte — c'est ce qu'on veut pour piloter l'activité d'une
 * semaine, et il ne faut pas le lire autrement. Un taux supérieur à 100 % est
 * possible et n'est pas une anomalie : il dit simplement que la marche se
 * nourrit d'un travail plus ancien.
 */
export function construireEntonnoir(
  parMarche: Record<string, number>,
  prospectsParMarche: Record<string, number> = {},
): MarcheComptee[] {
  return MARCHES_ENTONNOIR.map((marche, index) => {
    const nombre = parMarche[marche.valeur] ?? 0;
    const precedente = index > 0 ? (parMarche[MARCHES_ENTONNOIR[index - 1].valeur] ?? 0) : null;

    return {
      ...marche,
      nombre,
      dontProspects:
        marche.valeur === "P_PLUS" || marche.valeur === "RDV"
          ? (prospectsParMarche[marche.valeur] ?? 0)
          : null,
      tauxDePassage:
        precedente === null ? null : precedente === 0 ? null : Math.round((nombre / precedente) * 100),
    };
  });
}

// -----------------------------------------------------------------------------
//  Probabilités d'aboutir (colonnes « RT & besoins »)
// -----------------------------------------------------------------------------

/**
 * Probabilité d'aboutir, par statut de besoin, EN POURCENTS. Elles ne
 * viennent d'aucune statistique — il n'y en a pas encore — mais du bon sens
 * du métier : un besoin sur lequel des profils ont été présentés se conclut
 * bien plus souvent qu'un besoin tout juste exprimé.
 *
 * DEPUIS LE LOT 10d, ELLES SE RÈGLENT (COSMIC FOUNDER, réglages du
 * pilotage) : ces valeurs ne sont plus que celles d'une base sans réglage, et
 * les défauts de la migration. Les services lisent `ponderationsDe(reglages)`.
 *
 * D+ et les clôtures n'y sont pas : un besoin en D+ est pourvu (100 %, il
 * n'est plus du pipeline, il est du CA), un besoin perdu ne pèse rien.
 */
export const PONDERATIONS_PIPELINE: Ponderations = {
  OUVERT: 10,
  SHOOTE: 25,
  RT: 50,
  R_PLUS: 90,
};

/** Une probabilité en pourcents par statut ENCORE DANS LE PIPELINE. */
export type Ponderations = Record<"OUVERT" | "SHOOTE" | "RT" | "R_PLUS", number>;

/** Les pondérations d'après la ligne de réglages (ses quatre colonnes). */
export function ponderationsDe(reglages: {
  probabiliteOuvert: number;
  probabiliteShoote: number;
  probabiliteRt: number;
  probabiliteRPlus: number;
}): Ponderations {
  return {
    OUVERT: reglages.probabiliteOuvert,
    SHOOTE: reglages.probabiliteShoote,
    RT: reglages.probabiliteRt,
    R_PLUS: reglages.probabiliteRPlus,
  };
}

/**
 * La probabilité d'un statut, en pourcents, pour les colonnes de l'écran :
 * D+ vaut 100 (c'est fait), une clôture 0, le reste vient du réglage.
 */
export function probabiliteDuStatut(statut: string, ponderations: Ponderations): number {
  if (statut === "D_PLUS") return 100;
  return ponderations[statut as keyof Ponderations] ?? 0;
}

/** Jours facturés dans un mois, pour passer d'un TJM à un montant mensuel. */
export const JOURS_FACTURES_PAR_MOIS = 20;

/**
 * Ce que l'on retient COMME TARIF d'un besoin, en euros par jour.
 *
 * Le TJM VENDU d'un candidat retenu (R+) quand il existe — c'est le chiffre
 * réel, négocié — sinon le TJM HAUT du besoin, celui qu'on vise, sinon le
 * bas. `null` si le besoin n'en porte aucun : il n'est jamais compté pour
 * zéro, il est annoncé « sans TJM ».
 *
 * ÉCRITE UNE FOIS (règle 21) : l'en-tête des colonnes « RT & besoins », le
 * R+ par défaut et la suggestion de profils la lisent. (Le pipeline pondéré
 * a été supprimé au lot 0, le 08/12/2026.)
 */
export function tarifDuBesoin(besoin: {
  tjmMin: number | null;
  tjmMax: number | null;
  /** Les TJM vendus de ses positionnements en R+ (actifs). */
  tjmVendus?: readonly (number | null)[];
}): number | null {
  const vendu = besoin.tjmVendus?.find((tjm): tjm is number => typeof tjm === "number" && tjm > 0);
  return vendu ?? besoin.tjmMax ?? besoin.tjmMin ?? null;
}

/**
 * Ce que doit sélectionner une requête pour que `tarifDuBesoin` voie le TJM
 * vendu : les positionnements ACTIFS en R+. Un objet partagé, pour que le
 * pilotage et l'écran des colonnes lisent la même chose.
 */
export const SELECTION_TARIF_BESOIN = {
  statut: true,
  tjmMin: true,
  tjmMax: true,
  positionnements: { where: { archiveLe: null, etape: "R_PLUS" }, select: { tjmVendu: true } },
} as const;

/** Un besoin tel que `SELECTION_TARIF_BESOIN` le lit. */
export type BesoinTarife = {
  statut: string;
  tjmMin: number | null;
  tjmMax: number | null;
  positionnements?: readonly { tjmVendu: number | null }[];
};

/** Le tarif d'un besoin lu avec `SELECTION_TARIF_BESOIN`. */
export function tarifDUnBesoinLu(besoin: BesoinTarife): number | null {
  return tarifDuBesoin({
    tjmMin: besoin.tjmMin,
    tjmMax: besoin.tjmMax,
    tjmVendus: besoin.positionnements?.map((positionnement) => positionnement.tjmVendu),
  });
}

/**
 * Le total d'une colonne « RT & besoins » : montant mensuel (tarif × 20
 * jours) et montant pondéré, en euros, et combien de besoins n'ont aucun
 * tarif visible — annoncés, jamais comptés pour zéro en silence.
 */
export function totalDeColonne(
  besoins: readonly { tarif: number | null }[],
  probabilite: number,
): { mensuel: number; pondere: number; sansTarif: number } {
  const mensuel = besoins.reduce((total, besoin) => total + (besoin.tarif ?? 0) * JOURS_FACTURES_PAR_MOIS, 0);
  return {
    mensuel,
    pondere: Math.round((mensuel * probabilite) / 100),
    sansTarif: besoins.filter((besoin) => besoin.tarif === null).length,
  };
}
