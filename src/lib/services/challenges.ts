/**
 * =============================================================================
 *  Service — Challenge (lot 10g)
 * =============================================================================
 *  UN CLASSEMENT COMMERCIAL, RIEN DE PLUS : aucun score n'est stocké ici tant
 *  que le challenge tourne — il se lit à la demande dans `indicateurs.ts` et
 *  `pilotage.ts` (règle 21). À la clôture, une seule ligne par cible est
 *  figée (`ChallengeClassementFige`) et ne bouge plus (règle 20).
 *
 *  LE CLASSEMENT EST LE MÊME POUR TOUS : il se calcule sur l'ensemble des
 *  participants, quel que soit le lecteur. SEULES LES VALEURS financières
 *  sont masquées — jamais le rang, jamais la barre relative — selon le droit
 *  financier du lecteur ET son périmètre sur la cible. Pour cette raison, les
 *  scores sont TOUJOURS calculés avec un contexte « système », qui voit tout,
 *  puis masqués pour le contexte RÉEL avant de sortir du service.
 *
 *  LE CA FACTURÉ N'EST GARDÉ PAR AUCUNE PERMISSION AUJOURD'HUI (vérifié dans
 *  `droits.ts`) : les tableaux de bord financiers sont ouverts à tout le
 *  monde (règle 21), et seul le périmètre le borne. Un challenge sur le CA
 *  suit donc la même règle : masqué par périmètre seul. La marge, elle, suit
 *  `FINANCE_VOIR_COUTS` (règle 19), comme partout ailleurs.
 * =============================================================================
 */

import { endOfDay, subDays } from "date-fns";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  agregerDetailEquipe,
  agregerEquipe,
  baremeValide,
  challengeFinancier,
  classerAvecExAequo,
  evolutionDesPlaces,
  totalPoints,
  type BaremeIndicateur,
  type LigneClassement,
  type ScorePourClassement,
} from "@/lib/challenges";
import { cleJour, dateDeCle } from "@/lib/periodes";
import { PORTEE_GROUPE } from "@/lib/entite";
import { typeConnecteurFacturation, typeConnecteurPaie } from "@/lib/finance/source";
import { type IndicateurChallenge } from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { JOINDRE_LIENS } from "@/lib/journal";
import {
  schemaBrancheChallenge,
  schemaChallenge,
  schemaVisibiliteChallenge,
} from "@/lib/validations";
import {
  contexteSysteme,
  echec,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission, peutVoirCouts } from "@/lib/services/droits";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";
import { lireEvenementsActivite } from "@/lib/services/indicateurs";
import { lireChiffresFinanciers, SANS_ACTIVITE } from "@/lib/services/pilotage";
import { descendanceDe, perimetreDe } from "@/lib/services/perimetre";
import { choisirSocietePorteuse } from "@/lib/services/societes";
import { perimetreDesUtilisateurs, type Perimetre } from "@/lib/perimetre";

// -----------------------------------------------------------------------------
//  Un contexte qui voit tout, pour calculer les scores VRAIS (jamais exposé
//  tel quel : le masquage s'applique APRÈS, pour le contexte du lecteur réel)
// -----------------------------------------------------------------------------
//  Disponibilité des données financières (règle 26) — jamais un calcul
//  approximatif à la place d'une source qui n'existe pas.
// -----------------------------------------------------------------------------

const MESSAGE_FINANCE_INDISPONIBLE =
  "Disponible quand les données financières seront branchées (Qonto/Pennylane pour le CA, Payfit pour la marge).";

/** `true` si l'indicateur choisi peut vraiment se calculer, selon ce qui est branché. */
function financeDisponiblePour(indicateur: IndicateurChallenge): boolean {
  if (indicateur === "CA") return typeConnecteurFacturation() !== "aucun";
  if (indicateur === "MARGE") return typeConnecteurFacturation() !== "aucun" && typeConnecteurPaie() !== "aucun";
  return true;
}

function verifierDisponibiliteFinanciere(bareme: readonly BaremeIndicateur[]): EchecService | null {
  const indisponible = bareme.find((b) => !financeDisponiblePour(b.indicateur));
  if (!indisponible) return null;
  return echec(MESSAGE_FINANCE_INDISPONIBLE, { bareme: [MESSAGE_FINANCE_INDISPONIBLE] });
}

// -----------------------------------------------------------------------------
//  Lecture d'une fiche, avec son barème et ses cibles
// -----------------------------------------------------------------------------

type CibleBrute = {
  cibleType: "UTILISATEUR" | "EQUIPE";
  cibleId: string;
  cibleNom: string;
  membres: string[];
};

async function chargerChallenge(id: string) {
  return db.challenge.findUnique({
    where: { id },
    include: {
      indicateurs: true,
      equipes: { include: { membres: { include: { utilisateur: { select: { prenom: true, nom: true } } } } } },
      participants: { include: { utilisateur: { select: { prenom: true, nom: true } } } },
    },
  });
}

type ChallengeCharge = NonNullable<Awaited<ReturnType<typeof chargerChallenge>>>;

function cibles(challenge: ChallengeCharge): CibleBrute[] {
  if (challenge.mode === "EQUIPE") {
    return challenge.equipes.map((equipe) => ({
      cibleType: "EQUIPE" as const,
      cibleId: equipe.id,
      cibleNom: equipe.nom,
      membres: equipe.membres.map((m) => m.utilisateurId),
    }));
  }
  return challenge.participants.map((participant) => ({
    cibleType: "UTILISATEUR" as const,
    cibleId: participant.utilisateurId,
    cibleNom: nomComplet(participant.utilisateur.prenom, participant.utilisateur.nom),
    membres: [participant.utilisateurId],
  }));
}

