/**
 * =============================================================================
 *  Les domaines d'une adresse email — fonctions pures (18/12/2026)
 * =============================================================================
 *  Lot « Outlook : RDV inconnus actionnables ». Un invité d'un rendez-vous
 *  Outlook qu'aucun contact ne reconnaît peut devenir une fiche : son DOMAINE
 *  propose l'entreprise (« jean@acme-industrie.fr » → « Acme Industrie »),
 *  jamais d'office — la création du compte passe par `preparerCreationCompte`,
 *  qui refuse la même clé d'entreprise et fait ouvrir l'existant.
 *
 *  UN DOMAINE GRAND PUBLIC NE DIT RIEN DE L'EMPLOYEUR : « gmail.com » ne
 *  propose aucun compte. La liste est fermée et volontairement large ; un
 *  domaine oublié ne coûte qu'une proposition à écarter, jamais une écriture.
 * =============================================================================
 */

/** Les messageries ouvertes à tous : aucune entreprise ne s'en déduit. */
export const DOMAINES_GRAND_PUBLIC: ReadonlySet<string> = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "outlook.fr",
  "hotmail.com",
  "hotmail.fr",
  "live.com",
  "live.fr",
  "msn.com",
  "yahoo.com",
  "yahoo.fr",
  "ymail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "aol.fr",
  "free.fr",
  "orange.fr",
  "wanadoo.fr",
  "sfr.fr",
  "neuf.fr",
  "bbox.fr",
  "laposte.net",
  "club-internet.fr",
  "numericable.fr",
  "proton.me",
  "protonmail.com",
  "gmx.fr",
  "gmx.com",
  "gmx.de",
  "yandex.com",
  "mail.com",
]);

/** « Jean@Acme.fr » → « acme.fr » ; `null` pour ce qui n'est pas une adresse. */
export function domaineDeLAdresse(adresse: string | null | undefined): string | null {
  const propre = adresse?.trim().toLowerCase() ?? "";
  const arobase = propre.lastIndexOf("@");
  if (arobase <= 0 || arobase === propre.length - 1) return null;
  return propre.slice(arobase + 1);
}

export function estDomaineGrandPublic(domaine: string | null | undefined): boolean {
  return !!domaine && DOMAINES_GRAND_PUBLIC.has(domaine.toLowerCase());
}

/**
 * Le nom d'entreprise que suggère un domaine : le libellé juste avant
 * l'extension (« mail.acme-industrie.co.uk » → « Acme Industrie »), tirets et
 * points soulignés en espaces, chaque mot en capitale. `null` pour un domaine
 * grand public ou illisible : on ne propose rien plutôt qu'un nom faux.
 */
export function entrepriseDuDomaine(domaine: string | null | undefined): string | null {
  if (!domaine || estDomaineGrandPublic(domaine)) return null;
  const parties = domaine.toLowerCase().split(".").filter(Boolean);
  if (parties.length < 2) return null;
  // Les doubles extensions courantes (« co.uk », « com.fr ») comptent pour une.
  const doubles = new Set(["co", "com", "org", "gouv", "net", "ac"]);
  let fin = parties.length - 1;
  if (fin >= 2 && doubles.has(parties[fin - 1] ?? "") && (parties[fin] ?? "").length <= 3) fin -= 1;
  const libelle = parties[fin - 1];
  if (!libelle) return null;
  const mots = libelle.split(/[-_]+/).filter(Boolean);
  if (mots.length === 0) return null;
  return mots.map((mot) => mot.charAt(0).toUpperCase() + mot.slice(1)).join(" ");
}

const capitaliser = (mot: string) =>
  mot
    .toLowerCase()
    .split(/([- ])/)
    .map((part) => (part === "-" || part === " " ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("");

/**
 * Le prénom et le nom d'un invité Outlook, pour PRÉ-REMPLIR une fiche (jamais
 * pour décider) : son nom affiché d'abord (« Jean Dupont », « DUPONT, Jean »),
 * sinon la partie locale d'une adresse nominative (« jean.dupont@… »). Une
 * adresse de service (« contact@… ») ne donne rien : on le laisse à saisir.
 */
export function identiteDeLInvite(invite: { adresse: string; nom: string | null }): {
  prenom: string | null;
  nom: string | null;
} {
  const affiche = invite.nom?.trim();
  if (affiche) {
    if (affiche.includes(",")) {
      const [nom, prenom] = affiche.split(",").map((part) => part.trim());
      return { prenom: prenom ? capitaliser(prenom) : null, nom: nom ? capitaliser(nom) : null };
    }
    const mots = affiche.split(/\s+/).filter(Boolean);
    if (mots.length === 1) return { prenom: null, nom: capitaliser(mots[0] ?? "") };
    return { prenom: capitaliser(mots[0] ?? ""), nom: capitaliser(mots.slice(1).join(" ")) };
  }
  const locale = invite.adresse.split("@")[0] ?? "";
  const morceaux = locale.split(/[._]+/).filter((m) => /^[a-zà-ÿ-]{2,}$/i.test(m));
  if (morceaux.length < 2) return { prenom: null, nom: null };
  return { prenom: capitaliser(morceaux[0] ?? ""), nom: capitaliser(morceaux.slice(1).join(" ")) };
}
