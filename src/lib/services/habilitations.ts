/**
 * =============================================================================
 *  Service — Habilitations
 * =============================================================================
 *  DEPUIS LE LOT 8, LES DROITS SONT UNE DONNÉE. Ce service est l'écran de
 *  réglage de tout le CRM : cocher une case ici donne une permission de plus à
 *  tous ceux qui portent l'habilitation, sans livraison. C'est aussi, de loin,
 *  l'endroit le plus facile à retourner contre le produit — d'où les
 *  garde-fous ci-dessous, qui sont la vraie raison d'être de ce fichier.
 *
 *  LES CINQ GARDE-FOUS, ET POURQUOI :
 *
 *    1. ON NE DONNE PAS CE QU'ON N'A PAS. Ni une permission qu'on ne porte
 *       pas soi-même, ni une portée plus large que la sienne. Sans cette
 *       règle, « gérer les habilitations » serait la seule permission à
 *       obtenir : on s'en composerait une autre, complète, et on l'attribuerait
 *       à un complice — ou à soi-même en passant par quelqu'un d'autre.
 *    2. L'HABILITATION VERROUILLÉE NE SE TOUCHE PAS. Une seule l'est — COSMIC
 *       FOUNDER — et c'est elle qui garantit qu'il reste toujours quelqu'un
 *       pour rouvrir la porte. La modifier reviendrait à pouvoir la vider.
 *    3. UNE HABILITATION PORTÉE NE S'ARCHIVE PAS. Il faut d'abord réaffecter
 *       ses utilisateurs : sans cela, ils se retrouveraient sans droits à leur
 *       requête suivante, sans que personne l'ait décidé pour eux.
 *    4. RIEN NE SE SUPPRIME (règle 8). Des lignes de journal désignent ces
 *       habilitations ; effacer l'une d'elles rendrait l'historique illisible.
 *    5. TOUT EST JOURNALISÉ, dans la même transaction que l'écriture
 *       (règle 9).
 *
 *  Le CATALOGUE des permissions, lui, reste dans le code
 *  (`src/lib/permissions.ts`) : chacune est un point de contrôle vérifié dans
 *  un service. Ce fichier ne fait que composer des jeux de cases cochées.
 * =============================================================================
 */

import { filtreArchivesSansSuppression } from "@/lib/archivage";
import { CODE_ADMIN_CRM, libelleDAttribution } from "@/lib/habilitations-affichage";
import { estCreateurDuCrm } from "@/lib/services/compte-createur";
import type { VueArchives } from "@/lib/referentiels";
import { db } from "@/lib/db";
import { habilitationInitiale } from "@/lib/habilitations-initiales";
import {
  estPermission,
  estPermissionReservee,
  libellePermission,
  PERMISSIONS_RESERVEES,
  lirePortee,
  type Permission,
  type Portee,
} from "@/lib/permissions";
import { schemaHabilitation } from "@/lib/validations";
import { manque } from "@/lib/manques";
import { resoudreManques } from "@/lib/services/manques";
import {
  avecManques,
  echecDroit,
  echecEtat,
  echecIntrouvable,
  echecValidation,
  reussite,
  type Contexte,
  type EchecService,
  type ResultatService,
} from "@/lib/services/contexte";
import {
  exigerPermission,
  type AccueilDuRole,
  type VuePilotage,
} from "@/lib/services/droits";
import {
  journaliserArchivage,
  journaliserCreation,
  journaliserModification,
  type ClientTransaction,
} from "@/lib/services/journal";

