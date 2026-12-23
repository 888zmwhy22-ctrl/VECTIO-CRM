/**
 * =============================================================================
 *  Périmètre — qui voit quoi (primitives)
 * =============================================================================
 *  LA RÈGLE DU LOT 5 (règle 17 d'AGENTS.md). Jusqu'au lot 4, tout le monde
 *  lisait tout. Ce n'est plus vrai :
 *
 *    · CLOISONNÉS par périmètre — besoins, positionnements, missions, CA,
 *      marges et tableaux de bord. Un ingénieur d'affaires ne voit pas les
 *      affaires d'un collègue, même de sa propre agence.
 *    · PARTAGÉS en lecture par tout le monde — les COMPTES seuls, depuis le
 *      lot 8 : on voit qu'une entreprise existe et qui la suit, et c'est tout
 *      ce qu'il faut pour ne pas la démarcher en double (principe 6). Ses
 *      CONTACTS, eux, suivent le périmètre, comme ses besoins.
 *    · LE VIVIER est entre les deux : les personnes DISPONIBLES sont visibles
 *      de tous, celles EN MISSION ne le sont que de ceux qui les suivent —
 *      leur porteur, le porteur de leur mission, et la ligne de chacun
 *      (`filtreVivier`, plus bas). Consultants compris depuis le 17/12/2026.
 *
 *  Le PÉRIMÈTRE d'une personne, c'est elle plus toutes celles qui sont sous
 *  elle dans la pyramide, à n'importe quelle profondeur. Il ne se stocke pas :
 *  il se calcule en descendant `responsableId` (voir
 *  `src/lib/services/perimetre.ts`). Ajouter un niveau ne demande donc aucun
 *  code.
 *
 *  CE FICHIER NE CONTIENT AUCUNE REQUÊTE, comme `archivage.ts` et `entite.ts` :
 *  rien que le type et les filtres, utilisables par les services comme par les
 *  pages, et testables sans base de données. Le calcul, lui, est dans le
 *  service du même nom.
 * =============================================================================
 */

import { STATUTS_MISSION_ACTIFS } from "@/lib/missions";
import { CLAUSE_COMPTE_LIBRE, CLAUSE_CONTACT_LIBRE } from "@/lib/prospection";

/** Un compte d'une autre société ouvert par un accès partagé (règle 32). */
export type ComptePartage = { compteId: string; ecriture: boolean };

/**
 * Périmètre de lecture et d'écriture, sous une forme explicite plutôt qu'un
 * `string[] | null` : « total » et « vide » sont deux situations opposées, et
 * les confondre ouvrirait tout à quelqu'un qui ne doit rien voir.
 *
 * DEPUIS LE LOT 9d, DEUX DIMENSIONS ET UNE EXCEPTION (règle 32) :
 *
 *   · la PYRAMIDE — `utilisateurIds`, soi et toute son équipe ;
 *   · les SOCIÉTÉS — une fiche n'est visible que si sa société est l'une des
 *     siennes. « TOUTES » pour qui est rattaché au Groupe ;
 *   · les ACCÈS PARTAGÉS — des comptes d'une autre société, ouverts un par un
 *     par un Founder. Ils ouvrent les fiches du compte, JAMAIS ses chiffres :
 *     un périmètre « des chiffres » se calcule sans eux (`perimetreDe`).
 *
 * `total` n'est vrai que lorsque les deux dimensions sont ouvertes : un
 * Directeur Mistral voit toute la pyramide, mais seulement côté Mistral.
 */
export type Perimetre =
  | { total: true }
  | {
      total: false;
      /** Identifiants des porteurs visibles : soi, plus toute son équipe. */
      utilisateurIds: readonly string[];
      /** Qui regarde : ses propres fiches lui restent visibles, quelle que soit leur société. */
      soi?: string | null;
      /**
       * Les fiches SANS porteur sont-elles visibles ? Oui pour une portée
       * « groupe » (la direction les réattribue), non sinon — règle 17.
       */
      orphelins?: boolean;
      /** Codes des sociétés visibles, ou TOUTES (rattachement au Groupe). */
      societes: readonly string[] | "TOUTES";
      partages: readonly ComptePartage[];
    };

