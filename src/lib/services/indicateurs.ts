/**
 * =============================================================================
 *  Service — Les indicateurs d'activité (lot 10a)
 * =============================================================================
 *  Cold calls, P+, RDV, besoins, CV envoyés, RT, R+, D+ : comptés UNE fois,
 *  ici, par personne et par période. L'entonnoir du pilotage, les jauges,
 *  la grille d'activité, le point hebdo et le challenge (lots 10b à 10g)
 *  lisent ce service — trois écrans qui compteraient chacun leurs P+
 *  finiraient par en afficher trois nombres différents (règle 21).
 *
 *  CHAQUE INDICATEUR A SA DATE ET SON PORTEUR, et il faut les lire ensemble :
 *
 *  | Indicateur | Fiche          | Daté par           | Compté pour       |
 *  |------------|----------------|--------------------|-------------------|
 *  | Cold call  | échange        | `dateActivite`     | son auteur        |
 *  | P+         | rendez-vous    | `rendezVousPrisLe` | son auteur        |
 *  | RDV        | rendez-vous    | `dateActivite`,    | son auteur        |
 *  |            | réalisé        | une fois réalisé   |                   |
 *  | Besoin     | besoin         | `creeLe`           | son porteur       |
 *  | CV envoyé  | positionnement | `creeLe`           | qui le suit       |
 *  | RT         | positionnement | `rtLe`             | qui le suit       |
 *  | R+         | positionnement | `rPlusLe`          | qui le suit       |
 *  | D+         | mission        | `demarrageReelLe`  | son porteur       |
 *
 *  Un P+ annulé ou non honoré reste un P+ — le rendez-vous a bien été
 *  obtenu —, jamais un RDV. P+ et RDV portent l'étiquette prospect / client
 *  FIGÉE à la prise : le détail « dont 3 prospects » ne change pas quand le
 *  compte devient client.
 *
 *  LE CA ET LA MARGE NE SONT PAS RECALCULÉS ICI : ils sortent de
 *  `lireChiffresFinanciers` (pilotage.ts), qui les calcule déjà pour tous les
 *  tableaux de bord.
 *
 *  LE PÉRIMÈTRE EST CELUI DES CHIFFRES (règle 32) : sans les accès partagés.
 *  Un compte prêté ouvre les fiches, jamais les chiffres.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { filtreBesoinsParPortee, type Portee } from "@/lib/entite";
import {
  filtreBesoins,
  filtreMissions,
  filtrePerimetreAuteur,
  filtrePerimetrePositionnement,
  intersection,
  type Perimetre,
} from "@/lib/perimetre";
import { clePeriode, periodesEntre } from "@/lib/periodes";
import type { FiltreNature, NatureCompte, PeriodiciteObjectif } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";

/** Les indicateurs qui se COMPTENT (le CA et la marge se mesurent ailleurs). */
export const INDICATEURS_ACTIVITE = [
  "COLD_CALL",
  "P_PLUS",
  "RDV",
  "BESOIN",
  "SHOOTE",
  "RT",
  "R_PLUS",
  "D_PLUS",
] as const;

export type IndicateurActivite = (typeof INDICATEURS_ACTIVITE)[number];

/** Un fait daté, attribué à une personne. */
export type EvenementActivite = {
  indicateur: IndicateurActivite;
  date: Date;
  /** Qui le compte. `null` pour une fiche sans porteur (règle 17). */
  personneId: string | null;
  /** Pour P+ et RDV seulement. */
  nature: NatureCompte | null;
  /** Pour un CV envoyé : le besoin, d'où le « sur N besoins ». */
  besoinId: string | null;
};

export type FiltresIndicateurs = {
  debut: Date;
  fin: Date;
  /** Restreint à ces personnes, À L'INTÉRIEUR du périmètre (jamais au-delà). */
  utilisateurIds?: readonly string[] | null;
  /** Prospect, client, ou les deux : ne touche que P+ et RDV. */
  nature?: FiltreNature | null;
  /** Entité active ou groupe, comme partout (règle 11). */
  portee?: Portee | null;
  /** L'agence ne restreint que les D+, portés par une mission (règle 21). */
  agenceId?: string | null;
  /**
   * Les dimensions de l'explorateur (client, groupe, secteur) : restreint
   * aux échanges, besoins, positionnements et missions de ces comptes.
   */
  compteIds?: readonly string[] | null;
  /**
   * La dimension « consultant » : seuls les positionnements et les missions
   * portent un consultant. Un cold call ou un besoin n'en a pas — ils ne
   * sont alors PAS comptés, plutôt que comptés en face de chaque consultant.
   */
  candidatIds?: readonly string[] | null;
};

