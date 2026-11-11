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
 *    4. UNE TRACE, au journal général des modifications (lot 10·0) : une
 *       ligne « Voir comme » sur la fiche de la personne regardée, dont
 *       l'auteur est celui qui regarde, avec la date et le motif — choisi
 *       dans une liste courte. Une table et un écran à eux la tenaient
 *       jusqu'au lot 9 ; le journal suffit, et c'est là qu'on cherche déjà
 *       « qui a touché à cette fiche ».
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
  type HabilitationEffective,
  type Observateur,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerPermission } from "@/lib/services/droits";
import { refusAuDelaDeSesDroits } from "@/lib/services/habilitations";
import { journaliserVoirComme } from "@/lib/services/journal";
import { lireIdentite, type UtilisateurCourant } from "@/lib/services/utilisateurs";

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
): Promise<ResultatService<{ traceId: string; vu: UtilisateurCourant }>> {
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

  // LA TRACE EST ÉCRITE AVANT D'ENTRER, et c'est elle qui ouvre la porte : le
  // cookie ne porte que l'identifiant de cette ligne. Pas de ligne, pas de
  // mode — on ne peut donc pas regarder sans laisser de trace.
  const traceId = await db.$transaction((transaction) =>
    journaliserVoirComme(transaction, vu.id, motif, contexte),
  );

  return reussite({ traceId, vu });
}

// -----------------------------------------------------------------------------
//  2. La relire à chaque requête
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
 * l'entrée : la ligne de journal doit être une entrée « Voir comme » ÉCRITE
 * PAR qui présente le cookie, et la personne regardée doit toujours pouvoir
 * entrer dans le CRM — et ne pas voir plus loin que l'observateur, dont
 * l'habilitation a pu changer depuis. Un cookie recopié d'un autre poste ne
 * donne donc rien, et une désactivation coupe aussi les yeux empruntés.
 *
 * SORTIR DU MODE N'ÉCRIT PLUS RIEN : le cookie s'efface, et c'est tout. La
 * ligne de journal dit QUAND on est entré ; combien de temps on est resté
 * n'était qu'une estimation — un navigateur refermé ne prévient personne.
 */
export async function lireConsultationEnCours(
  traceId: string,
  observateurReel: { id: string; prenom: string; nom: string; habilitation: HabilitationEffective },
): Promise<ConsultationEnCours | null> {
  const trace = await db.journalModification.findFirst({
    where: {
      id: traceId,
      auteurId: observateurReel.id,
      action: "VOIR_COMME",
      objet: "UTILISATEUR",
    },
    select: { id: true, objetId: true, creeLe: true },
  });
  if (!trace) return null;

  const vu = await lireIdentite(trace.objetId);
  if (!vu) return null;

  const refusPortee = refusAuDelaDeSesDroits(
    { habilitation: observateurReel.habilitation },
    [...vu.habilitation.permissions],
    vu.habilitation.portee,
  );
  if (refusPortee) return null;

  return {
    observateur: {
      traceId: trace.id,
      utilisateurId: observateurReel.id,
      prenom: observateurReel.prenom,
      nom: observateurReel.nom,
      depuisLe: trace.creeLe,
    },
    vu,
  };
}

// -----------------------------------------------------------------------------
//  3. Qui l'on peut regarder
// -----------------------------------------------------------------------------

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