/** Périmètre sans limite : un Founder, rattaché au Groupe avec une portée groupe. */
export const PERIMETRE_TOTAL: Perimetre = { total: true };

/** Périmètre de personne : utilisé quand aucune identité n'est établie. */
export const PERIMETRE_VIDE: Perimetre = {
  total: false,
  utilisateurIds: [],
  societes: [],
  partages: [],
};

/**
 * LA CASCADE (règle 29) : peut-on CONFIER quelque chose — un compte, une
 * liste, des contacts — à cette personne ? Soi ou quelqu'un de son équipe, à
 * n'importe quelle profondeur ; tout le monde pour un périmètre total. Écrite
 * UNE fois (règle 21) : `attribuerComptes`, « Répartir », « Changer le BM
 * d'une liste », « Réattribuer les comptes » et leurs menus la relisent.
 */
export function estDeSonEquipe(perimetre: Perimetre, personneId: string | null): boolean {
  return perimetre.total || (personneId !== null && perimetre.utilisateurIds.includes(personneId));
}

/**
 * Un périmètre de pyramide seule, toutes sociétés : sert aux restrictions
 * qu'on CROISE ensuite avec le périmètre réel (`intersection`, pilotage), et
 * aux tests. Il n'ajoute aucune société ni aucun accès : il en retire.
 */
export function perimetreDesUtilisateurs(utilisateurIds: readonly string[]): Perimetre {
  return { total: false, utilisateurIds, societes: "TOUTES", partages: [] };
}

/**
 * Restreint un périmètre à une seule personne.
 *
 * ON NE REMPLACE PAS LE PÉRIMÈTRE, on l'intersecte : demander le tableau d'un
 * collègue hors de son équipe ne doit rien montrer, pas tout montrer.
 */
export function perimetreRestreint(perimetre: Perimetre, proprietaireId: string | null | undefined): Perimetre {
  if (!proprietaireId) return perimetre;
  return intersection(perimetre, [proprietaireId]);
}

/**
 * Croise un périmètre avec une liste d'identifiants : jamais une union.
 *
 * LES SOCIÉTÉS SONT GARDÉES (règle 32) : restreindre à une personne ou à une
 * agence ne doit pas faire réapparaître la société qu'on ne voit pas. Et ce
 * qu'on perd en restreignant — ses propres fiches, celles sans porteur, les
 * accès partagés — ne revient pas non plus.
 *
 * Partagée par le pilotage et les indicateurs du lot 10a : écrite deux fois,
 * l'une aurait fini par rendre ce que l'autre retirait.
 */
export function intersection(perimetre: Perimetre, ids: readonly string[]): Perimetre {
  if (perimetre.total) {
    return { total: false, utilisateurIds: [...ids], societes: "TOUTES", partages: [] };
  }
  return {
    total: false,
    utilisateurIds: perimetre.utilisateurIds.filter((id) => ids.includes(id)),
    societes: perimetre.societes,
    partages: [],
  };
}

/** Les comptes ouverts par un accès partagé — tous, ou ceux où l'on écrit. */
export function comptesPartages(perimetre: Perimetre, ecriture = false): string[] {
  if (perimetre.total) return [];
  return perimetre.partages
    .filter((partage) => !ecriture || partage.ecriture)
    .map((partage) => partage.compteId);
}

/** Vrai si cette société fait partie de celles qu'on voit. */
export function societeVisible(perimetre: Perimetre, societe: string | null | undefined): boolean {
  if (perimetre.total || perimetre.societes === "TOUTES") return true;
  return !!societe && perimetre.societes.includes(societe);
}

/**
 * Vrai si AU MOINS UNE de ces sociétés est l'une de celles qu'on voit — le
 * jugement d'un CONTACT (11/12/2026), qui en a une ou plusieurs. Aucune
 * société : invisible, sauf pour qui voit toutes les sociétés.
 */
export function societesVisibles(perimetre: Perimetre, societes: readonly { societeCode: string }[]): boolean {
  if (perimetre.total || perimetre.societes === "TOUTES") return true;
  const miennes = perimetre.societes;
  return societes.some((s) => miennes.includes(s.societeCode));
}

