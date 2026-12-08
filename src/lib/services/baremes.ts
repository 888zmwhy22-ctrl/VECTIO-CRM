/**
 * =============================================================================
 *  Service — Les barèmes du variable et les lettres d'objectifs (lot « Variable »)
 * =============================================================================
 *  Tout est DONNÉE : montants, pourcentages, paliers et seuils se saisissent à
 *  l'écran, avec une date d'effet. Une version ne réécrit jamais le passé :
 *  chaque période se calcule avec la version en vigueur à sa date
 *  (`src/lib/baremes.ts`).
 *
 *  Aucune valeur n'est inventée ici : en base réelle, il n'y a aucun barème
 *  tant que personne n'en a saisi. Le jeu de démonstration en pose deux.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ACTIF } from "@/lib/archivage";
import { baremeEnVigueur, decrireBareme, resumerBareme, type BaremeLu, type ComposanteLue } from "@/lib/baremes";
import { cleJour } from "@/lib/periodes";
import { posteEnVigueur } from "@/lib/postes";
import type { TypeComposanteVariable } from "@/lib/referentiels";
import { schemaBareme, schemaLettreObjectifs } from "@/lib/validations";
import {
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { aLaPermission, exigerPermission } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification, type ClientTransaction } from "@/lib/services/journal";
import { baremeDejaPaye, refusDansLePasseValide } from "@/lib/services/verrou-variable";

const SELECTION_BAREME = {
  id: true,
  posteId: true,
  dateEffet: true,
  composantes: {
    select: {
      type: true,
      active: true,
      montantCentimes: true,
      tauxCentiemes: true,
      seuilCentimes: true,
      joursAcquisition: true,
      delaiMois: true,
      seuilJours: true,
      moisAcquisition: true,
      pasConsultants: true,
      paliers: { select: { seuil: true, montantCentimes: true, tauxCentiemes: true }, orderBy: { seuil: "asc" } },
    },
  },
} as const;

/**
 * Les versions des barèmes de ces postes (tous, sans liste), de la plus
 * ancienne à la plus récente. SANS CONTEXTE, et volontairement hors du
 * catalogue d'API : c'est la lecture interne du calcul du variable, qui a
 * déjà vérifié qui regarde quoi.
 */
export async function lireVersionsDeBaremes(posteIds?: readonly string[]): Promise<Map<string, BaremeLu[]>> {
  const versions = await db.bareme.findMany({
    // Lot B : le barème d'un poste ARCHIVÉ ne paie plus rien — seul le
    // Business Manager a un variable. L'historique déjà validé reste figé.
    where: { ...(posteIds ? { posteId: { in: [...posteIds] } } : {}), poste: { archiveLe: null } },
    orderBy: { dateEffet: "asc" },
    select: SELECTION_BAREME,
  });
  const parPoste = new Map<string, BaremeLu[]>();
  for (const version of versions) {
    const lue: BaremeLu = {
      ...version,
      composantes: version.composantes.map((composante) => ({
        ...composante,
        type: composante.type as TypeComposanteVariable,
      })),
    };
    parPoste.set(version.posteId, [...(parPoste.get(version.posteId) ?? []), lue]);
  }
  return parPoste;
}

export type PosteEtBaremes = {
  id: string;
  code: string;
  libelle: string;
  archive: boolean;
  versions: (BaremeLu & { enVigueur: boolean; aVenir: boolean })[];
};

/** L'administration : chaque poste et l'historique de ses barèmes. */
export async function listerBaremes(contexte: Contexte): Promise<ResultatService<PosteEtBaremes[]>> {
  if (!aLaPermission(contexte, "GERER_VARIABLES")) {
    return echecDroit("Les barèmes se gèrent avec « Gérer les postes et les barèmes du variable ».");
  }
  const [postes, versions] = await Promise.all([
    // Lot B : un poste archivé quitte la liste ; son historique reste au journal.
    db.poste.findMany({ where: ACTIF, orderBy: [{ ordre: "asc" }, { libelle: "asc" }] }),
    lireVersionsDeBaremes(),
  ]);
  const aujourdhui = cleJour(new Date());
  return reussite(
    postes.map((poste) => {
      const siennes = versions.get(poste.id) ?? [];
      const enVigueur = baremeEnVigueur(siennes, aujourdhui);
      return {
        id: poste.id,
        code: poste.code,
        libelle: poste.libelle,
        archive: poste.archiveLe !== null,
        versions: siennes.map((version) => ({
          ...version,
          enVigueur: version.id === enVigueur?.id,
          aVenir: version.dateEffet > aujourdhui,
        })),
      };
    }),
  );
}

