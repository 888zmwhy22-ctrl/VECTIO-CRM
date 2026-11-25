/**
 * =============================================================================
 *  Garde-fou : « cette base est-elle sur mon poste ? »
 * =============================================================================
 *  Trois commandes détruisent des données : `db:vider`, `db:reset` et
 *  `db:seed` (qui recharge le jeu de démonstration). Tant que la base était un
 *  fichier sur le disque, les lancer était sans danger.
 *
 *  Depuis le passage à PostgreSQL, `DATABASE_URL` peut désigner la base de
 *  production du groupe : un `.env` mal rempli, une variable restée dans un
 *  terminal, et la commande effacerait les vraies données. Ces trois commandes
 *  exigent donc une base LOCALE, selon une règle volontairement bête et sans
 *  échappatoire : l'hôte doit être le poste lui-même.
 *
 *  Les migrations de production, elles, passent par `prisma migrate deploy`,
 *  qui ajoute sans rien effacer : elle n'est pas gardée.
 *
 *  DEPUIS LA BASE RÉELLE DU POSTE (novembre 2026), « locale » ne suffit plus :
 *  le Mac de Louis porte deux bases, la démo (`vectio_dev`) et la RÉELLE
 *  (`vectio_reelle`), qui sera restaurée dans Azure le jour de la mise en
 *  ligne. Une base jetable est une base locale ET qui n'est pas la réelle.
 *  Ce fichier tient la moitié de la réponse qui se lit dans l'ADRESSE ; l'autre
 *  moitié, qui interroge le serveur lui-même, est dans `garde-base-reelle.ts`.
 * =============================================================================
 */

const HOTES_LOCAUX = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Les deux bases du poste. Leurs NOMS sont des constantes et non des réglages :
 * une garde qui lirait le nom de la base à protéger dans le `.env` serait
 * désarmée par le `.env` même dont elle doit protéger.
 */
export const BASE_REELLE = "vectio_reelle";
export const BASE_DEMO = "vectio_dev";

/**
 * LOT 3b — la base de PRODUCTION, sur le serveur Azure (`infra/`). Depuis la
 * mise en ligne, c'est elle qui fait foi : elle se protège exactement comme la
 * base réelle du Mac, par son nom dans l'adresse ET par la marque que le
 * script de transfert y pose (`scripts/transferer-la-base.sh`). C'est ce qui
 * fait refuser à la CLI Prisma tapée à la main un `migrate reset` ou un
 * `db push` sur la production (`prisma.config.ts`).
 */
export const BASE_PRODUCTION = "vectio_prod";

/**
 * LE RÔLE de connexion de la production (25/11/2026). Chez Supabase, en
 * attendant que Microsoft ait de la place pour PostgreSQL, la base de
 * production s'appelle `postgres` — le nom imposé par Supabase, qui ne la
 * distingue de rien. Ce qui la désigne sans ambiguïté, c'est le rôle
 * `crm_prod` (`crm_prod.<projet>` dans l'adresse du connecteur), qui n'entre
 * dans aucune autre base. Il protège donc comme le nom : où que l'adresse le
 * mentionne, la base est la réelle.
 */
export const ROLE_PRODUCTION = "crm_prod";

/**
 * Marque posée sur la base réelle elle-même (`COMMENT ON DATABASE`). Le nom
 * se change d'une commande (`ALTER DATABASE … RENAME`) ; la marque voyage avec
 * la base, et c'est le serveur qui la rend, pas une adresse qu'on aurait pu
 * mal écrire.
 */
export const MARQUE_BASE_REELLE = "VECTIO-BASE-REELLE";

/** Hôte d'une URL de base, sans l'identifiant ni le mot de passe. */
export function hoteDe(url: string | undefined): string {
  if (!url) return "(absente)";
  if (url.startsWith("file:")) return url;
  try {
    const analysee = new URL(url);
    return analysee.port ? `${analysee.hostname}:${analysee.port}` : analysee.hostname;
  } catch {
    return "(illisible)";
  }
}

