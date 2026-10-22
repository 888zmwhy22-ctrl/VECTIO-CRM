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
import { ROLES, valeursAutorisees, type Role } from "@/lib/referentiels";
import { schemaChoixUtilisateur, schemaIdentiteConnectee, schemaUtilisateur } from "@/lib/validations";
import {
  echec,
  echecDroit,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type ResultatService,
} from "@/lib/services/contexte";
import { exigerDroit } from "@/lib/services/droits";
import { journaliserCreation, journaliserModification } from "@/lib/services/journal";

export type UtilisateurCourant = {
  id: string;
  email: string;
  prenom: string;
  nom: string;
  role: Role;
};

/** Fiche telle que l'écran d'administration l'affiche. */
export type UtilisateurAdministre = UtilisateurCourant & {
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
  role: true,
} as const;

const CHAMPS_ADMINISTRATION = {
  ...CHAMPS_UTILISATEUR,
  actif: true,
  derniereConnexionLe: true,
  creeLe: true,
  responsableId: true,
  agenceId: true,
} as const;

/**
 * Le rôle est stocké en texte (le schéma reste portable, règle 2). Une valeur
 * inconnue — base modifiée à la main, rôle retiré du référentiel — est ramenée
 * au rôle le MOINS puissant : en cas de doute, on n'accorde rien.
 */
function lireRole(valeur: string): Role {
  return (valeursAutorisees(ROLES) as readonly string[]).includes(valeur)
    ? (valeur as Role)
    : "SUPPORT";
}

function versUtilisateur<T extends { role: string }>(fiche: T): T & { role: Role } {
  return { ...fiche, role: lireRole(fiche.role) };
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
    role: "ADMIN",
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
  administrateursInitiaux: readonly string[] = [],
): Promise<ResultatService<UtilisateurCourant>> {
  const analyse = schemaIdentiteConnectee.safeParse(identite);
  if (!analyse.success) return echecValidation(analyse.error);

  const { oid, email, prenom, nom } = analyse.data;

  const existant = await db.utilisateur.findFirst({
    // L'identifiant Microsoft d'abord : il survit à un changement d'adresse.
    where: oid ? { OR: [{ entraOid: oid }, { email }] } : { email },
    select: { ...CHAMPS_UTILISATEUR, actif: true, entraOid: true, derniereConnexionLe: true },
    orderBy: { entraOid: { sort: "desc", nulls: "last" } },
  });

  if (existant) {
    if (!existant.actif) {
      return echecDroit("Votre compte a été désactivé. Contactez un administrateur.");
    }

    // Première connexion d'une fiche créée à la main : on l'attache au compte
    // Microsoft, et on le journalise — c'est un changement d'identité.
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

  const role: Role = administrateursInitiaux.includes(email) ? "ADMIN" : "COMMERCIAL";

  try {
    const cree = await db.$transaction(async (transaction) => {
      const nouveau = await transaction.utilisateur.create({
        data: {
          email,
          prenom: prenom || email.split("@")[0],
          nom,
          role,
          entraOid: oid || null,
          derniereConnexionLe: new Date(),
        },
        select: CHAMPS_UTILISATEUR,
      });
      await journaliserCreation(
        transaction,
        "UTILISATEUR",
        nouveau.id,
        contexteDeConnexion(nouveau.id),
      );
      return nouveau;
    });

    return reussite(versUtilisateur(cree));
  } catch {
    // Deux onglets ouverts en même temps à la première connexion : l'un des
    // deux perd la course sur la contrainte d'unicité. La fiche existe alors,
    // il suffit de la relire.
    const rattrape = await db.utilisateur.findUnique({
      where: { email },
      select: CHAMPS_UTILISATEUR,
    });
    if (!rattrape) return echec("Connexion impossible : votre fiche n'a pas pu être créée.");
    return reussite(versUtilisateur(rattrape));
  }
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
  const actuel = await db.utilisateur.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Cet utilisateur n'existe plus.");

  const cesseDEtreAdmin = actuel.role === "ADMIN" && analyse.data.role !== "ADMIN";
  const estDesactive = actuel.actif && !analyse.data.actif;

  if (id === contexte.utilisateurId && (cesseDEtreAdmin || estDesactive)) {
    return echec(
      "Vous ne pouvez pas retirer vos propres droits d'administration : demandez-le à un autre administrateur.",
    );
  }

  if (cesseDEtreAdmin || estDesactive) {
    const autresAdmins = await db.utilisateur.count({
      where: { actif: true, role: "ADMIN", id: { not: id } },
    });
    if (autresAdmins === 0) {
      return echec(
        "Il doit rester au moins un administrateur actif : nommez-en un autre avant celui-ci.",
      );
    }
  }

  const modifie = await db.$transaction(async (transaction) => {
    const ecrit = await transaction.utilisateur.update({
      where: { id },
      data: analyse.data,
    });
    await journaliserModification(transaction, "UTILISATEUR", id, actuel, ecrit, contexte);
    return ecrit;
  });

  return reussite(versUtilisateur(modifie));
}
