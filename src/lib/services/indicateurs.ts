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
 *  | RDV        | rendez-vous    | `dateActivite`     | son auteur        |
 *  | planifié   | (toute issue)  |                    |                   |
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
import { filtreBesoinsParPortee, PORTEE_GROUPE, type Portee } from "@/lib/entite";
import {
  filtreBesoins,
  filtreMissions,
  filtrePerimetreAuteur,
  filtrePerimetrePositionnement,
  intersection,
  PERIMETRE_TOTAL,
  type Perimetre,
} from "@/lib/perimetre";
import { bornesPeriode, clePeriode, periodesEntre } from "@/lib/periodes";
import { FAITS_MARQUANTS, remunerationDe, TYPES_CONTRAT, type FaitMarquant, type FiltreNature, type NatureCompte, type PeriodiciteObjectif } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { perimetreDe } from "@/lib/services/perimetre";

/** Les indicateurs qui se COMPTENT (le CA et la marge se mesurent ailleurs). */
export const INDICATEURS_ACTIVITE = [
  "COLD_CALL",
  "P_PLUS",
  // Lot 10b : tout rendez-vous tombé (ou à tomber) dans la période, quelle
  // que soit son issue. Face aux RDV réalisés, il donne le taux de
  // transformation « planifié → effectué » : un annulé ou un non honoré
  // compte ici, jamais là.
  "RDV_PLANIFIE",
  "RDV",
  "BESOIN",
  "SHOOTE",
  "RT",
  "R_PLUS",
  "D_PLUS",
  // Lot 10g : une ouverture de compte (règle 29) comptée ici — à l'endroit
  // unique où elle se compte (règle 21) — pour que le challenge puisse la
  // prendre comme n'importe quel autre indicateur, sans second calcul.
  "OUVERTURE",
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
  /**
   * 09/12/2026 : l'ORIGINE du besoin d'où vient le fait (besoin, CV envoyé,
   * RT, R+, D+), pour le tableau « Par origine ». Absente pour le reste.
   */
  origine?: string | null;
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
 * LES CLAUSES DE CHAQUE INDICATEUR, écrites UNE fois (règle 21 : « un filtre
 * ne s'écrit qu'une fois »). Le décompte, le détail d'une case de la grille
 * et les faits planifiés les relisent : un détail qui filtrerait autrement
 * que son total finirait par afficher « 3 » au-dessus de deux lignes.
 *
 * `periode` est la borne de date propre à chaque indicateur — la date qui le
 * COMPTE (voir le tableau en tête de fichier).
 */
export function clausesIndicateurs(perimetre: Perimetre, filtres: Omit<FiltresIndicateurs, "debut" | "fin">) {
  const besoinsDeLaPortee = filtres.portee ? filtreBesoinsParPortee(filtres.portee) : {};
  const agence = filtres.agenceId ? { agenceId: filtres.agenceId } : {};
  const nature =
    filtres.nature && filtres.nature !== "TOUS" ? { natureCompte: filtres.nature } : {};
  const auteurs = filtrePerimetreAuteur(perimetre);
  // LOT 10b — un échange n'a pas de société à lui : il prend celle de son
  // compte, à défaut celle de son contact. Sans cela, filtrer « Consulting »
  // comptait les cold calls passés pour Mistral par la même personne. Un
  // contact a UNE OU PLUSIEURS sociétés (règle 81) : l'échange sans compte
  // compte pour chacune d'elles, jamais par `entite`, dépréciée.
  const activitesDeLaPortee =
    filtres.portee && filtres.portee !== PORTEE_GROUPE
      ? {
          OR: [
            { compte: { is: { entite: filtres.portee } } },
            { compteId: null, contact: { is: { societes: { some: { societeCode: filtres.portee } } } } },
          ],
        }
      : {};
  // Un filtre restreint, il n'ouvre jamais (règle 21) : sans consultant, un
  // échange ou un besoin ne peut appartenir à « ce consultant » — `id: {in:
  // []}` ne rend rien, ce qui est exact.
  const surLesComptes = filtres.compteIds ? { compteId: { in: [...filtres.compteIds] } } : {};
  const sansConsultant = filtres.candidatIds ? { id: { in: [] as string[] } } : {};
  const surLesConsultants = filtres.candidatIds ? { candidatId: { in: [...filtres.candidatIds] } } : {};
  const besoinDesComptes = filtres.compteIds ? { compteId: { in: [...filtres.compteIds] } } : {};
  const activite = { ...ACTIF, ...auteurs, ...activitesDeLaPortee, ...surLesComptes, ...sansConsultant };
  const positionnement = {
    ...ACTIF,
    ...filtrePerimetrePositionnement(perimetre),
    ...surLesConsultants,
    besoin: { is: { ...ACTIF, ...besoinsDeLaPortee, ...besoinDesComptes } },
  };
  type Borne = { gte: Date; lte: Date };

  return {
    COLD_CALL: (periode: Borne) => ({ ...activite, etapeBusiness: "COLD_CALL", dateActivite: periode }),
    P_PLUS: (periode: Borne) => ({ ...activite, ...nature, etapeBusiness: "P_PLUS", rendezVousPrisLe: periode }),
    RDV_PLANIFIE: (periode: Borne) => ({
      ...activite,
      ...nature,
      etapeBusiness: "P_PLUS",
      dateActivite: periode,
    }),
    RDV: (periode: Borne) => ({
      ...activite,
      ...nature,
      etapeBusiness: "P_PLUS",
      etatRendezVous: "REALISE",
      dateActivite: periode,
    }),
    BESOIN: (periode: Borne) => ({
      ...ACTIF,
      ...filtreBesoins(perimetre),
      ...besoinsDeLaPortee,
      ...besoinDesComptes,
      ...sansConsultant,
      creeLe: periode,
    }),
    SHOOTE: (periode: Borne) => ({ ...positionnement, creeLe: periode }),
    RT: (periode: Borne) => ({ ...positionnement, rtLe: periode }),
    R_PLUS: (periode: Borne) => ({ ...positionnement, rPlusLe: periode }),
    // Lot 10g : qui l'a ouvert, sur la pyramide seule (une ouverture n'a pas
    // de société à elle — règle 29, la sortie des listes de prospection
    // ignore déjà le périmètre, et l'ouverture elle-même se lit « pour qui a
    // fait le D+ », sans filtre de société).
    OUVERTURE: (periode: Borne) => ({
      ouvertLe: periode,
      ...(perimetre.total ? {} : { ouvertParId: { in: [...perimetre.utilisateurIds] } }),
    }),
    D_PLUS: (periode: Borne) => ({
      ...ACTIF,
      ...filtreMissions(perimetre),
      ...besoinsDeLaPortee,
      ...agence,
      ...surLesComptes,
      ...surLesConsultants,
      demarrageReelLe: periode,
    }),
    // LOT 10b — CE QUI EST DÉJÀ PLANIFIÉ, pour les semaines à venir : un
    // rendez-vous pris dont le jour n'est pas passé, une mission « à démarrer »
    // à sa date prévue. Un P+, lui, se date à sa prise : il n'a pas d'avenir.
    RDV_PREVU: (periode: Borne) => ({
      ...activite,
      ...nature,
      etapeBusiness: "P_PLUS",
      etatRendezVous: "PRIS",
      dateActivite: periode,
    }),
    D_PLUS_PREVU: (periode: Borne) => ({
      ...ACTIF,
      ...filtreMissions(perimetre),
      ...besoinsDeLaPortee,
      ...agence,
      ...surLesComptes,
      ...surLesConsultants,
      statut: "A_DEMARRER",
      demarrageReelLe: null,
      demarragePrevuLe: periode,
    }),
  };
}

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
  const clauses = clausesIndicateurs(perimetre, filtres);

  const [coldCalls, rendezVousPris, rendezVousPlanifies, rendezVousRealises, besoins, cvEnvoyes, rt, rPlus, dPlus, ouvertures] =
    await Promise.all([
      db.activite.findMany({
        where: clauses.COLD_CALL(surLaPeriode),
        select: { dateActivite: true, auteurId: true },
      }),
      db.activite.findMany({
        where: clauses.P_PLUS(surLaPeriode),
        select: { rendezVousPrisLe: true, auteurId: true, natureCompte: true },
      }),
      db.activite.findMany({
        where: clauses.RDV_PLANIFIE(surLaPeriode),
        select: { dateActivite: true, auteurId: true, natureCompte: true },
      }),
      db.activite.findMany({
        where: clauses.RDV(surLaPeriode),
        select: { dateActivite: true, auteurId: true, natureCompte: true },
      }),
      db.besoin.findMany({
        where: clauses.BESOIN(surLaPeriode),
        select: { creeLe: true, proprietaireId: true, origine: true },
      }),
      db.positionnement.findMany({
        where: clauses.SHOOTE(surLaPeriode),
        select: { creeLe: true, proprietaireId: true, besoinId: true, besoin: { select: { origine: true } } },
      }),
      db.positionnement.findMany({
        where: clauses.RT(surLaPeriode),
        select: { rtLe: true, proprietaireId: true, besoin: { select: { origine: true } } },
      }),
      db.positionnement.findMany({
        where: clauses.R_PLUS(surLaPeriode),
        select: { rPlusLe: true, proprietaireId: true, besoin: { select: { origine: true } } },
      }),
      db.mission.findMany({
        where: clauses.D_PLUS(surLaPeriode),
        select: { demarrageReelLe: true, proprietaireId: true, besoin: { select: { origine: true } } },
      }),
      db.ouvertureDeCompte.findMany({
        where: clauses.OUVERTURE(surLaPeriode),
        select: { ouvertLe: true, ouvertParId: true },
      }),
    ]);

  return [
    ...coldCalls.flatMap((e) => evenement("COLD_CALL", e.dateActivite, e.auteurId)),
    ...rendezVousPris.flatMap((e) =>
      evenement("P_PLUS", e.rendezVousPrisLe, e.auteurId, { nature: e.natureCompte }),
    ),
    ...rendezVousPlanifies.flatMap((e) =>
      evenement("RDV_PLANIFIE", e.dateActivite, e.auteurId, { nature: e.natureCompte }),
    ),
    ...rendezVousRealises.flatMap((e) =>
      evenement("RDV", e.dateActivite, e.auteurId, { nature: e.natureCompte }),
    ),
    ...besoins.flatMap((e) => evenement("BESOIN", e.creeLe, e.proprietaireId, { origine: e.origine })),
    ...cvEnvoyes.flatMap((e) =>
      evenement("SHOOTE", e.creeLe, e.proprietaireId, { besoinId: e.besoinId, origine: e.besoin.origine }),
    ),
    ...rt.flatMap((e) => evenement("RT", e.rtLe, e.proprietaireId, { origine: e.besoin.origine })),
    ...rPlus.flatMap((e) => evenement("R_PLUS", e.rPlusLe, e.proprietaireId, { origine: e.besoin.origine })),
    ...dPlus.flatMap((e) => evenement("D_PLUS", e.demarrageReelLe, e.proprietaireId, { origine: e.besoin.origine })),
    ...ouvertures.flatMap((e) => evenement("OUVERTURE", e.ouvertLe, e.ouvertParId)),
  ];
}