/**
 * Les faits bruts de la période, dans le périmètre DÉJÀ restreint.
 *
 * Exportée pour l'entonnoir du pilotage, qui la lit sans découpage par
 * personne : un seul endroit sait ce qu'on compte, et comment.
 */
export async function lireEvenementsActivite(
  perimetre: Perimetre,
  filtres: FiltresIndicateurs,
): Promise<EvenementActivite[]> {
  const surLaPeriode = { gte: filtres.debut, lte: filtres.fin };
  const besoinsDeLaPortee = filtres.portee ? filtreBesoinsParPortee(filtres.portee) : {};
  const agence = filtres.agenceId ? { agenceId: filtres.agenceId } : {};
  const nature =
    filtres.nature && filtres.nature !== "TOUS" ? { natureCompte: filtres.nature } : {};
  const auteurs = filtrePerimetreAuteur(perimetre);
  // Un filtre restreint, il n'ouvre jamais (règle 21) : sans consultant, un
  // échange ou un besoin ne peut appartenir à « ce consultant » — `id: {in:
  // []}` ne rend rien, ce qui est exact.
  const surLesComptes = filtres.compteIds ? { compteId: { in: [...filtres.compteIds] } } : {};
  const sansConsultant = filtres.candidatIds ? { id: { in: [] as string[] } } : {};
  const surLesConsultants = filtres.candidatIds ? { candidatId: { in: [...filtres.candidatIds] } } : {};
  const besoinDesComptes = filtres.compteIds ? { compteId: { in: [...filtres.compteIds] } } : {};

  const [coldCalls, rendezVousPris, rendezVousRealises, besoins, cvEnvoyes, rt, rPlus, dPlus] =
    await Promise.all([
      db.activite.findMany({
        where: {
          ...ACTIF,
          ...auteurs,
          ...surLesComptes,
          ...sansConsultant,
          etapeBusiness: "COLD_CALL",
          dateActivite: surLaPeriode,
        },
        select: { dateActivite: true, auteurId: true },
      }),
      db.activite.findMany({
        where: {
          ...ACTIF,
          ...auteurs,
          ...nature,
          ...surLesComptes,
          ...sansConsultant,
          etapeBusiness: "P_PLUS",
          rendezVousPrisLe: surLaPeriode,
        },
        select: { rendezVousPrisLe: true, auteurId: true, natureCompte: true },
      }),
      db.activite.findMany({
        where: {
          ...ACTIF,
          ...auteurs,
          ...nature,
          ...surLesComptes,
          ...sansConsultant,
          etapeBusiness: "P_PLUS",
          etatRendezVous: "REALISE",
          dateActivite: surLaPeriode,
        },
        select: { dateActivite: true, auteurId: true, natureCompte: true },
      }),
      db.besoin.findMany({
        where: {
          ...ACTIF,
          ...filtreBesoins(perimetre),
          ...besoinsDeLaPortee,
          ...besoinDesComptes,
          ...sansConsultant,
          creeLe: surLaPeriode,
        },
        select: { creeLe: true, proprietaireId: true },
      }),
      db.positionnement.findMany({
        where: {
          ...ACTIF,
          ...filtrePerimetrePositionnement(perimetre),
          ...surLesConsultants,
          besoin: { is: { ...ACTIF, ...besoinsDeLaPortee, ...besoinDesComptes } },
          creeLe: surLaPeriode,
        },
        select: { creeLe: true, proprietaireId: true, besoinId: true },
      }),
      db.positionnement.findMany({
        where: {
          ...ACTIF,
          ...filtrePerimetrePositionnement(perimetre),
          ...surLesConsultants,
          besoin: { is: { ...ACTIF, ...besoinsDeLaPortee, ...besoinDesComptes } },
          rtLe: surLaPeriode,
        },
        select: { rtLe: true, proprietaireId: true },
      }),
      db.positionnement.findMany({
        where: {
          ...ACTIF,
          ...filtrePerimetrePositionnement(perimetre),
          ...surLesConsultants,
          besoin: { is: { ...ACTIF, ...besoinsDeLaPortee, ...besoinDesComptes } },
          rPlusLe: surLaPeriode,
        },
        select: { rPlusLe: true, proprietaireId: true },
      }),
      db.mission.findMany({
        where: {
          ...ACTIF,
          ...filtreMissions(perimetre),
          ...besoinsDeLaPortee,
          ...agence,
          ...surLesComptes,
          ...surLesConsultants,
          demarrageReelLe: surLaPeriode,
        },
        select: { demarrageReelLe: true, proprietaireId: true },
      }),
    ]);

  const evenement = (
    indicateur: IndicateurActivite,
    date: Date | null,
    personneId: string | null,
    extra: { nature?: string | null; besoinId?: string | null } = {},
  ): EvenementActivite[] =>
    date
      ? [
          {
            indicateur,
            date,
            personneId,
            nature: (extra.nature as NatureCompte | null | undefined) ?? null,
            besoinId: extra.besoinId ?? null,
          },
        ]
      : [];

  return [
    ...coldCalls.flatMap((e) => evenement("COLD_CALL", e.dateActivite, e.auteurId)),
    ...rendezVousPris.flatMap((e) =>
      evenement("P_PLUS", e.rendezVousPrisLe, e.auteurId, { nature: e.natureCompte }),
    ),
    ...rendezVousRealises.flatMap((e) =>
      evenement("RDV", e.dateActivite, e.auteurId, { nature: e.natureCompte }),
    ),
    ...besoins.flatMap((e) => evenement("BESOIN", e.creeLe, e.proprietaireId)),
    ...cvEnvoyes.flatMap((e) => evenement("SHOOTE", e.creeLe, e.proprietaireId, { besoinId: e.besoinId })),
    ...rt.flatMap((e) => evenement("RT", e.rtLe, e.proprietaireId)),
    ...rPlus.flatMap((e) => evenement("R_PLUS", e.rPlusLe, e.proprietaireId)),
    ...dPlus.flatMap((e) => evenement("D_PLUS", e.demarrageReelLe, e.proprietaireId)),
  ];
}

