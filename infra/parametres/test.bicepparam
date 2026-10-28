// =============================================================================
//  Paramètres de l'environnement de TEST
// =============================================================================
//  À déployer APRÈS la production : il réutilise la machine créée par celle-ci,
//  ce qui divise la facture par deux. Conséquence à connaître : le test et la
//  production partagent le processeur. Pour donner au test sa propre machine,
//  vider `groupeDuPlanPartage` — environ 11,50 € de plus par mois.
// =============================================================================

using '../main.bicep'

param environnement = 'test'

// Le plan App Service vit dans le groupe de ressources de la production.
param groupeDuPlanPartage = 'rg-vectio-crm-prod'

param motDePassePostgres = readEnvironmentVariable('MOT_DE_PASSE_POSTGRES', '')

param identifiantClientEntra = readEnvironmentVariable('IDENTIFIANT_CLIENT_ENTRA', '')
param secretClientEntra = readEnvironmentVariable('SECRET_CLIENT_ENTRA', '')

param administrateursInitiaux = readEnvironmentVariable('ADMINISTRATEURS_INITIAUX', '')

param adresseIpAdministrateur = readEnvironmentVariable('IP_ADMINISTRATEUR', '')

// Bibliothèque SharePoint des documents candidats : vide tant qu'elle n'est
// pas créée et autorisée (docs/EXPLOITATION.md, « Documents des candidats »).
param idBibliothequeSharePoint = readEnvironmentVariable('ID_BIBLIOTHEQUE_SHAREPOINT', '')

// -----------------------------------------------------------------------------
//  Lot 6 — API, serveur MCP et connexion Microsoft
// -----------------------------------------------------------------------------
//  Tant que ces valeurs sont vides, le site se déploie et l'interface
//  fonctionne : seuls l'API, le serveur MCP et la remontée Outlook/Teams
//  restent inactifs. Ils le disent, plutôt que de répondre à côté.

// 32 octets en base64. À générer UNE FOIS, au jour J, et à garder : les jetons
// déjà chiffrés en base ne se relisent qu'avec elle.
//   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
param cleChiffrementJetons = readEnvironmentVariable('CLE_CHIFFREMENT_JETONS', '')

// Inscription d'application Microsoft Graph — DISTINCTE de celle d'Easy Auth.
// La marche à suivre est dans docs/EXPLOITATION.md, section 2 bis.
param identifiantClientGraph = readEnvironmentVariable('IDENTIFIANT_CLIENT_GRAPH', '')
param secretClientGraph = readEnvironmentVariable('SECRET_CLIENT_GRAPH', '')

// Le domaine Azure du site est toujours accepté par le serveur MCP. N'ajouter
// ici qu'un nom de domaine propre, le jour où il existe (ex. crm.vectio.fr).
param hotesMcpSupplementaires = readEnvironmentVariable('HOTES_MCP_SUPPLEMENTAIRES', '')