// -----------------------------------------------------------------------------
//  LE RECRUTEMENT, PAR PERSONNE (tableau de bord par personne, 09/12/2026)
// -----------------------------------------------------------------------------

/**
 * Les étapes du recrutement que le tableau de bord compte, dans l'ordre de
 * l'entonnoir. Décision de Louis du 09/12/2026 : candidats sourcés,
 * entretiens faits, puis CV envoyés → RT → R+ → D+ — vus du côté de qui a
 * RECRUTÉ le candidat.
 */
/** « Salarié », « Freelance »… : le contrat signé, pour le détail d'un RH+. */
function libelleContrat(contrat: string | null): string | null {
  return contrat ? (TYPES_CONTRAT.find((type) => type.valeur === contrat)?.libelle ?? null) : null;
}

export const INDICATEURS_RECRUTEMENT = ["SOURCE", "ENTRETIEN", "CV_ENVOYE", "RT", "R_PLUS", "RH_PLUS"] as const;
export type IndicateurRecrutement = (typeof INDICATEURS_RECRUTEMENT)[number];

/** Un fait du recrutement, daté et attribué à qui l'a fait. */
export type EvenementRecrutement = {
  indicateur: IndicateurRecrutement;
  date: Date;
  /** Qui le compte. `null` pour un candidat sans porteur. */
  personneId: string | null;
  /** La source du CANDIDAT (« LINKEDIN »…) : le tableau « Par source » (09/12/2026). */
  source: string;
  /** Son type d'acquisition (ANNONCE, SOURCING…) : « Par type d'acquisition » (21/12/2026). */
  typeAcquisition: string;
  /**
   * La fiche derrière le fait (09/12/2026) : le DÉTAIL d'une case du bloc
   * Recrutement relit ces mêmes faits, si bien que la case et son détail
   * comptent la même chose. Le nom du candidat n'est montré qu'à qui le voit
   * (`lireDetailTableau`).
   */
  candidatId: string;
  candidat: string;
  /** Le besoin et son client, le niveau d'entretien… */
  precision: string | null;
  /** Le besoin du positionnement : son titre ne se montre qu'à qui le voit. */
  besoinId: string | null;
};

