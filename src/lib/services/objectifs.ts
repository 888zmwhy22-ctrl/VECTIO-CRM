/**
 * =============================================================================
 *  Service — Objectifs en cascade (lot 10a)
 * =============================================================================
 *  Un objectif : une personne, une période (semaine ou mois), un indicateur,
 *  une cible. Deux niveaux pour qui a des n-1 :
 *
 *    · PERSONNEL — sa propre production ;
 *    · ÉQUIPE    — sa production et celle de tous ses n-1, en cascade.
 *
 *  QUI FIXE QUOI, et la règle se lit dans l'ORGANIGRAMME, jamais dans le nom
 *  d'une habilitation (règle 15) :
 *
 *    · on fixe ceux de ses n-1 DIRECTS, si l'on porte `FIXER_OBJECTIFS` ;
 *    · on fixe les siens seulement si l'on n'a PAS de responsable — le
 *      sommet de la pyramide (COSMIC FOUNDER, Founders) ;
 *    · personne d'autre : un Directeur ne fixe pas ceux d'un autre Directeur,
 *      ni ceux des n-2 qu'il laisse à leurs responsables. C'est ce qui fait
 *      la cascade.
 *
 *  L'ALERTE DE COHÉRENCE se calcule à la lecture (règle 20) : la somme des
 *  objectifs PERSONNELS d'une équipe — le responsable compris — inférieure à
 *  son objectif d'ÉQUIPE. Rien n'est stocké, donc rien n'est périmé.
 *
 *  RIEN NE S'EFFACE (règle 8) : retirer un objectif l'archive, le refixer le
 *  restaure. Le journal garde chaque cible, et qui l'a fixée : c'est
 *  l'historique demandé.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { lireMontantCentimes } from "@/lib/finance/valeurs";
import { estDebutDePeriode, libellePeriode, periodePrecedente } from "@/lib/periodes";
import {
  indicateurAuMoisSeulement,
  indicateurAvecProspects,
  indicateurEnMontant,
  INDICATEURS_OBJECTIF,
  libelle,
  type NiveauObjectif,
  type PeriodiciteObjectif,
} from "@/lib/referentiels";
import { nomComplet } from "@/lib/utils";
import { schemaCopieObjectifs, schemaObjectif, schemaPeriodeObjectifs } from "@/lib/validations";
import {
  echec,
  echecDroit,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
} from "@/lib/services/journal";
import type { Objectif } from "@/generated/prisma/client";

// -----------------------------------------------------------------------------
//  Qui peut fixer quoi
// -----------------------------------------------------------------------------

/** Ce qu'il faut savoir d'une personne pour décider. */
export type PersonneObjectifs = {
  id: string;
  responsableId: string | null;
  actif: boolean;
  /** Vrai si elle a au moins un n-1 actif : seule condition d'un objectif d'équipe. */
  aDesN1: boolean;
};

/**
 * Le refus, en clair, ou `null` si l'on peut fixer cet objectif.
 *
 * PURE : elle reçoit le contexte et la personne déjà lue, et se teste sans
 * base. L'écran l'appelle pour griser ce qu'il refuserait ; le service
 * l'appelle pour refuser. C'est le service qui décide.
 */
export function refusFixation(
  contexte: Contexte,
  personne: PersonneObjectifs,
  niveau: NiveauObjectif,
): string | null {
  if (!aLaPermission(contexte, "FIXER_OBJECTIFS")) {
    return "Votre habilitation ne permet pas de fixer des objectifs.";
  }
  if (!personne.actif) return "Cette personne n'est plus active : on ne lui fixe plus d'objectif.";

  const soi = personne.id === contexte.utilisateurId;
  if (soi && personne.responsableId) {
    return "Vous avez un responsable : c'est lui qui fixe vos objectifs.";
  }
  if (!soi && personne.responsableId !== contexte.utilisateurId) {
    return "On ne fixe que les objectifs de ses n-1 directs. Ceux-ci relèvent de leur responsable.";
  }
  if (niveau === "EQUIPE" && !personne.aDesN1) {
    return "Cette personne n'a pas d'équipe : seul un objectif personnel a un sens.";
  }
  return null;
}