/**
 * Ce qu'une lecture de contact doit charger pour qu'on le juge : ses
 * sociétés. À étaler dans un `select` (ou un `include`) — un contact lu sans
 * elles est refusé par `contactVisible` et par les droits.
 */
export const SOCIETES_DU_CONTACT = { societes: { select: { societeCode: true } } } as const;

/**
 * Profondeur maximale explorée en descendant la pyramide.
 *
 * Ce n'est pas une limite fonctionnelle — trois niveaux suffisent au groupe,
 * dix laissent une marge confortable — mais un garde-fou : si un cycle était
 * introduit directement en base, en contournant le service, le calcul
 * s'arrêterait au lieu de tourner sans fin. L'ensemble des personnes déjà
 * vues joue le même rôle ; les deux ensemble rendent la boucle impossible.
 */
export const PROFONDEUR_MAX_PYRAMIDE = 10;

/**
 * Vrai si la fiche portée par `porteurId` entre dans le périmètre.
 *
 * UNE FICHE SANS PORTEUR N'ENTRE DANS AUCUN PÉRIMÈTRE RESTREINT, et c'est une
 * décision : elle n'arrive que quand un compte a été désactivé après un
 * départ. La laisser visible de tous serait une fuite ; la direction, elle, la
 * voit et peut la réattribuer (écran d'organigramme).
 */
export function estDansPerimetre(
  perimetre: Perimetre,
  porteurId: string | null | undefined,
): boolean {
  if (perimetre.total) return true;
  if (!porteurId) return perimetre.orphelins === true;
  return perimetre.utilisateurIds.includes(porteurId);
}

/**
 * Vrai si UNE fiche porteuse d'une société est visible : sa propre fiche, ou
 * une fiche de la pyramide ET de ses sociétés, ou une fiche d'un compte
 * partagé. Le jumeau en mémoire des filtres `filtre…` ci-dessous — les deux
 * disent la même chose, l'un pour une liste, l'autre pour une fiche déjà lue.
 */
export function ficheVisible(
  perimetre: Perimetre,
  fiche: { proprietaireId: string | null; entite: string; compteId?: string | null },
): boolean {
  if (perimetre.total) return true;
  if (perimetre.soi && fiche.proprietaireId === perimetre.soi) return true;
  if (estDansPerimetre(perimetre, fiche.proprietaireId) && societeVisible(perimetre, fiche.entite)) {
    return true;
  }
  return !!fiche.compteId && comptesPartages(perimetre).includes(fiche.compteId);
}

/**
 * Vrai si UN contact déjà lu est visible — le jumeau de `filtreContacts`,
 * contact LIBRE excepté (il se juge à part, `estContactLibre`, qui doit lire
 * le compte). Sa fiche, ou la pyramide ET au moins une de ses sociétés, ou un
 * compte partagé. Les sociétés sont EXIGÉES (`SOCIETES_DU_CONTACT`) :
 * `entite` n'est jamais lue.
 */
export function contactVisible(
  perimetre: Perimetre,
  contact: { proprietaireId: string | null; societes: readonly { societeCode: string }[]; compteId?: string | null },
): boolean {
  if (perimetre.total) return true;
  if (perimetre.soi && contact.proprietaireId === perimetre.soi) return true;
  if (estDansPerimetre(perimetre, contact.proprietaireId) && societesVisibles(perimetre, contact.societes)) return true;
  return !!contact.compteId && comptesPartages(perimetre).includes(contact.compteId);
}

/**
 * Vrai si la fiche est visible par la pyramide et les sociétés SEULES, accès
 * partagés exclus. C'est la condition pour en voir les CHIFFRES (règle 32) :
 * un accès partagé ouvre les besoins et les missions d'un compte, jamais leur
 * TJM, leur marge ni leur CA.
 */
export function ficheDansSonPerimetrePropre(
  perimetre: Perimetre,
  fiche: { proprietaireId: string | null; entite: string },
): boolean {
  if (perimetre.total) return true;
  if (perimetre.soi && fiche.proprietaireId === perimetre.soi) return true;
  return estDansPerimetre(perimetre, fiche.proprietaireId) && societeVisible(perimetre, fiche.entite);
}

