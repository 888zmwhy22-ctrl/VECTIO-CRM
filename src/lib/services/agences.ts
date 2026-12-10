/**
 * =============================================================================
 *  Service — Agences et rattachements (l'organigramme)
 * =============================================================================
 *  Deux écritures, et pas une de plus :
 *
 *    1. LES AGENCES — créer, renommer, nommer un responsable, désactiver.
 *       Une agence porte UNE entité : c'est elle qui facturera (règle 11).
 *    2. LE RATTACHEMENT d'un collaborateur — son responsable et son agence.
 *       C'est l'écriture la plus lourde de conséquences du CRM : elle déplace
 *       une branche entière de la pyramide, donc le périmètre de tout le monde
 *       en dessous. D'où le refus des cycles et la journalisation.
 *
 *  POURQUOI SÉPARÉ DE `utilisateurs.ts` : ce fichier-là établit QUI AGIT (la
 *  connexion) et administre les comptes ; celui-ci décrit l'ORGANISATION. Les
 *  deux changent pour des raisons différentes, et le second a besoin du
 *  calcul de périmètre, que le premier ignore.
 *
 *  Une agence ne s'archive pas, elle se désactive : ce n'est pas une donnée
 *  métier au sens de la règle 8, mais une donnée d'organisation — comme un
 *  compte utilisateur.
 * =============================================================================
 */