function baremeDe(challenge: ChallengeCharge): BaremeIndicateur[] {
  return challenge.indicateurs.map((i) => ({
    indicateur: i.indicateur as IndicateurChallenge,
    points: i.points,
    prospectsSeulement: i.prospectsSeulement,
  }));
}

/** Les bornes de calcul : début fixé, fin au moment demandé (ou la fin de période si elle est dépassée). */
function bornesDeCalcul(challenge: ChallengeCharge, jusqua: Date): { debut: Date; fin: Date } {
  const debut = dateDeCle(challenge.periodeDebut);
  const finPeriode = challenge.periodeFin ? endOfDay(dateDeCle(challenge.periodeFin)) : null;
  const fin = finPeriode && finPeriode < jusqua ? finPeriode : jusqua;
  return { debut, fin };
}

// -----------------------------------------------------------------------------
//  Calcul des scores VRAIS (contexte système), pour une fenêtre donnée
// -----------------------------------------------------------------------------

type ScoreAvecMembres = ScorePourClassement & { membres: string[] };

async function calculerScores(
  bareme: readonly BaremeIndicateur[],
  cibles: readonly CibleBrute[],
  fenetre: { debut: Date; fin: Date },
): Promise<ScoreAvecMembres[]> {
  const financier = challengeFinancier(bareme);
  const tousMembres = [...new Set(cibles.flatMap((c) => c.membres))];
  if (tousMembres.length === 0) return [];

  if (financier) {
    const indicateur = bareme[0].indicateur;
    const contexte = contexteSysteme();
    const parMembre = new Map(
      await Promise.all(
        tousMembres.map(async (membreId) => {
          const chiffres = await lireChiffresFinanciers(
            { portee: PORTEE_GROUPE, utilisateurIds: [membreId], du: fenetre.debut, au: fenetre.fin },
            contexte,
            undefined,
            SANS_ACTIVITE,
          );
          const valeur = indicateur === "CA" ? chiffres.caFactureHtCentimes : (chiffres.margeReelleCentimes ?? 0);
          return [membreId, valeur] as const;
        }),
      ),
    );
    return cibles.map((cible) => {
      const valeurs = cible.membres.map((m) => parMembre.get(m) ?? 0);
      const valeur =
        cible.cibleType === "UTILISATEUR" ? (valeurs[0] ?? 0) : agregerEquipe(valeurs, "TOTAL");
      return {
        cibleId: cible.cibleId,
        cibleType: cible.cibleType,
        cibleNom: cible.cibleNom,
        valeur,
        detail: { [indicateur]: valeur },
        membres: cible.membres,
      };
    });
  }

  // Non financier : UN SEUL appel pour tous les membres (règle 21 — un seul
  // endroit compte, et c'est `indicateurs.ts`), puis une réduction locale.
  const evenements = await lireEvenementsActivite(perimetreDesUtilisateurs(tousMembres), {
    debut: fenetre.debut,
    fin: fenetre.fin,
  });
  const indicateursDuBareme = new Set(bareme.map((b) => b.indicateur));
  const prospectsSeulement = new Map(bareme.map((b) => [b.indicateur, b.prospectsSeulement]));

  const parMembre = new Map<string, Record<string, number>>();
  for (const membreId of tousMembres) {
    parMembre.set(membreId, Object.fromEntries([...indicateursDuBareme].map((i) => [i, 0])));
  }
  for (const e of evenements) {
    if (!e.personneId || !indicateursDuBareme.has(e.indicateur as IndicateurChallenge)) continue;
    if (prospectsSeulement.get(e.indicateur as IndicateurChallenge) && e.nature !== "PROSPECT") continue;
    const compteur = parMembre.get(e.personneId);
    if (!compteur) continue;
    compteur[e.indicateur] = (compteur[e.indicateur] ?? 0) + 1;
  }

  return cibles.map((cible) => {
    const detailsMembres = cible.membres.map((m) => parMembre.get(m) ?? {});
    const detail =
      cible.cibleType === "UTILISATEUR"
        ? (detailsMembres[0] ?? {})
        : agregerDetailEquipe(detailsMembres, "TOTAL");
    return {
      cibleId: cible.cibleId,
      cibleType: cible.cibleType,
      cibleNom: cible.cibleNom,
      valeur: totalPoints(detail, bareme),
      detail,
      membres: cible.membres,
    };
  });
}

/**
 * Mode équipe, calcul MOYENNE : à refaire après coup sur le détail, puisque
 * `calculerScores` additionne toujours (il ne connaît pas encore le mode de
 * calcul au moment où il interroge chaque membre). Appelée seulement en mode
 * EQUIPE.
 */
function appliquerCalculEquipe(
  scores: ScoreAvecMembres[],
  cibles: readonly CibleBrute[],
  calcul: "TOTAL" | "MOYENNE",
  bareme: readonly BaremeIndicateur[],
  financier: boolean,
): ScoreAvecMembres[] {
  if (calcul === "TOTAL") return scores;
  // En MOYENNE, on ne peut pas diviser un total déjà fait sans perdre la
  // trace du nombre de membres : on retrouve ce nombre via `cibles`.
  const effectifs = new Map(cibles.map((c) => [c.cibleId, c.membres.length || 1]));
  return scores.map((score) => {
    const effectif = effectifs.get(score.cibleId) ?? 1;
    if (financier) {
      return { ...score, valeur: Math.round(score.valeur / effectif), detail: Object.fromEntries(Object.entries(score.detail).map(([k, v]) => [k, Math.round(v / effectif)])) };
    }
    const detail = Object.fromEntries(Object.entries(score.detail).map(([k, v]) => [k, Math.round(v / effectif)]));
    return { ...score, valeur: totalPoints(detail, bareme), detail };
  });
}