/** Une habilitation telle que l'écran de réglage l'affiche. */
export type HabilitationAdministree = {
  id: string;
  /** Le nom de GESTION, unique — « COSMIC FOUNDER ». */
  nom: string;
  /** Le nom d'affichage (voie A) — « Founder » —, vide pour les autres. */
  nomAffiche: string | null;
  /** Ce qu'on lit là où l'on attribue : « Founder — COSMIC FOUNDER ». */
  libelleAttribution: string;
  description: string | null;
  /** Posé à l'installation pour les sept habilitations livrées, sinon vide. */
  code: string | null;
  portee: Portee;
  accueil: AccueilDuRole;
  vuePilotage: VuePilotage;
  verrouillee: boolean;
  archiveLe: Date | null;
  permissions: Permission[];
  /** Qui la porte aujourd'hui — ce qu'il faut réaffecter avant d'archiver. */
  utilisateurs: { id: string; prenom: string; nom: string; actif: boolean }[];
  /**
   * Vrai si CELUI QUI REGARDE peut l'attribuer. Calculé ici plutôt qu'à
   * l'écran : c'est la même règle que le garde-fou 1, et deux écritures de la
   * même règle finissent par diverger. L'écran s'en sert pour griser une
   * option ; le service la revérifie de toute façon (règle 15).
   */
  attribuable: boolean;
  /**
   * Elle porte une permission réservée hors de son socle livré, et le lecteur
   * n'est pas le créateur : il ne la modifie, ne la duplique ni ne l'attribue
   * (règle 61). L'écran le DIT, plutôt que « des permissions que la vôtre n'a
   * pas », qui serait faux pour un Admin CRM.
   */
  reserveeAuCreateur: boolean;
  /** Les cases que le lecteur ne peut pas cocher ICI : les réservées hors du
   *  socle de cette habilitation — aucune pour le créateur. */
  casesReservees: Permission[];
};

const CHAMPS = {
  id: true,
  nom: true,
  nomAffiche: true,
  description: true,
  code: true,
  portee: true,
  accueil: true,
  vuePilotage: true,
  verrouillee: true,
  archiveLe: true,
  permissions: { select: { permission: true } },
  utilisateurs: {
    select: { id: true, prenom: true, nom: true, actif: true },
    orderBy: { nom: "asc" },
  },
} as const;

// -----------------------------------------------------------------------------
//  1. Ce qu'on a le droit de donner
// -----------------------------------------------------------------------------

/**
 * Les portées, classées de la plus étroite à la plus large. Une habilitation
 * ne peut pas en recevoir une plus haute que celle de qui la compose : la
 * portée n'est pas un pouvoir de plus, c'est l'étendue de tous les autres, et
 * l'oublier rouvrirait par la fenêtre ce que le garde-fou 1 ferme à la porte.
 */
const RANG_PORTEE: Record<Portee, number> = { SOI: 0, EQUIPE: 1, GROUPE: 2 };

const LIBELLE_PORTEE: Record<Portee, string> = {
  SOI: "ses propres fiches",
  EQUIPE: "son équipe",
  GROUPE: "tout le groupe",
};

/**
 * Refuse si l'habilitation composée va plus loin que celle de son auteur.
 *
 * Le message NOMME ce qui bloque : « vous ne pouvez pas accorder X » envoie
 * décocher la bonne case, là où un refus général enverrait chercher partout.
 */
export function refusAuDelaDeSesDroits(
  contexte: Pick<Contexte, "habilitation">,
  permissions: readonly Permission[],
  portee: Portee,
): EchecService | null {
  const manquantes = permissions.filter(
    (permission) => !contexte.habilitation.permissions.has(permission),
  );
  if (manquantes.length > 0) {
    const premiere = libellePermission(manquantes[0]);
    const reste =
      manquantes.length > 1 ? ` (et ${manquantes.length - 1} autre(s))` : "";
    return echecDroit(
      `Vous ne pouvez pas accorder « ${premiere} »${reste} : votre propre habilitation ne la porte pas.`,
    );
  }

  if (RANG_PORTEE[portee] > RANG_PORTEE[contexte.habilitation.portee]) {
    return echecDroit(
      `Vous ne pouvez pas donner une portée plus large que la vôtre (${LIBELLE_PORTEE[contexte.habilitation.portee]}).`,
    );
  }

  return null;
}

/**
 * Refuse d'ATTRIBUER cette habilitation-ci, ou `null` si c'est permis.
 *
 * APPELÉE PAR LE SERVICE DES UTILISATEURS, et c'est le point d'étanchéité du
 * garde-fou 1 : composer une habilitation trop large est déjà refusé, mais
 * sans ce second contrôle il suffirait d'en attribuer une composée par
 * quelqu'un de plus haut placé pour promouvoir qui l'on veut.
 *
 * `null` en entrée — « aucune habilitation » — est permis à qui gère les
 * utilisateurs : c'est l'état d'une personne invitée dont on n'a pas encore
 * tranché le périmètre, et il ne donne aucun droit.
 */
