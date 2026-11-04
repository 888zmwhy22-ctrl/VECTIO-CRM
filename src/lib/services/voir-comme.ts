/**
 * =============================================================================
 *  Service — Le mode « voir comme »
 * =============================================================================
 *  REGARDER LE CRM AVEC LES YEUX DE QUELQU'UN D'AUTRE, en lecture seule.
 *
 *  POURQUOI CE MODE EXISTE. « Je ne vois pas le besoin dont tu me parles » est
 *  la question de support la plus fréquente d'un outil cloisonné (règle 17), et
 *  c'est la plus pénible à instruire de l'extérieur : il faut deviner le
 *  périmètre de l'autre, son habilitation, l'entité qu'il a sélectionnée.
 *  Trente secondes avec ses yeux remplacent une heure de suppositions.
 *
 *  POURQUOI IL EST DANGEREUX, et comment il est tenu. Entrer dans les écrans
 *  de quelqu'un, c'est entrer dans ses dossiers. Quatre choses, et aucune n'est
 *  une affaire de vigilance :
 *
 *    1. LECTURE SEULE, garantie au seul endroit que traverse toute écriture de
 *       service — `exigerEcriture`, appelée par `exigerDroit` ET par
 *       `exigerPermission` (`droits.ts`, règle 15). Le mode ne peut donc pas
 *       écrire sous le nom d'un autre, ce qui rendrait douteuse chaque ligne de
 *       journal du CRM.
 *    2. ON NE REGARDE PAS PLUS LOIN QUE SOI : observer quelqu'un dont
 *       l'habilitation porte une permission — ou une portée — que l'on n'a pas
 *       est refusé, par le MÊME garde-fou qui empêche d'attribuer une
 *       habilitation trop large (`refusAuDelaDeSesDroits`). Sans lui, la
 *       permission « voir comme » serait la seule à obtenir : il suffirait
 *       d'emprunter les yeux du COSMIC FOUNDER pour tout lire.
 *    3. UN BANDEAU PERMANENT, sur chaque écran, qui nomme la personne
 *       regardée et permet de sortir en un clic.
 *    4. UNE TRACE, la table `voir_comme` : qui, qui, quand, combien de temps,
 *       et POURQUOI. L'écran `/administration/voir-comme` en est la preuve,
 *       comme `/administration/ia` l'est pour les appels à l'IA (règle 23).
 *
 *  AUCUN MINUTEUR, AUCUNE EXPIRATION (règle 20). Le cookie qui porte le mode
 *  meurt avec la fenêtre du navigateur, et le bandeau est là pour qu'on ne
 *  l'oublie pas. Une expiration silencieuse ferait changer d'identité au
 *  milieu d'une navigation, ce qui est plus déroutant que le problème qu'elle
 *  prétendrait résoudre.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { estPermission, lirePortee } from "@/lib/permissions";
import { schemaVoirComme } from "@/lib/validations";
import {
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type Observateur,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { refusAuDelaDeSesDroits } from "@/lib/services/habilitations";
import { lireIdentite, type UtilisateurCourant } from "@/lib/services/utilisateurs";

/** Une consultation, telle que l'écran de preuve l'affiche. */
export type ConsultationListee = {
  id: string;
  motif: string;
  debutLe: Date;
  finLe: Date | null;
  observateur: { prenom: string; nom: string };
  vu: { prenom: string; nom: string };
};

/** La consultation en cours, telle que l'établissement de l'identité la lit. */
export type ConsultationEnCours = {
  observateur: Observateur;
  /** La personne regardée, prête à servir d'identité pour toute la requête. */
  vu: UtilisateurCourant;
};

// -----------------------------------------------------------------------------
//  1. Entrer dans le mode
// -----------------------------------------------------------------------------