/**
 * LES FAITS DU RECRUTEMENT de la période, attribués à qui les a faits :
 *
 * | Indicateur  | Fiche          | Daté par          | Compté pour                  |
 * |-------------|----------------|-------------------|------------------------------|
 * | Sourcé      | candidat       | `creeLe`          | « Sourcé par » (`sourceParId`)|
 * | Entretien   | entretien      | `dateEntretien`   | qui l'a mené (`intervieweur`)|
 * | CV envoyé   | positionnement | `creeLe`          | le porteur du CANDIDAT       |
 * | RT          | positionnement | `rtLe`            | le porteur du CANDIDAT       |
 * | R+          | positionnement | `rPlusLe`         | le porteur du CANDIDAT       |
 * | RH+         | candidat       | `rhPlusLe`        | le porteur du CANDIDAT       |
 *
 * POURQUOI LE PORTEUR DU CANDIDAT, et non celui du positionnement : côté
 * business, un CV envoyé compte pour qui le suit (`lireEvenementsActivite`) ;
 * côté recrutement, il dit ce que deviennent les candidats que J'AI
 * recrutés. Le porteur d'un candidat ne change pas au démarrage (règle 37).
 * « SOURCÉ » SEUL suit `sourceParId` (décision de Louis du 09/12/2026) : qui
 * a créé la fiche, distinct de qui la suit. Aucune colonne ne dit qui a
 * fait chaque étape d'un positionnement — `etapeParId` (lot I) ne garde que
 * la DERNIÈRE —, d'où le porteur pour les autres étapes.
 *
 * CHAQUE FAIT PORTE LA SOURCE DU CANDIDAT : le tableau « Par source » les
 * regroupe, sans requête à lui (règle 21).
 *
 * LE PÉRIMÈTRE est celui des chiffres (sans accès partagés) : un fait ne
 * compte que si son auteur y est. Un candidat n'a pas de société ; les
 * positionnements et les missions prennent celle de leur besoin, et la
 * PORTÉE ne restreint qu'eux — sourcés, entretiens et RH+ sont au vivier
 * commun.
 *
 * LE RH+, PAS LE D+ (décision de Louis du 09/12/2026 : « le candidat a signé
 * avec nous ») : le bloc Recrutement ne parle que du candidat ; le D+, le
 * démarrage d'une mission, reste au bloc Business. Un candidat ramené avant
 * le RH+ garde sa date (`rhPlusLe`, son ancienneté) mais quitte l'étape :
 * il ne compte plus.
 */
