/**
 * =============================================================================
 *  Service — Consultants
 * =============================================================================
 *  Un consultant est un CANDIDAT qui a démarré au moins une mission : il ne
 *  change pas de table, pour que son historique de recrutement reste attaché
 *  (glossaire de docs/VISION.md). Ce service regarde la même fiche sous un
 *  autre angle : où est-il, jusqu'à quand, et quand a-t-il été disponible.
 *
 *  DEUX CLOISONNEMENTS QUI NE SE RESSEMBLENT PAS, et c'est tout l'intérêt de
 *  ce fichier :
 *
 *    1. QUI VOIT LE CONSULTANT est la règle du vivier (17/12/2026, décision
 *       de Louis) : disponible ou en intercontrat, tout le monde ; EN
 *       MISSION, seulement ceux qui le suivent — son porteur, le porteur de
 *       sa mission, leur ligne, et les Founders (`filtreVivier`,
 *       `refusSurPersonne`). Pour un consultant VISIBLE, l'occupation se
 *       calcule sur TOUTES ses missions (règle 19) : un intercontrat juste,
 *       quel que soit le lecteur. Hors de ce périmètre, il n'apparaît plus
 *       du tout — l'occupation ne se partage plus avec l'extérieur.
 *    2. LE DÉTAIL COMMERCIAL est cloisonné (règle 17) : quel client, quel
 *       TJM, quelle marge. Un ingénieur d'affaires ne voit que les missions
 *       de son périmètre.
 *
 *  Et une donnée à part : LE SALAIRE, visible seulement de qui porte la
 *  permission des coûts, dans son périmètre (`visibiliteFinanciere`). Le masque est posé ICI, pas
 *  à l'écran : au lot 6, l'API et l'assistant IA liront les mêmes fiches.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import {
  STATUTS_MISSION_ACTIFS,
  calculerIntercontrats,
  calculerMarge,
  estOccupeLe,
  finQuiFaitFoi,
  joursEntre,
  type Occupation,
} from "@/lib/missions";
import { filtreMissions, filtrePyramide, filtreVivier, type Perimetre } from "@/lib/perimetre";
import { masquerChiffres } from "@/lib/services/missions";
import { contientTexte, nomComplet, rechercheMultiMots } from "@/lib/utils";
import { remunerationDe } from "@/lib/referentiels";
import { schemaCoutSaisi, schemaSalaire } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { echecFicheArchivee } from "@/lib/services/archivage";
import { aLaPermission } from "@/lib/services/droits";
import {
  ficheFinanciereDe,
  MISSIONS_QUI_OCCUPENT,
  refusSurPersonne,
  visibiliteFinanciereDe,
  voitLaFinanceDesMissions,
} from "@/lib/services/visibilite";
import { lireTableDesCouts } from "@/lib/services/couts-consultants";
import { journaliserCreation, journaliserModification, tracerConsultationSalaire } from "@/lib/services/journal";
import { exigerDroitSurFiche, perimetreDe } from "@/lib/services/perimetre";
import type { Candidat, Prisma } from "@/generated/prisma/client";

/**
 * Statuts de mission qui OCCUPENT réellement le consultant. Une mission
 * annulée avant démarrage n'a occupé personne : la compter inventerait une
 * indisponibilité, et ferait disparaître un intercontrat qui a bien eu lieu.
 */
const STATUTS_OCCUPANTS: readonly string[] = ["A_DEMARRER", "EN_COURS", "TERMINEE"];

/**
 * Dates d'occupation d'une mission.
 *
 * Le début est le démarrage RÉEL s'il existe, sinon le prévu : une mission
 * « à démarrer » occupe déjà la personne pour l'avenir, c'est bien pour cela
 * qu'on ne la propose plus ailleurs.
 */
function occupationDe(mission: {
  demarragePrevuLe: Date;
  demarrageReelLe: Date | null;
  finPrevueLe: Date | null;
  finReelleLe: Date | null;
  renouvellements?: readonly { finPrevueLe: Date; signeLe: Date | null }[];
}): Occupation {
  return {
    debut: mission.demarrageReelLe ?? mission.demarragePrevuLe,
    fin: mission.finReelleLe ?? finQuiFaitFoi(mission),
  };
}

// -----------------------------------------------------------------------------
//  Liste
// -----------------------------------------------------------------------------