/**
 * Nom de la base désigné par une URL (`…/vectio_test` → `vectio_test`).
 *
 * Il vit ici, à côté de `hoteDe`, parce que les deux répondent à la même
 * question — « quelle base vais-je toucher ? » — et que la réponse se lit
 * toujours ensemble : sur le poste, deux bases partagent le même hôte, et
 * nommer l'un sans l'autre ne distinguerait pas `vectio_dev` de `vectio_test`.
 */
export function nomDeLaBase(url: string | undefined = process.env.DATABASE_URL): string {
  try {
    return new URL(url!).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

/** Hôte et base, pour un message qui ne montre ni identifiant ni mot de passe. */
export function baseVisee(url: string | undefined = process.env.DATABASE_URL): string {
  const nom = nomDeLaBase(url);
  return nom ? `${hoteDe(url)}/${nom}` : hoteDe(url);
}

/**
 * Vrai si l'adresse mentionne la base réelle, OÙ QUE CE SOIT. Volontairement
 * plus large que le seul nom de la base : le pilote PostgreSQL de Node accepte
 * `?db=…` en paramètre, qui l'emporte sur le chemin, et un nom encodé
 * (`vectio%5Freelle`) est décodé avant la connexion. Chercher la chaîne dans
 * l'adresse décodée, sans tenir compte de la casse, ferme ces portes d'un
 * coup, au prix de refuser une base qui s'appellerait `pas_vectio_reelle` —
 * ce que personne ne regrettera.
 */
export function mentionneLaBaseReelle(url: string | undefined): boolean {
  if (!url) return false;
  let decodee = url;
  try {
    decodee = decodeURIComponent(url);
  } catch {
    // Un `%` isolé rend l'adresse indécodable : on cherche dans l'adresse
    // brute, ce qui reste juste.
  }
  const minuscules = decodee.toLowerCase();
  return (
    minuscules.includes(BASE_REELLE) ||
    minuscules.includes(BASE_PRODUCTION) ||
    minuscules.includes(ROLE_PRODUCTION)
  );
}

/**
 * Ce qu'est une base du poste, pour le bandeau de l'application et pour
 * `npm run base`. Le commentaire est celui que le SERVEUR rend : c'est lui, et
 * non le nom, qui fait foi pour la base réelle.
 */
export type NatureDeBase = "reelle" | "demo" | "test" | "autre";

export function natureDeLaBase(nom: string, commentaire: string | null): NatureDeBase {
  if (nom === BASE_REELLE || nom === BASE_PRODUCTION || commentaire === MARQUE_BASE_REELLE) return "reelle";
  if (nom === BASE_DEMO) return "demo";
  if (nom.endsWith("_test")) return "test";
  return "autre";
}

/** Vrai si l'URL désigne une base qui tourne sur le poste. */
export function estBaseLocale(url: string | undefined = process.env.DATABASE_URL): boolean {
  if (!url) return false;

  // Une base SQLite est un fichier : locale par construction. Le projet n'en
  // utilise plus, mais une URL `file:` oubliée ne doit pas passer pour distante.
  if (url.startsWith("file:")) return true;

  try {
    return HOTES_LOCAUX.has(new URL(url).hostname);
  } catch {
    // URL illisible : on refuse, plutôt que de deviner.
    return false;
  }
}

/**
 * Interrompt la commande si la base n'est pas locale, ou si son adresse
 * désigne la base réelle. Le message nomme l'hôte refusé — jamais l'URL
 * complète, qui contient le mot de passe.
 *
 * Elle est SYNCHRONE, donc elle ne peut pas interroger le serveur : les
 * scripts appellent `exigerBaseJetable` (`garde-base-reelle.ts`), qui la
 * reprend puis demande au serveur quelle base il sert vraiment.
 */
export function exigerBaseLocale(commande: string, url: string | undefined = process.env.DATABASE_URL): void {
  if (mentionneLaBaseReelle(url) || mentionneLaBaseReelle(process.env.PGDATABASE)) {
    throw new Error(refusBaseReelle(commande));
  }
  if (estBaseLocale(url)) return;

  throw new Error(
    [
      `${commande} refuse de s'exécuter : la base visée n'est pas sur ce poste.`,
      `  base visée : ${baseVisee(url)}`,
      "",
      "Cette commande détruit des données. Elle n'est autorisée que sur une base",
      "locale (npm run db:local). Pour intervenir sur une base en ligne, suivez",
      "la procédure de docs/EXPLOITATION.md.",
    ].join("\n"),
  );
}

/**
 * Le refus de la base réelle. Il ne propose AUCUNE option pour passer outre,
 * et c'est le point : une option se tape par réflexe, ou se recopie d'une
 * documentation. Pour travailler sur la démo, on bascule (`npm run base:demo`).
 */
export function refusBaseReelle(commande: string): string {
  return [
    `${commande} refuse de s'exécuter : la base visée est la BASE RÉELLE.`,
    "",
    "Cette commande détruit ou fabrique des données. Elle ne touche jamais la",
    "base réelle, sous aucune option. Pour l'utiliser sur la base de",
    "démonstration :  npm run base:demo  (puis relancer npm run dev).",
    "Pour appliquer les nouvelles migrations à la base réelle, sans rien",
    "effacer :  npm run db:mettre-a-jour",
  ].join("\n");
}

// -----------------------------------------------------------------------------
//  L'adresse que reçoit la CLI Prisma (`prisma.config.ts`)
// -----------------------------------------------------------------------------

/**
 * Les commandes Prisma qui ne parlent JAMAIS à une base : elles lisent le
 * schéma et produisent du code ou un diagnostic. Elles doivent tourner sans
 * `DATABASE_URL`, parce que la livraison construit l'application AVANT de
 * lire l'adresse de la base au coffre — et ne doit pas en recevoir une pour
 * construire (lot 3b, aucun secret dans la construction).
 */
export const COMMANDES_PRISMA_SANS_BASE = ["generate", "validate", "format", "version"];

/**
 * Les commandes Prisma admises sur la base RÉELLE (ou de production) : une
 * liste blanche, pour qu'une commande d'une future version soit refusée par
 * défaut. `migrate dev` propose de TOUT EFFACER au moindre écart.
 */
export const COMMANDES_PRISMA_SURES_SUR_LA_BASE_REELLE = [
  "migrate deploy",
  "migrate status",
  "generate",
  "studio",
  "validate",
  "format",
  "version",
];

/**
 * Une adresse FACTICE, explicite : elle ne désigne aucun serveur, aucune base
 * réelle, et ne sert qu'à satisfaire la configuration quand la commande ne se
 * connecte pas. Si une commande essayait quand même de s'en servir, elle
 * échouerait sur « localhost:1 », sans rien toucher.
 */
export const ADRESSE_FACTICE_SANS_BASE = "postgresql://generation-seulement@localhost:1/aucune_base";

function commandeCommencePar(commande: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefixe) => `${commande} `.startsWith(`${prefixe} `));
}

/**
 * L'adresse à donner à la CLI Prisma, ou une erreur qui dit pourquoi non.
 * Pure : `prisma.config.ts` l'appelle avec `process.argv` et `DATABASE_URL`,
 * les tests avec ce qu'ils veulent.
 *
 *  - adresse ABSENTE : seules les commandes sans base passent, avec l'adresse
 *    factice ; toutes les autres refusent, comme avant ;
 *  - adresse PRÉSENTE : la garde de la base réelle s'applique, inchangée.
 */
export function adresseDeLaCliPrisma(commande: string, url: string | undefined): string {
  if (!url) {
    if (commandeCommencePar(commande, COMMANDES_PRISMA_SANS_BASE)) return ADRESSE_FACTICE_SANS_BASE;
    throw new Error(
      `DATABASE_URL est absente, et « prisma ${commande} » a besoin d'une base. Copiez \`.env.example\` vers \`.env\` puis relancez la commande.`,
    );
  }
  if (mentionneLaBaseReelle(url) && !commandeCommencePar(commande, COMMANDES_PRISMA_SURES_SUR_LA_BASE_REELLE)) {
    throw new Error(refusBaseReelle(`prisma ${commande}`));
  }
  return url;
}