/**
 * LES BONUS ET MALUS MANUELS (18/12/2026) : la somme, par participant, de ses
 * ajustements en vigueur à la fin de la fenêtre — posés avant, pas retirés
 * avant. Le J-7 du classement les voit donc comme ils étaient il y a sept jours.
 */
async function ajustementsParParticipant(challengeId: string, fin: Date): Promise<Map<string, number>> {
  const lignes = await db.ajustementChallenge.groupBy({
    by: ["utilisateurId"],
    where: { challengeId, creeLe: { lte: fin }, OR: [{ archiveLe: null }, { archiveLe: { gt: fin } }] },
    _sum: { points: true },
  });
  return new Map(lignes.map((ligne) => [ligne.utilisateurId, ligne._sum.points ?? 0]));
}

async function classementVrai(
  challenge: ChallengeCharge,
  fenetre: { debut: Date; fin: Date },
): Promise<(LigneClassement & { membres: string[] })[]> {
  const bareme = baremeDe(challenge);
  const toutesLesCibles = cibles(challenge);
  const financier = challengeFinancier(bareme);
  let scores = await calculerScores(bareme, toutesLesCibles, fenetre);
  if (challenge.mode === "EQUIPE") {
    scores = appliquerCalculEquipe(
      scores,
      toutesLesCibles,
      (challenge.calculEquipe as "TOTAL" | "MOYENNE" | null) ?? "TOTAL",
      bareme,
      financier,
    );
  }
  // LE TOTAL = LES POINTS COMPTÉS + LES AJUSTEMENTS (18/12/2026). Le calcul
  // ci-dessus ne change pas ; une équipe reçoit ceux de ses membres. Un
  // challenge financier n'en a pas (`ajouterAjustementChallenge` refuse).
  if (!financier) {
    const ajustements = await ajustementsParParticipant(challenge.id, fenetre.fin);
    if (ajustements.size > 0) {
      scores = scores.map((score) => ({
        ...score,
        valeur: score.valeur + score.membres.reduce((somme, membre) => somme + (ajustements.get(membre) ?? 0), 0),
      }));
    }
  }
  return classerAvecExAequo(scores) as (LigneClassement & { membres: string[] })[];
}

// -----------------------------------------------------------------------------
//  Visibilité et masquage pour le lecteur RÉEL
// -----------------------------------------------------------------------------

async function estParticipant(challengeId: string, utilisateurId: string): Promise<boolean> {
  const [participant, membre] = await Promise.all([
    db.challengeParticipant.findUnique({ where: { challengeId_utilisateurId: { challengeId, utilisateurId } } }),
    db.challengeEquipeMembre.findUnique({ where: { challengeId_utilisateurId: { challengeId, utilisateurId } } }),
  ]);
  return Boolean(participant || membre);
}

async function peutVoirChallenge(challenge: { id: string; visibilite: string }, contexte: Contexte): Promise<boolean> {
  if (aLaPermission(contexte, "GERER_CHALLENGES")) return true;
  if (challenge.visibilite !== "PUBLIC") return false;
  if (!contexte.utilisateurId) return false;
  return estParticipant(challenge.id, contexte.utilisateurId);
}

function cibleDansLePerimetre(membres: readonly string[], perimetre: Perimetre): boolean {
  if (perimetre.total) return true;
  return membres.every((m) => perimetre.utilisateurIds.includes(m));
}

export type LigneChallengeAffichee = {
  rang: number;
  cibleType: "UTILISATEUR" | "EQUIPE";
  cibleId: string;
  cibleNom: string;
  /** `null` quand le droit financier ou le périmètre masque la valeur. */
  valeur: number | null;
  detail: Record<string, number> | null;
  /** Position relative au premier, TOUJOURS envoyée (ne révèle pas le montant). */
  pct: number;
  /** Écart de rang vs J-7, `null` si non applicable (challenge clos, ou trop jeune). */
  evolution: number | null;
};

export type ClassementChallenge = {
  challenge: {
    id: string;
    nom: string;
    visibilite: string;
    mode: string;
    entite: string;
    recompense: string | null;
    periodeType: string;
    periodeDebut: string;
    periodeFin: string | null;
    clos: boolean;
  };
  financier: boolean;
  indicateur: IndicateurChallenge | null;
  /** Posé quand la source financière de l'indicateur n'est pas (ou plus) branchée. */
  indisponible: string | null;
  classement: LigneChallengeAffichee[];
  /**
   * Les bonus et malus manuels en vigueur, avec leur motif : VISIBLES de tous
   * ceux qui voient le challenge — pas de bonus opaque (18/12/2026).
   */
  ajustements: AjustementAffiche[];
  /** Les personnes qui peuvent recevoir un bonus ou un malus (membres d'équipe compris). */
  participants: { id: string; nom: string }[];
};

export type AjustementAffiche = {
  id: string;
  utilisateurId: string;
  participant: string;
  points: number;
  motif: string;
  creeLe: Date;
};

