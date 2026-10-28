// =============================================================================
//  Paramètres de l'environnement de PRODUCTION
// =============================================================================
//  À déployer EN PREMIER : c'est ce déploiement qui crée le plan App Service
//  (la machine), que l'environnement de test réutilise ensuite. Les secrets ne
//  sont pas écrits ici : ils sont lus dans les variables d'environnement au
//  moment du déploiement, et n'apparaissent donc ni dans le dépôt, ni dans
//  l'historique des déploiements Azure.
//
//  Voir docs/EXPLOITATION.md, section « Le jour J ».
// =============================================================================

using '../main.bicep'

param environnement = 'prod'

// Vide : le plan App Service est créé dans ce groupe de ressources.
param groupeDuPlanPartage = ''

param motDePassePostgres = readEnvironmentVariable('MOT_DE_PASSE_POSTGRES', '')

// Renseignés au jour J, après création de l'inscription d'application Entra ID.
// Tant qu'ils sont vides, le site se déploie SANS connexion Microsoft.
param identifiantClientEntra = readEnvironmentVariable('IDENTIFIANT_CLIENT_ENTRA', '')
param secretClientEntra = readEnvironmentVariable('SECRET_CLIENT_ENTRA', '')

// Ces adresses reçoivent le rôle ADMIN à leur première connexion. Sans elles,
// personne ne pourrait ouvrir l'écran d'administration des utilisateurs.
param administrateursInitiaux = readEnvironmentVariable('ADMINISTRATEURS_INITIAUX', '')

// Adresse IP publique du poste depuis lequel on administre et restaure la
// base. À relever sur https://ifconfig.me et à mettre à jour si elle change.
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
