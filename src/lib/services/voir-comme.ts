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
 *    4. TOUT EST REVÉRIFIÉ À CHAQUE REQUÊTE : la permission de qui regarde, la
 *       fiche regardée, et le garde-fou 2 avec l'habilitation ACTUELLE.
 *
 *  NI MOTIF, NI CONFIRMATION, NI TRACE (décision de Louis du 07/12/2026) : un
 *  clic sur une personne ouvre le mode. Jusque-là, chaque entrée écrivait une
 *  ligne « Voir comme » au journal, avec un motif ; les lignes écrites avant
 *  restent lisibles dans les traces d'accès.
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
import { MESSAGE_COMPTE_CREATEUR } from "@/lib/services/compte-createur";
import { nomDHabilitationAffiche } from "@/lib/habilitations-affichage";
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
): Promise<ResultatService<{ vu: UtilisateurCourant }>> {
  const analyse = schemaVoirComme.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  // `exigerPermission` refuse aussi quand on est DÉJÀ en mode « voir comme »
  // (`exigerEcriture`) : pas d'emboîtement, et le message le dit.
  const refus = exigerPermission(contexte, "VOIR_COMME");
  if (refus) return refus;

  const { utilisateurId } = analyse.data;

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

  // LE COMPTE CRÉATEUR NE S'EMPRUNTE PAS (09/12/2026, passation 5.4.1). Un
  // Admin CRM porte autant de permissions que lui : le garde-fou ci-dessous
  // laisserait passer. La règle le dit donc explicitement.
  if (vu.createurDuCrm) {
    return echecDroit(MESSAGE_COMPTE_CREATEUR);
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

  return reussite({ vu });
}

// -----------------------------------------------------------------------------
//  2. La relire à chaque requête
// -----------------------------------------------------------------------------

/**
 * La consultation désignée par le cookie — « <identifiant de la personne
 * regardée>.<heure d'entrée en millisecondes> » —, ou `null` si elle ne vaut
 * plus.
 *
 * SANS CONTEXTE, parce qu'elle sert à en FABRIQUER un : son unique appelant
 * est `src/lib/utilisateur-courant.ts`, qui a déjà établi qui est réellement
 * là et vérifié que cette personne porte la permission « voir comme ».
 * `tests/architecture.test.ts` la nomme parmi les fonctions qui restent hors
 * du catalogue d'API — l'API et le serveur MCP n'ont pas de cookie, et ne
 * doivent jamais pouvoir emprunter une identité.
 *
 * TOUT EST REVÉRIFIÉ ICI, à chaque requête, et non une fois pour toutes à
 * l'entrée : la personne regardée doit toujours pouvoir entrer dans le CRM —
 * et ne pas voir plus loin que l'observateur, dont l'habilitation a pu changer
 * depuis. Un cookie écrit à la main ne donne donc rien de plus qu'un clic sur
 * l'écran : la permission « voir comme » est vérifiée avant de le lire
 * (`utilisateur-courant.ts`), et le garde-fou 2 ici. Une désactivation coupe
 * aussi les yeux empruntés.
 *
 * SORTIR DU MODE N'ÉCRIT RIEN : le cookie s'efface, et c'est tout.
 */
export async function lireConsultationEnCours(
  valeurDuCookie: string,
  observateurReel: { id: string; prenom: string; nom: string; habilitation: HabilitationEffective },
): Promise<ConsultationEnCours | null> {
  const [vuId, depuis] = valeurDuCookie.split(".");
  if (!vuId || vuId === observateurReel.id) return null;

  const vu = await lireIdentite(vuId);
  if (!vu) return null;
  // Revérifié à chaque requête, comme le reste : un cookie écrit à la main
  // n'ouvre pas les yeux du créateur.
  if (vu.createurDuCrm) return null;

  const refusPortee = refusAuDelaDeSesDroits(
    { habilitation: observateurReel.habilitation },
    [...vu.habilitation.permissions],
    vu.habilitation.portee,
  );
  if (refusPortee) return null;

  return {
    observateur: {
      utilisateurId: observateurReel.id,
      prenom: observateurReel.prenom,
      nom: observateurReel.nom,
      // L'heure d'entrée n'est qu'un repère pour le bandeau : illisible, elle
      // ne ferme rien.
      depuisLe: new Date(Number(depuis) || 0),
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
      // Le compte créateur ne se propose pas : le service le refuserait.
      createurDuCrm: false,
    },
    orderBy: [{ nom: "asc" }],
    select: {
      id: true,
      prenom: true,
      nom: true,
      habilitation: {
        select: {
          nom: true,
          nomAffiche: true,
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
      habilitation: nomDHabilitationAffiche(fiche.habilitation!),
    }));

  return reussite(observables);
}