export async function refusDAttribution(
  habilitationId: string | null,
  contexte: Contexte,
): Promise<EchecService | null> {
  if (!habilitationId) return null;

  const fiche = await db.habilitation.findUnique({
    where: { id: habilitationId },
    select: {
      nom: true,
      nomAffiche: true,
      code: true,
      portee: true,
      archiveLe: true,
      verrouillee: true,
      permissions: { select: { permission: true } },
    },
  });
  if (!fiche) return echecIntrouvable("Cette habilitation n'existe pas.");

  // COSMIC FOUNDER NE S'ATTRIBUE JAMAIS DEPUIS L'ÉCRAN (décision de Louis du
  // 09/12/2026, passation 5.4.1) : ni par l'invitation, ni sur une fiche, ni
  // par l'API, quelles que soient les permissions de qui attribue. Elle ne se
  // donne qu'en base, par `creer-fondateur`, qui refuse tant qu'un accès
  // fonctionne — il n'y a donc jamais de second COSMIC FOUNDER « par l'écran ».
  if (fiche.verrouillee) {
    return echecDroit(
      `« ${libelleDAttribution(fiche)} » ne s'attribue jamais depuis l'écran : c'est l'accès du créateur du CRM, posé en base par la procédure d'installation.`,
    );
  }

  if (fiche.archiveLe) {
    return echecEtat(
      `L'habilitation « ${fiche.nom} » est archivée : elle ne s'attribue plus. Restaurez-la ou choisissez-en une autre.`,
    );
  }

  const permissions = fiche.permissions.map((ligne) => ligne.permission).filter(estPermission);
  return (
    refusAuDelaDeSesDroits(contexte, permissions, lirePortee(fiche.portee)) ??
    (await refusPermissionsReservees(fiche.code, permissions, contexte))
  );
}

export const MESSAGE_ADMIN_CRM = "Seul le créateur du CRM attribue, modifie ou retire Admin CRM.";

/**
 * « LOUIS SEUL » (décision du 09/12/2026, passation 5.3). Refuse tout geste
 * qui DONNE, RETIRE ou MODIFIE l'habilitation Admin CRM quand son auteur n'est
 * pas le compte créateur : la composer, la modifier, la dupliquer,
 * l'archiver ; l'attribuer à une invitation ou sur une fiche ; la retirer à
 * quelqu'un ; désactiver, faire partir ou anonymiser une personne qui la
 * porte — sans quoi ce serait un moyen détourné de la lui retirer.
 *
 * Reçoit les habilitations EN JEU (l'actuelle et la voulue). L'habilitation
 * est reconnue par son CODE, jamais par son nom (règle 14). Un porteur
 * d'Admin CRM gère tous les autres utilisateurs et habilitations, mais ne
 * peut ni donner ni retirer celle-ci.
 */
export async function refusSurAdminCrm(
  habilitationIds: readonly (string | null | undefined)[],
  contexte: Contexte,
): Promise<EchecService | null> {
  const ids = habilitationIds.filter((id): id is string => Boolean(id));
  if (ids.length === 0) return null;
  const enJeu = await db.habilitation.findFirst({
    where: { id: { in: ids }, code: CODE_ADMIN_CRM },
    select: { id: true },
  });
  if (!enJeu) return null;
  if (await estCreateurDuCrm(contexte.utilisateurId)) return null;
  return avecManques(
    echecDroit(MESSAGE_ADMIN_CRM),
    await resoudreManques([manque("ADMIN_CRM_RESERVE", "l'accord du créateur du CRM")], contexte),
  );
}

// -----------------------------------------------------------------------------
//  Les permissions réservées (09/12/2026, règle 61)
// -----------------------------------------------------------------------------

/**
 * Les habilitations LIVRÉES qu'un Admin CRM doit pouvoir gérer, bien qu'elles
 * portent d'origine des permissions réservées (finance, rémunérations,
 * export…). Reconnues par leur CODE, qu'aucun écran ne pose (règle 14) : une
 * habilitation composée à l'écran n'en a jamais.
 */
const CODES_GERES_PAR_ADMIN = ["FOUNDER", "MANAGER"] as const;

/**
 * Ce que cette habilitation porte de RÉSERVÉ au-delà de son socle livré.
 *
 * LE SOCLE se lit dans le CODE (`habilitations-initiales.ts`), jamais en base :
 * si le socle venait de la base, il suffirait de cocher une case de plus sur
 * le Founder pour que la case devienne « d'origine ». Une habilitation sans
 * code n'a pas de socle : toute permission réservée y est de trop.
 */