export async function commencerConsultation(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ consultationId: string; vu: UtilisateurCourant }>> {
  const analyse = schemaVoirComme.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // `exigerPermission` refuse aussi quand on est DÉJÀ en mode « voir comme »
  // (`exigerEcriture`) : pas d'emboîtement, et le message le dit.
  const refus = exigerPermission(contexte, "VOIR_COMME");
  if (refus) return refus;

  const { utilisateurId, motif } = analyse.data;

  if (utilisateurId === contexte.utilisateurId) {
    return echecEtat("Vous voyez déjà le CRM avec vos propres yeux.");
  }

  const vu = await lireIdentite(utilisateurId);
  if (!vu) {
    // Le même message pour une fiche inconnue, désactivée ou sans
    // habilitation : il n'y a rien à apprendre d'un refus (règle 10), et dans
    // les trois cas il n'y a rien à voir — cette personne n'entre pas non plus.
    return echecIntrouvable(
      "Cette personne n'a pas accès au CRM : il n'y a rien à voir avec ses yeux.",
    );
  }

  // ON NE REGARDE PAS PLUS LOIN QUE SOI. Le même garde-fou que pour composer
  // ou attribuer une habilitation (règle 15) : emprunter des yeux qui voient
  // plus que les siens est une élévation de droits, simplement déguisée en
  // service après-vente.
  const refusPortee = refusAuDelaDeSesDroits(
    contexte,
    [...vu.habilitation.permissions],
    vu.habilitation.portee,
  );
  if (refusPortee) {
    return echecDroit(
      `${vu.prenom} ${vu.nom} voit des choses que votre habilitation ne vous montre pas : vous ne pouvez pas emprunter ses yeux.`,
    );
  }

  // Une consultation encore ouverte est CLOSE plutôt que laissée en double :
  // deux lignes ouvertes pour la même personne rendraient la trace ambiguë, et
  // la seconde ne serait qu'un changement d'yeux sans sortie du mode.
  await db.voirComme.updateMany({
    where: { observateurId: contexte.utilisateurId ?? "", finLe: null },
    data: { finLe: new Date() },
  });

  const consultation = await db.voirComme.create({
    data: {
      // `utilisateurId` ne peut pas être vide ici : `exigerPermission` a déjà
      // refusé une habilitation sans permission, et personne n'en a sans fiche.
      observateurId: contexte.utilisateurId!,
      vuId: vu.id,
      motif,
    },
    select: { id: true },
  });

  return reussite({ consultationId: consultation.id, vu });
}

// -----------------------------------------------------------------------------
//  2. En sortir
// -----------------------------------------------------------------------------

/**
 * Clôt la consultation en cours, et renvoie `null` s'il n'y en avait pas.
 *
 * LA SEULE ÉCRITURE DU CRM QUI NE PASSE PAS PAR `exigerDroit` NI PAR
 * `exigerPermission`, et il faut que ce soit ainsi : ces deux fonctions
 * refusent précisément parce qu'on est en mode « voir comme », donc les
 * appeler ici enfermerait dans le mode sans porte de sortie. Ce qu'elle écrit
 * n'est pas une donnée métier : c'est la fin de la trace de celui qui regarde,
 * et elle n'accepte que la consultation que le contexte nomme — un appelant ne
 * choisit pas la ligne à clore.
 */
export async function terminerConsultation(
  contexte: Contexte,
): Promise<ResultatService<{ termineeLe: Date } | null>> {
  const observateur = contexte.observateur;
  if (!observateur) return reussite(null);

  const termineeLe = new Date();
  await db.voirComme.updateMany({
    where: {
      id: observateur.consultationId,
      observateurId: observateur.utilisateurId,
      finLe: null,
    },
    data: { finLe: termineeLe },
  });

  return reussite({ termineeLe });
}

// -----------------------------------------------------------------------------
//  3. La relire à chaque requête
// -----------------------------------------------------------------------------

/**
 * La consultation désignée par le cookie, ou `null` si elle ne vaut plus.
 *
 * SANS CONTEXTE, parce qu'elle sert à en FABRIQUER un : son unique appelant
 * est `src/lib/utilisateur-courant.ts`, qui a déjà établi qui est réellement
 * là et vérifié que cette personne porte la permission « voir comme ».
 * `tests/architecture.test.ts` la nomme parmi les fonctions qui restent hors
 * du catalogue d'API — l'API et le serveur MCP n'ont pas de cookie, et ne
 * doivent jamais pouvoir emprunter une identité.
 *
 * TOUT EST REVÉRIFIÉ ICI, à chaque requête, et non une fois pour toutes à
 * l'entrée : la consultation doit être ouverte, appartenir à qui présente le
 * cookie, et la personne regardée doit toujours pouvoir entrer dans le CRM.
 * Un cookie fabriqué à la main ne donne donc rien, et une consultation close
 * depuis un autre onglet cesse d'agir sur celui-ci.
 */