function participantsDe(challenge: ChallengeCharge): { id: string; nom: string }[] {
  const personnes =
    challenge.mode === "EQUIPE"
      ? challenge.equipes.flatMap((equipe) => equipe.membres.map((m) => ({ id: m.utilisateurId, nom: nomComplet(m.utilisateur.prenom, m.utilisateur.nom) })))
      : challenge.participants.map((p) => ({ id: p.utilisateurId, nom: nomComplet(p.utilisateur.prenom, p.utilisateur.nom) }));
  return personnes.sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

async function lireAjustementsAffiches(challengeId: string): Promise<AjustementAffiche[]> {
  const lignes = await db.ajustementChallenge.findMany({
    where: { challengeId, archiveLe: null },
    orderBy: [{ creeLe: "desc" }, { id: "asc" }],
    include: { utilisateur: { select: { prenom: true, nom: true } } },
  });
  return lignes.map((ligne) => ({
    id: ligne.id,
    utilisateurId: ligne.utilisateurId,
    participant: nomComplet(ligne.utilisateur.prenom, ligne.utilisateur.nom),
    points: ligne.points,
    motif: ligne.motif,
    creeLe: ligne.creeLe,
  }));
}

function masquerLigne(
  ligne: LigneClassement & { membres: string[] },
  financier: boolean,
  droitFinancier: boolean,
  perimetreLecteur: Perimetre,
  max: number,
): LigneChallengeAffichee {
  const pct = max > 0 ? Math.round((Math.max(ligne.valeur, 0) / max) * 100) : 0;
  const visible = !financier || (droitFinancier && cibleDansLePerimetre(ligne.membres, perimetreLecteur));
  return {
    rang: ligne.rang,
    cibleType: ligne.cibleType,
    cibleId: ligne.cibleId,
    cibleNom: ligne.cibleNom,
    valeur: visible ? ligne.valeur : null,
    detail: visible ? ligne.detail : null,
    pct,
    evolution: null,
  };
}

// -----------------------------------------------------------------------------
//  Clôture — déclenchée par une LECTURE, jamais par un minuteur (règle 20)
// -----------------------------------------------------------------------------

/**
 * Fige le classement si l'échéance est passée et qu'il ne l'est pas déjà.
 * ACTION SYSTÈME : elle fonctionne même en mode « voir comme » (elle n'est
 * l'action de personne — origine SYSTEME, pas celle de qui lit), et elle est
 * IDEMPOTENTE PAR LA BASE (`clotureLe IS NULL` dans la même transaction que
 * l'écriture, plus la contrainte d'unicité sur le classement figé) : deux
 * lectures simultanées après l'échéance ne figent qu'UNE fois.
 *
 * Rend `null` si rien n'avait à être figé (pas encore échu, déjà figé, ou
 * figé entre-temps par une lecture concurrente) : l'appelant relit alors les
 * lignes déjà posées.
 */
export async function figerChallengeSiEcheance(
  challengeId: string,
  maintenant: Date,
): Promise<{ figeLe: Date } | null> {
  const challenge = await chargerChallenge(challengeId);
  if (!challenge || challenge.clotureLe || !challenge.periodeFin) return null;
  const echeance = endOfDay(dateDeCle(challenge.periodeFin));
  if (maintenant < echeance) return null;

  const classement = await classementVrai(challenge, { debut: dateDeCle(challenge.periodeDebut), fin: echeance });
  const financier = challengeFinancier(baremeDe(challenge));

  const resultat = await db.$transaction(async (tx) => {
    const maj = await tx.challenge.updateMany({
      where: { id: challengeId, clotureLe: null },
      data: { clotureLe: echeance },
    });
    // Quelqu'un d'autre a déjà figé entre notre lecture et notre écriture :
    // on n'insère rien — la contrainte d'unicité nous protégerait de toute
    // façon, mais la condition évite même d'essayer.
    if (maj.count === 0) return null;

    for (const ligne of classement) {
      await tx.challengeClassementFige.create({
        data: {
          challengeId,
          rang: ligne.rang,
          cibleType: ligne.cibleType,
          cibleId: ligne.cibleId,
          cibleNom: ligne.cibleNom,
          points: financier ? null : ligne.valeur,
          valeurCentimes: financier ? ligne.valeur : null,
          details: {
            create: Object.entries(ligne.detail).map(([indicateur, valeur]) => ({ indicateur, valeur })),
          },
        },
      });
    }

    await journaliserModification(
      tx,
      "CHALLENGE",
      challengeId,
      { clotureLe: null },
      { clotureLe: echeance },
      contexteSysteme(),
    );

    return { figeLe: echeance };
  });

  return resultat;
}

async function lireClassementFige(challenge: ChallengeCharge): Promise<(LigneClassement & { membres: string[] })[]> {
  const lignes = await db.challengeClassementFige.findMany({
    where: { challengeId: challenge.id },
    include: { details: true },
    orderBy: { rang: "asc" },
  });
  const financier = challengeFinancier(baremeDe(challenge));
  // Les membres d'une équipe figée se retrouvent via ses lignes : la
  // composition de l'équipe ne change plus après coup, mais le masquage
  // (droit + périmètre du LECTEUR) continue de s'appliquer, même à
  // l'histoire — on ne doit pas voir après coup ce qu'on ne pouvait pas voir
  // pendant le challenge.
  const membresParEquipe = new Map(
    (
      await db.challengeEquipeMembre.findMany({
        where: { challengeId: challenge.id },
        select: { equipeId: true, utilisateurId: true },
      })
    ).reduce((carte, m) => {
      carte.set(m.equipeId, [...(carte.get(m.equipeId) ?? []), m.utilisateurId]);
      return carte;
    }, new Map<string, string[]>()),
  );
  return lignes.map((ligne) => ({
    rang: ligne.rang,
    cibleType: ligne.cibleType as "UTILISATEUR" | "EQUIPE",
    cibleId: ligne.cibleId,
    cibleNom: ligne.cibleNom,
    valeur: financier ? (ligne.valeurCentimes ?? 0) : (ligne.points ?? 0),
    detail: Object.fromEntries(ligne.details.map((d) => [d.indicateur, d.valeur])),
    membres: ligne.cibleType === "EQUIPE" ? (membresParEquipe.get(ligne.cibleId) ?? []) : [ligne.cibleId],
  }));
}

// -----------------------------------------------------------------------------
//  Lecture, pour l'écran et le bandeau
// -----------------------------------------------------------------------------

export async function lireChallengesVisibles(contexte: Contexte): Promise<ClassementChallenge["challenge"][]> {
  const peutGerer = aLaPermission(contexte, "GERER_CHALLENGES");
  const challenges = await db.challenge.findMany({
    where: {
      archiveLe: null,
      ...(peutGerer
        ? {}
        : {
            visibilite: "PUBLIC",
            ...(contexte.utilisateurId
              ? {
                  OR: [
                    { participants: { some: { utilisateurId: contexte.utilisateurId } } },
                    { membres: { some: { utilisateurId: contexte.utilisateurId } } },
                  ],
                }
              : { id: "" }),
          }),
    },
    orderBy: [{ creeLe: "desc" }],
    select: {
      id: true,
      nom: true,
      visibilite: true,
      mode: true,
      entite: true,
      recompense: true,
      periodeType: true,
      periodeDebut: true,
      periodeFin: true,
      clotureLe: true,
    },
  });
  return challenges.map((c) => ({ ...c, clos: Boolean(c.clotureLe) }));
}

/**
 * Terminé : figé, OU dont la dernière journée est passée sans qu'une lecture
 * du classement l'ait encore figé (la clôture se fait à la lecture du
 * détail, règle 20). La liste ne doit pas annoncer « en cours » un challenge
 * fini depuis hier.
 */
export function challengeTermine(
  challenge: { clos: boolean; periodeFin: string | null },
  maintenant: Date = new Date(),
): boolean {
  return challenge.clos || (challenge.periodeFin !== null && challenge.periodeFin < cleJour(maintenant));
}

/** Le premier challenge public et en cours à mettre en avant (bandeau, bulle, ⌘K). */
export async function lireChallengeAMettreEnAvant(
  contexte: Contexte,
): Promise<{ id: string; nom: string } | null> {
  const visibles = await lireChallengesVisibles(contexte);
  const enCours = visibles.find((c) => c.visibilite === "PUBLIC" && !c.clos);
  return enCours ? { id: enCours.id, nom: enCours.nom } : null;
}

export async function lireClassementChallenge(
  challengeId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<ClassementChallenge>> {
  const challenge = await chargerChallenge(challengeId);
  if (!challenge || challenge.archiveLe) return echecIntrouvable("Ce challenge n'existe pas.");
  if (!(await peutVoirChallenge(challenge, contexte))) {
    return echecIntrouvable("Ce challenge n'existe pas.");
  }

  const bareme = baremeDe(challenge);
  const financier = challengeFinancier(bareme);

  // Un challenge financier dont la source n'est pas (ou plus) branchée :
  // jamais un calcul approximatif à la place (règle 26). On ne fige pas non
  // plus dans cet état — ce serait figer des zéros dans l'histoire.
  const indisponibleEnCeMoment =
    financier && !challenge.clotureLe && !financeDisponiblePour(bareme[0].indicateur)
      ? MESSAGE_FINANCE_INDISPONIBLE
      : null;
  if (indisponibleEnCeMoment) {
    return reussite({
      challenge: {
        id: challenge.id,
        nom: challenge.nom,
        visibilite: challenge.visibilite,
        mode: challenge.mode,
        entite: challenge.entite,
        recompense: challenge.recompense,
        periodeType: challenge.periodeType,
        periodeDebut: challenge.periodeDebut,
        periodeFin: challenge.periodeFin,
        clos: false,
      },
      financier,
      indicateur: bareme[0].indicateur,
      indisponible: indisponibleEnCeMoment,
      classement: [],
      ajustements: [],
      participants: [],
    });
  }

  // La clôture est une action SYSTÈME : elle se déclenche même si LA LECTURE
  // en cours se fait en mode « voir comme » — ce n'est l'action de personne.
  if (!challenge.clotureLe) {
    await figerChallengeSiEcheance(challengeId, maintenant);
  }
  const rechargee = challenge.clotureLe ? challenge : (await chargerChallenge(challengeId)) ?? challenge;

  const clos = Boolean(rechargee.clotureLe);
  const classementBrut = clos
    ? await lireClassementFige(rechargee)
    : await classementVrai(rechargee, bornesDeCalcul(rechargee, maintenant));

  const perimetreLecteur = await perimetreDe(contexte, { partages: false });
  const droitFinancier =
    !financier || bareme[0].indicateur === "CA" || peutVoirCouts(contexte);
  const max = Math.max(1, ...classementBrut.map((l) => l.valeur));

  const classementMasque = classementBrut.map((ligne) =>
    masquerLigne(ligne, financier, droitFinancier, perimetreLecteur, max),
  );

  // L'évolution ne se calcule que pour un challenge encore en cours : un
  // classement figé est une histoire, elle ne « bouge » plus (règle 20).
  if (!clos) {
    const fenetreAnterieure = bornesDeCalcul(rechargee, subDays(maintenant, 7));
    if (fenetreAnterieure.fin > fenetreAnterieure.debut) {
      const classementAnterieur = await classementVrai(rechargee, fenetreAnterieure);
      const ecarts = evolutionDesPlaces(classementBrut, classementAnterieur);
      for (const ligne of classementMasque) {
        ligne.evolution = ecarts.get(ligne.cibleId) ?? null;
      }
    }
  }

  return reussite({
    challenge: {
      id: rechargee.id,
      nom: rechargee.nom,
      visibilite: rechargee.visibilite,
      mode: rechargee.mode,
      entite: rechargee.entite,
      recompense: rechargee.recompense,
      periodeType: rechargee.periodeType,
      periodeDebut: rechargee.periodeDebut,
      periodeFin: rechargee.periodeFin,
      clos,
    },
    financier,
    indicateur: financier ? bareme[0].indicateur : null,
    indisponible: null,
    classement: classementMasque,
    ajustements: financier ? [] : await lireAjustementsAffiches(rechargee.id),
    participants: financier ? [] : participantsDe(rechargee),
  });
}

// -----------------------------------------------------------------------------
//  Composer une équipe à partir d'une branche de l'organigramme
// -----------------------------------------------------------------------------

/** Pré-remplit une équipe avec un responsable et sa descendance ACTIVE, dans le périmètre du créateur. */
export async function membresDeLaBranche(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ utilisateurIds: string[] }>> {
  const analyse = schemaBrancheChallenge.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "GERER_CHALLENGES");
  if (refus) return refus;

  const perimetre = await perimetreDe(contexte, { partages: false });
  const branche = await descendanceDe(analyse.data.responsableId);
  const dansLePerimetre = perimetre.total ? branche : branche.filter((id) => perimetre.utilisateurIds.includes(id));
  const actifs = await db.utilisateur.findMany({
    where: { id: { in: dansLePerimetre }, actif: true },
    select: { id: true },
  });
  return reussite({ utilisateurIds: actifs.map((u) => u.id) });
}

// -----------------------------------------------------------------------------
//  Créer, modifier, archiver — réservé à GERER_CHALLENGES
// -----------------------------------------------------------------------------

async function verifierParticipantsDansLePerimetre(
  utilisateurIds: readonly string[],
  contexte: Contexte,
): Promise<EchecService | null> {
  const perimetre = await perimetreDe(contexte, { partages: false });
  if (perimetre.total) return null;
  const horsPerimetre = utilisateurIds.filter((id) => !perimetre.utilisateurIds.includes(id));
  if (horsPerimetre.length === 0) return null;
  return echec(
    "Certains participants ne sont pas dans votre périmètre : vous ne pouvez composer un challenge qu'avec des personnes que vous encadrez.",
    { utilisateurIds: ["Choisissez des participants de votre périmètre."] },
  );
}

type EntreeChallenge = z.infer<typeof schemaChallenge>;

/**
 * CE QUE LE JOURNAL COMPARE EN PLUS DE LA FICHE (18/12/2026) : les
 * participants, les équipes et le barème vivent dans des lignes filles,
 * réécrites de zéro à chaque modification — sans ces trois valeurs, ajouter
 * ou retirer un Business Manager d'un challenge en cours ne laisserait AUCUNE
 * trace (règle 9). Relues DANS la transaction, avant et après l'écriture.
 */
async function etatJournaliseDuChallenge(
  transaction: ClientTransaction,
  challengeId: string,
): Promise<{ participants: string; equipes: string; bareme: string }> {
  const [participants, membres, equipes, indicateurs] = await Promise.all([
    transaction.challengeParticipant.findMany({ where: { challengeId }, select: { utilisateurId: true } }),
    transaction.challengeEquipeMembre.findMany({ where: { challengeId }, select: { utilisateurId: true } }),
    transaction.challengeEquipe.findMany({
      where: { challengeId },
      select: { nom: true, _count: { select: { membres: true } } },
      orderBy: { nom: "asc" },
    }),
    transaction.challengeIndicateur.findMany({ where: { challengeId }, orderBy: { indicateur: "asc" } }),
  ]);
  return {
    participants: JOINDRE_LIENS([...participants, ...membres].map((p) => p.utilisateurId)),
    equipes: equipes.map((e) => `${e.nom} (${e._count.membres})`).join(", "),
    bareme: indicateurs
      .map((i) => `${i.indicateur} : ${i.points} pt${i.points > 1 ? "s" : ""}${i.prospectsSeulement ? " (prospects)" : ""}`)
      .join(", "),
  };
}

async function ecrireChallenge(
  transaction: ClientTransaction,
  id: string | null,
  entree: EntreeChallenge,
  societe: string,
  contexte: Contexte,
) {
  const base = {
    nom: entree.nom,
    entite: societe,
    visibilite: entree.visibilite,
    mode: entree.mode,
    calculEquipe: entree.mode === "EQUIPE" ? entree.calculEquipe : null,
    periodeType: entree.periodeType,
    periodeDebut: entree.periodeDebut,
    periodeFin: entree.periodeType === "ENTRE_DEUX_DATES" ? entree.periodeFin : null,
    recompense: entree.recompense,
  };

  const challenge = id
    ? await transaction.challenge.update({ where: { id }, data: base })
    : await transaction.challenge.create({ data: { ...base, creeParId: contexte.utilisateurId } });

  // Barème, équipes et participants : on repart de zéro à chaque écriture —
  // plus simple et plus sûr qu'un diff ligne à ligne pour une poignée de
  // lignes filles, sans historique propre (le journal suit la fiche
  // CHALLENGE elle-même, pas chaque ligne de barème).
  await transaction.challengeIndicateur.deleteMany({ where: { challengeId: challenge.id } });
  await transaction.challengeIndicateur.createMany({
    data: entree.bareme.map((b) => ({
      challengeId: challenge.id,
      indicateur: b.indicateur,
      points: b.points,
      prospectsSeulement: b.prospectsSeulement,
    })),
  });

  await transaction.challengeEquipeMembre.deleteMany({ where: { challengeId: challenge.id } });
  await transaction.challengeEquipe.deleteMany({ where: { challengeId: challenge.id } });
  await transaction.challengeParticipant.deleteMany({ where: { challengeId: challenge.id } });

  if (entree.mode === "EQUIPE") {
    for (const equipe of entree.equipes) {
      const creee = await transaction.challengeEquipe.create({
        data: { challengeId: challenge.id, nom: equipe.nom },
      });
      await transaction.challengeEquipeMembre.createMany({
        data: equipe.utilisateurIds.map((utilisateurId) => ({
          challengeId: challenge.id,
          equipeId: creee.id,
          utilisateurId,
        })),
      });
    }
  } else {
    await transaction.challengeParticipant.createMany({
      data: entree.utilisateurIds.map((utilisateurId) => ({ challengeId: challenge.id, utilisateurId })),
    });
  }

  return challenge;
}

export async function creerChallenge(entree: unknown, contexte: Contexte): Promise<ResultatService<{ id: string }>> {
  const analyse = await schemaChallenge.safeParseAsync(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "GERER_CHALLENGES");
  if (refus) return refus;

  const invalide = baremeValide(analyse.data.bareme);
  if (!invalide.valide) return echec(invalide.motif, { bareme: [invalide.motif] });
  const indisponible = verifierDisponibiliteFinanciere(analyse.data.bareme);
  if (indisponible) return indisponible;

  const societe = await choisirSocietePorteuse(null, contexte);
  if (!societe.succes) return societe;

  const tousMembres =
    analyse.data.mode === "EQUIPE"
      ? analyse.data.equipes.flatMap((e) => e.utilisateurIds)
      : analyse.data.utilisateurIds;

  // Une personne, deux équipes du même challenge : refusé ICI, en plus de la
  // contrainte de base — un message clair plutôt qu'une erreur SQL brute.
  if (analyse.data.mode === "EQUIPE") {
    const doublons = tousMembres.length !== new Set(tousMembres).size;
    if (doublons) {
      return echec("Une personne ne peut pas appartenir à deux équipes du même challenge.", {
        equipes: ["Une personne figure dans plusieurs équipes."],
      });
    }
  }

  const horsPerimetre = await verifierParticipantsDansLePerimetre(tousMembres, contexte);
  if (horsPerimetre) return horsPerimetre;

  const id = await db.$transaction(async (tx) => {
    const cree = await ecrireChallenge(tx, null, analyse.data, societe.donnees, contexte);
    await journaliserCreation(tx, "CHALLENGE", cree.id, contexte);
    await journaliserModification(
      tx,
      "CHALLENGE",
      cree.id,
      {},
      { ...cree, ...(await etatJournaliseDuChallenge(tx, cree.id)) },
      contexte,
    );
    return cree.id;
  });

  return reussite({ id });
}

export async function modifierChallenge(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = await schemaChallenge.safeParseAsync(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "GERER_CHALLENGES");
  if (refus) return refus;

  const actuel = await db.challenge.findUnique({ where: { id } });
  if (!actuel || actuel.archiveLe) return echecIntrouvable("Ce challenge n'existe pas.");
  if (actuel.clotureLe) {
    return echec("Ce challenge est clôturé : son classement est figé et ne peut plus changer.");
  }

  const invalide = baremeValide(analyse.data.bareme);
  if (!invalide.valide) return echec(invalide.motif, { bareme: [invalide.motif] });
  const indisponible = verifierDisponibiliteFinanciere(analyse.data.bareme);
  if (indisponible) return indisponible;

  const tousMembres =
    analyse.data.mode === "EQUIPE"
      ? analyse.data.equipes.flatMap((e) => e.utilisateurIds)
      : analyse.data.utilisateurIds;
  if (analyse.data.mode === "EQUIPE" && tousMembres.length !== new Set(tousMembres).size) {
    return echec("Une personne ne peut pas appartenir à deux équipes du même challenge.", {
      equipes: ["Une personne figure dans plusieurs équipes."],
    });
  }
  const horsPerimetre = await verifierParticipantsDansLePerimetre(tousMembres, contexte);
  if (horsPerimetre) return horsPerimetre;

  await db.$transaction(async (tx) => {
    // La fiche ET ses lignes filles, relues dans la transaction (règle 9).
    const avant = { ...actuel, ...(await etatJournaliseDuChallenge(tx, id)) };
    const modifie = await ecrireChallenge(tx, id, analyse.data, actuel.entite, contexte);
    const apres = { ...modifie, ...(await etatJournaliseDuChallenge(tx, id)) };
    await journaliserModification(tx, "CHALLENGE", id, avant, apres, contexte);
  });

  return reussite({ id });
}

/** Ce que le formulaire de modification reçoit, pré-rempli (18/12/2026). */
export type ChallengeAModifier = {
  id: string;
  nom: string;
  visibilite: string;
  recompense: string | null;
  periodeType: string;
  periodeDebut: string;
  periodeFin: string | null;
  mode: string;
  calculEquipe: string | null;
  bareme: { indicateur: string; points: number; prospectsSeulement: boolean }[];
  utilisateurIds: string[];
  equipes: { nom: string; utilisateurIds: string[] }[];
};

/**
 * LE CHALLENGE À MODIFIER, tel que le formulaire le pré-remplit. `null` quand
 * on ne peut pas le modifier : sans `GERER_CHALLENGES`, archivé, ou CLÔTURÉ
 * — un classement figé ne change plus, la page n'offre alors pas « Modifier ».
 * `modifierChallenge` revérifie tout : cette lecture ne décide de rien.
 */
export async function lireChallengePourModification(
  id: string,
  contexte: Contexte,
): Promise<ChallengeAModifier | null> {
  if (!aLaPermission(contexte, "GERER_CHALLENGES")) return null;
  const challenge = await chargerChallenge(id);
  if (!challenge || challenge.archiveLe || challenge.clotureLe) return null;
  return {
    id: challenge.id,
    nom: challenge.nom,
    visibilite: challenge.visibilite,
    recompense: challenge.recompense,
    periodeType: challenge.periodeType,
    periodeDebut: challenge.periodeDebut,
    periodeFin: challenge.periodeFin,
    mode: challenge.mode,
    calculEquipe: challenge.calculEquipe,
    bareme: baremeDe(challenge),
    utilisateurIds: challenge.participants.map((p) => p.utilisateurId),
    equipes: challenge.equipes.map((e) => ({ nom: e.nom, utilisateurIds: e.membres.map((m) => m.utilisateurId) })),
  };
}

/** Changer seulement la visibilité — le geste le plus courant, sans rouvrir tout le formulaire. */
export async function changerVisibiliteChallenge(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaVisibiliteChallenge.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refus = exigerPermission(contexte, "GERER_CHALLENGES");
  if (refus) return refus;

  const actuel = await db.challenge.findUnique({ where: { id } });
  if (!actuel || actuel.archiveLe) return echecIntrouvable("Ce challenge n'existe pas.");

  await db.$transaction(async (tx) => {
    const modifie = await tx.challenge.update({ where: { id }, data: { visibilite: analyse.data.visibilite } });
    await journaliserModification(tx, "CHALLENGE", id, actuel, modifie, contexte);
  });

  return reussite({ id });
}

export async function archiverChallenge(id: string, contexte: Contexte): Promise<ResultatService<true>> {
  const refus = exigerPermission(contexte, "GERER_CHALLENGES");
  if (refus) return refus;

  const actuel = await db.challenge.findUnique({ where: { id } });
  if (!actuel || actuel.archiveLe) return echecIntrouvable("Ce challenge n'existe pas.");

  await db.$transaction(async (tx) => {
    await tx.challenge.update({
      where: { id },
      data: { archiveLe: new Date(), archiveParId: contexte.utilisateurId },
    });
    await journaliserArchivage(tx, "CHALLENGE", id, "ARCHIVAGE", contexte);
  });

  return reussite(true as const);
}

// -----------------------------------------------------------------------------
//  Bonus et malus manuels (18/12/2026, décision de Louis)
// -----------------------------------------------------------------------------
//
//  Des points ajoutés ou retirés à la main à un participant, motif obligatoire
//  — « RDV physique +1 », « action spéciale +5 » —, sans rien coder dans le
//  comptage. `GERER_CHALLENGES` par `exigerPermission` (donc jamais en « voir
//  comme »), journalisé, refusé une fois le challenge figé ou échu (règle 20),
//  jamais sur un challenge financier (ses valeurs sont des euros). Une ligne
//  posée par erreur se RETIRE (archivée, règle 8) : elle ne compte plus.

const schemaAjustementChallenge = z.object({
  challengeId: z.string().min(1),
  utilisateurId: z.string().min(1, "Choisissez le participant."),
  points: z.coerce
    .number({ message: "Indiquez un nombre de points." })
    .int("Des points entiers.")
    .refine((points) => points !== 0, "Un bonus ou un malus ne vaut pas zéro point.")
    .refine((points) => Math.abs(points) <= 10_000, "Au plus 10 000 points d'un coup."),
  motif: z.string().trim().min(1, "Le motif est obligatoire.").max(200),
});

/** Le challenge accepte-t-il encore un ajustement ? Ni archivé, ni financier, ni figé, ni échu. */
async function refusAjustement(challengeId: string, maintenant: Date): Promise<EchecService | null> {
  const challenge = await chargerChallenge(challengeId);
  if (!challenge || challenge.archiveLe) return echecIntrouvable("Ce challenge n'existe pas.");
  if (challengeFinancier(baremeDe(challenge))) {
    return echec("Un challenge de chiffre d'affaires ou de marge se compte en euros : pas de bonus ni de malus en points.");
  }
  const echu = challenge.periodeFin !== null && maintenant > endOfDay(dateDeCle(challenge.periodeFin));
  if (challenge.clotureLe || echu) {
    return echecEtat("Ce challenge est terminé : son classement est figé, plus aucun bonus ni malus.");
  }
  return null;
}

export async function ajouterAjustementChallenge(
  challengeId: string,
  utilisateurId: string,
  points: unknown,
  motif: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaAjustementChallenge.safeParse({ challengeId, utilisateurId, points, motif });
  if (!analyse.success) return echecValidation(analyse.error);
  const refus = exigerPermission(contexte, "GERER_CHALLENGES");
  if (refus) return refus;
  const refusChallenge = await refusAjustement(challengeId, maintenant);
  if (refusChallenge) return refusChallenge;
  if (!(await estParticipant(challengeId, utilisateurId))) {
    return echec("Cette personne ne participe pas à ce challenge.", { utilisateurId: ["Choisissez un participant."] });
  }

  const cree = await db.$transaction(async (tx) => {
    const ligne = await tx.ajustementChallenge.create({
      data: {
        challengeId,
        utilisateurId,
        points: analyse.data.points,
        motif: analyse.data.motif,
        creeLe: maintenant,
        creeParId: contexte.utilisateurId,
      },
    });
    await journaliserCreation(tx, "AJUSTEMENT_CHALLENGE", ligne.id, contexte);
    return ligne;
  });
  return reussite({ id: cree.id });
}

/** Retire un ajustement posé par erreur : archivé, journalisé, il ne compte plus. */
export async function retirerAjustementChallenge(
  ajustementId: string,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<true>> {
  const refus = exigerPermission(contexte, "GERER_CHALLENGES");
  if (refus) return refus;
  const actuel = await db.ajustementChallenge.findUnique({ where: { id: ajustementId } });
  if (!actuel || actuel.archiveLe) return echecIntrouvable("Ce bonus ou malus n'existe plus.");
  const refusChallenge = await refusAjustement(actuel.challengeId, maintenant);
  if (refusChallenge) return refusChallenge;

  await db.$transaction(async (tx) => {
    await tx.ajustementChallenge.update({
      where: { id: ajustementId },
      data: { archiveLe: maintenant, archiveParId: contexte.utilisateurId },
    });
    await journaliserArchivage(tx, "AJUSTEMENT_CHALLENGE", ajustementId, "ARCHIVAGE", contexte);
  });
  return reussite(true as const);
}
