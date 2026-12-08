/**
 * =============================================================================
 *  Proxy — l'identité, et la politique de sécurité du contenu
 * =============================================================================
 *  S'exécute avant chaque page et chaque action. Trois tâches — la connexion
 *  elle-même est assurée en amont par Azure.
 *
 *  `proxy.ts` et non plus `middleware.ts` (audit du 16/11/2026) : Next 16 a
 *  renommé la convention, et le proxy tourne dans le moteur Node, où
 *  `process.env` se lit comme dans le reste du serveur. L'ancien middleware
 *  tournait dans le bac à sable « edge » : la garde de l'identité ne doit pas
 *  dépendre de ce que ce bac à sable laisse voir de l'environnement.
 *
 *  1. L'IDENTITÉ EN DÉVELOPPEMENT. L'écran `/connexion` dépose dans un cookie
 *     un en-tête `X-MS-CLIENT-PRINCIPAL` tout fait ; on le replace dans la
 *     requête, exactement là où App Service le mettrait en production. Le code
 *     qui lit l'identité est ainsi le même dans les deux cas
 *     (voir `src/lib/utilisateur-courant.ts`).
 *
 *     ⚠️ L'en-tête reçu est TOUJOURS effacé avant d'être reconstruit depuis le
 *     cookie : sans cela, n'importe qui pourrait se déclarer administrateur en
 *     ajoutant un en-tête à la main. En ligne, c'est la plate-forme qui le
 *     remplace, et on n'y touche pas.
 *
 *  2. EN LIGNE, AUCUNE REQUÊTE SANS IDENTITÉ EASY AUTH (défaut B2). App
 *     Service a déjà renvoyé vers Microsoft tout visiteur non connecté : une
 *     requête qui arrive ici sans en-tête valide est donc anormale, et elle
 *     s'arrête là — seule la sonde `/sante` en est dispensée, comme dans
 *     `excludedPaths`. Et un mode d'authentification inconnu ne laisse rien
 *     passer du tout (défaut B3) : l'application refuse déjà de démarrer
 *     (`src/lib/authentification.ts`), ceci est la seconde ceinture.
 *
 *  4. (Plus bas, avant la CSP.) UNE IDENTITÉ QUE LE CRM N'A PAS INVITÉE EST
 *     REFUSÉE ICI, quelle que soit l'adresse : aucune fiche, fiche
 *     désactivée ou sans habilitation → 403 « Accès non autorisé ». Easy
 *     Auth laisse entrer tout le tenant ; c'est cette ligne qui ferme.
 *
 *  3. LA POLITIQUE DE SÉCURITÉ DU CONTENU (CSP). Elle interdit au navigateur
 *     d'exécuter un script qui ne vient pas de nous — la dernière barrière si
 *     une faille permettait d'injecter du code dans une fiche. Elle doit être
 *     posée ici parce qu'elle contient un jeton (`nonce`) différent à chaque
 *     requête, ce qu'un fichier de configuration ne peut pas faire.
 * =============================================================================
 */

import { NextResponse, type NextRequest } from "next/server";
import { modeAuthentification, refusDeRequete, verifierLAdmission } from "@/lib/authentification";
import { COOKIE_PRINCIPAL, EN_TETE_PRINCIPAL } from "@/lib/principal-client";
import { MESSAGE_SANS_ACCES } from "@/lib/services/utilisateurs";
import { identiteNonAdmise } from "@/lib/utilisateur-courant";

/**
 * Jeton à usage unique. Le navigateur n'exécutera que les scripts qui le
 * portent ; Next.js le lit dans l'en-tête et le recopie sur les siens.
 */
function jetonUnique(): string {
  return crypto.randomUUID().replaceAll("-", "");
}

function politiqueSecurite(nonce: string, enDeveloppement: boolean): string {
  return [
    "default-src 'self'",
    // `strict-dynamic` autorise un script porteur du jeton à charger les
    // autres : c'est ce qui permet à Next de découper son code en morceaux.
    // En développement, le rechargement à chaud a besoin de `eval` — et lui
    // seul : la production n'y a pas droit.
    enDeveloppement
      ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-eval'`
      : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    // Les styles restent en ligne : Tailwind et Next injectent des styles
    // calculés, et leur interdire casserait l'affichage. Le risque est sans
    // commune mesure avec celui d'un script.
    "style-src 'self' 'unsafe-inline'",
    // `data:` sert aux images intégrées des avatars et du logo. `blob:` sert
    // à l'aperçu d'une animation avant son dépôt (lot G) : une adresse que la
    // page fabrique elle-même depuis un fichier local, jamais un domaine tiers.
    "img-src 'self' data: blob:",
    // Les vidéos d'animation (lot G) : servies par nous, ou aperçues avant dépôt.
    "media-src 'self' blob:",
    // Les polices sont servies par notre domaine : `next/font` les télécharge
    // au moment du build. Aucun domaine externe à autoriser.
    "font-src 'self'",
    "connect-src 'self'",
    // Un formulaire ne peut envoyer ses données qu'à nous.
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
}

export async function proxy(requete: NextRequest) {
  const enTetes = new Headers(requete.headers);
  const enDeveloppement = process.env.NODE_ENV !== "production";
  const mode = modeAuthentification();

  // EN LOCAL SEULEMENT, et seulement quand c'est écrit : l'identité vient du
  // cookie posé par `/connexion`. Tout en-tête reçu est d'abord effacé.
  if (mode === "locale") {
    enTetes.delete(EN_TETE_PRINCIPAL);
    const principal = requete.cookies.get(COOKIE_PRINCIPAL)?.value;
    if (principal) enTetes.set(EN_TETE_PRINCIPAL, principal);
  }

  const refus = refusDeRequete(mode, requete.nextUrl.pathname, enTetes.get(EN_TETE_PRINCIPAL));
  if (refus) {
    return new NextResponse(refus.message, {
      status: refus.statut,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }

  // 4. UNE IDENTITÉ MICROSOFT N'EST PAS UNE INVITATION (04/12/2026). Tout
  //    compte du tenant passe Easy Auth ; seul celui qui a une fiche ACTIVE
  //    et HABILITÉE va plus loin. Le même message dans tous les cas (règle 10).
  if (
    verifierLAdmission(mode, requete.nextUrl.pathname) &&
    (await identiteNonAdmise(enTetes.get(EN_TETE_PRINCIPAL)))
  ) {
    return new NextResponse(MESSAGE_SANS_ACCES, {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }

  const nonce = jetonUnique();
  const politique = politiqueSecurite(nonce, enDeveloppement);

  // Posée sur la REQUÊTE pour que Next y lise le jeton, et sur la RÉPONSE
  // pour que le navigateur l'applique.
  enTetes.set("content-security-policy", politique);

  const reponse = NextResponse.next({ request: { headers: enTetes } });
  reponse.headers.set("content-security-policy", politique);
  return reponse;
}

export const config = {
  /**
   * Tout sauf les fichiers servis tels quels : les images de la marque et les
   * ressources de Next n'ont pas d'identité à porter, et les faire passer ici
   * ralentirait chaque chargement de page.
   */
  matcher: ["/((?!_next/static|_next/image|marque/|favicon.ico).*)"],
};