export function reserveesHorsSocle(
  code: string | null | undefined,
  permissions: readonly Permission[],
): Permission[] {
  const socle = new Set<Permission>(
    code && (CODES_GERES_PAR_ADMIN as readonly string[]).includes(code)
      ? habilitationInitiale(code).permissions.filter(estPermissionReservee)
      : [],
  );
  return permissions.filter(
    (permission) => estPermissionReservee(permission) && !socle.has(permission),
  );
}

/**
 * Les cases réservées qu'un lecteur ne peut pas cocher sur cette habilitation
 * (`null` : une habilitation à composer). Le formulaire les grise ; le service
 * refuserait de toute façon (règle 15).
 */
export function casesReserveesPour(code: string | null | undefined, createur: boolean): Permission[] {
  if (createur) return [];
  return reserveesHorsSocle(code, PERMISSIONS_RESERVEES);
}

/**
 * LE SUPER-ADMINISTRATEUR NE SE FABRIQUE PAS (décision de Louis du
 * 09/12/2026). Refuse, à qui n'est pas le compte créateur, de composer, de
 * modifier, de dupliquer ou d'attribuer une habilitation qui porte une
 * permission réservée (`PERMISSIONS_RESERVEES`) hors de son socle livré.
 *
 * Elle s'AJOUTE à « on ne donne que ce qu'on a » (`refusAuDelaDeSesDroits`),
 * qu'elle ne remplace pas : Admin CRM porte tout le catalogue, donc ce premier
 * garde-fou ne l'arrêtait jamais. Ce n'est pas le NOM qui fait un
 * super-administrateur, ce sont ses cases.
 *
 * `permissions` : toutes celles EN JEU — pour une modification, l'ancienne
 * liste ET la nouvelle, car retailler une habilitation réservée, c'est aussi
 * la modifier.
 */
export async function refusPermissionsReservees(
  code: string | null | undefined,
  permissions: readonly Permission[],
  contexte: Contexte,
): Promise<EchecService | null> {
  // Admin CRM a son propre refus, plus précis (`refusSurAdminCrm`), que
  // chaque geste appelle aussi.
  if (code === CODE_ADMIN_CRM) return null;
  const enTrop = [...new Set(reserveesHorsSocle(code, permissions))];
  if (enTrop.length === 0) return null;
  if (await estCreateurDuCrm(contexte.utilisateurId)) return null;

  const createur = await db.utilisateur.findFirst({
    where: { createurDuCrm: true },
    select: { prenom: true, nom: true },
    orderBy: { id: "asc" },
  });
  const qui = createur ? ` (${createur.prenom} ${createur.nom})` : "";
  const noms = enTrop.slice(0, 3).map((permission) => `« ${libellePermission(permission)} »`);
  const reste = enTrop.length > 3 ? ` et ${enTrop.length - 3} autre(s)` : "";
  return avecManques(
    echecDroit(
      `${MESSAGE_PERMISSIONS_RESERVEES} Ici : ${noms.join(", ")}${reste}. Demandez au créateur du CRM${qui}.`,
    ),
    await resoudreManques(
      [manque("PERMISSIONS_RESERVEES", "l'accord du créateur du CRM")],
      contexte,
    ),
  );
}

export const MESSAGE_PERMISSIONS_RESERVEES =
  "Cette habilitation porte des permissions réservées (finance, rémunérations, journal, export, suppression, Claude, droits…) : seul le créateur du CRM la compose, la modifie, la duplique ou l'attribue.";

/** Vrai si cette personne peut attribuer cette habilitation telle qu'elle est. */
export function peutAttribuer(
  contexte: Contexte,
  habilitation: {
    portee: Portee;
    permissions: readonly Permission[];
    archiveLe: Date | null;
    verrouillee?: boolean;
    code?: string | null;
  },
  /** Le lecteur est-il le compte créateur ? Seul lui attribue Admin CRM et
   *  une habilitation qui porte une permission réservée. */
  createur = false,
): boolean {
  if (habilitation.archiveLe) return false;
  // Jamais COSMIC FOUNDER depuis l'écran ; Admin CRM par le créateur seul.
  if (habilitation.verrouillee) return false;
  if (habilitation.code === CODE_ADMIN_CRM && !createur) return false;
  // Une permission réservée hors du socle livré : le créateur seul.
  if (!createur && reserveesHorsSocle(habilitation.code, habilitation.permissions).length > 0) {
    return false;
  }
  return (
    refusAuDelaDeSesDroits(contexte, habilitation.permissions, habilitation.portee) === null
  );
}