export type FiltresConsultants = {
  recherche?: string | null;
  /** `true` ne garde que ceux qui ne sont actuellement sur aucune mission. */
  intercontratSeulement?: boolean;
  /**
   * 11/12/2026 : ne garder que ceux d'une société (son CODE). FACULTATIF :
   * la liste reste ouverte à tous (règle 17), le filtre ne fait que
   * restreindre l'affichage à la demande.
   */
  societe?: string | null;
};

/**
 * Les consultants que l'on voit, avec leur occupation du jour.
 *
 * LA LISTE SUIT LE VIVIER (17/12/2026) : un consultant disponible se voit de
 * tous, un consultant EN MISSION seulement de ceux qui le suivent
 * (`filtreVivier`, la règle même des candidats — règle 17). Le détail de ses
 * missions reste cloisonné sur sa fiche.
 */
export async function listerConsultants(filtres: FiltresConsultants, contexte: Contexte, maintenant = new Date()) {
  const perimetre = await perimetreDe(contexte);
  const et: Prisma.CandidatWhereInput[] = [filtreVivier(perimetre)];
  // Par mots (21/12/2026) : « Prénom Nom » trouve le consultant.
  et.push(
    rechercheMultiMots(filtres.recherche, (mot): Prisma.CandidatWhereInput[] => [
      { nom: contientTexte(mot) },
      { prenom: contientTexte(mot) },
      { titre: contientTexte(mot) },
      { competences: contientTexte(mot) },
    ]),
  );
  const avecOccupation = await consultantsAvecOccupation(
    { ...clauseConsultants(filtres.societe), AND: et },
    maintenant,
  );
  return filtres.intercontratSeulement
    ? avecOccupation.filter(compteEnIntercontrat)
    : avecOccupation;
}

/**
 * Qui est consultant. Un consultant reste consultant, même entre deux
 * missions : c'est le statut qui le dit, pas la présence d'une mission en
 * cours.
 */
function clauseConsultants(societe: string | null | undefined): Prisma.CandidatWhereInput {
  return {
    ...ACTIF,
    anonymiseLe: null,
    OR: [{ statut: "CONSULTANT" }, { missions: { some: ACTIF } }],
    ...(societe ? { entite: societe } : {}),
  };
}

/**
 * LES CHIFFRES DE LA PAGE CONSULTANTS, LES MÊMES POUR TOUS (décision de Louis
 * du 17/12/2026, règle 19). Les LIGNES suivent la visibilité du vivier ; le
 * nombre de consultants, ceux en mission, ceux en intercontrat et le taux se
 * calculent sur TOUT le groupe — un Business Manager ne doit pas lire un taux
 * faussé par ce qu'on lui cache. Ce sont des nombres : aucun nom, aucun
 * client ne sort par eux.
 *
 * Même calcul que la liste (`consultantsAvecOccupation`, `compteEnIntercontrat`),
 * sans le filtre du vivier : il n'existe pas de second calcul (règle 21).
 * Seul le filtre « Société », un choix d'affichage identique pour tous, les
 * restreint ; ni la recherche ni « intercontrat seulement » n'y touchent.
 * Personne de connecté : rien.
 */
export async function lireEffectifConsultants(
  filtres: Pick<FiltresConsultants, "societe">,
  contexte: Contexte,
  maintenant = new Date(),
): Promise<EffectifConsultants> {
  if (!contexte.utilisateurId) return effectifDe([]);
  return effectifDe(await consultantsAvecOccupation(clauseConsultants(filtres.societe), maintenant));
}

/**
 * LE TAUX D'INTERCONTRAT, LE SIEN, CELUI DU GROUPE ET PAR SOCIÉTÉ (décision de
 * Louis du 19/12/2026). Une donnée RH, pas une donnée financière : aucun
 * masque, aucun montant (règle 55). UN SEUL CALCUL (règle 21) : les mêmes
 * consultants qu'`lireEffectifConsultants`, lus UNE fois, puis `effectifDe`
 * sur trois découpages :
 *
 *   · SOI — les consultants qu'on SUIT : sa pyramide, ou le porteur d'une de
 *     leurs missions en cours ou à démarrer (comme la ligne d'un consultant
 *     en mission, règle 17), sans les accès partagés — un chiffre ne se
 *     calcule jamais par eux (règle 32) ;
 *   · GROUPE — TOUS les consultants, quel que soit qui regarde : un agrégat,
 *     jamais la somme bornée à son périmètre ;
 *   · PAR SOCIÉTÉ — la société qui porte le consultant (`Candidat.entite`),
 *     sur le même ensemble.
 *
 * Des nombres seulement : ni nom ni client ne sort d'ici. Qui est en
 * intercontrat se lit dans la liste (`?disponibilite=intercontrat`), qui suit
 * le vivier. Personne de connecté : rien.
 */
