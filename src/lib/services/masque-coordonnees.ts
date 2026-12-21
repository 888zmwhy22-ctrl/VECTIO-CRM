/**
 * Vider les coordonnées d'un contact — l'OUTIL, privé à
 * `coordonnees-contacts.ts` (règle 97) : QUAND le faire se décide là, et nulle
 * part ailleurs (`tests/architecture.test.ts` refuse tout autre import).
 *
 * DEUX PASSES, parce qu'une liste de noms de champs ne suffit pas : la colonne
 * GÉNÉRÉE `rechercheSansAccents` recopie l'email, et elle est partie dans
 * l'API avant d'être nommée ici (21/12/2026).
 *   1. les champs de coordonnées connus, vidés par leur nom ;
 *   2. un BALAYAGE : tout autre champ TEXTE de premier niveau qui contient
 *      l'une de ces coordonnées — l'email, en minuscules ou sans accents, ou
 *      les chiffres d'un numéro — est vidé aussi. Un champ dérivé de demain
 *      ne fuit donc pas, même si personne ne pense à l'ajouter.
 * Le nom, le poste et l'entreprise restent : c'est ce qui dit « déjà suivi ».
 */

const CHAMPS_COORDONNEES = [
  "email",
  "emailPerso",
  "telephone",
  "mobile",
  "mobilePerso",
  "linkedinUrl",
  "notes",
  "cleTelephone",
  "cleLinkedin",
  "rechercheSansAccents",
] as const;

const CHAMPS_DES_EMAILS = ["email", "emailPerso"] as const;
const CHAMPS_DES_NUMEROS = ["telephone", "mobile", "mobilePerso", "cleTelephone"] as const;

/** Les fragments qu'aucun champ d'un contact masqué ne doit plus contenir. */
function empreintesDesCoordonnees(contact: Record<string, unknown>): { textes: string[]; chiffres: string[] } {
  const textes: string[] = [];
  for (const champ of [...CHAMPS_DES_EMAILS, "linkedinUrl"]) {
    const valeur = contact[champ];
    if (typeof valeur === "string" && valeur.trim()) textes.push(valeur.trim().toLowerCase());
  }
  const chiffres: string[] = [];
  for (const champ of CHAMPS_DES_NUMEROS) {
    const valeur = contact[champ];
    if (typeof valeur !== "string") continue;
    const seuls = valeur.replace(/\D/g, "");
    // Les huit derniers chiffres : « 06 12 34 56 78 », « +33612345678 » et
    // « 33612345678 » se reconnaissent l'un dans l'autre.
    if (seuls.length >= 8) chiffres.push(seuls.slice(-8));
  }
  return { textes, chiffres };
}

function contientUneCoordonnee(valeur: string, { textes, chiffres }: { textes: string[]; chiffres: string[] }): boolean {
  const bas = valeur.toLowerCase();
  if (textes.some((texte) => bas.includes(texte))) return true;
  // Des suites de chiffres D'UN SEUL TENANT (espaces, points, tirets admis) :
  // les chiffres épars d'un identifiant ne font jamais un numéro.
  const suites = (valeur.match(/\+?\d[\d .\-]{6,}\d/g) ?? []).map((suite) => suite.replace(/\D/g, ""));
  return chiffres.some((attendu) => suites.some((suite) => suite.includes(attendu)));
}

export function masquerCoordonnees<T extends object>(contact: T): T {
  const lu = contact as Record<string, unknown>;
  const empreintes = empreintesDesCoordonnees(lu);
  const resultat: Record<string, unknown> = { ...lu };
  for (const champ of CHAMPS_COORDONNEES) if (champ in resultat) resultat[champ] = null;
  for (const [champ, valeur] of Object.entries(resultat)) {
    // Un identifiant n'est jamais une coordonnée, et le vider casserait la fiche.
    if (champ === "id" || champ.endsWith("Id")) continue;
    if (typeof valeur === "string" && contientUneCoordonnee(valeur, empreintes)) resultat[champ] = null;
  }
  return resultat as T;
}