/**
 * Enregistrer la version d'un barème à une date d'effet. Redonner la même
 * date CORRIGE cette version (au journal, avant / après en clair) ; une autre
 * date en crée une nouvelle, et la précédente reste en vigueur jusque-là.
 *
 * TOUTES LES COMPOSANTES SONT ÉCRITES, actives ou non : une composante
 * désactivée garde ses réglages pour le jour où on la rallume.
 */
export async function enregistrerBareme(
  posteId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaBareme.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { dateEffet, composantes } = analyse.data;

  const refus = exigerPermission(contexte, "GERER_VARIABLES");
  if (refus) return refus;

  const poste = await db.poste.findUnique({ where: { id: posteId } });
  if (!poste) return echecIntrouvable("Ce poste n'existe plus.");
  if (poste.archiveLe) return echecEtat("Ce poste est archivé : son barème ne se modifie plus.");

  const existante = await db.bareme.findUnique({
    where: { posteId_dateEffet: { posteId, dateEffet } },
    select: SELECTION_BAREME,
  });
  // UNE VERSION QUI A DÉJÀ PAYÉ NE SE CORRIGE PLUS, et une nouvelle ne prend
  // pas effet dans un mois validé : on en crée une, datée après.
  if (existante && (await baremeDejaPaye(existante.id))) {
    return echecEtat("Cette version a déjà servi à une paie validée : créez une nouvelle version, datée après le dernier mois validé.");
  }
  const verrou = await refusDansLePasseValide(dateEffet, "une nouvelle version du barème");
  if (verrou) return echecEtat(verrou);

  const id = await db.$transaction(async (transaction) => {
    const nouvelle: BaremeLu = { id: existante?.id ?? "", posteId, dateEffet, composantes };
    if (existante) {
      const avant = resumerBareme({
        ...existante,
        composantes: existante.composantes.map((c) => ({ ...c, type: c.type as TypeComposanteVariable })),
      });
      // Les lignes d'une VERSION se réécrivent : ce sont les réglages d'un
      // paramétrage, pas des données métier (règle 8), et la version entière
      // est recopiée au journal juste après.
      await transaction.baremePalier.deleteMany({ where: { composante: { baremeId: existante.id } } });
      await transaction.baremeComposante.deleteMany({ where: { baremeId: existante.id } });
      await ecrireComposantes(transaction, existante.id, composantes);
      await transaction.bareme.update({ where: { id: existante.id }, data: { modifieParId: contexte.utilisateurId } });
      await journaliserModification(
        transaction,
        "BAREME",
        existante.id,
        { contenu: avant },
        { contenu: resumerBareme(nouvelle) },
        contexte,
      );
      return existante.id;
    }
    const cree = await transaction.bareme.create({
      data: { posteId, dateEffet, modifieParId: contexte.utilisateurId },
    });
    await ecrireComposantes(transaction, cree.id, composantes);
    await journaliserCreation(transaction, "BAREME", cree.id, contexte);
    await journaliserModification(
      transaction,
      "BAREME",
      cree.id,
      {},
      { posteId, dateEffet, contenu: resumerBareme(nouvelle) },
      contexte,
    );
    return cree.id;
  });
  return reussite({ id });
}

async function ecrireComposantes(transaction: ClientTransaction, baremeId: string, composantes: ComposanteLue[]) {
  for (const { paliers, ...composante } of composantes) {
    await transaction.baremeComposante.create({
      data: { ...composante, baremeId, paliers: { create: paliers } },
    });
  }
}

// -----------------------------------------------------------------------------
//  La page des règles
// -----------------------------------------------------------------------------