export async function lireTauxIntercontrat(contexte: Contexte, maintenant = new Date()): Promise<TauxIntercontrat | null> {
  if (!contexte.utilisateurId) return null;
  const perimetre = await perimetreDe(contexte, { partages: false });
  const [tous, suivis, societes] = await Promise.all([
    consultantsAvecOccupation(clauseConsultants(null), maintenant),
    db.candidat.findMany({ where: clauseConsultantsSuivis(perimetre), select: { id: true } }),
    db.societe.findMany({ where: { couvreLeGroupe: false }, orderBy: [{ nom: "asc" }], select: { code: true, nom: true } }),
  ]);
  const ids = new Set(suivis.map((candidat) => candidat.id));
  return {
    soi: effectifDe(tous.filter((consultant) => ids.has(consultant.id))),
    groupe: effectifDe(tous),
    parSociete: societes.map((societe) => ({
      societe: societe.code,
      societeNom: societe.nom,
      effectif: effectifDe(tous.filter((consultant) => consultant.entite === societe.code)),
    })),
  };
}

/**
 * LES CONSULTANTS QU'ON SUIT, écrits UNE fois (« Un seul taux d'intercontrat »,
 * 19/12/2026, règle 21) : sa pyramide (le porteur du consultant), ou le
 * porteur d'une de ses missions en cours ou à démarrer — comme la ligne d'un
 * consultant en mission (règle 17). La carte « Toi » de la page Consultants et
 * la tuile « Intercontrat » du tableau de bord (`lireChiffres`) la lisent
 * toutes deux ; une mission terminée rend le consultant au vivier.
 *
 * `restriction` S'AJOUTE (jamais n'élargit) : la portée du tableau de bord
 * (`entite`, posée sur le consultant ET sur sa mission) et son agence (sur la
 * mission ; la pyramide passe déjà par un périmètre restreint à l'agence).
 */
export function clauseConsultantsSuivis(
  perimetre: Perimetre,
  restriction: { entite?: string; agenceId?: string } = {},
): Prisma.CandidatWhereInput {
  const entite = restriction.entite ? { entite: restriction.entite } : {};
  const agence = restriction.agenceId ? { agenceId: restriction.agenceId } : {};
  return {
    ...clauseConsultants(null),
    AND: [
      {
        OR: [
          { AND: [filtrePyramide(perimetre), entite] },
          {
            missions: {
              some: { ...ACTIF, statut: { in: [...STATUTS_MISSION_ACTIFS] }, ...filtreMissions(perimetre), ...entite, ...agence },
            },
          },
        ],
      },
    ],
  };
}

/**
 * L'EFFECTIF DES CONSULTANTS QU'ON SUIT — le seul calcul du taux
 * d'intercontrat hors de la page Consultants (le tableau de bord). Même
 * occupation (`consultantsAvecOccupation`), même jugement (`effectifDe` :
 * SALARIÉS seulement, « à démarrer » compris) que la carte.
 */
export async function lireEffectifSuivi(
  perimetre: Perimetre,
  restriction: { entite?: string; agenceId?: string } = {},
  maintenant = new Date(),
): Promise<EffectifConsultants> {
  return effectifDe(await consultantsAvecOccupation(clauseConsultantsSuivis(perimetre, restriction), maintenant));
}

export type TauxIntercontrat = {
  soi: EffectifConsultants;
  groupe: EffectifConsultants;
  parSociete: { societe: string; societeNom: string; effectif: EffectifConsultants }[];
};

export type EffectifConsultants = {
  consultants: number;
  enMission: number;
  enIntercontrat: number;
  /** Le taux porte sur les SALARIÉS : un freelance sans mission ne coûte rien. */
  salaries: number;
  tauxIntercontrat: number;
};

/** Fonction pure : ce que la page affiche, à partir des situations calculées. */
export function effectifDe(
  consultants: readonly { situation: SituationConsultant; auTjm: boolean }[],
): EffectifConsultants {
  const enIntercontrat = consultants.filter(compteEnIntercontrat).length;
  const salaries = consultants.filter((consultant) => !consultant.auTjm).length;
  return {
    consultants: consultants.length,
    enMission: consultants.filter((consultant) => consultant.situation === "EN_MISSION").length,
    enIntercontrat,
    salaries,
    tauxIntercontrat: salaries === 0 ? 0 : Math.round((enIntercontrat / salaries) * 100),
  };
}