/**
 * Clause Prisma : les fiches du périmètre, par leur propriétaire.
 *
 * ⚠️ PIÈGE SQL, celui qu'AGENTS.md signale : `proprietaireId` est facultatif,
 * et `NOT (proprietaireId IN …)` vaudrait NULL — donc faux — sur les fiches
 * sans propriétaire. On construit donc TOUJOURS l'ensemble à INCLURE, jamais
 * celui à exclure. `in: []` ne renvoie aucune ligne, ce qui est exactement ce
 * qu'il faut pour un périmètre vide.
 */
function clausePyramide(perimetre: Exclude<Perimetre, { total: true }>) {
  // Copie mutable : Prisma refuse un `readonly string[]` dans un `in`.
  const dans = { proprietaireId: { in: [...perimetre.utilisateurIds] } };
  return perimetre.orphelins ? { OR: [dans, { proprietaireId: null }] } : dans;
}

function clauseSociete(perimetre: Exclude<Perimetre, { total: true }>) {
  return perimetre.societes === "TOUTES" ? {} : { entite: { in: [...perimetre.societes] } };
}

/**
 * La clause société d'un CONTACT (11/12/2026) : au moins une de ses sociétés
 * est l'une des miennes. `clauseSociete` reste celle des objets à société
 * unique (compte, besoin, mission) ; un contact ne lit jamais `entite`.
 */
function clauseSocieteContact(perimetre: Exclude<Perimetre, { total: true }>) {
  return perimetre.societes === "TOUTES" ? {} : { societes: { some: { societeCode: { in: [...perimetre.societes] } } } };
}

/**
 * La clause commune à tous les objets qui portent un porteur ET une société :
 * (sa fiche) OU (pyramide ET société) OU (un compte partagé).
 *
 * TOUJOURS RENDUE SOUS `AND`, jamais à plat : la plupart des appelants
 * l'étalent (`...filtre…`) dans une clause qui porte déjà un `OR` — une
 * recherche, un statut —, et un `OR` à plat écraserait le leur en silence.
 */
function clauseFiche(
  perimetre: Perimetre,
  partage: (compteIds: string[]) => object,
  ...autres: object[]
): { AND?: object[] } {
  return clauseFicheAvec(perimetre, clauseSociete, partage, ...autres);
}

/** `clauseFiche`, la clause société choisie par l'objet (un contact a la sienne). */
function clauseFicheAvec(
  perimetre: Perimetre,
  societe: (perimetre: Exclude<Perimetre, { total: true }>) => object,
  partage: (compteIds: string[]) => object,
  ...autres: object[]
): { AND?: object[] } {
  if (perimetre.total) return {};
  const branches: object[] = [{ AND: [clausePyramide(perimetre), societe(perimetre)] }];
  if (perimetre.soi) branches.push({ proprietaireId: perimetre.soi });
  const partages = comptesPartages(perimetre);
  if (partages.length > 0) branches.push(partage(partages));
  branches.push(...autres);
  return { AND: [{ OR: branches }] };
}

/** Clause Prisma : les BESOINS visibles. */
export function filtreBesoins(perimetre: Perimetre) {
  return clauseFiche(perimetre, (ids) => ({ compteId: { in: ids } }));
}

/**
 * Clause Prisma : les MISSIONS visibles. Pour un CHIFFRE, passer un périmètre
 * calculé sans les accès partagés (`perimetreDe(contexte, { partages: false })`).
 */
export function filtreMissions(perimetre: Perimetre) {
  return clauseFiche(perimetre, (ids) => ({ compteId: { in: ids } }));
}

/**
 * Clause Prisma : les RECRUTEMENTS CHEZ UN CLIENT visibles (23/12/2026). La
 * pyramide de leur porteur et leur société — JAMAIS un accès partagé : un
 * recrutement porte un salaire d'embauche et un pourcentage de fees. Jumeau en
 * mémoire : `estDansSonPerimetre(…, "RECRUTEMENT_CLIENT")`.
 */
export function filtreRecrutementsClients(perimetre: Perimetre) {
  const sansPartage: Perimetre = perimetre.total ? perimetre : { ...perimetre, partages: [] };
  return clauseFiche(sansPartage, () => ({ id: { in: [] } }));
}

