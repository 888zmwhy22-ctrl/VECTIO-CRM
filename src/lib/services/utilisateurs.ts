/**
 * =============================================================================
 *  Service — Utilisateurs
 * =============================================================================
 *  Deux responsabilités :
 *
 *    1. ÉTABLIR QUI AGIT, à partir d'une identité prouvée par Microsoft. La
 *       fiche Utilisateur est créée toute seule à la première connexion, avec
 *       le rôle COMMERCIAL : personne n'a à inscrire ses collègues à la main,
 *       et un nouvel arrivant est opérationnel sans intervention.
 *
 *    2. ADMINISTRER les utilisateurs — rôle, activation — ce que seul un
 *       ADMIN peut faire, et qui est journalisé comme toute écriture.
 *
 *  Le rattachement se fait d'abord sur l'identifiant Microsoft (`entraOid`),
 *  qui ne change jamais, et à défaut sur l'adresse e-mail, ce qui permet de
 *  reprendre une fiche saisie à la main avant la première connexion.
 * =============================================================================
 */

import { db } from "@/lib/db";
import { ENTITE_PAR_DEFAUT } from "@/lib/entite";
import { estPermission, lirePortee } from "@/lib/permissions";
import { schemaChoixUtilisateur, schemaIdentiteConnectee, schemaUtilisateur } from "@/lib/validations";
import {
  echec,
  echecDroit,
  echecIntrouvable,
  echecValidation,
  reussite,
  AUCUNE_HABILITATION,
  type Contexte,
  type HabilitationEffective,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit, type AccueilDuRole, type VuePilotage } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";

/** Le message d'un refus d'accès, le même dans tous les cas (voir plus bas). */
export const MESSAGE_SANS_ACCES =
  "Accès non autorisé — contactez votre administrateur.";

export type UtilisateurCourant = {
  id: string;
  email: string;
  prenom: string;
  nom: string;
  intitulePoste: string | null;
  /**
   * Ce que cette personne a le droit de faire, et où elle arrive en ouvrant
   * le CRM. Les deux derniers champs sont des réglages d'affichage, pas des
   * droits : ils voyagent ici parce que la navigation en a besoin, et nulle
   * part ailleurs.
   */
  habilitation: HabilitationEffective & {
    accueil: AccueilDuRole;
    vuePilotage: VuePilotage;
  };
};

/** Fiche telle que l'écran d'administration l'affiche. */
export type UtilisateurAdministre = UtilisateurCourant & {
  habilitationId: string | null;
  actif: boolean;
  derniereConnexionLe: Date | null;
  creeLe: Date;
  /** Place dans la pyramide (lot 5) : le vide est normal pour la direction. */
  responsableId: string | null;
  agenceId: string | null;
};

const CHAMPS_UTILISATEUR = {
  id: true,
  email: true,
  prenom: true,
  nom: true,
  intitulePoste: true,
  habilitation: {
    select: {
      id: true,
      nom: true,
      portee: true,
      accueil: true,
      vuePilotage: true,
      permissions: { select: { permission: true } },
    },
  },
} as const;

const CHAMPS_ADMINISTRATION = {
  ...CHAMPS_UTILISATEUR,
  habilitationId: true,
  actif: true,
  derniereConnexionLe: true,
  creeLe: true,
  responsableId: true,
  agenceId: true,
} as const;

type FicheAvecHabilitation = {
  habilitation: {
    id: string;
    nom: string;
    portee: string;
    accueil: string;
    vuePilotage: string;
    permissions: { permission: string }[];
  } | null;
};

/**
 * Traduit la fiche de la base en habilitation effective.
 *
 * UNE PERMISSION INCONNUE DU CATALOGUE EST IGNORÉE : retirer une permission du
 * code ne doit pas laisser un droit fantôme dans une base où la ligne existe
 * encore. Une portée inconnue vaut la plus restreinte (`lirePortee`) — en cas
 * de doute, on n'accorde rien.
 */
function versUtilisateur<T extends FicheAvecHabilitation>(fiche: T) {
  const source = fiche.habilitation;
  return {
    ...fiche,
    habilitation: {
      id: source?.id ?? null,
      nom: source?.nom ?? "Aucune habilitation",
      portee: lirePortee(source?.portee),
      accueil: lireAccueil(source?.accueil),
      vuePilotage: lireVuePilotage(source?.vuePilotage),
      permissions: new Set(
        (source?.permissions ?? [])
          .map((ligne) => ligne.permission)
          .filter(estPermission),
      ),
    },
  };
}

