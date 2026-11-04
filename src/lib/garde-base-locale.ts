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
 * =============================================================================
 */

const HOTES_LOCAUX = new Set(["localhost", "127.0.0.1", "[::1]"]);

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
 * Interrompt la commande si la base n'est pas locale. Le message nomme l'hôte
 * refusé — jamais l'URL complète, qui contient le mot de passe.
 */
export function exigerBaseLocale(commande: string): void {
  if (estBaseLocale()) return;

  throw new Error(
    [
      `${commande} refuse de s'exécuter : la base visée n'est pas sur ce poste.`,
      `  base visée : ${baseVisee()}`,
      "",
      "Cette commande détruit des données. Elle n'est autorisée que sur une base",
      "locale (npm run db:local). Pour intervenir sur une base en ligne, suivez",
      "la procédure de docs/EXPLOITATION.md.",
    ].join("\n"),
  );
}