export async function lireEvenementsRecrutement(
  perimetre: Perimetre,
  filtres: Pick<FiltresIndicateurs, "debut" | "fin" | "portee">,
): Promise<EvenementRecrutement[]> {
  const periode = { gte: filtres.debut, lte: filtres.fin };
  const dans = (champ: string) => (perimetre.total ? {} : { [champ]: { in: [...perimetre.utilisateurIds] } });
  const societes = perimetre.total || perimetre.societes === "TOUTES" ? {} : { entite: { in: [...perimetre.societes] } };
  const portee = filtres.portee ? filtreBesoinsParPortee(filtres.portee) : {};
  const candidatsDuPerimetre = { ...ACTIF, ...dans("proprietaireId") };
  const positionnement = {
    ...ACTIF,
    candidat: { is: candidatsDuPerimetre },
    besoin: { is: { ...ACTIF, ...portee, ...societes } },
  };
  const porteurDuCandidat = {
    candidat: { select: { id: true, prenom: true, nom: true, proprietaireId: true, source: true, typeAcquisition: true } },
  } as const;
  const leBesoin = { besoin: { select: { id: true, titre: true, compte: { select: { nom: true } } } } } as const;

  const [sources, entretiens, cvEnvoyes, rt, rPlus, rhPlus] = await Promise.all([
    db.candidat.findMany({
      where: { ...ACTIF, ...dans("sourceParId"), creeLe: periode },
      select: { id: true, prenom: true, nom: true, creeLe: true, sourceParId: true, source: true, typeAcquisition: true },
    }),
    db.entretien.findMany({
      where: { ...ACTIF, ...dans("intervieweurId"), dateEntretien: periode, candidat: { is: ACTIF } },
      select: {
        dateEntretien: true,
        intervieweurId: true,
        niveau: true,
        candidat: { select: { id: true, prenom: true, nom: true, source: true, typeAcquisition: true } },
      },
    }),
    db.positionnement.findMany({ where: { ...positionnement, creeLe: periode }, select: { creeLe: true, ...porteurDuCandidat, ...leBesoin } }),
    db.positionnement.findMany({ where: { ...positionnement, rtLe: periode }, select: { rtLe: true, ...porteurDuCandidat, ...leBesoin } }),
    db.positionnement.findMany({ where: { ...positionnement, rPlusLe: periode }, select: { rPlusLe: true, ...porteurDuCandidat, ...leBesoin } }),
    db.candidat.findMany({
      where: { ...candidatsDuPerimetre, etape: "RH_PLUS", rhPlusLe: periode },
      select: { id: true, prenom: true, nom: true, rhPlusLe: true, proprietaireId: true, source: true, typeAcquisition: true, propositionContrat: true },
    }),
  ]);

  const nomDuCandidat = (c: { prenom: string; nom: string }) => [c.prenom, c.nom].filter(Boolean).join(" ");
  const fait = (
    indicateur: IndicateurRecrutement,
    date: Date | null,
    personneId: string | null,
    candidat: { id: string; prenom: string; nom: string; source: string; typeAcquisition: string },
    precision: string | null = null,
    besoinId: string | null = null,
  ): EvenementRecrutement[] =>
    date
      ? [{ indicateur, date, personneId, source: candidat.source, typeAcquisition: candidat.typeAcquisition, candidatId: candidat.id, candidat: nomDuCandidat(candidat), precision, besoinId }]
      : [];
  const surLeBesoin = (p: { besoin: { id: string; titre: string; compte: { nom: string } } }) =>
    [`${p.besoin.titre} · ${p.besoin.compte.nom}`, p.besoin.id] as const;
  return [
    ...sources.flatMap((c) => fait("SOURCE", c.creeLe, c.sourceParId, c)),
    ...entretiens.flatMap((e) => fait("ENTRETIEN", e.dateEntretien, e.intervieweurId, e.candidat, `EC${e.niveau}`)),
    ...cvEnvoyes.flatMap((p) => fait("CV_ENVOYE", p.creeLe, p.candidat.proprietaireId, p.candidat, ...surLeBesoin(p))),
    ...rt.flatMap((p) => fait("RT", p.rtLe, p.candidat.proprietaireId, p.candidat, ...surLeBesoin(p))),
    ...rPlus.flatMap((p) => fait("R_PLUS", p.rPlusLe, p.candidat.proprietaireId, p.candidat, ...surLeBesoin(p))),
    ...rhPlus.flatMap((c) =>
      fait("RH_PLUS", c.rhPlusLe, c.proprietaireId, c, libelleContrat(c.propositionContrat)),
    ),
  ];
}
/** Un fait marquant : une fiche, une date, et le motif d'une perte. */
export type FaitMarquantBrut = {
  type: FaitMarquant;
  objet: "BESOIN" | "POSITIONNEMENT" | "MISSION" | "COMPTE";
  ficheId: string;
  date: Date;
  motif: string | null;
};

/**
 * LOT 10f — LES FAITS MARQUANTS d'une personne sur une période : R+, D+,
 * nouveaux besoins, ouvertures de compte, RT perdus et besoins perdus ou
 * abandonnés, avec leur motif.
 *
 * R+, D+ et besoins passent par LES MÊMES CLAUSES que le décompte : le point
 * hebdo ne peut pas annoncer « 2 R+ » dans ses chiffres et en lister trois.
 * Les pertes partent des mêmes objets, dans le même périmètre.
 *
 * Une ouverture de compte est annoncée à tous les écrans (règle 30) : elle
 * se lit sans périmètre, pour qui a fait le D+.
 */