export async function lireConsultationEnCours(
  consultationId: string,
  observateurReel: { id: string; prenom: string; nom: string },
): Promise<ConsultationEnCours | null> {
  const consultation = await db.voirComme.findFirst({
    where: { id: consultationId, observateurId: observateurReel.id, finLe: null },
    select: { id: true, vuId: true, debutLe: true },
  });
  if (!consultation) return null;

  const vu = await lireIdentite(consultation.vuId);
  if (!vu) return null;

  return {
    observateur: {
      consultationId: consultation.id,
      utilisateurId: observateurReel.id,
      prenom: observateurReel.prenom,
      nom: observateurReel.nom,
      depuisLe: consultation.debutLe,
    },
    vu,
  };
}

// -----------------------------------------------------------------------------
//  4. La preuve
// -----------------------------------------------------------------------------

/**
 * Les dernières consultations, pour l'écran d'administration.
 *
 * DEUX PERMISSIONS OUVRENT CETTE LECTURE, comme pour les habilitations : celle
 * qui permet d'utiliser le mode, et celle qui administre les accès. Séparer
 * l'usage de l'audit n'a d'intérêt que si quelqu'un peut auditer sans utiliser.
 */
export async function listerConsultations(
  contexte: Contexte,
  limite = 100,
): Promise<ResultatService<ConsultationListee[]>> {
  const permissions = contexte.habilitation.permissions;
  if (!permissions.has("VOIR_COMME") && !permissions.has("GERER_UTILISATEURS")) {
    return echecDroit(
      `Votre habilitation (${contexte.habilitation.nom}) ne permet pas de consulter l'historique du mode « voir comme ».`,
    );
  }

  const consultations = await db.voirComme.findMany({
    orderBy: { debutLe: "desc" },
    take: limite,
    select: {
      id: true,
      motif: true,
      debutLe: true,
      finLe: true,
      observateur: { select: { prenom: true, nom: true } },
      vu: { select: { prenom: true, nom: true } },
    },
  });

  return reussite(consultations);
}

/**
 * Les personnes qu'on peut observer : actives, habilitées, et dont
 * l'habilitation ne va pas plus loin que la sienne (garde-fou 2).
 *
 * L'ÉCRAN NE PROPOSE QUE CE QUE LE SERVICE ACCEPTERAIT. Cacher un choix ne
 * protège rien — le service refuse de toute façon —, mais proposer un nom
 * qu'on fera refuser est une promesse qu'on ne tient pas.
 */
export async function listerObservables(
  contexte: Contexte,
): Promise<ResultatService<{ id: string; prenom: string; nom: string; habilitation: string }[]>> {
  const refus = exigerPermission(contexte, "VOIR_COMME");
  if (refus) return refus;

  const fiches = await db.utilisateur.findMany({
    where: {
      actif: true,
      habilitationId: { not: null },
      id: { not: contexte.utilisateurId ?? undefined },
    },
    orderBy: [{ nom: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      habilitation: {
        select: {
          nom: true,
          portee: true,
          permissions: { select: { permission: true } },
        },
      },
    },
  });

  const observables = fiches
    .filter((fiche) => {
      if (!fiche.habilitation) return false;
      const permissions = fiche.habilitation.permissions
        .map((ligne) => ligne.permission)
        .filter(estPermission);
      return (
        refusAuDelaDeSesDroits(
          contexte,
          permissions,
          lirePortee(fiche.habilitation.portee),
        ) === null
      );
    })
    .map((fiche) => ({
      id: fiche.id,
      prenom: fiche.prenom,
      nom: fiche.nom,
      habilitation: fiche.habilitation!.nom,
    }));

  return reussite(observables);
}