/** La personne, avec ce qu'il faut pour décider. */
async function lirePersonne(utilisateurId: string): Promise<PersonneObjectifs | null> {
  const fiche = await db.utilisateur.findUnique({
    where: { id: utilisateurId },
    select: {
      id: true,
      responsableId: true,
      actif: true,
      _count: { select: { equipe: { where: { actif: true } } } },
    },
  });
  return fiche
    ? { id: fiche.id, responsableId: fiche.responsableId, actif: fiche.actif, aDesN1: fiche._count.equipe > 0 }
    : null;
}

/**
 * Vérifie la forme d'un objectif au-delà de Zod : ce qui dépend de
 * l'indicateur. Un CA à la semaine ne se mesurerait pas (les CRA sont
 * mensuels) ; « prospects seulement » n'a de sens que pour P+ et RDV.
 */
function refusForme(donnees: {
  periodicite: PeriodiciteObjectif;
  debutPeriode: string;
  indicateur: string;
  prospectsSeulement: boolean;
}): string | null {
  if (!estDebutDePeriode(donnees.debutPeriode, donnees.periodicite)) {
    return donnees.periodicite === "SEMAINE"
      ? "Une semaine commence un lundi : la date de début n'en est pas un."
      : "Un mois commence le 1er : la date de début n'en est pas un.";
  }
  if (donnees.periodicite === "SEMAINE" && indicateurAuMoisSeulement(donnees.indicateur)) {
    return `Un objectif de ${libelle(INDICATEURS_OBJECTIF, donnees.indicateur).toLowerCase()} se fixe au mois : il se mesure sur des CRA mensuels.`;
  }
  if (donnees.prospectsSeulement && !indicateurAvecProspects(donnees.indicateur)) {
    return "« Prospects seulement » ne vaut que pour les P+ et les RDV.";
  }
  return null;
}

/** La cible en unité de stockage : un nombre, ou des centimes (règle 27). */
function lireCible(indicateur: string, cible: string): number | null {
  if (indicateurEnMontant(indicateur)) return lireMontantCentimes(cible);
  const nettoyee = cible.replace(/\s/g, "");
  return /^\d+$/.test(nettoyee) ? Number(nettoyee) : null;
}

// -----------------------------------------------------------------------------
//  Écritures
// -----------------------------------------------------------------------------

/**
 * Fixe (ou change, ou retire) un objectif.
 *
 * UNE CIBLE VIDE RETIRE l'objectif : il est archivé, jamais supprimé. Une
 * cible donnée sur un objectif archivé le restaure — la contrainte d'unicité
 * l'impose, et c'est ce qu'on veut : un seul fil d'historique par case.
 */