/** L'occupation du jour des consultants qu'une clause désigne : le seul calcul. */
async function consultantsAvecOccupation(clause: Prisma.CandidatWhereInput, maintenant: Date) {
  const consultants = await db.candidat.findMany({
    where: clause,
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      titre: true,
      seniorite: true,
      typeContrat: true,
      propositionContrat: true,
      localisation: true,
      consultantDepuisLe: true,
      // 11/12/2026 : la société qui le porte.
      entite: true,
      societe: { select: { nom: true } },
      // Pour décider, ligne par ligne, qui peut y DÉPOSER une pièce (audit
      // « moins de clics », ligne 15) : la décision même du service.
      proprietaireId: true,
      proprietaire: { select: { prenom: true, nom: true, ...MANAGER_DU_PORTEUR } },
      sourcePar: { select: { prenom: true, nom: true } },
      missions: {
        where: { ...ACTIF, statut: { in: [...STATUTS_OCCUPANTS] } },
        select: {
          statut: true,
          demarragePrevuLe: true,
          demarrageReelLe: true,
          finPrevueLe: true,
          finReelleLe: true,
          renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
          ...QUI_PORTE,
        },
      },
    },
  });
  const dernieres = await dernieresMissions(consultants.map((consultant) => consultant.id));

  return consultants.map(({ missions, proprietaire, sourcePar, ...consultant }) => {
    const occupations = missions.map(occupationDe);
    const occupe = estOccupeLe(occupations, maintenant);
    const intercontrats = calculerIntercontrats(occupations, maintenant);
    const prisLe = occupe ? null : prochainDebut(occupations, maintenant);
    // Signé sans aucune mission (corrections terrain V1) : son intercontrat
    // court depuis qu'il est consultant, c'est-à-dire depuis le RH+.
    const enCours =
      intercontrats.find((periode) => periode.fin === null) ??
      (occupations.length === 0 && consultant.consultantDepuisLe
        ? {
            debut: consultant.consultantDepuisLe,
            fin: null,
            jours: joursEntre(consultant.consultantDepuisLe, maintenant),
          }
        : null);

    return {
      ...consultant,
      occupe,
      /** Fin d'occupation la plus lointaine, pour savoir quand il se libère. */
      libreLe: occupe ? finLaPlusLointaine(occupations) : null,
      /**
       * Prochain démarrage, pour quelqu'un qui n'est pas encore occupé.
       *
       * SANS CELA, L'ÉCRAN DE STAFFING MENT : un consultant dont la mission
       * démarre dans trois semaines s'affiche « disponible », et on le
       * promet une seconde fois. C'est précisément le double placement que
       * cette liste doit empêcher.
       */
      prisLe,
      /** Intercontrat en cours, s'il y en a un. */
      intercontrat: occupe ? null : enCours,
      situation: situationDuConsultant({
        // « EN MISSION » SEULEMENT APRÈS LE D+ (décision de Louis, 26/11/2026) :
        // une mission dont la date prévue est passée sans D+ reste « à
        // démarrer », et c'est l'alerte de démarrage en retard qui le dit.
        // L'OCCUPATION, elle, compte toujours la mission prévue : c'est ce qui
        // empêche de proposer deux fois la même personne (règle 19).
        enMission: estOccupeLe(
          missions.filter((mission) => mission.demarrageReelLe !== null).map(occupationDe),
          maintenant,
        ),
        aDemarrer: missions.some((mission) => mission.statut === "A_DEMARRER"),
        contrat: consultant.propositionContrat ?? consultant.typeContrat,
      }),
      /** Le démarrage prévu de la prochaine mission à démarrer, même dépassé. */
      demarragePrevuLe: premierDemarragePrevu(missions),
      /** Payé au TJM : sans mission, il ne coûte rien — jamais en intercontrat. */
      auTjm: remunerationDe(consultant.propositionContrat ?? consultant.typeContrat) === "TJM",
      nbMissions: missions.length,
      rattachement: rattachementDe(proprietaire),
      ...origines(proprietaire, missions, dernieres.get(consultant.id) ?? null, sourcePar),
    };
  });
}