/** Un compte : le total, et pour P+ et RDV le détail prospect / client. */
export type Decompte = {
  total: number;
  prospects: number;
  clients: number;
  /** Pour les CV envoyés : sur combien de besoins DIFFÉRENTS. */
  besoins: number;
};

export type DecomptesParIndicateur = Record<IndicateurActivite, Decompte>;

function decomptesVides(): DecomptesParIndicateur {
  return Object.fromEntries(
    INDICATEURS_ACTIVITE.map((indicateur) => [indicateur, { total: 0, prospects: 0, clients: 0, besoins: 0 }]),
  ) as DecomptesParIndicateur;
}

/**
 * Range les faits par période et par indicateur. Fonction PURE : elle se
 * teste sans base, et l'entonnoir comme les jauges l'utilisent.
 */
export function agregerEvenements(
  evenements: readonly EvenementActivite[],
  periodes: readonly string[],
  periodicite: PeriodiciteObjectif,
): { parPeriode: Record<string, DecomptesParIndicateur>; total: DecomptesParIndicateur } {
  const parPeriode: Record<string, DecomptesParIndicateur> = Object.fromEntries(
    periodes.map((cle) => [cle, decomptesVides()]),
  );
  const total = decomptesVides();
  const besoinsVus = new Map<string, Set<string>>();

  const ajouter = (decomptes: DecomptesParIndicateur, cleBesoins: string, e: EvenementActivite) => {
    const decompte = decomptes[e.indicateur];
    decompte.total += 1;
    if (e.nature === "PROSPECT") decompte.prospects += 1;
    if (e.nature === "CLIENT") decompte.clients += 1;
    if (e.indicateur === "SHOOTE" && e.besoinId) {
      const vus = besoinsVus.get(cleBesoins) ?? new Set<string>();
      vus.add(e.besoinId);
      besoinsVus.set(cleBesoins, vus);
      decompte.besoins = vus.size;
    }
  };

  for (const e of evenements) {
    const cle = clePeriode(e.date, periodicite);
    const decomptes = parPeriode[cle];
    if (!decomptes) continue;
    ajouter(decomptes, cle, e);
    ajouter(total, "TOTAL", e);
  }

  return { parPeriode, total };
}