export async function fixerObjectif(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Objectif | null>> {
  const analyse = schemaObjectif.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusPermission = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refusPermission) return refusPermission;

  const { utilisateurId, niveau, periodicite, debutPeriode, indicateur, prospectsSeulement } = analyse.data;

  const refus = refusForme(analyse.data);
  if (refus) return echec(refus);

  const personne = await lirePersonne(utilisateurId);
  if (!personne) return echecIntrouvable("Cette personne n'existe plus.");
  const refusPersonne = refusFixation(contexte, personne, niveau);
  if (refusPersonne) return echecDroit(refusPersonne);

  let cible: number | null = null;
  if (analyse.data.cible !== null) {
    cible = lireCible(indicateur, analyse.data.cible);
    if (cible === null) {
      return echec(
        indicateurEnMontant(indicateur)
          ? "Montant illisible : écrivez-le en euros, par exemple 80 000."
          : "La cible est un nombre entier, sans décimale.",
        { cible: ["Valeur illisible."] },
      );
    }
  }

  const cle = { utilisateurId, niveau, periodicite, debutPeriode, indicateur };
  const actuel = await db.objectif.findUnique({
    where: { utilisateurId_niveau_periodicite_debutPeriode_indicateur: cle },
  });

  // RETIRER : archiver ce qui existe, ne rien faire sinon.
  if (cible === null) {
    if (!actuel || actuel.archiveLe) return reussite(null);
    const retire = await db.$transaction(async (transaction) => {
      const archive = await transaction.objectif.update({
        where: { id: actuel.id },
        data: { archiveLe: new Date(), archiveParId: contexte.utilisateurId },
      });
      await journaliserArchivage(transaction, "OBJECTIF", actuel.id, "ARCHIVAGE", contexte);
      return archive;
    });
    return reussite(retire);
  }

  const objectif = await db.$transaction(async (transaction) => {
    if (!actuel) {
      const cree = await transaction.objectif.create({
        data: { ...cle, prospectsSeulement, cible, fixeParId: contexte.utilisateurId },
      });
      await journaliserCreation(transaction, "OBJECTIF", cree.id, contexte);
      return cree;
    }

    if (actuel.archiveLe) {
      await journaliserArchivage(transaction, "OBJECTIF", actuel.id, "RESTAURATION", contexte);
    }
    const modifie = await transaction.objectif.update({
      where: { id: actuel.id },
      data: { prospectsSeulement, cible, fixeParId: contexte.utilisateurId, archiveLe: null, archiveParId: null },
    });
    await journaliserModification(transaction, "OBJECTIF", actuel.id, actuel, modifie, contexte);
    return modifie;
  });

  return reussite(objectif);
}

/**
 * « Copier la période précédente » en un clic : chaque objectif que l'on
 * PEUT fixer est recopié, sauf là où la nouvelle période en a déjà un — on
 * ne remplace jamais une cible déjà décidée.
 */
export async function copierObjectifsPeriodePrecedente(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ copies: number; dejaFixes: number; depuis: string }>> {
  const analyse = schemaCopieObjectifs.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusPermission = exigerPermission(contexte, "FIXER_OBJECTIFS");
  if (refusPermission) return refusPermission;

  const { periodicite, debutPeriode } = analyse.data;
  if (!estDebutDePeriode(debutPeriode, periodicite)) {
    return echec("La période demandée ne commence pas au bon jour.");
  }
  const depuis = periodePrecedente(debutPeriode, periodicite);

  const [anciens, existants] = await Promise.all([
    db.objectif.findMany({
      where: { ...ACTIF, periodicite, debutPeriode: depuis },
      include: {
        utilisateur: {
          select: {
            id: true,
            responsableId: true,
            actif: true,
            _count: { select: { equipe: { where: { actif: true } } } },
          },
        },
      },
    }),
    db.objectif.findMany({
      where: { periodicite, debutPeriode },
      select: { utilisateurId: true, niveau: true, indicateur: true, archiveLe: true },
    }),
  ]);

  const dejaLa = new Set(
    existants
      .filter((objectif) => !objectif.archiveLe)
      .map((objectif) => `${objectif.utilisateurId}|${objectif.niveau}|${objectif.indicateur}`),
  );

  let copies = 0;
  let dejaFixes = 0;
  for (const ancien of anciens) {
    const personne: PersonneObjectifs = {
      id: ancien.utilisateur.id,
      responsableId: ancien.utilisateur.responsableId,
      actif: ancien.utilisateur.actif,
      aDesN1: ancien.utilisateur._count.equipe > 0,
    };
    if (refusFixation(contexte, personne, ancien.niveau as NiveauObjectif)) continue;
    if (dejaLa.has(`${ancien.utilisateurId}|${ancien.niveau}|${ancien.indicateur}`)) {
      dejaFixes += 1;
      continue;
    }

    const cible = indicateurEnMontant(ancien.indicateur) ? (ancien.cible / 100).toString() : String(ancien.cible);
    const resultat = await fixerObjectif(
      {
        utilisateurId: ancien.utilisateurId,
        niveau: ancien.niveau,
        periodicite,
        debutPeriode,
        indicateur: ancien.indicateur,
        prospectsSeulement: ancien.prospectsSeulement,
        cible,
      },
      contexte,
    );
    if (resultat.succes) copies += 1;
  }

  return reussite({ copies, dejaFixes, depuis });
}

