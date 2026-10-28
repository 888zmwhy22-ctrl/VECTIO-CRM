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

import type { EtapeBusiness } from "@/lib/referentiels";

/**
 * Statuts de compte qui font de lui un CLIENT pour l'entonnoir.
 *
 * « Client inactif » en fait partie, et c'est voulu : il a déjà travaillé
 * avec nous, le rendez-vous n'est pas une première rencontre. Compter un P+
 * là-dessus gonflerait la prospection d'un contact qui n'en est pas une.
 */
const STATUTS_CLIENT: readonly string[] = ["CLIENT", "CLIENT_INACTIF"];

export function estClient(statutCompte: string | null | undefined): boolean {
  return statutCompte ? STATUTS_CLIENT.includes(statutCompte) : false;
}

/**
 * La marche d'entonnoir d'un échange, ou `null` s'il n'en est pas une.
 *
 * TROIS RÈGLES, et rien d'autre :
 *
 *   1. Un échange avec un CANDIDAT n'est jamais une marche business. C'est du
 *      recrutement, qui a son propre entonnoir.
 *   2. Un RENDEZ-VOUS (sur place ou en visio) vaut P+ chez un prospect, RDV
 *      chez un client. Le BM saisit « rendez-vous », l'outil tranche.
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
  statutCompte: string | null | undefined;
  /** Vrai si l'échange porte sur un candidat. */
  surUnCandidat: boolean;
}): EtapeBusiness | null {
  if (echange.surUnCandidat) return null;

  if (echange.type === "RDV" || echange.type === "VISIO") {
    return estClient(echange.statutCompte) ? "RDV" : "P_PLUS";
  }

  if (echange.type === "APPEL" && echange.sens === "SORTANT" && !estClient(echange.statutCompte)) {
    return "COLD_CALL";
  }

  return null;
}

/**
 * Les marches qui exigent un compte rendu ET une prochaine action datée
 * (section 3 bis). Un cold call, lui, se saisit en deux clics : l'exiger
 * ferait renoncer à le consigner, et l'entonnoir perdrait sa première marche.
 */
const ETAPES_EXIGEANTES: readonly string[] = ["P_PLUS", "RDV"];

export function exigeCompteRenduEtAction(etape: string | null): boolean {
  return etape !== null && ETAPES_EXIGEANTES.includes(etape);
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
  { valeur: "P_PLUS", libelle: "P+", aide: "Premiers rendez-vous chez un prospect." },
  { valeur: "RDV", libelle: "RDV", aide: "Rendez-vous chez un client." },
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
export function construireEntonnoir(parMarche: Record<string, number>): MarcheComptee[] {
  return MARCHES_ENTONNOIR.map((marche, index) => {
    const nombre = parMarche[marche.valeur] ?? 0;
    const precedente = index > 0 ? (parMarche[MARCHES_ENTONNOIR[index - 1].valeur] ?? 0) : null;

    return {
      ...marche,
      nombre,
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
  OUVERT: 0.1,
  QUALIFIE: 0.3,
  PROPOSITION: 0.6,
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
