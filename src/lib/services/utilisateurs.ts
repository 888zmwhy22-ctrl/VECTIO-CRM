/**
 * =============================================================================
 *  Service — Utilisateurs
 * =============================================================================
 *  Deux responsabilités :
 *
 *    1. ÉTABLIR QUI AGIT, à partir d'une identité prouvée par Microsoft.
 *       Depuis le lot 8, l'ACCÈS SE DONNE SUR INVITATION : une identité valide
 *       n'ouvre plus rien par elle-même, et il n'y a plus de création
 *       automatique à la première connexion.
 *
 *    2. ADMINISTRER les utilisateurs — inviter, habiliter, désactiver — ce que
 *       permettent les permissions de gestion, et qui est journalisé comme
 *       toute écriture.
 *
 *  Le rattachement se fait d'abord sur l'identifiant Microsoft (`entraOid`),
 *  qui ne change jamais, et à défaut sur l'adresse e-mail : c'est ainsi qu'une
 *  fiche invitée se reconnaît au premier passage de la personne.
 *
 *  LA TOUTE PREMIÈRE FICHE, elle, n'a personne pour l'inviter : elle vient de
 *  `premier-acces.ts`, lancé en ligne de commande.
 * =============================================================================
 */

import { alignerPosteSurHabilitation } from "@/lib/services/poste-habilitation";
import { db } from "@/lib/db";
import { ENTITE_PAR_DEFAUT } from "@/lib/entite";
import { estPermission, lirePortee } from "@/lib/permissions";
import { estOngletTableauDeBord, type OngletTableauDeBord } from "@/lib/plan-du-site";
import { lireTailleTexte, lireTheme, type TailleTexte, type Theme } from "@/lib/referentiels";
import { autresOnglets, schemaOngletTableauDeBord } from "@/lib/validations";
import { estRattacheAuGroupe } from "@/lib/rattachement-groupe";
import { nomDHabilitationAffiche } from "@/lib/habilitations-affichage";
import { contientTexte, nomComplet, normaliser, rechercheMultiMots } from "@/lib/utils";
import type { Prisma } from "@/generated/prisma/client";
import {
  schemaChoixUtilisateur,
  schemaCorrectionAdresse,
  schemaHorsPilotage,
  schemaIdentiteConnectee,
  schemaInvitation,
  schemaLeverProtectionCreateur,
  schemaPreferences,
  schemaRemettreProtectionCreateur,
  schemaTelephonePro,
  schemaUtilisateur,
} from "@/lib/validations";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import {
  avecManques,
  echec,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  AUCUNE_HABILITATION,
  AUCUNE_SOCIETE,
  type Contexte,
  type EchecService,
  type HabilitationEffective,
  type ResultatService,
  type SocietesDuContexte,
} from "@/lib/services/contexte";
import {
  exigerDroit,
  exigerEcriture,
  porteToutesLesPermissions,
  type AccueilDuRole,
  type VuePilotage,
} from "@/lib/services/droits";
import { refusDAttribution, refusSurAdminCrm } from "@/lib/services/habilitations";
import { refusSurLeCreateur } from "@/lib/services/compte-createur";
import { verifierSocietesAttribuables } from "@/lib/services/societes";
import { journaliserCreation, journaliserDecision, journaliserModification } from "@/lib/services/journal";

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
    /**
     * Le nom qu'on LIT (voie A du 09/12/2026) : « Founder » pour COSMIC
     * FOUNDER. `nom` reste le nom de gestion, celui des messages et du journal.
     */
    nomAffiche: string;
  };
  /**
   * Le compte créateur du CRM (09/12/2026). L'étoile qui le dit ne s'affiche
   * qu'à qui gère les utilisateurs (`etoileVisible`) : les écrans décident à
   * partir du contexte du LECTEUR, jamais de cette seule valeur.
   */
  createurDuCrm: boolean;
  /**
   * Ses sociétés (lot 9d, règle 32) : avec l'habilitation, ce qui décide de
   * ce qu'elle voit. Lues en même temps, pour la même raison — chaque page en
   * a besoin pour fabriquer son contexte.
   */
  societes: SocietesDuContexte;
  /**
   * Ce que la personne a réglé pour elle-même (lot 9a). Ils voyagent avec
   * l'identité parce que le gabarit en a besoin à CHAQUE page — couper les
   * animations suppose de le savoir avant d'afficher quoi que ce soit, et
   * aller les relire dans chaque écran reviendrait à une requête de plus par
   * page.
   */
  preferences: {
    /** Vide : on suit la page d'accueil de l'habilitation. */
    accueil: AccueilDuRole | null;
    animationsReduites: boolean;
    /** Lot K : le son des célébrations, coupé par défaut. */
    sonAnimations: boolean;
    /** Lot 10h : le dernier onglet ouvert, pour `/tableau-de-bord` sans paramètre. */
    ongletTableauDeBord: OngletTableauDeBord | null;
    /** Lot 10h : « normale » ou « grande ». */
    tailleTexte: TailleTexte;
    /** Lot 11a : « clair », « sombre » ou « systeme ». */
    theme: Theme;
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
  /** Rempli : la fiche est figée, et son nom est « Ancien utilisateur n°X ». */
  anonymiseLe: Date | null;
  /** 11/12/2026 : hors « Mon équipe » et sans objectif commercial (CFO, CTO…). */
  horsPilotageCommercial: boolean;
  profilNonCommercial: string | null;
};

const CHAMPS_UTILISATEUR = {
  id: true,
  email: true,
  prenom: true,
  nom: true,
  intitulePoste: true,
  accueilPrefere: true,
  animationsReduites: true,
  sonAnimations: true,
  ongletTableauDeBord: true,
  tailleTexte: true,
  theme: true,
  createurDuCrm: true,
  habilitation: {
    select: {
      id: true,
      nom: true,
      nomAffiche: true,
      portee: true,
      accueil: true,
      vuePilotage: true,
      verrouillee: true,
      permissions: { select: { permission: true } },
    },
  },
  societes: { select: { societe: { select: { code: true, couvreLeGroupe: true } } } },
} as const;