/**
 * Clause Prisma : les CONTACTS visibles. Depuis le 08/12/2026, s'y ajoutent les
 * contacts LIBRES — sans porteur, chez un compte libre (`CLAUSE_CONTACT_LIBRE`) —
 * de TOUT le groupe : chacun les appelle, personne ne les prend. Jumeau en
 * mémoire : `contactVisible`, OU le contact libre (`contactsLibres`).
 *
 * DEPUIS LE 11/12/2026, LA SOCIÉTÉ EST CELLE DE LA LIAISON `contacts_societes`
 * (une ou plusieurs), jamais `entite` (`clauseSocieteContact`).
 */
export function filtreContacts(perimetre: Perimetre) {
  return clauseFicheAvec(
    perimetre,
    clauseSocieteContact,
    (ids) => ({ compteId: { in: ids } }),
    ...libresSiConnecte(perimetre, CLAUSE_CONTACT_LIBRE),
  );
}

/**
 * Les fiches LIBRES ne s'ouvrent qu'à une personne CONNECTÉE : sans identité,
 * le périmètre est vide et aucune affaire n'est visible (règle 17).
 */
function libresSiConnecte(perimetre: Perimetre, clause: object): object[] {
  return !perimetre.total && perimetre.soi ? [clause] : [];
}

/** Vrai si ce périmètre est celui d'une personne connectée (les libres s'ouvrent). */
export function estConnecte(perimetre: Perimetre): boolean {
  return perimetre.total || !!perimetre.soi;
}

/**
 * Clause Prisma : les COMPTES visibles (règle 32).
 *
 * UN COMPTE SE VOIT DANS TOUTE SA SOCIÉTÉ, pas seulement dans sa pyramide :
 * savoir qu'une entreprise est suivie, et par qui, évite de la démarcher deux
 * fois — c'est la décision du lot 8, bornée à la société (choix de Louis,
 * 05/11/2026). Ses contacts et ses affaires, eux, suivent la pyramide.
 */
export function filtreComptes(perimetre: Perimetre): { AND?: object[] } {
  // Toutes les sociétés : tous les comptes. Écrit à part, parce que la
  // branche « société » serait alors une clause vide, et qu'un `OR` qui
  // contient `{}` ne se lit pas comme « tout » — la liste revenait vide.
  if (perimetre.total || perimetre.societes === "TOUTES") return {};
  const branches: object[] = [clauseSociete(perimetre)];
  if (perimetre.soi) branches.push({ proprietaireId: perimetre.soi });
  const partages = comptesPartages(perimetre);
  if (partages.length > 0) branches.push({ id: { in: partages } });
  // 08/12/2026 : un compte LIBRE s'ouvre dans tout le groupe, à qui est connecté.
  branches.push(...libresSiConnecte(perimetre, CLAUSE_COMPTE_LIBRE));
  return { AND: [{ OR: branches }] };
}

/**
 * Vrai si UN compte déjà lu est visible — le jumeau de `filtreComptes`.
 * `libre` vient de `comptesLibres` : un compte lu ne sait pas seul s'il est client.
 */
export function compteVisible(
  perimetre: Perimetre,
  compte: { id: string; entite: string; proprietaireId: string | null; libre?: boolean },
): boolean {
  if (perimetre.total) return true;
  if (perimetre.soi && compte.proprietaireId === perimetre.soi) return true;
  if (societeVisible(perimetre, compte.entite)) return true;
  if (compte.libre && perimetre.soi) return true;
  return comptesPartages(perimetre).includes(compte.id);
}

/**
 * Clause Prisma : les comptes que la PROSPECTION montre — la liste de Comptes
 * & contacts et le Mode appel (décision de Louis du 08/12/2026). Les siens et
 * ceux de sa descendance, ceux d'un accès partagé, et les comptes LIBRES de
 * tout le groupe ; jamais un compte attribué à un autre. La fiche d'un compte
 * reste lisible dans sa société (`filtreComptes`) : une mission ou un besoin
 * y mènent, et elle dit qui le suit. Jumeau en mémoire : `compteDeProspection`.
 */