export async function lireFaitsMarquants(
  perimetre: Perimetre,
  filtres: { debut: Date; fin: Date; personneId: string },
): Promise<FaitMarquantBrut[]> {
  const periode = { gte: filtres.debut, lte: filtres.fin };
  const clauses = clausesIndicateurs(perimetre, {});
  const porteur = { proprietaireId: filtres.personneId };

  const [rPlus, dPlus, besoins, ouvertures, rtPerdus, besoinsClos] = await Promise.all([
    db.positionnement.findMany({
      where: { ...clauses.R_PLUS(periode), ...porteur },
      select: { id: true, rPlusLe: true },
    }),
    db.mission.findMany({
      where: { ...clauses.D_PLUS(periode), ...porteur },
      select: { id: true, demarrageReelLe: true },
    }),
    db.besoin.findMany({
      where: { ...clauses.BESOIN(periode), ...porteur },
      select: { id: true, creeLe: true },
    }),
    db.ouvertureDeCompte.findMany({
      where: { ouvertParId: filtres.personneId, ouvertLe: periode },
      select: { compteId: true, ouvertLe: true },
    }),
    // Un RT PERDU : le client a vu le candidat, puis l'a refusé.
    db.positionnement.findMany({
      where: { ...clauses.RT({ gte: new Date(0), lte: filtres.fin }), ...porteur, refuseLe: periode },
      select: { id: true, refuseLe: true, motifRefus: true },
    }),
    db.besoin.findMany({
      where: {
        ...clauses.BESOIN({ gte: new Date(0), lte: filtres.fin }),
        ...porteur,
        statut: { in: ["PERDU", "ANNULE"] },
        clotureLe: periode,
      },
      select: { id: true, clotureLe: true, motifCloture: true },
    }),
  ]);

  const faits: FaitMarquantBrut[] = [
    ...rPlus.map((p) => ({ type: "R_PLUS" as const, objet: "POSITIONNEMENT" as const, ficheId: p.id, date: p.rPlusLe!, motif: null })),
    ...dPlus.map((m) => ({ type: "D_PLUS" as const, objet: "MISSION" as const, ficheId: m.id, date: m.demarrageReelLe!, motif: null })),
    ...ouvertures.map((o) => ({ type: "OUVERTURE" as const, objet: "COMPTE" as const, ficheId: o.compteId, date: o.ouvertLe, motif: null })),
    ...besoins.map((b) => ({ type: "BESOIN" as const, objet: "BESOIN" as const, ficheId: b.id, date: b.creeLe, motif: null })),
    ...rtPerdus.map((p) => ({ type: "RT_PERDU" as const, objet: "POSITIONNEMENT" as const, ficheId: p.id, date: p.refuseLe!, motif: p.motifRefus })),
    ...besoinsClos.map((b) => ({ type: "BESOIN_CLOS" as const, objet: "BESOIN" as const, ficheId: b.id, date: b.clotureLe!, motif: b.motifCloture })),
  ];
  // L'ordre de la maquette : les succès d'abord, les pertes ensuite ; dans
  // chaque catégorie, du plus ancien au plus récent.
  const ordre = FAITS_MARQUANTS.map((entree) => entree.valeur as string);
  return faits.sort((a, b) => ordre.indexOf(a.type) - ordre.indexOf(b.type) || a.date.getTime() - b.date.getTime());
}

function evenement(
  indicateur: IndicateurActivite,
  date: Date | null,
  personneId: string | null,
  extra: { nature?: string | null; besoinId?: string | null; origine?: string | null } = {},
): EvenementActivite[] {
  return date
    ? [
        {
          indicateur,
          date,
          personneId,
          nature: (extra.nature as NatureCompte | null | undefined) ?? null,
          besoinId: extra.besoinId ?? null,
          ...(extra.origine !== undefined ? { origine: extra.origine } : {}),
        },
      ]
    : [];
}

/**
 * LOT 10b — Ce qui est DÉJÀ PLANIFIÉ sur la fenêtre : les rendez-vous pris à
 * venir (rangés sous « RDV planifiés ») et les
 * démarrages prévus (sous « D+ »). La grille d'activité les montre dans les
 * semaines à venir, « Ma journée » en tire son agenda à trois semaines.
 *
 * Mêmes clauses que le décompte : un rendez-vous qu'on ne verrait pas dans
 * le passé n'apparaît pas davantage dans l'avenir.
 */
export async function lireEvenementsPlanifies(
  perimetre: Perimetre,
  filtres: FiltresIndicateurs,
): Promise<EvenementActivite[]> {
  const surLaPeriode = { gte: filtres.debut, lte: filtres.fin };
  const clauses = clausesIndicateurs(perimetre, filtres);
  const [rendezVous, demarrages] = await Promise.all([
    db.activite.findMany({
      where: clauses.RDV_PREVU(surLaPeriode),
      select: { dateActivite: true, auteurId: true, natureCompte: true },
    }),
    db.mission.findMany({
      where: clauses.D_PLUS_PREVU(surLaPeriode),
      select: { demarragePrevuLe: true, proprietaireId: true },
    }),
  ]);
  return [
    ...rendezVous.flatMap((e) =>
      evenement("RDV_PLANIFIE", e.dateActivite, e.auteurId, { nature: e.natureCompte }),
    ),
    ...demarrages.flatMap((e) => evenement("D_PLUS", e.demarragePrevuLe, e.proprietaireId)),
  ];
}

/** Une ligne du détail d'une case : quand, chez qui, avec qui, et où cliquer. */
export type LigneDetailIndicateur = {
  date: Date;
  compte: string | null;
  contact: string | null;
  /** Ce qui précise la ligne : le besoin, le consultant. */
  precision: string | null;
  /** Prospect ou client, pour un rendez-vous : l'étiquette figée à la prise. */
  nature: string | null;
  lien: string;
  /** Qui l'a fait (09/12/2026) : le détail d'une carte d'équipe en mêle plusieurs. */
  qui: string | null;
};

/**
 * LOT 10b — Le DÉTAIL d'une case de la grille : les faits d'une personne,
 * pour un indicateur, sur une période. Mêmes clauses que le décompte (le
 * total et son détail comptent la même chose), restreintes à la personne.
 *
 * `planifie` lit l'avenir (rendez-vous pris à venir, démarrages prévus) au
 * lieu du réalisé.
 */