const CHAMPS_ADMINISTRATION = {
  ...CHAMPS_UTILISATEUR,
  habilitationId: true,
  actif: true,
  derniereConnexionLe: true,
  creeLe: true,
  responsableId: true,
  agenceId: true,
  anonymiseLe: true,
  horsPilotageCommercial: true,
  profilNonCommercial: true,
} as const;

type FicheAvecHabilitation = {
  societes: { societe: { code: string; couvreLeGroupe: boolean } }[];
  accueilPrefere: string | null;
  animationsReduites: boolean;
  sonAnimations: boolean;
  ongletTableauDeBord: string | null;
  tailleTexte: string;
  theme: string;
  createurDuCrm: boolean;
  habilitation: {
    id: string;
    nom: string;
    nomAffiche: string | null;
    portee: string;
    accueil: string;
    vuePilotage: string;
    verrouillee: boolean;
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
    societes: societesDe(fiche),
    preferences: {
      // Une valeur inconnue — un réglage retiré du catalogue depuis — vaut
      // « rien réglé », donc l'accueil de l'habilitation : on ne renvoie
      // personne sur un écran qui n'existe plus.
      accueil: estAccueil(fiche.accueilPrefere) ? fiche.accueilPrefere : null,
      animationsReduites: fiche.animationsReduites,
      sonAnimations: fiche.sonAnimations,
      ongletTableauDeBord: estOngletTableauDeBord(fiche.ongletTableauDeBord) ? fiche.ongletTableauDeBord : null,
      tailleTexte: lireTailleTexte(fiche.tailleTexte),
      theme: lireTheme(fiche.theme),
    },
    habilitation: {
      id: source?.id ?? null,
      nom: source?.nom ?? "Aucune habilitation",
      nomAffiche: source ? nomDHabilitationAffiche(source) : "Aucune habilitation",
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

/**
 * Ses rattachements, au format du contexte. Le Groupe ouvre tout — et
 * l'habilitation verrouillée y rattache d'office (`rattachement-groupe.ts`) ;
 * sinon, la liste des codes — vide pour une personne qu'on n'a rattachée à
 * rien, qui ne voit alors aucune affaire, comme une personne sans
 * habilitation n'en fait aucune.
 */
function societesDe(fiche: FicheAvecHabilitation): SocietesDuContexte {
  return {
    codes: fiche.societes.map((ligne) => ligne.societe.code).sort(),
    toutLeGroupe: estRattacheAuGroupe(fiche),
  };
}

/** Un accueil que le catalogue connaît, et rien d'autre. */
function estAccueil(valeur: string | null): valeur is AccueilDuRole {
  return valeur === "pilotage" || valeur === "pipeline" || valeur === "jour";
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
    societes: AUCUNE_SOCIETE,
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
 * La fiche d'une identité Microsoft : par son identifiant Entra d'abord (il
 * survit à un changement d'adresse), sinon par son adresse. Écrite une fois,
 * pour `resoudreUtilisateurConnecte` ET pour `identiteAdmise` — deux
 * recherches écrites à part finiraient par ne pas trouver la même fiche.
 */
function clauseDeLIdentite(oid: string | undefined, email: string) {
  return oid ? { OR: [{ entraOid: oid }, { email }] } : { email };
}

/**
 * QUI ENTRE, en une ligne (lot 8, règle 10) : une fiche qui existe, ACTIVE, et
 * dotée d'une habilitation. Une invitée sans habilitation est dans la liste,
 * pas encore dans le CRM. Aucune création : une identité sans fiche n'ouvre
 * rien.
 */
function ficheAdmise(
  fiche: { actif: boolean; habilitation: unknown } | null,
): fiche is NonNullable<typeof fiche> & { habilitation: NonNullable<unknown> } {
  return fiche !== null && fiche.actif && fiche.habilitation !== null;
}

/**
 * La même décision que `resoudreUtilisateurConnecte`, SANS RIEN ÉCRIRE : ni
 * rattachement au compte Microsoft, ni date de connexion. C'est ce que le
 * proxy demande à CHAQUE requête (`src/proxy.ts`) pour refuser d'emblée — page,
 * action, API, document, flux — toute identité que le CRM n'a pas invitée.
 * Microsoft laisse entrer tout compte du tenant (l'application Entra n'exige
 * pas d'attribution) : c'est ici que la porte se ferme.
 */
export async function identiteAdmise(identite: unknown): Promise<boolean> {
  const analyse = schemaIdentiteConnectee.safeParse(identite);
  if (!analyse.success) return false;
  const { oid, email } = analyse.data;
  // `habilitationId` plutôt que la relation (11/12/2026, temps de rendu) :
  // la clé étrangère (`onDelete: Restrict`) garantit qu'un identifiant non
  // vide désigne une habilitation qui existe — même décision, un aller-retour
  // vers la base de moins sur CHAQUE requête.
  const fiche = await db.utilisateur.findFirst({
    where: clauseDeLIdentite(oid, email),
    select: { actif: true, habilitationId: true },
    orderBy: { entraOid: { sort: "desc", nulls: "last" } },
  });
  return ficheAdmise(fiche && { actif: fiche.actif, habilitation: fiche.habilitationId });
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
    where: clauseDeLIdentite(oid, email),
    select: { ...CHAMPS_UTILISATEUR, actif: true, entraOid: true, derniereConnexionLe: true },
    orderBy: { entraOid: { sort: "desc", nulls: "last" } },
  });

  // ACCÈS SUR INVITATION (lot 8). Microsoft prouve QUI est là ; le CRM décide
  // si cette personne entre. Une identité valide sans fiche n'ouvre donc rien
  // — et le message ne dit pas si l'adresse est connue : il n'y a rien à
  // apprendre d'un refus.
  if (!ficheAdmise(existant)) return echecDroit(MESSAGE_SANS_ACCES);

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

/**
 * Identité d'une personne désignée par son identifiant, ou `null` si elle ne
 * peut pas entrer dans le CRM — fiche inconnue, désactivée, ou sans
 * habilitation (règle 10).
 *
 * SANS CONTEXTE, donc sans aucun droit vérifié : elle ne sert pas à consulter
 * une fiche mais à ÉTABLIR une identité, comme `resoudreUtilisateurConnecte`
 * le fait depuis une identité Microsoft. Son unique appelant est le mode
 * « voir comme », qui a vérifié ses droits avant de la demander
 * (`src/lib/services/voir-comme.ts`), et `tests/architecture.test.ts` la nomme
 * parmi les fonctions qui doivent rester hors du catalogue d'API : exposée
 * derrière un jeton, elle rendrait l'habilitation de n'importe qui.
 */
export async function lireIdentite(id: string): Promise<UtilisateurCourant | null> {
  const fiche = await db.utilisateur.findFirst({
    where: { id, actif: true },
    select: CHAMPS_UTILISATEUR,
  });
  if (!fiche || !fiche.habilitation) return null;

  return versUtilisateur(fiche);
}

// -----------------------------------------------------------------------------
//  2. Endosser une identité (développement local)
// -----------------------------------------------------------------------------

/**
 * Vérifie qu'un utilisateur peut être endossé en développement, et renvoie de
 * quoi fabriquer l'en-tête d'identité au format d'App Service.
 *
 * Sans équivalent en ligne : là, c'est Microsoft qui tranche, et l'action
 * serveur refuse de s'exécuter (garde-fou de `authentificationLocale`).
 *
 * DEUX SITUATIONS, ET ELLES N'APPELLENT PAS LA MÊME RÉPONSE :
 *
 *   - PERSONNE N'EST CONNECTÉ : c'est l'écran de connexion local, et il n'y a
 *     personne à qui demander ses droits. On entre. Exiger une habilitation
 *     ici rendrait l'application inatteignable sur un poste neuf — le serpent
 *     se mordrait la queue.
 *   - QUELQU'UN EST DÉJÀ ENTRÉ : changer d'identité devient un OUTIL DE TEST,
 *     et il est réservé à qui porte TOUT le catalogue de permissions —
 *     COSMIC FOUNDER dans la grille livrée. On ne nomme pas l'habilitation
 *     (règle 15 : un service qui déciderait d'après son nom rendrait le
 *     paramétrage inopérant), on regarde ce qu'elle porte.
 *
 * Pour regarder le CRM avec les yeux d'un collègue sans devenir lui, il y a
 * le mode « voir comme » (lot 8) : en lecture seule, et consigné.
 */
export async function verifierChoixUtilisateur(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<UtilisateurCourant>> {
  const analyse = schemaChoixUtilisateur.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  if (contexte.utilisateurId && !porteToutesLesPermissions(contexte)) {
    return echecDroit(
      "Changer d'identité est un outil de développement, réservé à l'habilitation qui porte toutes les permissions. Déconnectez-vous pour entrer sous une autre fiche.",
    );
  }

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

/**
 * Les deux filtres de l'écran. `SANS_VALEUR` n'est pas un identifiant mais une
 * demande : « ceux qui n'en ont pas ». C'est le filtre le plus utile des deux
 * — il montre les personnes sans habilitation, donc sans accès, que la
 * migration du lot 8 a laissées à l'arbitrage d'un humain, et celles qu'on a
 * invitées sans trancher. Sans lui, elles se perdent dans la liste.
 */
export const SANS_VALEUR = "SANS";

/**
 * Qui l'écran montre. LES ACTIFS PAR DÉFAUT : une personne partie disparaît
 * de la liste comme des sélecteurs, mais on la retrouve en un clic — c'est là
 * qu'on l'anonymise, ou qu'on réattribue ce qu'elle porte encore.
 */
export const ETATS_UTILISATEUR = [
  { valeur: "actifs", libelle: "Actifs" },
  { valeur: "desactives", libelle: "Désactivés" },
  { valeur: "tous", libelle: "Tous" },
] as const;

export type EtatUtilisateur = (typeof ETATS_UTILISATEUR)[number]["valeur"];

export function lireEtatUtilisateur(valeur: string | null | undefined): EtatUtilisateur {
  return valeur === "desactives" || valeur === "tous" ? valeur : "actifs";
}

export type FiltresUtilisateurs = {
  etat?: EtatUtilisateur;
  habilitationId?: string | null;
  agenceId?: string | null;
  /** Nom, prénom ou adresse : ce qu'on tape quand on cherche quelqu'un. */
  recherche?: string;
};

function clauseFiltre(valeur: string | null | undefined) {
  if (!valeur) return undefined;
  return valeur === SANS_VALEUR ? null : valeur;
}

export async function listerUtilisateurs(
  contexte: Contexte,
  filtres: FiltresUtilisateurs = {},
): Promise<ResultatService<UtilisateurAdministre[]>> {
  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  const habilitationId = clauseFiltre(filtres.habilitationId);
  const agenceId = clauseFiltre(filtres.agenceId);
  const recherche = filtres.recherche?.trim();
  const etat = filtres.etat ?? "actifs";

  const utilisateurs = await db.utilisateur.findMany({
    where: {
      ...(etat === "tous" ? {} : { actif: etat === "actifs" }),
      // `undefined` retire la clause, `null` cherche l'absence : la nuance
      // est exactement celle du filtre « sans habilitation ».
      ...(habilitationId !== undefined ? { habilitationId } : {}),
      ...(agenceId !== undefined ? { agenceId } : {}),
      // `contientTexte` et non `{ contains }` : PostgreSQL tient compte de la
      // casse, et « dubarry » ne retrouverait pas « Dubarry ».
      // Par mots (21/12/2026) : « Louis Dubarry » trouve la fiche.
      ...rechercheMultiMots(recherche, (mot): Prisma.UtilisateurWhereInput[] => [
        { nom: contientTexte(mot) },
        { prenom: contientTexte(mot) },
        { email: contientTexte(mot) },
      ]),
    },
    select: CHAMPS_ADMINISTRATION,
    orderBy: [{ actif: "desc" }, { nom: "asc" }, { prenom: "asc" }],
  });

  return reussite(utilisateurs.map(versUtilisateur));
}

/**
 * « INVITER COMME… » UN COLLÈGUE (audit « moins de clics », ligne 14,
 * décision de Louis du 10/12/2026) : seuls l'adresse, le prénom et le nom se
 * tapent ; le responsable, l'agence et les sociétés sont ceux du collègue,
 * l'habilitation aussi sauf si l'on en choisit une autre. Tout repasse par
 * `inviterUtilisateur` — la SEULE porte d'entrée —, donc par ses refus :
 * on n'attribue pas plus large que soi, les permissions réservées et Admin
 * CRM restent au compte créateur, COSMIC FOUNDER ne se donne jamais d'un
 * écran (règle 61). Rien en « voir comme » (`exigerDroit`).
 */
export async function inviterCommeCollegue(
  modeleId: string,
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<UtilisateurAdministre>> {
  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;
  const modele = await db.utilisateur.findUnique({
    where: { id: modeleId },
    select: {
      actif: true,
      anonymiseLe: true,
      habilitationId: true,
      responsableId: true,
      agenceId: true,
      societes: { select: { societeCode: true } },
    },
  });
  if (!modele || modele.anonymiseLe) return echecIntrouvable("Ce collègue n'existe plus.");
  if (!modele.actif) return echec("Ce collègue est désactivé : invitez la personne depuis « Inviter ».");

  const saisie = typeof entree === "object" && entree !== null ? (entree as Record<string, unknown>) : {};
  const habilitationChoisie = typeof saisie.habilitationId === "string" && saisie.habilitationId.trim() ? saisie.habilitationId : null;
  return inviterUtilisateur(
    {
      email: saisie.email,
      prenom: saisie.prenom,
      nom: saisie.nom,
      habilitationId: habilitationChoisie ?? modele.habilitationId ?? "",
      responsableId: modele.responsableId ?? "",
      agenceId: modele.agenceId ?? "",
      societes: modele.societes.map((s) => s.societeCode),
    },
    contexte,
    maintenant,
  );
}

/**
 * INVITE une personne : c'est le seul chemin d'entrée dans le CRM (lot 8).
 *
 * Avant ce lot, une identité Microsoft valide créait sa fiche toute seule, avec
 * le rôle COMMERCIAL. Pratique, et faux : le groupe partage son annuaire avec
 * des sociétés qui n'ont rien à voir avec le CRM, et « qui peut se connecter »
 * n'est pas « qui travaille ici ». Désormais Entra prouve QUI est là, et cette
 * fonction seule décide si cette personne entre.
 *
 * TOUT OU RIEN (lot 10·0). La fiche, ses sociétés et leur journal s'écrivent
 * dans UNE transaction, après que TOUT a été vérifié. Avant, la fiche naissait
 * d'abord et ses sociétés ensuite, par un second appel : un refus sur la
 * société laissait une personne invitée, sans société — donc qui ne voit
 * rien — et l'écran disait « la fiche est créée, mais pas ses sociétés ».
 * Le refus nomme désormais TOUS les blocages d'un coup : corriger un champ
 * pour découvrir le suivant au clic d'après est la pire façon de l'apprendre.
 *
 * La fiche est créée AVANT la première connexion : l'identifiant Microsoft
 * (`entraOid`) reste vide et se posera tout seul au premier passage, par
 * l'adresse e-mail.
 */
export async function inviterUtilisateur(
  entree: unknown,
  contexte: Contexte,
  maintenant: Date = new Date(),
): Promise<ResultatService<UtilisateurAdministre>> {
  const analyse = schemaInvitation.safeParse(entree);
  if (!analyse.success) {
    const refus = echecValidation(analyse.error);
    const motifs = Object.values(refus.erreurs ?? {}).flat();
    return {
      ...refus,
      message: `Rien n'a été créé : ${motifs.join(" ; ") || refus.message}`,
    };
  }

  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  const donnees = analyse.data;
  const blocages: { champ: string; motif: string }[] = [];

  // UNE ADRESSE, UNE FICHE. Le message dit laquelle existe déjà — nous sommes
  // entre administrateurs, et un refus muet enverrait créer un doublon avec
  // une adresse légèrement différente, ce qui détacherait la personne de son
  // historique le jour de sa connexion.
  const existante = await db.utilisateur.findUnique({
    where: { email: donnees.email },
    select: { prenom: true, nom: true, actif: true },
  });
  if (existante) {
    blocages.push({
      champ: "email",
      motif: existante.actif
        ? `${existante.prenom} ${existante.nom} utilise déjà cette adresse`
        : `${existante.prenom} ${existante.nom} a déjà une fiche à cette adresse, désactivée : réactivez-la plutôt que d'en créer une seconde`,
    });
  }

  // ON N'ATTRIBUE PAS PLUS LARGE QUE SOI (garde-fou du service des
  // habilitations) : sans ce contrôle, inviter serait le chemin le plus court
  // pour fabriquer un COSMIC FOUNDER complaisant.
  const refusAttribution =
    (await refusDAttribution(donnees.habilitationId, contexte)) ??
    // Admin CRM ne se donne que par le créateur du CRM (09/12/2026).
    (await refusSurAdminCrm([donnees.habilitationId], contexte));
  if (refusAttribution) {
    blocages.push({ champ: "habilitationId", motif: sansPoint(refusAttribution.message) });
  }

  for (const blocage of await verifierRattachement(donnees)) blocages.push(blocage);

  const societes = await verifierSocietesAttribuables(donnees.societes, contexte);
  if (societes.refus !== null) blocages.push({ champ: "societes", motif: societes.refus });

  if (blocages.length > 0 || societes.codes === null) {
    const erreurs: Record<string, string[]> = {};
    for (const { champ, motif } of blocages) (erreurs[champ] ??= []).push(motif);
    return echec(
      `Rien n'a été créé : ${blocages.map((blocage) => blocage.motif).join(" ; ")}.`,
      erreurs,
    );
  }
  const codes = societes.codes;

  const creee = await db.$transaction(async (transaction) => {
    const fiche = await transaction.utilisateur.create({
      data: {
        email: donnees.email,
        prenom: donnees.prenom,
        nom: donnees.nom,
        intitulePoste: donnees.intitulePoste,
        habilitationId: donnees.habilitationId,
        responsableId: donnees.responsableId,
        agenceId: donnees.agenceId,
        societes: { create: codes.map((societeCode) => ({ societeCode })) },
      },
      select: CHAMPS_ADMINISTRATION,
    });
    await journaliserCreation(transaction, "UTILISATEUR", fiche.id, contexte);
    // Ses sociétés de départ, comme le ferait un rattachement ultérieur : ce
    // n'est pas une colonne de la fiche, donc la ligne de création ne le dit pas.
    await journaliserModification(
      transaction,
      "UTILISATEUR",
      fiche.id,
      { societes: "" },
      { societes: codes.join(", ") },
      contexte,
    );
    // Lot J : le poste (donc le variable) suit l'habilitation.
    await alignerPosteSurHabilitation(transaction, fiche.id, donnees.habilitationId ?? null, contexte, maintenant);
    return fiche;
  });

  return reussite(versUtilisateur(creee));
}

/** Un message de service sans son point final, pour le joindre à d'autres. */
function sansPoint(message: string): string {
  return message.replace(/[.\s]+$/, "");
}

/**
 * Le responsable et l'agence doivent exister et être en poste. Rend TOUS les
 * blocages, pas le premier : l'invitation les annonce ensemble.
 *
 * AUCUN CYCLE À VÉRIFIER ICI, à la différence de `verifierResponsable`
 * (règle 17) : une personne qu'on vient d'inviter n'a encore personne sous
 * elle, donc aucun chemin ne peut revenir sur elle.
 */
async function verifierRattachement(donnees: {
  responsableId: string | null;
  agenceId: string | null;
}): Promise<{ champ: string; motif: string }[]> {
  const blocages: { champ: string; motif: string }[] = [];

  if (donnees.responsableId) {
    const responsable = await db.utilisateur.findFirst({
      where: { id: donnees.responsableId, actif: true },
      select: { id: true },
    });
    if (!responsable) {
      blocages.push({
        champ: "responsableId",
        motif: "le responsable choisi n'existe pas ou n'est plus en poste",
      });
    }
  }

  if (donnees.agenceId) {
    const agence = await db.agence.findFirst({
      where: { id: donnees.agenceId, actif: true },
      select: { id: true },
    });
    if (!agence) {
      blocages.push({ champ: "agenceId", motif: "l'agence choisie n'existe pas ou n'est plus ouverte" });
    }
  }

  return blocages;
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
  maintenant: Date = new Date(),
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

  // UNE FICHE ANONYMISÉE EST FIGÉE. La réactiver rouvrirait un accès sous le
  // nom « Ancien utilisateur n°X », et lui redonner un nom effacerait
  // l'anonymisation sans laisser de ligne « Anonymisation » pour le dire.
  if (actuel.anonymiseLe) {
    return echecEtat("Cette fiche a été anonymisée : elle ne se modifie plus.");
  }

  // LE COMPTE CRÉATEUR NE SE MODIFIE QUE PAR LUI-MÊME (09/12/2026) : ni son
  // nom, ni son habilitation, ni son activation — pas même par un autre COSMIC
  // FOUNDER. Vérifié AVANT les autres refus : c'est la raison la plus forte.
  const refusCreateur = await refusSurLeCreateur(id, contexte);
  if (refusCreateur) return refusCreateur;

  // PERSONNE NE MODIFIE SA PROPRE HABILITATION. Se l'accorder serait le
  // chemin le plus court vers tous les droits ; se la retirer, le plus court
  // vers la porte fermée.
  const changeDHabilitation = analyse.data.habilitationId !== actuel.habilitationId;
  if (id === contexte.utilisateurId && changeDHabilitation) {
    return echec(
      "Vous ne pouvez pas changer votre propre habilitation : demandez-le à quelqu'un qui gère les utilisateurs.",
    );
  }

  if (changeDHabilitation) {
    const refusAttribution = await refusDAttribution(analyse.data.habilitationId, contexte);
    if (refusAttribution) return refusAttribution;
  }

  const estDesactive = actuel.actif && !analyse.data.actif;
  if (id === contexte.utilisateurId && estDesactive) {
    return echec("Vous ne pouvez pas vous désactiver vous-même.");
  }

  // ADMIN CRM : la donner, la retirer, ou désactiver qui la porte, c'est le
  // créateur seul (09/12/2026). L'actuelle ET la voulue sont en jeu.
  if (changeDHabilitation || estDesactive) {
    const refusAdmin = await refusSurAdminCrm(
      changeDHabilitation ? [actuel.habilitationId, analyse.data.habilitationId] : [actuel.habilitationId],
      contexte,
    );
    if (refusAdmin) return refusAdmin;
  }

  if (changeDHabilitation || estDesactive) {
    const refusFondateur = await refusDernierFondateur(id, contexte);
    if (refusFondateur) return refusFondateur;
  }

  const modifie = await db.$transaction(async (transaction) => {
    const ecrit = await transaction.utilisateur.update({
      where: { id },
      data: analyse.data,
      select: { ...CHAMPS_ADMINISTRATION },
    });
    await journaliserModification(transaction, "UTILISATEUR", id, actuel, ecrit, contexte);
    // Lot J : le poste (donc le variable) suit l'habilitation, à partir d'aujourd'hui.
    if (changeDHabilitation) {
      await alignerPosteSurHabilitation(transaction, id, analyse.data.habilitationId ?? null, contexte, maintenant);
    }
    return ecrit;
  });

  return reussite(versUtilisateur(modifie));
}

/**
 * HORS PILOTAGE COMMERCIAL (11/12/2026) : un profil non commercial — CFO,
 * CTO — n'a pas de ligne dans « Mon équipe » et ne reçoit aucun objectif
 * commercial ; il reste dans la pyramide et partout ailleurs. Un réglage à
 * part du formulaire de la fiche : il ne touche NI au poste NI à
 * l'habilitation (« le poste suit l'habilitation », lot J). Permission de
 * gérer les utilisateurs, jamais en « voir comme » (`exigerDroit`), au journal.
 * Décocher vide le libellé : il ne dit rien d'un profil commercial.
 */
export async function changerHorsPilotage(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ id: string; horsPilotageCommercial: boolean; profilNonCommercial: string | null }>> {
  const analyse = schemaHorsPilotage.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);
  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  const actuel = await db.utilisateur.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Cet utilisateur n'existe plus.");
  if (actuel.anonymiseLe) return echecEtat("Cette fiche a été anonymisée : elle ne se modifie plus.");

  const horsPilotageCommercial = analyse.data.horsPilotageCommercial;
  const profilNonCommercial = horsPilotageCommercial ? (analyse.data.profilNonCommercial ?? null) : null;
  if (
    actuel.horsPilotageCommercial === horsPilotageCommercial &&
    actuel.profilNonCommercial === profilNonCommercial
  ) {
    return reussite({ id, horsPilotageCommercial, profilNonCommercial });
  }
  await db.$transaction(async (transaction) => {
    const ecrit = await transaction.utilisateur.update({
      where: { id },
      data: { horsPilotageCommercial, profilNonCommercial },
    });
    await journaliserModification(transaction, "UTILISATEUR", id, actuel, ecrit, contexte);
  });
  return reussite({ id, horsPilotageCommercial, profilNonCommercial });
}

/**
 * CORRIGER L'ADRESSE E-MAIL d'un utilisateur (15/12/2026).
 *
 * L'adresse n'était posée qu'à l'invitation : une faute de frappe bloquait la
 * connexion Microsoft (la fiche se reconnaît à son adresse au premier
 * passage) et la remontée des appels Flunter, et la seule issue — supprimer
 * puis réinviter — est fermée dès que la fiche a laissé la moindre trace
 * (règle 31). On corrige donc SUR PLACE, sans rien supprimer, et sans exiger
 * d'absence de trace : l'historique désigne la personne par son identifiant,
 * pas par son adresse.
 *
 * Mêmes garde-fous que les autres gestes sur une fiche : gérer les
 * utilisateurs (jamais en « voir comme »), fiche anonymisée figée, compte
 * créateur modifiable par lui seul, Admin CRM par le créateur seul. La
 * fonction reste HORS du catalogue d'API (`tests/architecture.test.ts`) :
 * changer l'adresse, c'est changer à qui la fiche s'ouvre.
 */
export async function corrigerAdresseUtilisateur(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<UtilisateurAdministre>> {
  const analyse = schemaCorrectionAdresse.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerDroit(contexte, "gerer", "UTILISATEUR");
  if (refusDroit) return refusDroit;

  // La fiche complète est relue : le journal compare chaque champ avant/après.
  const actuel = await db.utilisateur.findUnique({ where: { id } });
  if (!actuel) return echecIntrouvable("Cet utilisateur n'existe plus.");
  if (actuel.anonymiseLe) return echecEtat("Cette fiche a été anonymisée : elle ne se modifie plus.");

  const refusProtection =
    (await refusSurLeCreateur(id, contexte)) ?? (await refusSurAdminCrm([actuel.habilitationId], contexte));
  if (refusProtection) return refusProtection;

  const email = analyse.data.email;

  // UNE ADRESSE, UNE FICHE — le même contrôle et le même message qu'à
  // l'invitation. Retaper l'adresse actuelle n'est pas un conflit avec soi.
  if (email !== actuel.email) {
    const existante = await db.utilisateur.findUnique({
      where: { email },
      select: { prenom: true, nom: true, actif: true },
    });
    if (existante) {
      const motif = existante.actif
        ? `${existante.prenom} ${existante.nom} utilise déjà cette adresse`
        : `${existante.prenom} ${existante.nom} a déjà une fiche à cette adresse, désactivée`;
      return echec(`L'adresse n'a pas été corrigée : ${motif}.`, { email: [motif] });
    }
  }

  const modifie = await db.$transaction(async (transaction) => {
    // La fiche COMPLÈTE de part et d'autre : comparée à une sélection, chaque
    // champ suivi absent de celle-ci passerait pour vidé au journal.
    const ecrit = await transaction.utilisateur.update({ where: { id }, data: { email } });
    // Rien ne s'écrit si l'adresse n'a pas changé : le journal ne garde que
    // les champs qui diffèrent.
    await journaliserModification(transaction, "UTILISATEUR", id, actuel, ecrit, contexte);
    return transaction.utilisateur.findUniqueOrThrow({ where: { id }, select: CHAMPS_ADMINISTRATION });
  });

  return reussite(versUtilisateur(modifie));
}

/**
 * Refuse si cette personne est le DERNIER porteur actif de l'habilitation
 * verrouillée — COSMIC FOUNDER dans la grille livrée.
 *
 * Elle ne perd alors ni son habilitation, ni son accès, et ne part pas : sans
 * ce garde-fou, une base peut se retrouver sans personne pour rouvrir quoi que
 * ce soit, et aucune permission ne permet de réparer cela depuis
 * l'application. Une seule écriture pour trois portes — modifier, organiser
 * un départ, supprimer (`depart-utilisateur.ts`) : écrite trois fois, l'une
 * l'aurait oublié.
 *
 * On reconnaît l'habilitation à son VERROU, jamais à son nom (règle 15).
 */
export async function refusDernierFondateur(id: string, contexte: Contexte): Promise<EchecService | null> {
  const fiche = await db.utilisateur.findUnique({
    where: { id },
    select: { actif: true, habilitation: { select: { verrouillee: true } } },
  });
  if (!fiche?.actif || fiche.habilitation?.verrouillee !== true) return null;

  const autres = await db.utilisateur.count({
    where: {
      actif: true,
      id: { not: id },
      habilitation: { is: { verrouillee: true } },
    },
  });
  if (autres > 0) return null;

  return avecManques(
    echec("Il doit rester au moins un COSMIC FOUNDER actif : nommez-en un autre avant celui-ci."),
    await resoudreManques([manque("DERNIER_FONDATEUR", "un autre COSMIC FOUNDER actif")], contexte),
  );
}

// -----------------------------------------------------------------------------
//  3. Son propre profil
// -----------------------------------------------------------------------------

/**
 * Sa fiche telle que « Mon profil » l'affiche.
 *
 * Tout y est en LECTURE SEULE sauf les deux réglages : le nom, le poste,
 * l'habilitation, l'agence et le responsable se changent à l'administration,
 * par quelqu'un qui en a le droit. L'écran le dit plutôt que de laisser
 * chercher un bouton « modifier » qui n'existe pas.
 */
export type MonProfil = UtilisateurCourant & {
  /** Vide pour la direction : la pyramide se ferme par le haut (règle 17). */
  responsable: { prenom: string; nom: string } | null;
  agence: { id: string; nom: string } | null;
  derniereConnexionLe: Date | null;
  /** Lot « Documents de mission » : imprimé sur l'ordre de mission. */
  telephone: string | null;
  /** Porte l'habilitation verrouillée : peut remettre la protection de créateur. */
  habilitationVerrouillee: boolean;
};

export async function lireMonProfil(
  contexte: Contexte,
): Promise<ResultatService<MonProfil>> {
  // PAS DE DROIT À VÉRIFIER, et pas d'identifiant à recevoir non plus : la
  // seule fiche atteignable est celle du contexte. En mode « voir comme »,
  // c'est donc le profil de la personne regardée qui s'affiche — ce qui est
  // exactement le propos du mode.
  if (!contexte.utilisateurId) return echecDroit(MESSAGE_SANS_ACCES);

  const fiche = await db.utilisateur.findUnique({
    where: { id: contexte.utilisateurId },
    select: {
      ...CHAMPS_UTILISATEUR,
      derniereConnexionLe: true,
      telephone: true,
      responsable: { select: { prenom: true, nom: true } },
      agence: { select: { id: true, nom: true } },
    },
  });

  if (!fiche) return echecIntrouvable("Votre fiche est introuvable.");

  return reussite({ ...versUtilisateur(fiche), habilitationVerrouillee: fiche.habilitation?.verrouillee === true });
}

/**
 * Enregistre ses propres réglages d'affichage.
 *
 * TROIS CHOSES QUE CE SERVICE NE FAIT PAS, et chacune est une décision :
 *
 *   - il ne reçoit AUCUN identifiant : on ne règle que son propre écran ;
 *   - il ne vérifie aucune permission, parce qu'il n'y en a pas à vérifier —
 *     ces deux réglages n'ouvrent rien. Le seul refus possible est celui du
 *     mode « voir comme » (`exigerEcriture`), sans quoi on enregistrerait ses
 *     préférences sur la fiche de la personne qu'on observe ;
 *   - il ne journalise pas : voir `tests/architecture.test.ts`, où les deux
 *     colonnes sont déclarées techniques, avec la raison.
 */
export async function enregistrerMesPreferences(
  saisie: unknown,
  contexte: Contexte,
): Promise<ResultatService<UtilisateurCourant>> {
  const analyse = schemaPreferences.safeParse(saisie);
  if (!analyse.success) return echecValidation(analyse.error);

  if (!contexte.utilisateurId) return echecDroit(MESSAGE_SANS_ACCES);

  const refus = exigerEcriture(contexte);
  if (refus) return refus;

  const ecrit = await db.utilisateur.update({
    where: { id: contexte.utilisateurId },
    data: {
      accueilPrefere: analyse.data.accueil,
      animationsReduites: analyse.data.animationsReduites,
      sonAnimations: analyse.data.sonAnimations,
      tailleTexte: analyse.data.tailleTexte,
      theme: analyse.data.theme,
    },
    select: { ...CHAMPS_UTILISATEUR },
  });

  return reussite(versUtilisateur(ecrit));
}

/**
 * Son propre téléphone professionnel (lot « Documents de mission ») : il
 * s'imprime comme « Responsable de suivi » sur l'ordre de mission. Comme les
 * préférences, aucun identifiant reçu — sa fiche seulement, rien en « voir
 * comme » — mais JOURNALISÉ : c'est une coordonnée, pas un réglage d'écran.
 */
export async function enregistrerMonTelephone(
  saisie: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ telephone: string | null }>> {
  const analyse = schemaTelephonePro.safeParse(saisie);
  if (!analyse.success) return echecValidation(analyse.error);
  if (!contexte.utilisateurId) return echecDroit(MESSAGE_SANS_ACCES);
  const refus = exigerEcriture(contexte);
  if (refus) return refus;

  const id = contexte.utilisateurId;
  return reussite(
    await db.$transaction(async (transaction) => {
      const avant = await transaction.utilisateur.findUniqueOrThrow({ where: { id } });
      const apres = await transaction.utilisateur.update({ where: { id }, data: { telephone: analyse.data.telephone } });
      await journaliserModification(transaction, "UTILISATEUR", id, avant, apres, contexte);
      return { telephone: apres.telephone };
    }),
  );
}

// -----------------------------------------------------------------------------
//  4. La protection du compte créateur (09/12/2026)
// -----------------------------------------------------------------------------

/**
 * LE CRÉATEUR LÈVE SA PROPRE PROTECTION, depuis Mon profil (passation 5.4.1).
 * Lui seul : aucun identifiant n'est reçu, sa fiche est celle du contexte. Il
 * retape son nom, comparé ici ; rien en « voir comme » (`exigerEcriture`).
 * Journalisé : la valeur du champ, et une ligne DÉCISION avec le motif s'il
 * est donné (règle 62).
 *
 * Une fois levée, `refusSurLeCreateur` ne joue plus : seul
 * `refusDernierFondateur` protège encore son accès, comme celui de tout
 * COSMIC FOUNDER. Il perd aussi le pouvoir de donner Admin CRM, réservé au
 * compte créateur, jusqu'à ce qu'il la remette.
 */
export async function leverProtectionCreateur(
  saisie: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ createurDuCrm: false }>> {
  const analyse = schemaLeverProtectionCreateur.safeParse(saisie);
  if (!analyse.success) return echecValidation(analyse.error);
  if (!contexte.utilisateurId) return echecDroit(MESSAGE_SANS_ACCES);
  const refus = exigerEcriture(contexte);
  if (refus) return refus;

  const id = contexte.utilisateurId;
  const avant = await db.utilisateur.findUnique({ where: { id } });
  if (!avant) return echecIntrouvable("Votre fiche est introuvable.");
  if (!avant.createurDuCrm) {
    return echecEtat("Votre compte n'est pas protégé comme compte créateur : il n'y a rien à lever.");
  }
  if (normaliser(analyse.data.confirmation) !== normaliser(nomComplet(avant.prenom, avant.nom))) {
    return echec(
      `Le nom retapé ne correspond pas : tapez « ${nomComplet(avant.prenom, avant.nom)} » pour confirmer.`,
      { confirmation: ["Le nom ne correspond pas."] },
    );
  }

  await db.$transaction(async (transaction) => {
    const apres = await transaction.utilisateur.update({ where: { id }, data: { createurDuCrm: false } });
    await journaliserModification(transaction, "UTILISATEUR", id, avant, apres, contexte);
    await journaliserDecision(
      transaction,
      "UTILISATEUR",
      id,
      "createurDuCrm",
      `Protection de créateur levée${analyse.data.motif ? ` — motif : ${analyse.data.motif}` : ""}`,
      contexte,
    );
  });
  return reussite({ createurDuCrm: false });
}

/**
 * LA REMETTRE : le créateur seul, tant qu'il porte encore l'habilitation
 * verrouillée (passation 5.4.1). Concrètement, la personne connectée, active,
 * COSMIC FOUNDER, et aucun autre compte ne porte la marque (l'index unique
 * partiel le garantit de toute façon). Sinon, la commande en base.
 */
export async function remettreProtectionCreateur(
  saisie: unknown,
  contexte: Contexte,
): Promise<ResultatService<{ createurDuCrm: true }>> {
  const analyse = schemaRemettreProtectionCreateur.safeParse(saisie ?? {});
  if (!analyse.success) return echecValidation(analyse.error);
  if (!contexte.utilisateurId) return echecDroit(MESSAGE_SANS_ACCES);
  const refus = exigerEcriture(contexte);
  if (refus) return refus;

  const id = contexte.utilisateurId;
  const avant = await db.utilisateur.findUnique({
    where: { id },
    include: { habilitation: { select: { verrouillee: true } } },
  });
  if (!avant) return echecIntrouvable("Votre fiche est introuvable.");
  if (avant.createurDuCrm) return reussite({ createurDuCrm: true });
  if (!avant.actif || avant.habilitation?.verrouillee !== true) {
    return echecDroit(
      "Seul le créateur du CRM remet sa protection, tant qu'il porte l'habilitation verrouillée. Sinon, elle se pose en base (npm run creer-fondateur -- --marquer-createur).",
    );
  }
  const autre = await db.utilisateur.findFirst({ where: { createurDuCrm: true }, select: { prenom: true, nom: true } });
  if (autre) {
    return echecEtat(`${nomComplet(autre.prenom, autre.nom)} porte déjà la marque de créateur du CRM : il n'y en a qu'une.`);
  }

  await db.$transaction(async (transaction) => {
    const { habilitation: _ignoree, ...fiche } = avant;
    const apres = await transaction.utilisateur.update({ where: { id }, data: { createurDuCrm: true } });
    await journaliserModification(transaction, "UTILISATEUR", id, fiche, apres, contexte);
    await journaliserDecision(
      transaction,
      "UTILISATEUR",
      id,
      "createurDuCrm",
      `Protection de créateur remise${analyse.data.motif ? ` — motif : ${analyse.data.motif}` : ""}`,
      contexte,
    );
  });
  return reussite({ createurDuCrm: true });
}

/**
 * Retient le dernier onglet ouvert du tableau de bord (lot 10h).
 *
 * APPELÉ PAR LA PAGE, À L'AFFICHAGE d'un onglet : c'est la seule façon de
 * savoir « le dernier ouvert » sans minuteur ni bouton. N'écrit que si la
 * valeur change — sinon chaque clic serait une écriture. Mêmes garde-fous que
 * `enregistrerMesPreferences` : sa propre fiche seulement, rien en mode « voir
 * comme » (on ne règle pas l'écran de la personne qu'on observe), et rien au
 * journal — un réglage d'affichage n'est pas une donnée métier.
 */
export async function memoriserOngletTableauDeBord(
  onglet: unknown,
  contexte: Contexte,
): Promise<ResultatService<true>> {
  const analyse = schemaOngletTableauDeBord.safeParse(onglet);
  if (!analyse.success) return echecValidation(analyse.error);
  if (!contexte.utilisateurId) return echecDroit(MESSAGE_SANS_ACCES);
  const refus = exigerEcriture(contexte);
  if (refus) return refus;
  await db.utilisateur.updateMany({
    // Un ensemble à inclure, pas un `NOT` : sur une colonne vide, la négation
    // vaut NULL et la première mémorisation n'aurait jamais lieu.
    where: {
      id: contexte.utilisateurId,
      OR: [{ ongletTableauDeBord: null }, { ongletTableauDeBord: { in: autresOnglets(analyse.data) } }],
    },
    data: { ongletTableauDeBord: analyse.data },
  });
  return reussite(true);
}