export function filtreComptesProspection(perimetre: Perimetre): { AND?: object[] } {
  if (perimetre.total) return {};
  const branches: object[] = [
    { AND: [clausePyramide(perimetre), clauseSociete(perimetre)] },
    ...libresSiConnecte(perimetre, CLAUSE_COMPTE_LIBRE),
  ];
  if (perimetre.soi) branches.push({ proprietaireId: perimetre.soi });
  const partages = comptesPartages(perimetre);
  if (partages.length > 0) branches.push({ id: { in: partages } });
  return { AND: [{ OR: branches }] };
}

/** Le jumeau en mémoire de `filtreComptesProspection`, pour un compte déjà lu. */
export function compteDeProspection(
  perimetre: Perimetre,
  compte: { id: string; entite: string; proprietaireId: string | null },
  libre: boolean,
): boolean {
  if (perimetre.total || (libre && perimetre.soi)) return true;
  if (perimetre.soi && compte.proprietaireId === perimetre.soi) return true;
  if (estDansPerimetre(perimetre, compte.proprietaireId) && societeVisible(perimetre, compte.entite)) return true;
  return comptesPartages(perimetre).includes(compte.id);
}

/**
 * Clause Prisma : les contacts que la prospection montre — visibles
 * (`filtreContacts`), et dont le compte est l'un de ceux qu'elle montre. Un
 * contact sans entreprise reste à qui le suit.
 */
export function filtreContactsProspection(perimetre: Perimetre): { AND?: object[] } {
  if (perimetre.total) return {};
  return {
    AND: [
      ...(filtreContacts(perimetre).AND ?? []),
      { OR: [{ compteId: null }, { compte: { is: filtreComptesProspection(perimetre) } }] },
    ],
  };
}

/**
 * Les identifiants d'une page que la PROSPECTION ouvre (ses fiches, sa
 * descendance, les libres, les accès partagés) : le reste se montre grisé.
 * La clause est celle du Mode appel, relue sur la page — jamais une seconde
 * expression de la règle (18/12/2026).
 */
export async function idsOuverts(
  ids: string[],
  lire: (ids: string[]) => Promise<{ id: string }[]>,
  perimetre: Perimetre,
): Promise<Set<string>> {
  if (perimetre.total || ids.length === 0) return new Set(ids);
  return new Set((await lire(ids)).map((ligne) => ligne.id));
}

/**
 * Clause Prisma : les contacts que la LISTE « Comptes & contacts » montre depuis
 * le 18/12/2026 (décision de Louis) — ceux qu'on ouvre (`filtreContacts`),
 * plus tout contact NON OPPOSÉ de l'une de ses
 * sociétés (`clauseSocieteContact`, règle 81), montré grisé. Le Mode appel ne
 * la lit jamais.
 */
export function filtreContactsDeSesSocietes(perimetre: Perimetre): { AND?: object[] } {
  if (perimetre.total) return {};
  return {
    AND: [{ OR: [filtreContacts(perimetre), { AND: [clauseSocieteContact(perimetre), { optOut: false }] }] }],
  };
}

/**
 * L'étiquette du besoin rattaché à un échange ou à une tâche — ou `null` si ce
 * besoin n'est pas dans le périmètre de qui regarde.
 *
 * POURQUOI CE DÉTOUR : les échanges et les tâches sont PARTAGÉS, les besoins
 * sont CLOISONNÉS. Rattacher les uns aux autres fait voyager le titre d'un
 * besoin hors de son périmètre : la fiche d'un compte annonçait « ces besoins
 * sont suivis par une autre équipe » trois lignes au-dessus d'un échange
 * étiqueté « 2 Data Engineers senior ». Que le compte ait des affaires
 * ailleurs est une information qu'on donne ; lesquelles, non.
 */
export function etiquetteBesoin(
  perimetre: Perimetre,
  besoin: {
    id: string;
    titre: string;
    proprietaireId: string | null;
    entite: string;
    compteId: string;
  } | null,
): { id: string; titre: string } | null {
  if (!besoin || !ficheVisible(perimetre, besoin)) return null;
  return { id: besoin.id, titre: besoin.titre };
}