export type ReglesDuVariable = {
  poste: { id: string; libelle: string } | null;
  enVigueur: { dateEffet: string; composantes: ReturnType<typeof decrireBareme> } | null;
  prochaine: { dateEffet: string; composantes: ReturnType<typeof decrireBareme> } | null;
  /** Les postes qu'on peut consulter d'ici (l'administration les voit tous). */
  postesConsultables: { id: string; libelle: string }[];
};

/**
 * Les règles de SON poste, générées depuis le barème en vigueur — et la
 * prochaine version, si une date d'effet future est déjà saisie. Qui gère
 * les barèmes peut lire celles de n'importe quel poste.
 */
export async function lireReglesDuVariable(
  contexte: Contexte,
  posteDemande?: string | null,
): Promise<ResultatService<ReglesDuVariable>> {
  const aujourdhui = cleJour(new Date());
  const gestionnaire = aLaPermission(contexte, "GERER_VARIABLES");

  const affectations = contexte.utilisateurId
    ? await db.posteUtilisateur.findMany({
        where: { utilisateurId: contexte.utilisateurId },
        select: { posteId: true, du: true },
      })
    : [];
  const sien = posteEnVigueur(affectations, aujourdhui);
  if (posteDemande && posteDemande !== sien && !gestionnaire) {
    return echecDroit("Vous ne pouvez consulter que les règles de votre poste.");
  }
  const posteId = posteDemande ?? sien;

  const postesConsultables = gestionnaire
    ? await db.poste.findMany({ where: ACTIF, orderBy: [{ ordre: "asc" }, { libelle: "asc" }], select: { id: true, libelle: true } })
    : [];
  if (!posteId) return reussite({ poste: null, enVigueur: null, prochaine: null, postesConsultables });

  const [poste, versions] = await Promise.all([
    db.poste.findUnique({ where: { id: posteId }, select: { id: true, libelle: true } }),
    lireVersionsDeBaremes([posteId]),
  ]);
  if (!poste) return echecIntrouvable("Ce poste n'existe plus.");
  const siennes = versions.get(posteId) ?? [];
  const enVigueur = baremeEnVigueur(siennes, aujourdhui);
  const prochaine = siennes.find((version) => version.dateEffet > aujourdhui) ?? null;

  return reussite({
    poste,
    enVigueur: enVigueur ? { dateEffet: enVigueur.dateEffet, composantes: decrireBareme(enVigueur) } : null,
    prochaine: prochaine ? { dateEffet: prochaine.dateEffet, composantes: decrireBareme(prochaine) } : null,
    postesConsultables,
  });
}

// -----------------------------------------------------------------------------
//  Les lettres d'objectifs
// -----------------------------------------------------------------------------

/** La date de signature de la lettre d'objectifs d'une personne pour une année. */
export async function fixerLettreObjectifs(
  utilisateurId: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string }>> {
  const analyse = schemaLettreObjectifs.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const { annee, signeeLe } = analyse.data;

  const refus = exigerPermission(contexte, "GERER_VARIABLES");
  if (refus) return refus;

  const fiche = await db.utilisateur.findUnique({ where: { id: utilisateurId }, select: { anonymiseLe: true } });
  if (!fiche) return echecIntrouvable("Cet utilisateur n'existe plus.");
  if (fiche.anonymiseLe) return echecEtat("Cette fiche a été anonymisée : elle ne se modifie plus.");

  const existante = await db.lettreObjectifs.findUnique({ where: { utilisateurId_annee: { utilisateurId, annee } } });
  if (existante && existante.signeeLe === signeeLe) return reussite({ id: existante.id });

  const id = await db.$transaction(async (transaction) => {
    if (existante) {
      const apres = await transaction.lettreObjectifs.update({
        where: { id: existante.id },
        data: { signeeLe, saisieParId: contexte.utilisateurId },
      });
      await journaliserModification(transaction, "LETTRE_OBJECTIFS", existante.id, existante, apres, contexte);
      return existante.id;
    }
    const creee = await transaction.lettreObjectifs.create({
      data: { utilisateurId, annee, signeeLe, saisieParId: contexte.utilisateurId },
    });
    await journaliserCreation(transaction, "LETTRE_OBJECTIFS", creee.id, contexte);
    await journaliserModification(transaction, "LETTRE_OBJECTIFS", creee.id, {}, creee, contexte);
    return creee.id;
  });
  return reussite({ id });
}