/** Réglages d'affichage : une valeur inconnue retombe sur le cas le plus courant. */
function lireAccueil(valeur: string | undefined): AccueilDuRole {
  return valeur === "pilotage" || valeur === "pipeline" ? valeur : "jour";
}

function lireVuePilotage(valeur: string | undefined): VuePilotage {
  return valeur === "direction" || valeur === "equipe" ? valeur : "affaires";
}

// -----------------------------------------------------------------------------
//  1. Qui agit
// -----------------------------------------------------------------------------

/** Au-delà de ce délai, on réécrit la date de dernière connexion. */
const INTERVALLE_CONNEXION_MS = 24 * 60 * 60 * 1000;

/**
 * Contexte des écritures faites « par la connexion elle-même » : la création
 * de la fiche, et le rattachement au compte Microsoft.
 *
 * Il est fabriqué ici et non reçu en paramètre — seule exception à la règle,
 * et pour une raison de fond : à cet instant précis, l'utilisateur n'existe
 * pas encore en base, donc aucun appelant ne peut dire « qui agit ». L'auteur
 * de la ligne de journal est la personne elle-même, et l'origine CONNEXION dit
 * que l'écriture n'a été décidée par personne.
 */
function contexteDeConnexion(utilisateurId: string): Contexte {
  return {
    utilisateurId,
    // Aucune permission : cette écriture-là n'en demande aucune, et lui en
    // donner ouvrirait un chemin par lequel la connexion en ferait plus que
    // se rattacher à un compte Microsoft.
    habilitation: AUCUNE_HABILITATION,
    entite: ENTITE_PAR_DEFAUT,
    origine: "CONNEXION",
  };
}

async function noterConnexion(id: string, derniere: Date | null): Promise<void> {
  if (derniere && Date.now() - derniere.getTime() < INTERVALLE_CONNEXION_MS) return;

  // Écriture technique, non journalisée (`derniereConnexionLe` est dans les
  // champs techniques du test d'architecture) : elle ne dit rien d'une
  // décision humaine, et une ligne par affichage de page noierait l'historique.
  await db.utilisateur.update({
    where: { id },
    data: { derniereConnexionLe: new Date() },
  });
}

/**
 * Établit l'utilisateur courant à partir de l'identité prouvée.
 *
 * `administrateursInitiaux` reçoit les adresses déclarées dans la
 * configuration : elles obtiennent ADMIN à la création, faute de quoi personne
 * ne pourrait ouvrir l'écran d'administration sur une base neuve.
 *
 * Renvoie un échec si l'identité est inexploitable, ou si le compte a été
 * désactivé — un départ doit fermer la porte, même si Microsoft, lui, laisse
 * encore entrer.
 */
export async function resoudreUtilisateurConnecte(
  identite: unknown,
): Promise<ResultatService<UtilisateurCourant>> {
  const analyse = schemaIdentiteConnectee.safeParse(identite);
  if (!analyse.success) return echecValidation(analyse.error);

  const { oid, email } = analyse.data;

  const existant = await db.utilisateur.findFirst({
    // L'identifiant Microsoft d'abord : il survit à un changement d'adresse.
    where: oid ? { OR: [{ entraOid: oid }, { email }] } : { email },
    select: { ...CHAMPS_UTILISATEUR, actif: true, entraOid: true, derniereConnexionLe: true },
    orderBy: { entraOid: { sort: "desc", nulls: "last" } },
  });

  // ACCÈS SUR INVITATION (lot 8). Microsoft prouve QUI est là ; le CRM décide
  // si cette personne entre. Une identité valide sans fiche n'ouvre donc rien
  // — et le message ne dit pas si l'adresse est connue : il n'y a rien à
  // apprendre d'un refus.
  if (!existant) return echecDroit(MESSAGE_SANS_ACCES);
  if (!existant.actif) return echecDroit(MESSAGE_SANS_ACCES);
  // Invitée, mais sans habilitation choisie : c'est l'état d'un ancien
  // SUPPORT que la migration a laissé à l'arbitrage d'un humain.
  if (!existant.habilitation) return echecDroit(MESSAGE_SANS_ACCES);

  // Première connexion d'une fiche invitée : on l'attache au compte Microsoft,
  // et on le journalise — c'est un changement d'identité.
  if (oid && existant.entraOid !== oid) {
    await db.$transaction(async (transaction) => {
      const modifie = await transaction.utilisateur.update({
        where: { id: existant.id },
        data: { entraOid: oid },
      });
      await journaliserModification(
        transaction,
        "UTILISATEUR",
        existant.id,
        existant,
        modifie,
        contexteDeConnexion(existant.id),
      );
    });
  }

  await noterConnexion(existant.id, existant.derniereConnexionLe);
  return reussite(versUtilisateur(existant));
}