// -----------------------------------------------------------------------------
//  Lecture : l'écran « Fixer les objectifs »
// -----------------------------------------------------------------------------

export type AlerteCoherence = {
  utilisateurId: string;
  indicateur: string;
  /** L'objectif d'équipe du responsable. */
  cibleEquipe: number;
  /** La somme des objectifs personnels de l'équipe, lui compris. */
  sommePersonnels: number;
  /** Membres de l'équipe sans objectif personnel comparable. */
  sansObjectif: number;
};

/**
 * L'alerte de cohérence, PURE : pour chaque objectif d'équipe, la somme des
 * objectifs personnels de l'équipe (le responsable compris, toute la
 * cascade) doit l'atteindre.
 *
 * On ne somme que ce qui se compare : un objectif « P+ prospects » ne
 * s'additionne pas à un objectif « P+ » tout court. Un membre sans objectif
 * comparable compte zéro — et il est annoncé, parce que c'est souvent la
 * vraie raison de l'écart.
 */
export function alertesDeCoherence(
  objectifs: readonly {
    utilisateurId: string;
    niveau: string;
    indicateur: string;
    prospectsSeulement: boolean;
    cible: number;
  }[],
  equipes: ReadonlyMap<string, readonly string[]>,
): AlerteCoherence[] {
  const alertes: AlerteCoherence[] = [];

  for (const equipe of objectifs.filter((objectif) => objectif.niveau === "EQUIPE")) {
    const membres = equipes.get(equipe.utilisateurId) ?? [equipe.utilisateurId];
    let somme = 0;
    let sansObjectif = 0;
    for (const membre of membres) {
      const personnel = objectifs.find(
        (objectif) =>
          objectif.niveau === "PERSONNEL" &&
          objectif.utilisateurId === membre &&
          objectif.indicateur === equipe.indicateur &&
          objectif.prospectsSeulement === equipe.prospectsSeulement,
      );
      if (personnel) somme += personnel.cible;
      else sansObjectif += 1;
    }
    if (somme < equipe.cible) {
      alertes.push({
        utilisateurId: equipe.utilisateurId,
        indicateur: equipe.indicateur,
        cibleEquipe: equipe.cible,
        sommePersonnels: somme,
        sansObjectif,
      });
    }
  }

  return alertes;
}

/**
 * Les objectifs d'une période, pour soi et toute sa descendance — ce que
 * l'écran « Fixer les objectifs » affiche, avec ce que chacun peut y
 * changer et les alertes de cohérence.
 *
 * LES PERSONNES NE SONT PAS CLOISONNÉES PAR SOCIÉTÉ (règle 17 : le périmètre
 * cloisonne les affaires, pas les personnes). On voit les objectifs de qui
 * est sous soi dans la pyramide, à toute profondeur — on ne fixe que ceux
 * de ses n-1 directs.
 */