/**
 * Les indicateurs d'activité, PAR PERSONNE et par période — et pour
 * l'ensemble.
 *
 * Les personnes restent dans le périmètre : demander celles d'une autre
 * équipe ne rend rien. Une fiche sans porteur compte dans l'ensemble (la
 * direction la voit), sous aucune personne.
 */
export async function lireIndicateursActivite(
  contexte: Contexte,
  filtres: FiltresIndicateurs & { periodicite: PeriodiciteObjectif },
) {
  const perimetreComplet = await perimetreDe(contexte, { partages: false });
  const perimetre = filtres.utilisateurIds
    ? intersection(perimetreComplet, filtres.utilisateurIds)
    : perimetreComplet;

  const evenements = await lireEvenementsActivite(perimetre, filtres);
  const periodes = periodesEntre(filtres.debut, filtres.fin, filtres.periodicite);

  const parPersonne: Record<string, ReturnType<typeof agregerEvenements>> = {};
  const personnes = new Set(
    evenements.map((e) => e.personneId).filter((id): id is string => Boolean(id)),
  );
  for (const id of filtres.utilisateurIds ?? []) {
    if (perimetre.total || perimetre.utilisateurIds.includes(id)) personnes.add(id);
  }
  for (const personneId of personnes) {
    parPersonne[personneId] = agregerEvenements(
      evenements.filter((e) => e.personneId === personneId),
      periodes,
      filtres.periodicite,
    );
  }

  return {
    periodes,
    periodicite: filtres.periodicite,
    ensemble: agregerEvenements(evenements, periodes, filtres.periodicite),
    parPersonne,
  };
}

export type IndicateursActivite = Awaited<ReturnType<typeof lireIndicateursActivite>>;

/**
 * Les décomptes d'une période, à plat : ce que `lireChiffresFinanciers` porte
 * pour l'explorateur. Un seul total, sans découpage — l'explorateur découpe
 * lui-même en rappelant le service avec un filtre de plus (règle 21).
 */
export type DecompteActivite = {
  coldCalls: number;
  pPlus: number;
  pPlusProspects: number;
  rdv: number;
  rdvProspects: number;
  besoins: number;
  cvEnvoyes: number;
  besoinsShootes: number;
  rt: number;
  rPlus: number;
  dPlus: number;
};

export function decompterActivite(evenements: readonly EvenementActivite[]): DecompteActivite {
  const compter = (indicateur: IndicateurActivite, nature?: NatureCompte) =>
    evenements.filter((e) => e.indicateur === indicateur && (!nature || e.nature === nature)).length;
  return {
    coldCalls: compter("COLD_CALL"),
    pPlus: compter("P_PLUS"),
    pPlusProspects: compter("P_PLUS", "PROSPECT"),
    rdv: compter("RDV"),
    rdvProspects: compter("RDV", "PROSPECT"),
    besoins: compter("BESOIN"),
    cvEnvoyes: compter("SHOOTE"),
    besoinsShootes: new Set(evenements.filter((e) => e.indicateur === "SHOOTE").map((e) => e.besoinId)).size,
    rt: compter("RT"),
    rPlus: compter("R_PLUS"),
    dPlus: compter("D_PLUS"),
  };
}


// -----------------------------------------------------------------------------
//  ETP en mission — la croissance organique (correction du lot 10a)
// -----------------------------------------------------------------------------

/**
 * Les ETP d'une personne, en CENTIÈMES (règle 27) : 100 = un consultant à
 * plein temps.
 */
export type EtpEnMission = {
  /** En mission au dernier jour de la période. */
  etpCentiemes: number;
  salariesCentiemes: number;
  freelancesCentiemes: number;
  /** Ni salarié ni freelance connu : le contrat n'est pas renseigné. */
  nonPrecisesCentiemes: number;
  /** Missions démarrées (D+) dans la période. */
  demarrages: number;
  /** Missions terminées dans la période. */
  fins: number;
};

const ETP_VIDE: EtpEnMission = {
  etpCentiemes: 0,
  salariesCentiemes: 0,
  freelancesCentiemes: 0,
  nonPrecisesCentiemes: 0,
  demarrages: 0,
  fins: 0,
};

/**
 * Le poids d'une mission en ETP, en centièmes : son taux d'occupation s'il
 * est renseigné (un pourcentage, donc déjà des centièmes d'ETP), sinon un
 * plein temps.
 */
export function poidsEtp(tauxOccupation: number | null): number {
  return tauxOccupation ?? 100;
}

