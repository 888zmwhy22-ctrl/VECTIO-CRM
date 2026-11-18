/**
 * =============================================================================
 *  L'identité prouvée, au format Easy Auth
 * =============================================================================
 *  Quand l'application tourne sur Azure App Service, c'est la plate-forme qui
 *  authentifie l'utilisateur auprès de Microsoft, AVANT que notre code ne
 *  s'exécute. Elle transmet ensuite l'identité dans un en-tête HTTP,
 *  `X-MS-CLIENT-PRINCIPAL` : du JSON encodé en base64, contenant une liste de
 *  « revendications » (le nom, l'adresse e-mail, l'identifiant Microsoft…).
 *
 *  CE FICHIER EST LA SEULE DESCRIPTION DE CE FORMAT. Il sait le lire et aussi
 *  l'ÉCRIRE, et c'est volontaire : en développement, l'écran `/connexion`
 *  fabrique un en-tête identique à celui d'Azure. Le code qui lit l'identité
 *  (`utilisateur-courant.ts`) est donc exactement le même en local et en
 *  ligne — seule la source de l'en-tête change. Le jour de la mise en ligne,
 *  il n'y a aucun chemin de connexion « jamais essayé » à découvrir.
 *
 *  Ce fichier ne dépend ni de Next.js ni de Node : il tourne aussi dans le
 *  middleware, qui s'exécute dans un environnement allégé (pas de `Buffer`).
 * =============================================================================
 */

/** Nom de l'en-tête posé par App Service. Toujours en minuscules côté lecture. */
export const EN_TETE_PRINCIPAL = "x-ms-client-principal";

/**
 * Identité d'une personne connectée, telle que l'application la comprend.
 * `oid` est l'identifiant Microsoft : il ne change jamais, même si la personne
 * se marie et change d'adresse e-mail.
 */
export type PrincipalClient = {
  oid: string;
  email: string;
  prenom: string;
  nom: string;
};

type Revendication = { typ: string; val: string };

type PrincipalEncode = {
  auth_typ: string;
  name_typ?: string;
  role_typ?: string;
  claims: Revendication[];
};

// Noms des revendications. Entra ID en émet deux générations : les adresses
// longues (jetons v1, ce que produit Easy Auth) et les noms courts (jetons v2).
// On accepte les deux, dans cet ordre, pour ne pas dépendre de la version
// configurée sur l'inscription d'application.
const OID = "http://schemas.microsoft.com/identity/claims/objectidentifier";
const NOM_COMPLET = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name";
const EMAIL = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress";
const PRENOM = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname";
const NOM_FAMILLE = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname";

const TYPE_AUTHENTIFICATION = "aad";

// -----------------------------------------------------------------------------
//  base64 ↔ texte, en tenant compte des accents
// -----------------------------------------------------------------------------
//  `btoa` et `atob` ne manipulent que des octets : passer « Rivière »
//  directement produirait une erreur ou un nom abîmé. On encode donc le texte
//  en UTF-8 avant, et on le décode après.

function versBase64(texte: string): string {
  const octets = new TextEncoder().encode(texte);
  let binaire = "";
  for (const octet of octets) binaire += String.fromCharCode(octet);
  return btoa(binaire);
}

function depuisBase64(valeur: string): string {
  const binaire = atob(valeur);
  const octets = Uint8Array.from(binaire, (caractere) => caractere.charCodeAt(0));
  return new TextDecoder().decode(octets);
}

// -----------------------------------------------------------------------------
//  Lecture
// -----------------------------------------------------------------------------

/**
 * Déduit prénom et nom. Entra fournit en général les deux séparément ; sinon
 * on coupe le nom affiché au premier espace, et en dernier recours on se rabat
 * sur la partie gauche de l'adresse e-mail. Une fiche sans nom serait
 * illisible dans le journal des modifications.
 */
function separerNom(prenom: string, nomFamille: string, nomAffiche: string, email: string) {
  if (prenom || nomFamille) return { prenom: prenom || nomAffiche, nom: nomFamille };

  const morceaux = nomAffiche.split(/\s+/).filter(Boolean);
  if (morceaux.length > 1) {
    return { prenom: morceaux[0], nom: morceaux.slice(1).join(" ") };
  }
  if (morceaux.length === 1) return { prenom: morceaux[0], nom: "" };

  return { prenom: email.split("@")[0] ?? "Utilisateur", nom: "" };
}

/**
 * Lit l'en-tête et renvoie l'identité, ou `null` si l'en-tête est absent,
 * illisible ou sans adresse e-mail exploitable. Un `null` n'est jamais traité
 * comme « visiteur anonyme autorisé » : l'appelant décide quoi en faire.
 */
export function decoderPrincipal(enTete: string | null | undefined): PrincipalClient | null {
  if (!enTete) return null;

  let decode: PrincipalEncode;
  try {
    decode = JSON.parse(depuisBase64(enTete)) as PrincipalEncode;
  } catch {
    // En-tête tronqué ou mal formé : on refuse l'identité plutôt que de
    // deviner. En ligne, ce cas ne peut venir que d'une tentative de bricolage.
    return null;
  }

  const revendications = Array.isArray(decode?.claims) ? decode.claims : [];

  const lire = (...types: string[]): string => {
    for (const type of types) {
      const trouvee = revendications.find(
        (revendication) => revendication?.typ === type && revendication?.val,
      );
      if (trouvee) return String(trouvee.val).trim();
    }
    return "";
  };

  const email = lire("preferred_username", EMAIL, "email", "upn", "emails").toLowerCase();
  if (!email) return null;

  const { prenom, nom } = separerNom(
    lire(PRENOM, "given_name"),
    lire(NOM_FAMILLE, "family_name"),
    lire(NOM_COMPLET, "name"),
    email,
  );

  return {
    oid: lire(OID, "oid"),
    email,
    prenom,
    nom,
  };
}