/**
 * Clause Prisma : les personnes du VIVIER visibles par qui regarde (lot 8).
 *
 * LE VIVIER DES DISPONIBLES EST COMMUN, et c'est un choix de métier : savoir
 * qu'un développeur est libre n'est pas une information commerciale, c'est ce
 * qui évite de le proposer deux fois ou de le rater. Dès qu'il est EN MISSION,
 * en revanche, son dossier appartient à l'affaire — et l'affaire a un
 * périmètre.
 *
 * TROIS CHEMINS, et toujours un ensemble à INCLURE (jamais une négation, qui
 * perdrait les fiches sans porteur) : la personne n'a aucune mission en cours,
 * ou sa fiche est dans le périmètre, ou l'une de ses missions en cours l'est.
 *
 * SON JUMEAU EN MÉMOIRE EST `personneVisible` (`services/visibilite.ts`), qui
 * répond pour UNE fiche déjà lue. Les deux coexistent comme `filtrePerimetre`
 * et `estDansPerimetre` : une liste ne peut pas charger les missions de deux
 * cents candidats pour les écarter ensuite. Les deux disent la même chose, et
 * un test le vérifie sur les mêmes données.
 */
export function filtreVivier(perimetre: Perimetre): { AND?: object[] } {
  if (perimetre.total) return {};
  const enMission = { in: [...STATUTS_MISSION_ACTIFS] };

  return {
    AND: [
      {
        OR: [
          // Disponible ou en intercontrat : le vivier de tout le groupe.
          { missions: { none: { statut: enMission } } },
          // EN MISSION, visible de ceux qui le SUIVENT (17/12/2026) : son
          // porteur et sa ligne — la pyramide, sans société, et les fiches
          // sans porteur pour une portée groupe, exactement comme le verdict
          // en mémoire (`personneVisible`, qui passe par `estDansSonPerimetre`).
          clausePyramide(perimetre),
          // … OU le porteur de sa MISSION et sa ligne — pyramide et société,
          // ou accès partagé à son compte (règle 32).
          { missions: { some: { statut: enMission, ...filtreMissions(perimetre) } } },
        ],
      },
    ],
  };
}

/**
 * Clause Prisma pour un objet dont le porteur est son AUTEUR : un échange
 * consigné appartient à qui l'a mené, et c'est par là qu'il entre dans un
 * périmètre et dans un entonnoir.
 */
export function filtrePerimetreAuteur(perimetre: Perimetre): { auteurId?: { in: string[] } } {
  if (perimetre.total) return {};
  return { auteurId: { in: [...perimetre.utilisateurIds] } };
}

/**
 * Clause Prisma : les fiches portées par quelqu'un de la PYRAMIDE, sans
 * condition de société. Réservée aux objets qui n'ont pas de société — un
 * candidat, un échange — : pour un besoin, une mission, un contact ou un
 * compte, utiliser le filtre de l'objet, qui ajoute la société.
 */
export function filtrePyramide(perimetre: Perimetre): object {
  if (perimetre.total) return {};
  return clausePyramide(perimetre);
}

/**
 * Clause Prisma pour un positionnement, qui a DEUX porteurs possibles : celui
 * qui le suit, et le responsable du besoin. Le recruteur présente le candidat,
 * le commercial du besoin obtient la réponse du client : les deux doivent le
 * voir (c'est déjà la règle de `droits.ts` pour l'écriture).
 */
export function filtrePerimetrePositionnement(perimetre: Perimetre): { AND?: object[] } {
  if (perimetre.total) return {};
  const dans = { in: [...perimetre.utilisateurIds] };
  const societe = clauseSociete(perimetre);
  const partages = comptesPartages(perimetre);
  // La SOCIÉTÉ d'un positionnement est celle de son besoin : un recruteur
  // Mistral qui présente un candidat sur un besoin Consulting ne le voit que
  // par le besoin — donc par un accès partagé à son compte.
  const branches: object[] = [
    { AND: [{ proprietaireId: dans }, { besoin: { is: societe } }] },
    { besoin: { is: { proprietaireId: dans, ...societe } } },
  ];
  if (partages.length > 0) branches.push({ besoin: { is: { compteId: { in: partages } } } });
  return { AND: [{ OR: branches }] };
}