export async function lireDetailIndicateur(
  perimetre: Perimetre,
  filtres: FiltresIndicateurs & {
    indicateur: IndicateurActivite;
    /**
     * Une personne (une case de la grille, une ligne de « Mon équipe »), ou
     * les personnes d'une carte du tableau de bord (09/12/2026).
     */
    personneId: string | readonly string[];
    planifie: boolean;
    /** Le plafond de lignes rendues (50 par défaut) ; le total, lui, se compte ailleurs. */
    limite?: number;
  },
): Promise<LigneDetailIndicateur[]> {
  const periode = { gte: filtres.debut, lte: filtres.fin };
  const clauses = clausesIndicateurs(perimetre, filtres);
  const nom = (personne: { prenom: string | null; nom: string } | null) =>
    personne ? [personne.prenom, personne.nom].filter(Boolean).join(" ") : null;
  const LIMITE = filtres.limite ?? 50;
  const pour: string | { in: string[] } =
    typeof filtres.personneId === "string" ? filtres.personneId : { in: [...filtres.personneId] };
  const qui = { select: { prenom: true, nom: true } } as const;

  const activites = async (where: object, date: "dateActivite" | "rendezVousPrisLe") => {
    const lignes = await db.activite.findMany({
      where: { ...where, auteurId: pour },
      orderBy: { [date]: "asc" },
      take: LIMITE,
      select: {
        id: true,
        dateActivite: true,
        rendezVousPrisLe: true,
        sujet: true,
        natureCompte: true,
        compte: { select: { id: true, nom: true } },
        contact: { select: { id: true, prenom: true, nom: true } },
        auteur: qui,
      },
    });
    return lignes.map((ligne) => ({
      date: (date === "rendezVousPrisLe" ? ligne.rendezVousPrisLe : ligne.dateActivite) ?? ligne.dateActivite,
      compte: ligne.compte?.nom ?? null,
      contact: nom(ligne.contact),
      precision: ligne.sujet,
      nature: ligne.natureCompte,
      lien: ligne.compte
        ? `/comptes/${ligne.compte.id}`
        : ligne.contact
          ? `/contacts/${ligne.contact.id}`
          : "/activites",
      qui: nom(ligne.auteur),
    }));
  };

  const positionnements = async (where: object, date: "creeLe" | "rtLe" | "rPlusLe") => {
    const lignes = await db.positionnement.findMany({
      where: { ...where, proprietaireId: pour },
      orderBy: { [date]: "asc" },
      take: LIMITE,
      select: {
        creeLe: true,
        rtLe: true,
        rPlusLe: true,
        proprietaire: qui,
        candidat: { select: { prenom: true, nom: true } },
        besoin: {
          select: {
            id: true,
            titre: true,
            compte: { select: { nom: true } },
            contact: { select: { prenom: true, nom: true } },
          },
        },
      },
    });
    return lignes.map((ligne) => ({
      date: ligne[date] ?? ligne.creeLe,
      compte: ligne.besoin.compte.nom,
      contact: nom(ligne.besoin.contact),
      precision: `${nom(ligne.candidat)} · ${ligne.besoin.titre}`,
      nature: null,
      lien: `/besoins/${ligne.besoin.id}`,
      qui: nom(ligne.proprietaire),
    }));
  };

  const missions = async (where: object, date: "demarrageReelLe" | "demarragePrevuLe") => {
    const lignes = await db.mission.findMany({
      where: { ...where, proprietaireId: pour },
      orderBy: { [date]: "asc" },
      take: LIMITE,
      select: {
        id: true,
        demarrageReelLe: true,
        demarragePrevuLe: true,
        compte: { select: { nom: true } },
        contact: { select: { prenom: true, nom: true } },
        candidat: { select: { prenom: true, nom: true } },
        proprietaire: qui,
      },
    });
    return lignes.map((ligne) => ({
      date: ligne[date] ?? ligne.demarragePrevuLe,
      compte: ligne.compte.nom,
      contact: nom(ligne.contact),
      precision: nom(ligne.candidat),
      nature: null,
      lien: `/missions/${ligne.id}`,
      qui: nom(ligne.proprietaire),
    }));
  };

  if (filtres.planifie) {
    if (filtres.indicateur === "RDV_PLANIFIE") return activites(clauses.RDV_PREVU(periode), "dateActivite");
    if (filtres.indicateur === "D_PLUS") return missions(clauses.D_PLUS_PREVU(periode), "demarragePrevuLe");
    return [];
  }

  switch (filtres.indicateur) {
    case "COLD_CALL":
      return activites(clauses.COLD_CALL(periode), "dateActivite");
    case "P_PLUS":
      return activites(clauses.P_PLUS(periode), "rendezVousPrisLe");
    case "RDV_PLANIFIE":
      return activites(clauses.RDV_PLANIFIE(periode), "dateActivite");
    case "RDV":
      return activites(clauses.RDV(periode), "dateActivite");
    case "BESOIN": {
      const lignes = await db.besoin.findMany({
        where: { ...clauses.BESOIN(periode), proprietaireId: pour },
        orderBy: { creeLe: "asc" },
        take: LIMITE,
        select: {
          id: true,
          titre: true,
          creeLe: true,
          compte: { select: { nom: true } },
          contact: { select: { prenom: true, nom: true } },
          proprietaire: qui,
        },
      });
      return lignes.map((ligne) => ({
        date: ligne.creeLe,
        compte: ligne.compte.nom,
        contact: nom(ligne.contact),
        precision: ligne.titre,
        nature: null,
        lien: `/besoins/${ligne.id}`,
        qui: nom(ligne.proprietaire),
      }));
    }
    case "SHOOTE":
      return positionnements(clauses.SHOOTE(periode), "creeLe");
    case "RT":
      return positionnements(clauses.RT(periode), "rtLe");
    case "R_PLUS":
      return positionnements(clauses.R_PLUS(periode), "rPlusLe");
    case "D_PLUS":
      return missions(clauses.D_PLUS(periode), "demarrageReelLe");
    case "OUVERTURE": {
      const lignes = await db.ouvertureDeCompte.findMany({
        where: { ...clauses.OUVERTURE(periode), ouvertParId: pour },
        orderBy: { ouvertLe: "asc" },
        take: LIMITE,
        select: { ouvertLe: true, compte: { select: { id: true, nom: true } }, ouvertPar: qui },
      });
      return lignes.map((ligne) => ({
        date: ligne.ouvertLe,
        compte: ligne.compte.nom,
        contact: null,
        precision: null,
        nature: null,
        lien: `/comptes/${ligne.compte.id}`,
        qui: nom(ligne.ouvertPar),
      }));
    }
  }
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
/** Lot 16 : une personne en mission, en centièmes d'ETP — le taux d'occupation n'y entre plus. */
const UNE_PERSONNE = 100;

/**
 * Salarié ou freelance : ce qui a été PROPOSÉ au consultant d'abord, sa
 * préférence ensuite. « Ouvert aux deux » ne dit rien du contrat signé.
 */
export function natureDuContrat(candidat: {
  propositionContrat: string | null;
  typeContrat: string | null;
}): "SALARIE" | "FREELANCE" | null {
  // Le portage compte avec les freelances : il se paie au TJM
  // (`remunerationDe`). « Ouvert aux deux » ne dit toujours rien.
  for (const valeur of [candidat.propositionContrat, candidat.typeContrat]) {
    const remuneration = remunerationDe(valeur);
    if (remuneration === "SALAIRE") return "SALARIE";
    if (remuneration === "TJM") return "FREELANCE";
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
 *
 * LOT 16 (décision de Louis du 07/12/2026) : un ETP est une PERSONNE EN
 * MISSION, en nombre entier — plus de prorata du taux d'occupation, et une
 * personne sur deux missions compte une fois. Le jour mesuré est le dernier
 * de la période, ou AUJOURD'HUI si la période n'est pas finie (`maintenant`)
 * : « combien sont en mission » ne se lit pas dans l'avenir. Les centièmes
 * restent l'unité (règle 27) : une personne = 100.
 */
export async function lireEtpEnMission(
  perimetre: Perimetre,
  filtres: Pick<FiltresIndicateurs, "debut" | "fin" | "portee" | "agenceId" | "compteIds" | "candidatIds"> & {
    maintenant?: Date;
  },
): Promise<{ parPersonne: Map<string | null, EtpEnMission>; ensemble: EtpEnMission }> {
  const jourMesure = filtres.maintenant && filtres.maintenant < filtres.fin ? filtres.maintenant : filtres.fin;
  const debutDuDernierJour = new Date(jourMesure.getFullYear(), jourMesure.getMonth(), jourMesure.getDate());
  const finDuJourMesure = new Date(debutDuDernierJour.getTime());
  finDuJourMesure.setHours(23, 59, 59, 999);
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
      candidatId: true,
      demarrageReelLe: true,
      finReelleLe: true,
      candidat: { select: { propositionContrat: true, typeContrat: true } },
    },
  });

  const parPersonne = new Map<string | null, EtpEnMission>();
  const ensemble: EtpEnMission = { ...ETP_VIDE };
  // Une personne compte UNE fois : pour chaque porteur, et pour l'ensemble.
  const comptes = new Set<string>();
  const comptesEnsemble = new Set<string>();

  for (const mission of missions) {
    const ajouts: Partial<EtpEnMission> = {};
    const enMission =
      mission.demarrageReelLe !== null &&
      mission.demarrageReelLe <= finDuJourMesure &&
      (!mission.finReelleLe || mission.finReelleLe >= debutDuDernierJour);
    const cle = `${mission.proprietaireId ?? ""}|${mission.candidatId}`;
    if (enMission && !comptes.has(cle)) {
      comptes.add(cle);
      const nature = natureDuContrat(mission.candidat);
      ajouts.etpCentiemes = UNE_PERSONNE;
      if (nature === "SALARIE") ajouts.salariesCentiemes = UNE_PERSONNE;
      else if (nature === "FREELANCE") ajouts.freelancesCentiemes = UNE_PERSONNE;
      else ajouts.nonPrecisesCentiemes = UNE_PERSONNE;
    }
    if (mission.demarrageReelLe && mission.demarrageReelLe >= filtres.debut) ajouts.demarrages = 1;
    if (mission.finReelleLe && mission.finReelleLe >= filtres.debut && mission.finReelleLe <= filtres.fin) {
      ajouts.fins = 1;
    }

    const cumul = parPersonne.get(mission.proprietaireId) ?? { ...ETP_VIDE };
    const dejaDansLEnsemble = comptesEnsemble.has(mission.candidatId);
    if (ajouts.etpCentiemes) comptesEnsemble.add(mission.candidatId);
    for (const [cle, valeur] of Object.entries(ajouts) as [keyof EtpEnMission, number][]) {
      cumul[cle] += valeur;
      const personneEnMission = cle !== "demarrages" && cle !== "fins";
      if (!(personneEnMission && dejaDansLEnsemble)) ensemble[cle] += valeur;
    }
    parPersonne.set(mission.proprietaireId, cumul);
  }

  return { parPersonne, ensemble };
}

