/**
 * =============================================================================
 *  Ce qu'on garde d'une erreur serveur (audit du 16/11/2026, point I13)
 * =============================================================================
 *  Fonctions PURES : `onRequestError` (`src/instrumentation.ts`) leur passe ce
 *  que Next lui donne, elles rendent la ligne à écrire. Testées sans serveur.
 *
 *  CE QU'ON NE GARDE PAS, et c'est l'essentiel :
 *    - la chaîne de requête : une recherche y porte un nom, un email, un
 *      téléphone (`/candidats?q=jean.dupont@…`) ;
 *    - la suite du message : une erreur de base de données recopie parfois
 *      les valeurs de la requête. On garde la PREMIÈRE ligne, coupée court ;
 *    - le corps de la requête, les en-têtes, les cookies.
 *  Ce qui reste suffit à retrouver l'incident : quand, où, pour qui, quel
 *  genre d'erreur, et dans quel fichier.
 * =============================================================================
 */

const MESSAGE_MAX = 300;
const PILE_LIGNES_MAX = 12;

export type ErreurDecrite = {
  identifiant: string;
  route: string;
  chemin: string;
  methode: string;
  typeRoute: string;
  typeErreur: string;
  code: string | null;
  message: string;
  pile: string | null;
  version: string | null;
};

/** Ce que Next passe à `onRequestError`, réduit à ce qu'on lit. */
export type RequeteEnErreur = { path: string; method: string };
export type ContexteEnErreur = { routePath?: string; routeType?: string };

function texte(valeur: unknown): string | null {
  return typeof valeur === "string" && valeur.trim() !== "" ? valeur : null;
}

/** Le chemin sans sa requête ni son ancre. */
export function cheminSansRequete(chemin: string): string {
  return chemin.split(/[?#]/)[0] || "/";
}

/**
 * Un identifiant court, lisible au téléphone, quand Next n'a pas fourni de
 * `digest` (une route d'API, une action). Huit caractères suffisent à
 * retrouver une ligne parmi celles d'une même journée.
 */
export function identifiantErreur(aleatoire: () => number = Math.random): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let resultat = "";
  for (let index = 0; index < 8; index += 1) {
    resultat += alphabet[Math.floor(aleatoire() * alphabet.length)];
  }
  return resultat;
}

/** La première ligne non vide d'un message, coupée court. */
function premiereLigneCoupee(brut: string): string {
  const ligne = brut.split("\n").find((morceau) => morceau.trim() !== "")?.trim() ?? "(sans message)";
  return ligne.length > MESSAGE_MAX ? `${ligne.slice(0, MESSAGE_MAX - 1)}…` : ligne;
}

export function decrireErreur(
  erreur: unknown,
  requete: RequeteEnErreur,
  contexte: ContexteEnErreur,
  tirerIdentifiant: () => string = identifiantErreur,
  version: string | null = null,
): ErreurDecrite {
  const objet = typeof erreur === "object" && erreur !== null ? (erreur as Record<string, unknown>) : {};
  const brut = erreur instanceof Error ? erreur.message : texte(objet.message) ?? String(erreur);
  const pile = texte(objet.stack)
    ?.split("\n")
    .filter((ligne) => /^\s+at\s/.test(ligne))
    .slice(0, PILE_LIGNES_MAX)
    .map((ligne) => ligne.trim())
    .join("\n");

  return {
    identifiant: texte(objet.digest) ?? tirerIdentifiant(),
    route: texte(contexte.routePath) ?? cheminSansRequete(requete.path),
    chemin: cheminSansRequete(requete.path),
    methode: requete.method || "GET",
    typeRoute: texte(contexte.routeType) ?? "inconnu",
    typeErreur: erreur instanceof Error ? erreur.name : texte(objet.name) ?? typeof erreur,
    code: texte(objet.code) ?? null,
    message: premiereLigneCoupee(brut),
    pile: pile ? pile : null,
    version,
  };
}

/**
 * UNE ERREUR NÉE DANS LE NAVIGATEUR, telle que l'écran d'erreur l'envoie
 * (`/api/erreurs-navigateur`). Le serveur ne l'a pas vue : elle n'a pas de
 * `digest`, on lui tire un identifiant, que l'écran affiche ensuite.
 *
 * MÊME RETENUE que pour une erreur serveur, et plus encore : le navigateur
 * n'envoie ni la saisie en cours, ni la pile — seulement le nom de l'erreur,
 * son message, la page et la version. Le message est coupé à sa première
 * ligne, la page à son chemin.
 */
export function decrireErreurNavigateur(
  donnees: { message: string; page: string; version: string; typeErreur: string },
  tirerIdentifiant: () => string = identifiantErreur,
): ErreurDecrite {
  const chemin = cheminSansRequete(donnees.page);
  return {
    identifiant: tirerIdentifiant(),
    route: chemin,
    chemin,
    methode: "—",
    typeRoute: "navigateur",
    typeErreur: donnees.typeErreur || "Error",
    code: null,
    message: premiereLigneCoupee(donnees.message),
    pile: null,
    version: donnees.version || null,
  };
}