export async function lireObjectifs(entree: unknown, contexte: Contexte) {
  const analyse = schemaPeriodeObjectifs.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { periodicite, debutPeriode } = analyse.data;
  if (!estDebutDePeriode(debutPeriode, periodicite)) {
    return echec("La période demandée ne commence pas au bon jour.");
  }
  if (!contexte.utilisateurId) {
    return reussite({
      periodicite,
      debutPeriode,
      libelle: libellePeriode(debutPeriode, periodicite),
      precedente: periodePrecedente(debutPeriode, periodicite),
      personnes: [],
      objectifs: [],
      alertes: [],
    });
  }

  // Toute la pyramide en UNE requête, puis la descente en mémoire : la
  // cascade de chaque responsable se calcule sans une requête par niveau.
  const tous = await db.utilisateur.findMany({
    where: { anonymiseLe: null },
    select: { id: true, prenom: true, nom: true, responsableId: true, actif: true, intitulePoste: true },
    orderBy: [{ nom: "asc" }, { prenom: "asc" }],
  });
  const enfants = new Map<string, typeof tous>();
  for (const personne of tous) {
    if (!personne.responsableId) continue;
    enfants.set(personne.responsableId, [...(enfants.get(personne.responsableId) ?? []), personne]);
  }

  /** La cascade active d'une personne, elle comprise. */
  const cascade = (id: string): string[] => {
    const vus = new Set<string>([id]);
    const pile = [id];
    while (pile.length > 0) {
      const courant = pile.pop() as string;
      for (const enfant of enfants.get(courant) ?? []) {
        if (!enfant.actif || vus.has(enfant.id)) continue;
        vus.add(enfant.id);
        pile.push(enfant.id);
      }
    }
    return [...vus];
  };

  // Ordre d'affichage : la pyramide en profondeur d'abord, soi en tête.
  const ordre: { id: string; profondeur: number }[] = [];
  const parcourir = (id: string, profondeur: number, vus: Set<string>) => {
    if (vus.has(id)) return;
    vus.add(id);
    ordre.push({ id, profondeur });
    for (const enfant of enfants.get(id) ?? []) {
      if (enfant.actif) parcourir(enfant.id, profondeur + 1, vus);
    }
  };
  parcourir(contexte.utilisateurId, 0, new Set());

  const parId = new Map(tous.map((personne) => [personne.id, personne]));
  const ids = ordre.map((ligne) => ligne.id);

  const objectifs = await db.objectif.findMany({
    where: { ...ACTIF, periodicite, debutPeriode, utilisateurId: { in: ids } },
    include: { fixePar: { select: { prenom: true, nom: true } } },
  });

  const equipes = new Map(ids.map((id) => [id, cascade(id)]));

  const personnes = ordre.map(({ id, profondeur }) => {
    const fiche = parId.get(id)!;
    const personne: PersonneObjectifs = {
      id,
      responsableId: fiche.responsableId,
      actif: fiche.actif,
      aDesN1: (enfants.get(id) ?? []).some((enfant) => enfant.actif),
    };
    return {
      id,
      nom: nomComplet(fiche.prenom, fiche.nom),
      intitulePoste: fiche.intitulePoste,
      profondeur,
      aDesN1: personne.aDesN1,
      tailleEquipe: (equipes.get(id) ?? [id]).length,
      peutFixer: {
        PERSONNEL: refusFixation(contexte, personne, "PERSONNEL") === null,
        EQUIPE: refusFixation(contexte, personne, "EQUIPE") === null,
      },
    };
  });

  return reussite({
    periodicite,
    debutPeriode,
    libelle: libellePeriode(debutPeriode, periodicite),
    precedente: periodePrecedente(debutPeriode, periodicite),
    personnes,
    objectifs: objectifs.map((objectif) => ({
      id: objectif.id,
      utilisateurId: objectif.utilisateurId,
      niveau: objectif.niveau,
      indicateur: objectif.indicateur,
      prospectsSeulement: objectif.prospectsSeulement,
      cible: objectif.cible,
      fixePar: objectif.fixePar ? nomComplet(objectif.fixePar.prenom, objectif.fixePar.nom) : null,
      modifieLe: objectif.modifieLe,
    })),
    alertes: alertesDeCoherence(objectifs, equipes),
  });
}

export type ObjectifsDeLaPeriode = Extract<
  Awaited<ReturnType<typeof lireObjectifs>>,
  { succes: true }
>["donnees"];