import { db } from "@/lib/db";
import type { Entite } from "@/lib/entite";
import { schemaAgence, schemaRattachement } from "@/lib/validations";
import {
  echec,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";
import { exigerDroitSurFiche, verifierResponsable } from "@/lib/services/perimetre";
import type { Agence, Utilisateur } from "@/generated/prisma/client";
import { refusSurLeCreateur } from "@/lib/services/compte-createur";

// -----------------------------------------------------------------------------
//  Lecture
// -----------------------------------------------------------------------------

const CHAMPS_RESPONSABLE = { select: { id: true, prenom: true, nom: true } } as const;

/**
 * Les agences du groupe, actives d'abord. Lecture non cloisonnée : une agence
 * est une information d'organisation, pas une affaire. Tout le monde doit
 * pouvoir lire « Mission portée par l'agence de Lyon ».
 */
export async function listerAgences(entite?: Entite) {
  return db.agence.findMany({
    where: entite ? { entite } : {},
    orderBy: [{ actif: "desc" }, { entite: "asc" }, { nom: "asc" }],
    include: {
      responsable: CHAMPS_RESPONSABLE,
      _count: { select: { membres: { where: { actif: true } } } },
    },
  });
}

export type AgenceListee = Awaited<ReturnType<typeof listerAgences>>[number];

/**
 * Tout ce qu'il faut pour dessiner l'organigramme : les agences, et chaque
 * collaborateur avec sa place dans la pyramide.
 *
 * Réservé à qui peut ORGANISER (direction, administrateur) — et non à qui peut
 * administrer les comptes : ce sont deux droits distincts depuis le lot 5.
 */
export async function lireOrganigramme(contexte: Contexte) {
  const refusDroit = exigerDroit(contexte, "gerer", "AGENCE");
  if (refusDroit) return refusDroit;

  const [agences, collaborateurs] = await Promise.all([
    listerAgences(),
    db.utilisateur.findMany({
      orderBy: [{ actif: "desc" }, { nom: "asc" }, { prenom: "asc" }],
      select: {
        id: true,
        prenom: true,
        nom: true,
        email: true,
        intitulePoste: true,
        horsPilotageCommercial: true,
        profilNonCommercial: true,
        habilitation: { select: { id: true, nom: true, nomAffiche: true, verrouillee: true } },
        // 10/12/2026 : l'organigramme se dessine par société.
        societes: { select: { societeCode: true } },
        actif: true,
        // 09/12/2026 : le rattachement du compte créateur ne change que par
        // lui. L'étoile, elle, ne s'affiche qu'à qui gère les utilisateurs —
        // c'est la page qui en décide, au serveur.
        createurDuCrm: true,
        responsableId: true,
        agenceId: true,
        delegationSignatureAId: true,
        _count: { select: { equipe: true } },
      },
    }),
  ]);

  return reussite({ agences, collaborateurs });
}

export type Organigramme = Extract<
  Awaited<ReturnType<typeof lireOrganigramme>>,
  { succes: true }
>["donnees"];

// -----------------------------------------------------------------------------
//  Écriture — les agences
// -----------------------------------------------------------------------------

export async function creerAgence(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Agence>> {
  const analyse = schemaAgence.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "creer", "AGENCE");
  if (refusDroit) return refusDroit;

  const refusResponsable = await verifierResponsableActif(analyse.data.responsableId);
  if (refusResponsable) return refusResponsable;

  const dejaPrise = await db.agence.findFirst({
    where: { nom: analyse.data.nom, entite: analyse.data.entite },
    select: { id: true },
  });
  if (dejaPrise) {
    return echec(
      `Une agence « ${analyse.data.nom} » existe déjà dans cette entité : deux agences de même nom seraient indiscernables dans les filtres.`,
      { nom: ["Ce nom est déjà pris dans cette entité."] },
    );
  }

  const agence = await db.$transaction(async (transaction) => {
    const creee = await transaction.agence.create({ data: analyse.data });
    await journaliserCreation(transaction, "AGENCE", creee.id, contexte);
    return creee;
  });

  return reussite(agence);
}

export async function modifierAgence(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Agence>> {
  const analyse = schemaAgence.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuelle = await db.agence.findUnique({ where: { id } });
  if (!actuelle) return echecIntrouvable("Cette agence n'existe plus.");

  // Pas de fiche passée : l'organigramme ne « appartient » à personne, c'est
  // le droit d'organiser qui décide (voir la matrice de droits.ts).
  const refusDroit = await exigerDroitSurFiche(contexte, "modifier", "AGENCE");
  if (refusDroit) return refusDroit;

  const refusResponsable = await verifierResponsableActif(analyse.data.responsableId);
  if (refusResponsable) return refusResponsable;

  const dejaPrise = await db.agence.findFirst({
    where: { nom: analyse.data.nom, entite: analyse.data.entite, id: { not: id } },
    select: { id: true },
  });
  if (dejaPrise) {
    return echec(`Une autre agence « ${analyse.data.nom} » existe déjà dans cette entité.`, {
      nom: ["Ce nom est déjà pris dans cette entité."],
    });
  }

  // Désactiver une agence qui héberge encore du monde laisserait des
  // collaborateurs rattachés à une agence fermée : on le dit, et on refuse.
  if (actuelle.actif && !analyse.data.actif) {
    const membres = await db.utilisateur.count({ where: { agenceId: id, actif: true } });
    if (membres > 0) {
      return echec(
        `${membres} collaborateur(s) en poste sont encore rattachés à cette agence : rattachez-les ailleurs avant de la fermer.`,
      );
    }
  }

  const agence = await db.$transaction(async (transaction) => {
    const modifiee = await transaction.agence.update({ where: { id }, data: analyse.data });
    await journaliserModification(transaction, "AGENCE", id, actuelle, modifiee, contexte);
    return modifiee;
  });

  return reussite(agence);
}

/** Un responsable désigné doit exister et être en poste. */
async function verifierResponsableActif(responsableId: string | null) {
  if (!responsableId) return null;

  const responsable = await db.utilisateur.findUnique({
    where: { id: responsableId },
    select: { actif: true },
  });
  if (!responsable) {
    return echec("Ce responsable n'existe plus.", { responsableId: ["Choisissez quelqu'un d'autre."] });
  }
  if (!responsable.actif) {
    return echec("Ce collaborateur est désactivé : il ne peut pas être responsable.", {
      responsableId: ["Choisissez quelqu'un en poste."],
    });
  }
  return null;
}

// -----------------------------------------------------------------------------
//  Écriture — la place d'un collaborateur dans la pyramide
// -----------------------------------------------------------------------------

/**
 * Change le responsable et l'agence d'un collaborateur.
 *
 * TROIS GARDE-FOUS, dans cet ordre :
 *   1. le droit d'administrer (la matrice de `droits.ts`, règle 15) ;
 *   2. l'agence désignée doit exister et être ouverte ;
 *   3. le rattachement ne doit pas créer de cycle — un cycle donnerait à deux
 *      personnes le périmètre l'une de l'autre, donc un trou de
 *      cloisonnement (voir `verifierResponsable`).
 *
 * Une fiche SANS responsable reste permise : c'est l'état de la direction.
 */
export async function rattacherUtilisateur(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<Utilisateur>> {
  const analyse = schemaRattachement.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // « Gérer l'organigramme », et non « administrer les utilisateurs » : la
  // direction organise ses équipes sans distribuer les rôles techniques.
  const refusDroit = exigerDroit(contexte, "gerer", "AGENCE");
  if (refusDroit) return refusDroit;

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.utilisateur.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Ce collaborateur n'existe plus.");

  // Le responsable et l'agence du compte créateur ne changent que par lui (09/12/2026).
  const refusCreateur = await refusSurLeCreateur(id, contexte);
  if (refusCreateur) return refusCreateur;

  const { responsableId, agenceId } = analyse.data;

  if (agenceId) {
    const agence = await db.agence.findUnique({
      where: { id: agenceId },
      select: { actif: true, nom: true },
    });
    if (!agence) {
      return echec("Cette agence n'existe plus.", { agenceId: ["Choisissez-en une autre."] });
    }
    if (!agence.actif) {
      return echec(`L'agence « ${agence.nom} » est fermée.`, {
        agenceId: ["Choisissez une agence ouverte."],
      });
    }
  }

  const refusCycle = await verifierResponsable(id, responsableId);
  if (refusCycle) return refusCycle;

  const utilisateur = await db.$transaction(async (transaction) => {
    const modifie = await transaction.utilisateur.update({
      where: { id },
      data: { responsableId, agenceId },
    });
    await journaliserModification(transaction, "UTILISATEUR", id, actuel, modifie, contexte);
    return modifie;
  });

  return reussite(utilisateur);
}