/**
 * Salarié ou freelance : ce qui a été PROPOSÉ au consultant d'abord, sa
 * préférence ensuite. « Ouvert aux deux » ne dit rien du contrat signé.
 */
export function natureDuContrat(candidat: {
  propositionContrat: string | null;
  typeContrat: string | null;
}): "SALARIE" | "FREELANCE" | null {
  for (const valeur of [candidat.propositionContrat, candidat.typeContrat]) {
    if (valeur === "SALARIE" || valeur === "FREELANCE") return valeur;
  }
  return null;
}

/**
 * LES ETP EN MISSION, par porteur de mission.
 *
 * EN MISSION AU DERNIER JOUR DE LA PÉRIODE : démarrée (D+) au plus tard ce
 * jour-là, et pas terminée avant. Une mission annulée avant démarrage n'a
 * jamais occupé personne (règle 19) ; une mission « à démarrer » pas encore.
 * Salariés ET freelances : c'est la croissance du groupe qu'on mesure.
 *
 * Compté pour QUI PORTE LA MISSION, comme le D+ : c'est l'ingénieur
 * d'affaires qui fait grandir son périmètre. Le périmètre est celui des
 * CHIFFRES — sans les accès partagés (règle 32).
 *
 * La croissance nette de la période se lit à côté : les D+ moins les fins
 * de mission, en nombre de missions.
 */
export async function lireEtpEnMission(
  perimetre: Perimetre,
  filtres: Pick<FiltresIndicateurs, "debut" | "fin" | "portee" | "agenceId" | "compteIds" | "candidatIds">,
): Promise<{ parPersonne: Map<string | null, EtpEnMission>; ensemble: EtpEnMission }> {
  const debutDuDernierJour = new Date(filtres.fin.getFullYear(), filtres.fin.getMonth(), filtres.fin.getDate());
  const missions = await db.mission.findMany({
    where: {
      ...ACTIF,
      ...filtreMissions(perimetre),
      ...(filtres.portee ? filtreBesoinsParPortee(filtres.portee) : {}),
      ...(filtres.agenceId ? { agenceId: filtres.agenceId } : {}),
      ...(filtres.compteIds ? { compteId: { in: [...filtres.compteIds] } } : {}),
      ...(filtres.candidatIds ? { candidatId: { in: [...filtres.candidatIds] } } : {}),
      statut: { not: "ANNULEE_AVANT_DEMARRAGE" },
      demarrageReelLe: { not: null, lte: filtres.fin },
      // Utile à l'un ou l'autre décompte : en mission à la fin, démarrée ou
      // terminée pendant la période.
      OR: [{ finReelleLe: null }, { finReelleLe: { gte: filtres.debut } }],
    },
    select: {
      proprietaireId: true,
      tauxOccupation: true,
      demarrageReelLe: true,
      finReelleLe: true,
      candidat: { select: { propositionContrat: true, typeContrat: true } },
    },
  });

  const parPersonne = new Map<string | null, EtpEnMission>();
  const ensemble: EtpEnMission = { ...ETP_VIDE };

  for (const mission of missions) {
    const ajouts: Partial<EtpEnMission> = {};
    const enMission = !mission.finReelleLe || mission.finReelleLe >= debutDuDernierJour;
    if (enMission) {
      const poids = poidsEtp(mission.tauxOccupation);
      const nature = natureDuContrat(mission.candidat);
      ajouts.etpCentiemes = poids;
      if (nature === "SALARIE") ajouts.salariesCentiemes = poids;
      else if (nature === "FREELANCE") ajouts.freelancesCentiemes = poids;
      else ajouts.nonPrecisesCentiemes = poids;
    }
    if (mission.demarrageReelLe && mission.demarrageReelLe >= filtres.debut) ajouts.demarrages = 1;
    if (mission.finReelleLe && mission.finReelleLe >= filtres.debut && mission.finReelleLe <= filtres.fin) {
      ajouts.fins = 1;
    }

    const cumul = parPersonne.get(mission.proprietaireId) ?? { ...ETP_VIDE };
    for (const [cle, valeur] of Object.entries(ajouts) as [keyof EtpEnMission, number][]) {
      cumul[cle] += valeur;
      ensemble[cle] += valeur;
    }
    parPersonne.set(mission.proprietaireId, cumul);
  }

  return { parPersonne, ensemble };
}

export function etpVide(): EtpEnMission {
  return { ...ETP_VIDE };
}