// -----------------------------------------------------------------------------
//  2. Lecture
// -----------------------------------------------------------------------------

/** La fiche telle que la base la rend, avant traduction. */
type FicheLue = {
  id: string;
  nom: string;
  nomAffiche: string | null;
  description: string | null;
  code: string | null;
  portee: string;
  accueil: string;
  vuePilotage: string;
  verrouillee: boolean;
  archiveLe: Date | null;
  permissions: { permission: string }[];
  utilisateurs: { id: string; prenom: string; nom: string; actif: boolean }[];
};

/**
 * Traduit la fiche brute. Une permission inconnue du catalogue est IGNORÉE —
 * retirer une permission du code ne doit pas laisser un droit fantôme dans une
 * base où la ligne existe encore —, exactement comme à la connexion.
 */
function versHabilitation(contexte: Contexte, fiche: FicheLue, createur = false): HabilitationAdministree {
  const permissions = fiche.permissions
    .map((ligne) => ligne.permission)
    .filter(estPermission);
  const portee = lirePortee(fiche.portee);

  return {
    id: fiche.id,
    nom: fiche.nom,
    nomAffiche: fiche.nomAffiche,
    libelleAttribution: libelleDAttribution(fiche),
    description: fiche.description,
    code: fiche.code,
    portee,
    accueil: lireAccueilStocke(fiche.accueil),
    vuePilotage: lireVueStockee(fiche.vuePilotage),
    verrouillee: fiche.verrouillee,
    archiveLe: fiche.archiveLe,
    permissions,
    utilisateurs: fiche.utilisateurs,
    attribuable: peutAttribuer(
      contexte,
      { portee, permissions, archiveLe: fiche.archiveLe, verrouillee: fiche.verrouillee, code: fiche.code },
      createur,
    ),
    reserveeAuCreateur:
      !createur &&
      fiche.code !== CODE_ADMIN_CRM &&
      reserveesHorsSocle(fiche.code, permissions).length > 0,
    casesReservees: casesReserveesPour(fiche.code, createur),
  };
}

/**
 * Qui peut OUVRIR cet écran : celui qui compose les habilitations, et celui
 * qui les attribue. Le second en a besoin pour la même raison que le premier —
 * on ne confie pas une habilitation dont on ne peut pas lire le contenu.
 * L'ÉCRITURE, elle, exige « gérer les habilitations » et rien d'autre.
 */
function exigerLectureDesHabilitations(contexte: Contexte): EchecService | null {
  if (
    contexte.habilitation.permissions.has("GERER_HABILITATIONS") ||
    contexte.habilitation.permissions.has("GERER_UTILISATEURS")
  ) {
    return null;
  }
  return exigerPermission(contexte, "GERER_HABILITATIONS");
}

export async function listerHabilitations(
  contexte: Contexte,
  vue: VueArchives = "actifs",
): Promise<ResultatService<HabilitationAdministree[]>> {
  const refus = exigerLectureDesHabilitations(contexte);
  if (refus) return refus;

  const habilitations = await db.habilitation.findMany({
    where: filtreArchivesSansSuppression(vue),
    select: CHAMPS,
    orderBy: { nom: "asc" },
  });

  // LA PLUS LARGE D'ABORD, comme sur la grille livrée : on lit une liste de
  // droits du plus étendu au plus restreint. Le tri se fait EN MÉMOIRE parce
  // que la portée est stockée en texte — un `orderBy` SQL classerait par
  // ordre alphabétique (SOI, GROUPE, EQUIPE), et l'écran affichait
  // l'alternant au-dessus de la direction.
  const createur = await estCreateurDuCrm(contexte.utilisateurId);
  return reussite(
    habilitations
      .map((fiche) => versHabilitation(contexte, fiche, createur))
      .sort(
        (gauche, droite) =>
          RANG_PORTEE[droite.portee] - RANG_PORTEE[gauche.portee] ||
          gauche.nom.localeCompare(droite.nom, "fr"),
      ),
  );
}