/**
 * OÙ EN EST UN CONSULTANT AUJOURD'HUI (corrections terrain V1).
 *
 *   · EN_MISSION   — une mission l'occupe aujourd'hui ;
 *   · A_DEMARRER   — rien aujourd'hui, mais une mission est prévue ;
 *   · INTERCONTRAT — salarié sans mission : il coûte sans rapporter ;
 *   · SANS_MISSION — payé au TJM (freelance, portage) sans mission : il ne
 *     coûte rien, et l'appeler « intercontrat » fausserait le taux.
 *
 * Fonction pure, et la seule à trancher : l'écran et le filtre la lisent.
 */
export type SituationConsultant = "EN_MISSION" | "A_DEMARRER" | "INTERCONTRAT" | "SANS_MISSION";

export function situationDuConsultant(etat: {
  /** Une mission DÉMARRÉE (D+ fait) l'occupe aujourd'hui. */
  enMission: boolean;
  /** Une mission « à démarrer » existe, date prévue passée ou non. */
  aDemarrer: boolean;
  contrat: string | null;
}): SituationConsultant {
  if (etat.enMission) return "EN_MISSION";
  if (etat.aDemarrer) return "A_DEMARRER";
  return remunerationDe(etat.contrat) === "TJM" ? "SANS_MISSION" : "INTERCONTRAT";
}

function premierDemarragePrevu(missions: readonly { statut: string; demarragePrevuLe: Date }[]): Date | null {
  const dates = missions.filter((mission) => mission.statut === "A_DEMARRER").map((mission) => mission.demarragePrevuLe);
  return dates.length === 0 ? null : new Date(Math.min(...dates.map((date) => date.getTime())));
}

/** Un salarié qui ne facture pas aujourd'hui — « à démarrer » compris. */
export function compteEnIntercontrat(consultant: { situation: SituationConsultant; auTjm: boolean }): boolean {
  if (consultant.auTjm) return false;
  return consultant.situation === "INTERCONTRAT" || consultant.situation === "A_DEMARRER";
}

export type ConsultantListe = Awaited<ReturnType<typeof listerConsultants>>[number];

/** La prochaine occupation à venir, s'il y en a une. */
function prochainDebut(occupations: readonly Occupation[], apres: Date): Date | null {
  let prochain: Date | null = null;
  for (const occupation of occupations) {
    if (occupation.debut <= apres) continue;
    if (prochain === null || occupation.debut < prochain) prochain = occupation.debut;
  }
  return prochain;
}

/** `null` dès qu'une occupation n'a pas de fin connue. */
function finLaPlusLointaine(occupations: readonly Occupation[]): Date | null {
  let plusLointaine: Date | null = null;
  for (const occupation of occupations) {
    if (occupation.fin === null) return null;
    if (plusLointaine === null || occupation.fin > plusLointaine) plusLointaine = occupation.fin;
  }
  return plusLointaine;
}

// -----------------------------------------------------------------------------
//  Fiche
// -----------------------------------------------------------------------------

/**
 * La fiche d'un consultant : ses missions passées, en cours et à venir, ses
 * périodes d'intercontrat, et sa rémunération si l'on y a droit.
 *
 * LE DÉTAIL DES MISSIONS EST FILTRÉ PAR PÉRIMÈTRE, mais les PÉRIODES sont
 * toutes comptées : l'intercontrat d'une personne doit être juste, même
 * quand une partie de ses missions appartient à une autre équipe. Le nombre
 * de missions non visibles est annoncé plutôt que passé sous silence.
 */