// -----------------------------------------------------------------------------
//  2. Le menu « Vous êtes » (développement local)
// -----------------------------------------------------------------------------

/**
 * Vérifie qu'un utilisateur peut être endossé en développement, et renvoie de
 * quoi fabriquer l'en-tête d'identité au format d'App Service.
 *
 * Sans équivalent en ligne : là, c'est Microsoft qui tranche.
 */
export async function verifierChoixUtilisateur(
  entree: unknown,
): Promise<ResultatService<UtilisateurCourant>> {
  const analyse = schemaChoixUtilisateur.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const utilisateur = await db.utilisateur.findFirst({
    where: { id: analyse.data.utilisateurId, actif: true },
    select: CHAMPS_UTILISATEUR,
  });
  if (!utilisateur) return echecIntrouvable("Cet utilisateur n'existe pas ou n'est plus actif.");

  return reussite(versUtilisateur(utilisateur));
}

// -----------------------------------------------------------------------------
//  3. Administration
// -----------------------------------------------------------------------------

export async function listerUtilisateurs(
  contexte: Contexte,
): Promise<ResultatService<UtilisateurAdministre[]>> {
  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  const utilisateurs = await db.utilisateur.findMany({
    select: CHAMPS_ADMINISTRATION,
    orderBy: [{ actif: "desc" }, { nom: "asc" }, { prenom: "asc" }],
  });

  return reussite(utilisateurs.map(versUtilisateur));
}

/**
 * Change le nom, le rôle ou l'activation d'un collaborateur.
 *
 * Deux garde-fous, qui évitent de se retrouver enfermé dehors :
 *   - on ne se retire pas à soi-même le rôle ADMIN, et on ne se désactive pas ;
 *   - il doit rester au moins un ADMIN actif dans la base.
 */
export async function modifierUtilisateur(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<UtilisateurAdministre>> {
  const analyse = schemaUtilisateur.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.utilisateur.findUnique({
    where: { id },
    include: { habilitation: { select: { verrouillee: true } } },
  });
  if (!actuel) return echecIntrouvable("Cet utilisateur n'existe plus.");

  // PERSONNE NE MODIFIE SA PROPRE HABILITATION. Se l'accorder serait le
  // chemin le plus court vers tous les droits ; se la retirer, le plus court
  // vers la porte fermée.
  const changeDHabilitation = analyse.data.habilitationId !== actuel.habilitationId;
  if (id === contexte.utilisateurId && changeDHabilitation) {
    return echec(
      "Vous ne pouvez pas changer votre propre habilitation : demandez-le à quelqu'un qui gère les utilisateurs.",
    );
  }

  const estDesactive = actuel.actif && !analyse.data.actif;
  if (id === contexte.utilisateurId && estDesactive) {
    return echec("Vous ne pouvez pas vous désactiver vous-même.");
  }

  // LE DERNIER PORTEUR DE L'HABILITATION VERROUILLÉE NE PERD NI SON
  // HABILITATION NI SON ACCÈS. Sans ce garde-fou, une base peut se retrouver
  // sans personne pour rouvrir quoi que ce soit — et aucune permission ne
  // permet de réparer cela depuis l'application.
  const perdSonVerrou =
    actuel.habilitation?.verrouillee === true && (changeDHabilitation || estDesactive);
  if (perdSonVerrou) {
    const autres = await db.utilisateur.count({
      where: {
        actif: true,
        id: { not: id },
        habilitation: { is: { verrouillee: true } },
      },
    });
    if (autres === 0) {
      return echec(
        "Il doit rester au moins un COSMIC FOUNDER actif : nommez-en un autre avant celui-ci.",
      );
    }
  }

  const modifie = await db.$transaction(async (transaction) => {
    const ecrit = await transaction.utilisateur.update({
      where: { id },
      data: analyse.data,
      select: { ...CHAMPS_ADMINISTRATION },
    });
    await journaliserModification(transaction, "UTILISATEUR", id, actuel, ecrit, contexte);
    return ecrit;
  });

  return reussite(versUtilisateur(modifie));
}