// -----------------------------------------------------------------------------
//  Écriture (développement local uniquement)
// -----------------------------------------------------------------------------

/**
 * Identifiant « Microsoft » d'une personne EN DÉVELOPPEMENT LOCAL.
 *
 * POURQUOI UNE FONCTION POUR UNE SEULE LIGNE : parce qu'elle a été écrite
 * deux fois, et différemment. L'écran `/connexion` posait
 * `local-<identifiant de la fiche>`, le jeton d'API `local-<adresse>` — deux
 * identités pour la même personne. `resoudreUtilisateurConnecte` retrouve
 * bien la fiche par son adresse dans les deux cas, mais RÉÉCRIT ensuite
 * `entraOid` avec ce qu'on vient de lui donner, et journalise un changement
 * d'identité que personne n'a fait. Alterner entre un écran et un assistant
 * suffisait à remplir l'historique d'une fiche utilisateur de lignes
 * « Compte Microsoft : local-… → local-… ».
 *
 * L'ADRESSE, et non l'identifiant interne : c'est la seule chose que les deux
 * portes connaissent — un jeton déclaré dans `.env` nomme une adresse, pas une
 * ligne de la base. En minuscules, parce que « Louis@… » et « louis@… » sont
 * la même personne et fabriqueraient sinon deux identités de plus.
 *
 * EN LIGNE, cette fonction n'est jamais appelée : l'identifiant vient d'Entra
 * ID et il est le même pour les deux portes. C'est exactement ce que le
 * développement doit imiter.
 */
export function oidLocal(email: string): string {
  return `local-${email.trim().toLowerCase()}`;
}

/**
 * Fabrique un en-tête au format exact d'App Service. Utilisé par l'écran
 * `/connexion` en développement : `decoderPrincipal(encoderPrincipal(x))`
 * redonne `x`, ce qu'un test vérifie.
 */
export function encoderPrincipal(principal: PrincipalClient): string {
  const revendications: Revendication[] = [
    { typ: "preferred_username", val: principal.email },
    { typ: EMAIL, val: principal.email },
    { typ: NOM_COMPLET, val: `${principal.prenom} ${principal.nom}`.trim() },
  ];

  if (principal.oid) revendications.push({ typ: OID, val: principal.oid });
  if (principal.prenom) revendications.push({ typ: PRENOM, val: principal.prenom });
  if (principal.nom) revendications.push({ typ: NOM_FAMILLE, val: principal.nom });

  const principalEncode: PrincipalEncode = {
    auth_typ: TYPE_AUTHENTIFICATION,
    name_typ: NOM_COMPLET,
    role_typ: "http://schemas.microsoft.com/ws/2008/06/identity/claims/role",
    claims: revendications,
  };

  return versBase64(JSON.stringify(principalEncode));
}

// -----------------------------------------------------------------------------
//  Le cookie du développement local
// -----------------------------------------------------------------------------
//  En ligne, c'est App Service qui tient la session et pose l'en-tête. En
//  local, l'écran `/connexion` écrit l'en-tête tout fait dans ce cookie, et le
//  middleware le replace dans la requête. Les deux constantes vivent ici,
//  plutôt que dans `utilisateur-courant.ts`, parce que le middleware ne peut
//  pas importer `next/headers` : il tourne dans un environnement allégé.

export const COOKIE_PRINCIPAL = "vectio-principal";

/** Un mois : le temps qu'une session de développement tienne sans relance. */
export const DUREE_COOKIE_PRINCIPAL_SECONDES = 60 * 60 * 24 * 30;

/**
 * Le second facteur a-t-il servi à CETTE connexion ? (lot 3b, écran des
 * contrôles de mise en ligne)
 *
 * Lu dans la revendication `amr` (« authentication methods references ») de
 * l'en-tête Easy Auth : « mfa » y figure quand Entra a exigé un second
 * facteur. `null` quand la revendication est ABSENTE : selon la version des
 * jetons d'identité, Entra ne l'émet pas toujours, et une absence ne prouve
 * ni oui ni non — l'écran renvoie alors aux journaux de connexion d'Entra.
 */
export function mfaALaConnexion(enTete: string | null | undefined): boolean | null {
  if (!enTete) return null;
  let decode: PrincipalEncode;
  try {
    decode = JSON.parse(depuisBase64(enTete)) as PrincipalEncode;
  } catch {
    return null;
  }
  const revendications = Array.isArray(decode?.claims) ? decode.claims : [];
  const methodes = revendications
    .filter(
      (revendication) =>
        revendication?.typ === "amr" ||
        revendication?.typ === "http://schemas.microsoft.com/claims/authnmethodsreferences",
    )
    .map((revendication) => String(revendication.val ?? "").toLowerCase());
  if (methodes.length === 0) return null;
  return methodes.includes("mfa");
}
