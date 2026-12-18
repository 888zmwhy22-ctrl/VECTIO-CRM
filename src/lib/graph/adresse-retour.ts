/**
 * =============================================================================
 *  L'adresse de retour de la connexion Microsoft, telle que le NAVIGATEUR la voit
 * =============================================================================
 *  LE DÉFAUT QUI FERMAIT GRAPH EN LIGNE (diagnostic du 18/12/2026). Microsoft
 *  exige que `redirect_uri` soit IDENTIQUE, au caractère près, à une adresse
 *  déclarée dans l'inscription (« VECTIO CRM — Outlook (prod) » :
 *  `https://vectio-crm-prod.azurewebsites.net/utilisateur/connexions/retour`).
 *  Le CRM la calculait par `requete.nextUrl.origin`. Or, derrière App Service,
 *  la version construite (`node server.js`) reconstruit l'adresse de la
 *  requête avec SON nom d'hôte et SON port — ceux du conteneur, sur 8080 —,
 *  pas celui que le navigateur a tapé (`next-server.js`, `attachRequestMeta`).
 *  Microsoft recevait donc `https://<conteneur>:8080/…`, et répondait
 *  AADSTS50011 (« redirect URI mismatch ») avant même de demander quoi que ce
 *  soit. Sur le poste, `next dev` sert `localhost:3000` : rien ne se voyait.
 *
 *  LA RÈGLE : l'hôte que le navigateur a demandé (`x-forwarded-host`, sinon
 *  `host`, que le frontal d'App Service conserve), et le protocole que le
 *  frontal a reçu (`x-forwarded-proto` : App Service termine le TLS). Sans
 *  ces en-têtes — `next dev` sur le poste —, l'adresse de la requête, qui est
 *  alors juste. Aucune branche « Azure » ou « poste » : la même lecture vaut
 *  partout (règle 13).
 *
 *  POURQUOI SE FIER À UN EN-TÊTE : un hôte forgé ne mène nulle part. Microsoft
 *  compare l'adresse à la liste DÉCLARÉE, et refuse toute autre ; le pire
 *  qu'un en-tête truqué produise est l'échec de sa propre connexion.
 * =============================================================================
 */

/** La première valeur d'un en-tête à valeurs multiples (« a, b »). */
function premiere(valeur: string | null): string | null {
  const premiereValeur = valeur?.split(",")[0]?.trim();
  return premiereValeur ? premiereValeur : null;
}

export function originePublique(enTetes: Headers, origineDeLaRequete: string): string {
  const hote = premiere(enTetes.get("x-forwarded-host")) ?? premiere(enTetes.get("host"));
  if (!hote) return origineDeLaRequete;

  const protocoleTransmis = premiere(enTetes.get("x-forwarded-proto"))?.toLowerCase();
  const protocole =
    protocoleTransmis === "https" || protocoleTransmis === "http"
      ? protocoleTransmis
      : new URL(origineDeLaRequete).protocol.replace(":", "");

  return `${protocole}://${hote}`;
}

export const CHEMIN_RETOUR_MICROSOFT = "/utilisateur/connexions/retour";

export function adresseDeRetourMicrosoft(enTetes: Headers, origineDeLaRequete: string): string {
  return `${originePublique(enTetes, origineDeLaRequete)}${CHEMIN_RETOUR_MICROSOFT}`;
}