export async function lireHabilitation(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<HabilitationAdministree>> {
  const refus = exigerLectureDesHabilitations(contexte);
  if (refus) return refus;

  const fiche = await db.habilitation.findUnique({ where: { id }, select: CHAMPS });
  if (!fiche) return echecIntrouvable("Cette habilitation n'existe plus.");

  return reussite(versHabilitation(contexte, fiche, await estCreateurDuCrm(contexte.utilisateurId)));
}

// -----------------------------------------------------------------------------
//  3. Écriture
// -----------------------------------------------------------------------------

/**
 * Un nom déjà pris est un refus, pas une erreur de base.
 *
 * La comparaison ignore la casse alors que la contrainte d'unicité de
 * PostgreSQL, elle, en tient compte : « Recruteur » et « RECRUTEUR » seraient
 * deux habilitations distinctes dans la base et la même pour un lecteur. Deux
 * lignes qu'on ne sait pas distinguer à l'écran sont un piège.
 */
async function nomDejaPris(nom: string, sauf?: string): Promise<boolean> {
  const existante = await db.habilitation.findFirst({
    where: {
      nom: { equals: nom, mode: "insensitive" },
      ...(sauf ? { id: { not: sauf } } : {}),
    },
    select: { id: true },
  });
  return existante !== null;
}

/** Les permissions, en toutes lettres, pour le journal. */
function pourLeJournal(permissions: readonly Permission[]): string | null {
  if (permissions.length === 0) return null;
  return permissions.map(libellePermission).sort().join(", ");
}

/**
 * Écrit les permissions d'une habilitation en ne touchant QUE ce qui change,
 * et renvoie la différence pour le journal.
 *
 * Tout effacer puis tout réécrire donnerait le même état final et un
 * historique faux : chaque enregistrement aurait l'air d'avoir tout retiré
 * puis tout redonné.
 */
async function ecrirePermissions(
  client: ClientTransaction,
  habilitationId: string,
  avant: readonly Permission[],
  apres: readonly Permission[],
): Promise<{ ajoutees: Permission[]; retirees: Permission[] }> {
  const ajoutees = apres.filter((permission) => !avant.includes(permission));
  const retirees = avant.filter((permission) => !apres.includes(permission));

  if (retirees.length > 0) {
    await client.permissionHabilitation.deleteMany({
      where: { habilitationId, permission: { in: retirees } },
    });
  }
  if (ajoutees.length > 0) {
    await client.permissionHabilitation.createMany({
      data: ajoutees.map((permission) => ({ habilitationId, permission })),
    });
  }

  return { ajoutees, retirees };
}

export async function creerHabilitation(
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<HabilitationAdministree>> {
  const analyse = schemaHabilitation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerPermission(contexte, "GERER_HABILITATIONS");
  if (refusDroit) return refusDroit;

  const donnees = analyse.data;
  const permissions = donnees.permissions as Permission[];

  const refusPortee = refusAuDelaDeSesDroits(contexte, permissions, donnees.portee);
  if (refusPortee) return refusPortee;

  // Une habilitation composée à l'écran n'a pas de code, donc pas de socle :
  // toute permission réservée la réserve au créateur.
  const refusReservees = await refusPermissionsReservees(null, permissions, contexte);
  if (refusReservees) return refusReservees;

  if (await nomDejaPris(donnees.nom)) {
    return echecEtat("Une habilitation porte déjà ce nom.");
  }

  const creee = await db.$transaction(async (transaction) => {
    const fiche = await transaction.habilitation.create({
      data: {
        nom: donnees.nom,
        description: donnees.description,
        portee: donnees.portee,
        accueil: donnees.accueil,
        vuePilotage: donnees.vuePilotage,
        // AUCUN CODE : il ne désigne que les habilitations livrées avec le
        // produit, celles que la migration et les tests nomment. Une
        // habilitation composée à l'écran n'a aucune raison d'être nommée
        // par le code.
        permissions: { create: permissions.map((permission) => ({ permission })) },
      },
      select: CHAMPS,
    });
    await journaliserCreation(transaction, "HABILITATION", fiche.id, contexte);
    return fiche;
  });

  return reussite(versHabilitation(contexte, creee));
}

/**
 * Duplique une habilitation pour en composer une variante.
 *
 * LE GESTE LE PLUS COURANT DE CET ÉCRAN : on part d'un recruteur, on ajoute
 * une permission, on l'appelle « Recruteur confirmé ». Partir d'une page
 * blanche obligerait à recocher quinze cases, et une case oubliée ne se voit
 * pas — elle se découvre le jour où quelqu'un ne peut pas faire son travail.
 *
 * La copie est soumise au MÊME garde-fou que la création : dupliquer une
 * habilitation plus large que la sienne serait le contournement le plus
 * évident du garde-fou 1.
 */
export async function dupliquerHabilitation(
  id: string,
  contexte: Contexte,
): Promise<ResultatService<HabilitationAdministree>> {
  const refusDroit = exigerPermission(contexte, "GERER_HABILITATIONS");
  if (refusDroit) return refusDroit;

  const source = await db.habilitation.findUnique({ where: { id }, select: CHAMPS });
  if (!source) return echecIntrouvable("Cette habilitation n'existe plus.");

  const refusAdmin = await refusSurAdminCrm([id], contexte);
  if (refusAdmin) return refusAdmin;

  const modele = versHabilitation(contexte, source);

  return creerHabilitation(
    {
      nom: await nomDeCopie(modele.nom),
      description: modele.description,
      portee: modele.portee,
      accueil: modele.accueil,
      vuePilotage: modele.vuePilotage,
      permissions: modele.permissions,
    },
    contexte,
  );
}

/** « Recruteur » → « Recruteur (copie) », puis « (copie 2) », « (copie 3) »… */
async function nomDeCopie(nom: string): Promise<string> {
  const base = `${nom} (copie)`.slice(0, 80);
  if (!(await nomDejaPris(base))) return base;

  for (let rang = 2; rang <= 20; rang += 1) {
    const essai = `${nom} (copie ${rang})`.slice(0, 80);
    if (!(await nomDejaPris(essai))) return essai;
  }
  // Vingt copies de la même habilitation : on laisse la création refuser
  // plutôt que d'inventer un nom que personne ne reconnaîtra.
  return base;
}

export async function modifierHabilitation(
  id: string,
  entree: unknown,
  contexte: Contexte,
): Promise<ResultatService<HabilitationAdministree>> {
  const analyse = schemaHabilitation.safeParse(entree);
  if (!analyse.success) return echecValidation(analyse.error);

  const refusDroit = exigerPermission(contexte, "GERER_HABILITATIONS");
  if (refusDroit) return refusDroit;

  // Relecture COMPLÈTE avant écriture : c'est elle que le journal compare.
  const actuelle = await db.habilitation.findUnique({ where: { id }, select: CHAMPS });
  if (!actuelle) return echecIntrouvable("Cette habilitation n'existe plus.");

  if (actuelle.verrouillee) {
    return echecEtat(
      "Cette habilitation est verrouillée : c'est elle qui garantit qu'il reste toujours quelqu'un pour rouvrir le CRM. Dupliquez-la pour en composer une variante.",
    );
  }
  if (actuelle.archiveLe) {
    return echecEtat(
      "Cette habilitation est archivée : restaurez-la avant toute modification.",
    );
  }

  const refusAdmin = await refusSurAdminCrm([id], contexte);
  if (refusAdmin) return refusAdmin;

  const donnees = analyse.data;
  const voulues = donnees.permissions as Permission[];

  const refusPortee = refusAuDelaDeSesDroits(contexte, voulues, donnees.portee);
  if (refusPortee) return refusPortee;

  // ON NE RETIRE PAS NON PLUS CE QU'ON N'A PAS. Une habilitation qu'on ne
  // pourrait pas composer de zéro, on ne la retaille pas davantage : sans
  // cela, il suffirait d'en vider une pour couper l'accès de ceux qui la
  // portent, ce qui est l'exacte image en miroir d'une élévation de droits.
  const actuelles = actuelle.permissions
    .map((ligne) => ligne.permission)
    .filter(estPermission);
  const refusActuelles = refusAuDelaDeSesDroits(
    contexte,
    actuelles,
    lirePortee(actuelle.portee),
  );
  if (refusActuelles) return refusActuelles;

  // L'ancienne liste ET la nouvelle : ajouter une permission réservée comme
  // retailler une habilitation qui en porte, c'est l'affaire du créateur.
  const refusReservees = await refusPermissionsReservees(
    actuelle.code,
    [...actuelles, ...voulues],
    contexte,
  );
  if (refusReservees) return refusReservees;

  if (await nomDejaPris(donnees.nom, id)) {
    return echecEtat("Une habilitation porte déjà ce nom.");
  }

  const modifiee = await db.$transaction(async (transaction) => {
    const fiche = await transaction.habilitation.update({
      where: { id },
      data: {
        nom: donnees.nom,
        description: donnees.description,
        portee: donnees.portee,
        accueil: donnees.accueil,
        vuePilotage: donnees.vuePilotage,
      },
      select: CHAMPS,
    });

    const difference = await ecrirePermissions(transaction, id, actuelles, voulues);

    await journaliserModification(
      transaction,
      "HABILITATION",
      id,
      { ...actuelle, permissionsAjoutees: null, permissionsRetirees: null },
      {
        ...fiche,
        permissionsAjoutees: pourLeJournal(difference.ajoutees),
        permissionsRetirees: pourLeJournal(difference.retirees),
      },
      contexte,
    );

    return fiche;
  });

  // Les permissions viennent d'être réécrites : la fiche relue dans la
  // transaction porte encore les anciennes.
  return lireHabilitation(id, contexte).then((resultat) =>
    resultat.succes ? resultat : reussite(versHabilitation(contexte, modifiee)),
  );
}

/**
 * Archive ou restaure une habilitation. AUCUNE SUPPRESSION (règle 8) : des
 * lignes de journal la désignent, et un utilisateur archivé pourrait l'avoir
 * portée.
 */
export async function changerArchivageHabilitation(
  id: string,
  operation: "archiver" | "restaurer",
  contexte: Contexte,
): Promise<ResultatService<HabilitationAdministree>> {
  const refusDroit = exigerPermission(contexte, "GERER_HABILITATIONS");
  if (refusDroit) return refusDroit;

  const actuelle = await db.habilitation.findUnique({ where: { id }, select: CHAMPS });
  if (!actuelle) return echecIntrouvable("Cette habilitation n'existe plus.");

  if (actuelle.verrouillee) {
    return echecEtat(
      "Cette habilitation est verrouillée : elle ne s'archive pas, pour qu'il reste toujours quelqu'un pour rouvrir le CRM.",
    );
  }

  const refusAdmin = await refusSurAdminCrm([id], contexte);
  if (refusAdmin) return refusAdmin;

  // ON RÉAFFECTE AVANT D'ARCHIVER. Archiver une habilitation portée
  // couperait l'accès de ses porteurs à leur requête suivante, sans que
  // personne l'ait décidé pour eux — et le message ne le dirait pas.
  if (operation === "archiver" && actuelle.utilisateurs.length > 0) {
    const nombre = actuelle.utilisateurs.length;
    return avecManques(
      echecEtat(
        `${nombre} utilisateur(s) portent encore cette habilitation : donnez-leur en une autre avant de l'archiver.`,
      ),
      await resoudreManques([manque("HABILITATION_PORTEE", `une autre habilitation pour ${nombre} utilisateur(s)`)], contexte),
    );
  }

  const dejaDansLEtatVoulu =
    operation === "archiver" ? actuelle.archiveLe !== null : actuelle.archiveLe === null;
  if (dejaDansLEtatVoulu) return reussite(versHabilitation(contexte, actuelle));

  const fiche = await db.$transaction(async (transaction) => {
    const ecrite = await transaction.habilitation.update({
      where: { id },
      data:
        operation === "archiver"
          ? { archiveLe: new Date(), archiveParId: contexte.utilisateurId }
          : { archiveLe: null, archiveParId: null },
      select: CHAMPS,
    });
    await journaliserArchivage(
      transaction,
      "HABILITATION",
      id,
      operation === "archiver" ? "ARCHIVAGE" : "RESTAURATION",
      contexte,
    );
    return ecrite;
  });

  return reussite(versHabilitation(contexte, fiche));
}

// -----------------------------------------------------------------------------
//  Réglages d'affichage lus en base
// -----------------------------------------------------------------------------
//  Une valeur inconnue — base modifiée à la main, option retirée du
//  catalogue — retombe sur le cas le plus courant. Ce ne sont pas des droits :
//  se tromper ici fait arriver quelqu'un sur le mauvais écran, pas ouvrir une
//  porte. La portée, elle, passe par `lirePortee`, qui refuse en se
//  rabattant sur la plus étroite.

function lireAccueilStocke(valeur: string): AccueilDuRole {
  return valeur === "pilotage" || valeur === "pipeline" ? valeur : "jour";
}

function lireVueStockee(valeur: string): VuePilotage {
  return valeur === "direction" || valeur === "equipe" ? valeur : "affaires";
}