/**
 * LA CROISSANCE ORGANIQUE (lot « Objectifs : cohérence ») : les ETP en
 * mission au dernier jour de la période, moins ceux de la VEILLE de son
 * premier jour, par porteur de mission. En centièmes d'ETP (règle 27).
 *
 * Deux lectures de `lireEtpEnMission`, la seule qui compte les ETP : une
 * variation recalculée à part (D+ moins fins) dirait autre chose dès qu'un
 * taux d'occupation change en cours de mission. Et parce que c'est une
 * différence de deux niveaux, la croissance de l'année est EXACTEMENT la
 * somme de celles de ses mois — c'est ce qui en fait un flux.
 */
export async function lireCroissanceOrganique(
  perimetre: Perimetre,
  filtres: Pick<FiltresIndicateurs, "debut" | "fin" | "portee">,
): Promise<Map<string | null, number>> {
  const veille = new Date(filtres.debut.getFullYear(), filtres.debut.getMonth(), filtres.debut.getDate() - 1);
  const [avant, apres] = await Promise.all([
    lireEtpEnMission(perimetre, { debut: veille, fin: new Date(veille.getFullYear(), veille.getMonth(), veille.getDate(), 23, 59, 59, 999), portee: filtres.portee }),
    lireEtpEnMission(perimetre, { debut: filtres.debut, fin: filtres.fin, portee: filtres.portee }),
  ]);
  const croissance = new Map<string | null, number>();
  for (const [id, etp] of apres.parPersonne) croissance.set(id, etp.etpCentiemes);
  for (const [id, etp] of avant.parPersonne) croissance.set(id, (croissance.get(id) ?? 0) - etp.etpCentiemes);
  return croissance;
}