export async function lireFicheConsultant(id: string, contexte: Contexte, maintenant = new Date()) {
  const lu = await db.candidat.findUnique({
    where: { id },
    include: {
      proprietaire: { select: { id: true, prenom: true, nom: true, ...MANAGER_DU_PORTEUR } },
      leviers: { select: { levier: true } },
      missions: MISSIONS_QUI_OCCUPENT,
    },
  });
  if (!lu) return echecIntrouvable("Ce consultant n'existe plus.");
  if (lu.anonymiseLe) return echec("Cette fiche a été anonymisée.");

  const perimetre = await perimetreDe(contexte);
  // LA RÈGLE DU VIVIER (17/12/2026) : en mission hors de ceux qui le suivent,
  // la fiche se refuse — sans nommer ni le client, ni la fin de la mission.
  const refus = refusSurPersonne(contexte, perimetre, lu);
  if (refus) return refus;
  const { missions: _occupent, ...consultant } = lu;

  const [toutes, visibles] = await Promise.all([
    // TOUTES les missions, réduites à leurs dates : c'est ce qui rend le
    // calcul d'intercontrat juste quel que soit le périmètre de qui regarde.
    db.mission.findMany({
      where: { candidatId: id, ...ACTIF, statut: { in: [...STATUTS_OCCUPANTS] } },
      select: {
        id: true,
        demarragePrevuLe: true,
        demarrageReelLe: true,
        finPrevueLe: true,
        finReelleLe: true,
        renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
      },
    }),
    db.mission.findMany({
      where: { candidatId: id, ...ACTIF, ...filtreMissions(perimetre) },
      orderBy: { demarragePrevuLe: "desc" },
      include: {
        compte: { select: { id: true, nom: true } },
        besoin: { select: { id: true, titre: true } },
        agence: { select: { id: true, nom: true } },
        proprietaire: { select: { id: true, prenom: true, nom: true } },
        renouvellements: { where: ACTIF, select: { finPrevueLe: true, signeLe: true } },
      },
    }),
  ]);

  const occupations = toutes.map(occupationDe);
  const visiblesIds = new Set(visibles.map((mission) => mission.id));

  // Une mission vue par un accès partagé montre le consultant et le client,
  // pas ses chiffres (règle 32) — le même masque que la fiche mission.
  const missions = visibles.map((mission) =>
    masquerChiffres(
      {
        ...mission,
        marge: calculerMarge(mission),
        finQuiFaitFoi: mission.finReelleLe ?? finQuiFaitFoi(mission),
      },
      perimetre,
      contexte,
    ),
  );

  // LE PÉRIMÈTRE COMPTE AUTANT QUE LA PERMISSION (lot 8) : un responsable voit
  // les coûts de SON équipe, pas ceux de l'agence voisine.
  const visibilite = await visibiliteFinanciereDe(contexte);
  // Le porteur de sa mission et sa ligne le voient aussi (point 5).
  const salaireVisible = visibilite.pour(await ficheFinanciereDe(consultant));
  // Un salaire AFFICHÉ laisse une trace (une par jour et par lecteur, règle 19).
  if (salaireVisible && consultant.salaireAnnuelCentimes !== null) {
    await tracerConsultationSalaire(consultant.id, contexte, maintenant);
  }

  return reussite({
    consultant: {
      ...consultant,
      leviers: consultant.leviers.map((levier) => levier.levier),
      // LE MASQUE EST POSÉ ICI, dans le service : l'API et l'assistant IA du
      // lot 6 liront la même fiche, sans passer par un écran.
      salaireAnnuelCentimes: salaireVisible ? consultant.salaireAnnuelCentimes : null,
      // L'ancienne colonne en k€ ne sort jamais : on ne la lit plus.
      salaireAnnuel: null,
    },
    salaireVisible,
    /** À qui il est rattaché : qui le suit, et le manager de celui-ci. */
    rattachement: rattachementDe(consultant.proprietaire),
    /**
     * VOIR N'EST PAS SAISIR (décision de Louis du 02/12/2026) : le porteur de
     * la mission voit le salaire, il ne le saisit pas. Saisir demande la
     * permission des coûts ET le droit sur la fiche du consultant — les
     * mêmes conditions que `renseignerSalaire`, qui revérifie de toute façon.
     */
    peutSaisirSalaire:
      salaireVisible &&
      aLaPermission(contexte, "FINANCE_MODIFIER_COUTS") &&
      (await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", consultant)) === null,
    /**
     * Le COÛT JOURNALIER CALCULÉ (corrections terrain V1, point 4), sous le
     * même masque que le salaire : on ne déduit pas un salaire de son coût.
     * Les paramètres se règlent dans Administration, plus sur la fiche.
     * Depuis le 08/12/2026, un coût est la finance des missions : aux
     * Founders seuls (`voitLaFinanceDesMissions`), même pour qui voit le salaire.
     */
    coutJournalier: salaireVisible && voitLaFinanceDesMissions(contexte)
      ? (await lireTableDesCouts([consultant.id], { personnes: [consultant] })).coutJournalier(consultant.id, { aujourdhui: maintenant })
      : null,
    /** Lot « Variable » : les coûts mensuels saisis à la main, sous le même masque que le salaire. */
    coutsSaisis: salaireVisible && voitLaFinanceDesMissions(contexte)
      ? await db.coutSaisi.findMany({
          where: { candidatId: id },
          orderBy: { mois: "desc" },
          select: { mois: true, coutCentimes: true },
        })
      : [],
    occupe: estOccupeLe(occupations, maintenant),
    intercontrats: calculerIntercontrats(occupations, maintenant),
    /** Missions à venir, en cours et passées, dans le périmètre. */
    missions: {
      aVenir: missions.filter((mission) => mission.statut === "A_DEMARRER"),
      enCours: missions.filter((mission) => mission.statut === "EN_COURS"),
      passees: missions.filter(
        (mission) => mission.statut === "TERMINEE" || mission.statut === "ANNULEE_AVANT_DEMARRAGE",
      ),
    },
    /**
     * Missions portées par une autre équipe. On annonce le NOMBRE plutôt que
     * de faire comme si elles n'existaient pas : un trou inexpliqué dans un
     * parcours est pire qu'une ligne « 2 missions hors de votre périmètre ».
     */
    missionsHorsPerimetre: toutes.filter((mission) => !visiblesIds.has(mission.id)).length,
  });
}

/**
 * Le nom d'un consultant, pour le titre de sa page : sous la MÊME règle que
 * sa fiche (`refusSurPersonne`). Un consultant en mission hors de ceux qui le
 * suivent ne se nomme pas, même dans l'onglet du navigateur.
 */
export async function lireNomConsultant(id: string, contexte: Contexte): Promise<string | null> {
  const lu = await db.candidat.findUnique({
    where: { id },
    select: { prenom: true, nom: true, anonymiseLe: true, proprietaireId: true, missions: MISSIONS_QUI_OCCUPENT },
  });
  if (!lu || lu.anonymiseLe) return null;
  if (refusSurPersonne(contexte, await perimetreDe(contexte), lu)) return null;
  return nomComplet(lu.prenom, lu.nom);
}

export type FicheConsultant = Extract<
  Awaited<ReturnType<typeof lireFicheConsultant>>,
  { succes: true }
>["donnees"];

// -----------------------------------------------------------------------------
//  Écriture — la rémunération
// -----------------------------------------------------------------------------

/**
 * Renseigne la rémunération d'un consultant.
 *
 * Deux garde-fous : le droit de VOIR le salaire (on n'écrit pas ce qu'on ne
 * peut pas lire), et le droit d'écrire sur la fiche. Journalisé comme tout le
 * reste — les montants, eux, sont masqués à la lecture du journal pour qui n'y
 * a pas droit.
 */
export async function renseignerSalaire(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Candidat>> {
  const analyse = schemaSalaire.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // ÉCRIRE UN COÛT N'EST PAS LE VOIR (lot 8) : deux permissions, parce qu'un
  // responsable consulte la marge de son équipe sans négocier les salaires.
  if (!aLaPermission(contexte, "FINANCE_MODIFIER_COUTS")) {
    return echec(
      "Saisir une rémunération demande la permission « saisir les coûts et les TJM d'achat ».",
    );
  }

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.candidat.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce consultant n'existe plus.");
  if (actuel.archiveLe) return echecFicheArchivee("Cette fiche est archivée");
  if (actuel.anonymiseLe) return echec("Cette fiche a été anonymisée.");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", actuel);
  if (refusDroit) return refusDroit;

  const consultant = await db.$transaction(async (transaction) => {
    const modifie = await transaction.candidat.update({
      where: { id },
      data: { salaireAnnuelCentimes: analyse.data.salaireAnnuelCentimes },
    });
    await journaliserModification(transaction, "CANDIDAT", id, actuel, modifie, contexte);
    return modifie;
  });

  return reussite(consultant);
}

/**
 * Le coût employeur d'un mois, saisi à la main faute de paie synchronisée
 * (lot « Variable »). La marge réelle le lit pour les mois que la paie ne
 * couvre pas. Mêmes garde-fous que la rémunération ; une seule ligne par
 * mois, que l'on corrige en la redonnant.
 */
export async function saisirCoutMensuel(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ mois: string }>> {
  const analyse = schemaCoutSaisi.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { mois, cout } = analyse.data;

  if (!aLaPermission(contexte, "FINANCE_MODIFIER_COUTS")) {
    return echec("Saisir un coût demande la permission « saisir les coûts et les TJM d'achat ».");
  }

  const consultant = await db.candidat.findUnique({ where: { id } });
  if (!consultant) return echecIntrouvable("Ce consultant n'existe plus.");
  if (consultant.archiveLe) return echecFicheArchivee("Cette fiche est archivée");
  if (consultant.anonymiseLe) return echec("Cette fiche a été anonymisée.");

  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "CANDIDAT", consultant);
  if (refusDroit) return refusDroit;

  const existante = await db.coutSaisi.findUnique({ where: { candidatId_mois: { candidatId: id, mois } } });
  if (existante?.coutCentimes === cout) return reussite({ mois });

  await db.$transaction(async (transaction) => {
    if (existante) {
      const apres = await transaction.coutSaisi.update({
        where: { id: existante.id },
        data: { coutCentimes: cout, saisiParId: contexte.utilisateurId },
      });
      await journaliserModification(transaction, "COUT_SAISI", existante.id, existante, apres, contexte);
      return;
    }
    const creee = await transaction.coutSaisi.create({
      data: { candidatId: id, mois, coutCentimes: cout, saisiParId: contexte.utilisateurId },
    });
    await journaliserCreation(transaction, "COUT_SAISI", creee.id, contexte);
    await journaliserModification(transaction, "COUT_SAISI", creee.id, {}, creee, contexte);
  });
  return reussite({ mois });
}

// -----------------------------------------------------------------------------
//  D'où vient une personne du vivier (lot 9d, règle 32)
// -----------------------------------------------------------------------------

/** Ce qu'on lit d'une mission pour dire qui a placé quelqu'un, et chez quelle société. */
export const QUI_PORTE = {
  proprietaire: { select: { prenom: true, nom: true } },
  societe: { select: { nom: true } },
} as const;

/** La dernière mission TERMINÉE de chaque personne : là où elle est en intercontrat. */
export async function dernieresMissions(candidatIds: string[]) {
  const missions = await db.mission.findMany({
    where: { candidatId: { in: candidatIds }, statut: "TERMINEE", ...ACTIF },
    orderBy: [{ finReelleLe: { sort: "desc", nulls: "last" } }, { finPrevueLe: "desc" }],
    select: { candidatId: true, ...QUI_PORTE },
  });
  const parCandidat = new Map<string, (typeof missions)[number]>();
  for (const mission of missions) {
    if (!parCandidat.has(mission.candidatId)) parCandidat.set(mission.candidatId, mission);
  }
  return parCandidat;
}

type Porteur = { prenom: string; nom: string } | null;

/** Le manager du porteur : ce qu'il faut relire pour `rattachementDe`. */
const MANAGER_DU_PORTEUR = { responsable: { select: { prenom: true, nom: true } } } as const;

/**
 * À QUI EST RATTACHÉ UN CONSULTANT (17/12/2026) : qui le suit, et le manager
 * de celui-ci — les deux personnes à qui parler. Des noms, jamais une affaire.
 */
export function rattachementDe(
  proprietaire: { prenom: string; nom: string; responsable: Porteur } | null,
): { suiviPar: string | null; manager: string | null } {
  return {
    suiviPar: proprietaire ? nomComplet(proprietaire.prenom, proprietaire.nom) : null,
    manager: proprietaire?.responsable
      ? nomComplet(proprietaire.responsable.prenom, proprietaire.responsable.nom)
      : null,
  };
}
type MissionPortee = { proprietaire: Porteur; societe: { nom: string } };

/**
 * LE VIVIER EST COMMUN AU GROUPE, ET IL DIT D'OÙ VIENT CHACUN (règle 32) :
 * qui l'a sourcé, qui l'a placé, ou chez quelle société et quel ingénieur
 * d'affaires il attend sa prochaine mission. Ce sont des noms, pas des
 * affaires : ni client, ni TJM — juste à qui parler avant de le proposer.
 */
export function origines(
  proprietaire: Porteur,
  missionsEnCours: readonly MissionPortee[],
  derniere: MissionPortee | null,
  sourcePar: Porteur = null,
) {
  const nom = (porteur: Porteur) => (porteur ? nomComplet(porteur.prenom, porteur.nom) : null);
  const enCours = missionsEnCours[0] ?? null;
  return {
    /** Qui SUIT la personne (son porteur). */
    suiviPar: nom(proprietaire),
    /** Qui l'a SOURCÉE (09/12/2026, `sourceParId`) — distinct du porteur. */
    sourcePar: nom(sourcePar),
    placePar: enCours ? nom(enCours.proprietaire) : null,
    placeChez: enCours ? enCours.societe.nom : null,
    intercontratChez:
      !enCours && derniere
        ? { societe: derniere.societe.nom, porteur: nom(derniere.proprietaire) }
        : null,
  };
}
