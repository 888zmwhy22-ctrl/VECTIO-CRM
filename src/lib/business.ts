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
//  Pipeline pondéré
// -----------------------------------------------------------------------------

/**
 * Probabilité d'aboutir, par statut de besoin. Elles ne viennent d'aucune
 * statistique — il n'y en a pas encore — mais du bon sens du métier : un
 * besoin sur lequel des profils ont été présentés se conclut bien plus
 * souvent qu'un besoin tout juste exprimé.
 *
 * À AJUSTER quand l'historique le permettra : c'est le seul endroit à
 * changer, et le seul chiffre du CRM qui soit une estimation.
 */
export const PONDERATIONS_PIPELINE: Record<string, number> = {
  // Lot 10a : les probabilités de la maquette validée « RT & besoins ». Un
  // besoin en D+ est pourvu : il n'est plus du pipeline, il est du CA.
  OUVERT: 0.1,
  SHOOTE: 0.25,
  RT: 0.5,
  R_PLUS: 0.9,
};

/**
 * Chiffre d'affaires journalier pondéré d'un besoin : son tarif haut, par la
 * probabilité de son statut.
 *
 * Le TJM HAUT et non le bas : c'est celui qu'on vise, et le pipeline sert à
 * dimensionner l'effort, pas à promettre un encaissement.
 *
 * PLUS DE NOMBRE DE POSTES depuis le 28/10/2026 : un besoin est unique. Deux
 * postes identiques font deux besoins, et chacun pèse pour lui-même — ce qui
 * remet l'argent d'accord avec le processus, qui ferme le besoin au premier
 * D+ et n'en a jamais pourvu deux.
 */
export function pipelinePondere(
  besoins: readonly { statut: string; tjmMin: number | null; tjmMax: number | null }[],
): number {
  return Math.round(
    besoins.reduce((total, besoin) => {
      const poids = PONDERATIONS_PIPELINE[besoin.statut];
      if (!poids) return total;
      const tarif = besoin.tjmMax ?? besoin.tjmMin ?? 0;
      return total + tarif * poids;
    }, 0),
  );
}