export function etpVide(): EtpEnMission {
  return { ...ETP_VIDE };
}

// -----------------------------------------------------------------------------
//  Lot 10e — les chiffres du sourcing de la semaine
// -----------------------------------------------------------------------------

/** Les échanges qui comptent comme un contact RÉEL avec un candidat. */
export const TYPES_ECHANGE_SOURCING = ["APPEL", "SMS", "EMAIL", "LINKEDIN", "VISIO", "ENTRETIEN"] as const;

/**
 * « Mon sourcing » de la semaine, pour la colonne de droite du sourcing
 * éclair. LA SEMAINE EST CELLE DE LA GRILLE D'ACTIVITÉ — du lundi au
 * dimanche, `clePeriode` et `bornesPeriode`, les mêmes fonctions — pour qu'un
 * chiffre ne change pas d'un écran à l'autre. Définitions : `docs/VISION.md`,
 * section 4 bis.
 *
 *   · échanges : appels, SMS, emails… que J'AI consignés sur un candidat ;
 *   · entretiens : les EC que J'AI menés ;
 *   · RT issus du sourcing : les RT posés cette semaine — par n'importe qui —
 *     sur des candidats que JE suis. C'est ce que mon sourcing a rapporté.
 */
export async function lireStatsSourcing(contexte: Contexte, maintenant: Date = new Date()) {
  const { debut, fin } = bornesPeriode(clePeriode(maintenant, "SEMAINE"), "SEMAINE");
  const moi = contexte.utilisateurId;
  if (!moi) return { debut, fin, echanges: 0, entretiens: 0, rtIssusDuSourcing: 0 };

  const dansLaSemaine = { gte: debut, lte: fin };
  const [echanges, entretiens, rtIssusDuSourcing] = await Promise.all([
    db.activite.count({
      where: {
        ...ACTIF,
        auteurId: moi,
        candidatId: { not: null },
        type: { in: [...TYPES_ECHANGE_SOURCING] },
        dateActivite: dansLaSemaine,
      },
    }),
    db.entretien.count({ where: { ...ACTIF, intervieweurId: moi, dateEntretien: dansLaSemaine } }),
    db.positionnement.count({
      where: { ...ACTIF, rtLe: dansLaSemaine, candidat: { proprietaireId: moi } },
    }),
  ]);
  return { debut, fin, echanges, entretiens, rtIssusDuSourcing };
}

// -----------------------------------------------------------------------------
//  Lot K : les compteurs des célébrations
// -----------------------------------------------------------------------------

/**
 * Les R+ d'une société sur une période — le compteur « R+ du mois » de
 * l'annonce. La MÊME clause que la grille (règle 21), sur toute la société :
 * l'annonce part à toute l'équipe, et un compteur qui dépendrait de qui le
 * lit afficherait deux nombres pour le même R+.
 */
export async function compterRPlusDeLaSociete(entite: string, periode: { gte: Date; lte: Date }): Promise<number> {
  const clauses = clausesIndicateurs(PERIMETRE_TOTAL, { portee: entite as Portee });
  return db.positionnement.count({ where: clauses.R_PLUS(periode) });
}

/** Les comptes ouverts par une société sur une période — « Comptes ouverts cette année ». */
export async function compterOuverturesDeLaSociete(entite: string, periode: { gte: Date; lte: Date }): Promise<number> {
  const clauses = clausesIndicateurs(PERIMETRE_TOTAL, {});
  return db.ouvertureDeCompte.count({ where: { ...clauses.OUVERTURE(periode), compte: { is: { entite } } } });
}

/**
 * LES MISSIONS QUI OUVRENT UN COMPTE AU R+ (décision de Louis du 08/12/2026) :
 * toutes, SAUF celles annulées avant démarrage — un R+ qui n'a pas abouti
 * n'a ouvert personne, et le compte reste « à ouvrir ». Écrite une fois, pour
 * la célébration (`ouvertureAuRPlus`, `annonces-rplus.ts`) et son compteur.
 */
export const MISSION_QUI_OUVRE_LE_COMPTE = { statut: { not: "ANNULEE_AVANT_DEMARRAGE" } } as const;

/**
 * Les comptes OUVERTS AU R+ par une société sur une période — « Comptes
 * ouverts cette année » de la célébration d'ouverture (décision de Louis du
 * 08/12/2026 : l'ouverture se célèbre au premier R+, plus au D+). Un compte
 * compte l'année de sa PREMIÈRE mission NON ANNULÉE — une mission naît au R+
 * (règle 18) —, sauf s'il était client avant le CRM. Le même nombre pour tous
 * les lecteurs. L'indicateur « Ouvertures » des tableaux de bord et la prime
 * du variable restent au D+ (`compterOuverturesDeLaSociete`, règle 39).
 */
export async function compterOuverturesAuRPlusDeLaSociete(entite: string, periode: { gte: Date; lte: Date }): Promise<number> {
  const premieres = await db.mission.groupBy({
    by: ["compteId"],
    where: { ...MISSION_QUI_OUVRE_LE_COMPTE, compte: { is: { entite, dejaClientAvantCrm: false } } },
    _min: { creeLe: true },
  });
  return premieres.filter((ligne) => {
    const premiere = ligne._min.creeLe;
    return premiere !== null && premiere >= periode.gte && premiere <= periode.lte;
  }).length;
}
