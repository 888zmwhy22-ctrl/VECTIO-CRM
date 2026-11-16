// =============================================================================
//  VECTIO CRM — Un environnement complet sur Azure (France Central)
// =============================================================================
//  Application, base PostgreSQL, coffre à secrets, supervision. Ce fichier se
//  déploie deux fois, avec deux jeux de paramètres :
//  `infra/parametres/prod.bicepparam` d'abord (il crée la machine partagée),
//  puis `infra/parametres/test.bicepparam`.
//
//  ⚠️ RIEN ICI N'EST DÉPLOYÉ AU LOT 3a. Ces fichiers décrivent l'hébergement
//  pour qu'il soit relu, chiffré et prêt ; la création des ressources — seule
//  étape payante — est le lot 3b, déclenché par le propriétaire du projet
//  (principe 10 de docs/VISION.md). La marche à suivre est dans
//  docs/EXPLOITATION.md, section « Le jour J ».
//
//  POURQUOI DÉCRIRE L'INFRASTRUCTURE EN CODE plutôt que de cliquer dans le
//  portail : dans six mois, personne ne se souviendra des cases cochées. Ici
//  chaque réglage est lisible, commenté, et reproductible à l'identique.
// =============================================================================

targetScope = 'resourceGroup'

@allowed([
  'test'
  'prod'
])
@description('Environnement decrit par ce deploiement.')
param environnement string

@description('Region Azure. France Central : les donnees restent en France.')
param localisation string = resourceGroup().location

@description('Nom public du site. Doit etre unique dans tout Azure.')
param nomSite string = 'vectio-crm-${environnement}'

@description('Groupe de ressources portant le plan App Service a partager. Vide : un plan est cree ici.')
param groupeDuPlanPartage string = ''

@secure()
@description('Mot de passe administrateur de la base. Genere au jour J, jamais dans le depot.')
param motDePassePostgres string

// OBLIGATOIRE (audit du 16/11/2026, B2). Sans lui, le site se déployait SANS
// Easy Auth tout en croyant l'en-tête d'identité X-MS-CLIENT-PRINCIPAL, qu'App
// Service ne retire des requêtes entrantes que si Easy Auth est actif : n'importe
// qui pouvait s'annoncer comme le fondateur. Un GUID fait 36 caractères : une
// valeur vide ou tronquée fait ÉCHOUER le déploiement au lieu de l'ouvrir.
@description('Identifiant d application Entra ID (GUID). Obligatoire : sans lui, pas de connexion Microsoft, donc pas de site.')
@minLength(36)
@maxLength(36)
param identifiantClientEntra string

@secure()
@description('Secret client de la meme inscription Entra ID.')
param secretClientEntra string = ''

@description('Adresse IP publique du poste administrateur, pour le pare-feu de la base.')
param adresseIpAdministrateur string = ''

@description('Identifiant (drive id) de la bibliotheque SharePoint des documents candidats. Vide : documents sur le disque persistant de l application.')
param idBibliothequeSharePoint string = ''

@secure()
@description('Cle de chiffrement des jetons Microsoft, 32 octets en base64. Vide : la connexion Microsoft refusera de stocker ses jetons.')
param cleChiffrementJetons string = ''

@description('Identifiant d application de l inscription Microsoft Graph. Distincte de celle d Easy Auth.')
param identifiantClientGraph string = ''

@secure()
@description('Secret client de la meme inscription Microsoft Graph.')
param secretClientGraph string = ''

@description('Noms d hotes supplementaires acceptes par le serveur MCP, separes par des virgules. Le domaine Azure du site est toujours accepte.')
param hotesMcpSupplementaires string = ''

@description('Adresses e-mail prevenues par les alertes, separees par des virgules. Vide : AUCUNE alerte n est creee.')
param emailsAlertes string = ''

@description('Plafond mensuel en euros au-dela duquel la facture alerte. 0 : aucune alerte de budget.')
param budgetMensuelEuros int = 0

@description('Echeance des identifiants des inscriptions Entra et Graph (AAAA-MM-JJ). Sans elle, aucune alerte d echeance n est possible.')
param dateEcheanceInscriptions string = ''

// -----------------------------------------------------------------------------
//  Noms et valeurs dérivés
// -----------------------------------------------------------------------------
//  Les noms sont calculés plutôt que paramétrés : deux environnements nommés
//  selon la même règle se reconnaissent d'un coup d'œil dans le portail comme
//  dans la facture.

var estProduction = environnement == 'prod'
var nomCoffre = 'kv-vectio-crm-${environnement}'
var nomServeurBase = 'psql-vectio-crm-${environnement}'
var nomBaseDeDonnees = 'vectio_crm'
var utilisateurBase = 'vectioadmin'

// 30 jours en production — le temps de s'apercevoir d'une erreur de saisie
// ancienne ; 7 en test, où les données sont jetables.
var retentionSauvegardeJours = estProduction ? 30 : 7

module supervision 'modules/supervision.bicep' = {
  name: 'supervision'
  params: {
    environnement: environnement
    localisation: localisation
  }
}

module application 'modules/application.bicep' = {
  name: 'application'
  params: {
    localisation: localisation
    nomSite: nomSite
    groupeDuPlanPartage: groupeDuPlanPartage
    idEspaceLogs: supervision.outputs.idEspaceLogs
  }
}

// La base vient APRÈS l'application : son pare-feu a besoin des adresses de
// sortie de celle-ci, qu'Azure ne connaît qu'une fois le site créé.
module baseDeDonnees 'modules/postgres.bicep' = {
  name: 'base-de-donnees'
  params: {
    nomServeur: nomServeurBase
    localisation: localisation
    nomBaseDeDonnees: nomBaseDeDonnees
    utilisateurAdministrateur: utilisateurBase
    motDePasseAdministrateur: motDePassePostgres
    retentionSauvegardeJours: retentionSauvegardeJours
    ipsSortieApplication: application.outputs.ipsSortie
    adresseIpAdministrateur: adresseIpAdministrateur
  }
}

// `uriComponent` encode le mot de passe : un caractère comme « @ » ou « / »
// couperait l'adresse en deux et donnerait une erreur incompréhensible.
var urlBaseDeDonnees = 'postgresql://${utilisateurBase}:${uriComponent(motDePassePostgres)}@${baseDeDonnees.outputs.hoteServeur}:5432/${nomBaseDeDonnees}?sslmode=require'

module coffre 'modules/coffre.bicep' = {
  name: 'coffre'
  params: {
    nomCoffre: nomCoffre
    localisation: localisation
    principalIdApplication: application.outputs.principalIdApplication
    protegerContreLaPurge: estProduction
    urlBaseDeDonnees: urlBaseDeDonnees
    secretClientEntra: secretClientEntra
    cleChiffrementJetons: cleChiffrementJetons
    secretClientGraph: secretClientGraph
    dateEcheanceInscriptions: dateEcheanceInscriptions
  }
}

// -----------------------------------------------------------------------------
//  Alertes
// -----------------------------------------------------------------------------
//  Après le coffre, dont elles surveillent l'échéance des secrets. Sans
//  destinataire, ce module ne crée RIEN : une alerte que personne ne reçoit
//  donne l'illusion d'être prévenu, ce qui est pire que de savoir qu'on ne
//  l'est pas.

module alertes 'modules/alertes.bicep' = {
  name: 'alertes'
  params: {
    environnement: environnement
    destinataires: emailsAlertes
    idSite: application.outputs.idSite
    idServeurBase: baseDeDonnees.outputs.idServeur
    idCoffre: coffre.outputs.idCoffre
    localisationCoffre: coffre.outputs.localisationCoffre
    budgetMensuelEuros: budgetMensuelEuros
  }
}

// -----------------------------------------------------------------------------
//  Réglages de l'application
// -----------------------------------------------------------------------------
//  Déclarés à part du site, et non dans son `siteConfig`, pour une question
//  d'ordre : ils citent des secrets du coffre, que l'application ne peut lire
//  qu'une fois son droit accordé. `dependsOn` garantit cet ordre, sans quoi le
//  premier démarrage échouerait sur un secret illisible.

resource siteExistant 'Microsoft.Web/sites@2024-04-01' existing = {
  name: nomSite
}

var reglagesCommuns = {
  // L'application ne voit jamais le mot de passe : Azure remplace cette
  // référence par la valeur du coffre, au démarrage.
  DATABASE_URL: '@Microsoft.KeyVault(VaultName=${nomCoffre};SecretName=url-base-de-donnees)'
  // « azure » : l'identité vient de l'en-tête signé par App Service. En
  // développement, la valeur est « locale » (voir `.env.example`).
  AUTHENTIFICATION: 'azure'
  // Lot 10f : la machine Azure tourne en UTC. Toutes les semaines du CRM
  // (grille d'activité, point hebdo), les mois et les échéances se calculent
  // en heure locale : sans ce réglage, la semaine se couperait le dimanche à
  // 23 h heure de Paris. L'application refuse de démarrer dans un autre
  // fuseau (`src/instrumentation.ts`).
  TZ: 'Europe/Paris'
  /*
    Le tenant qui émet les jetons. Il sert à DEUX choses, et son absence les
    cassait toutes les deux en silence : vérifier la signature d'un jeton
    présenté à l'API ou au serveur MCP (`src/lib/api/jeton.ts`), et demander
    un jeton Microsoft Graph au nom de chacun (`src/lib/graph/jeton-graph.ts`).

    C'est le tenant de l'ABONNEMENT, la même expression que celle qu'Easy Auth
    utilise plus bas pour son `openIdIssuer` : l'inscription d'application vit
    dans le même annuaire que les ressources. Si un jour elle vivait ailleurs,
    c'est ici — et à un seul endroit — que cela se dirait.
  */
  TENANT_ENTRA: subscription().tenantId
  /*
    Les hôtes que le serveur MCP accepte. EN LIGNE, LA VARIABLE EST
    OBLIGATOIRE : sans elle, `hotesAutorises()` rend une liste vide et le
    serveur refuse TOUTE requête — ce qui est voulu, accepter n'importe quel
    en-tête « Host » retirerait la protection contre le « DNS rebinding ».

    Le domaine Azure du site y est toujours, calculé et non recopié. Un nom de
    domaine propre (crm.vectio.fr) s'ajoute par paramètre, sans toucher au code.
  */
  HOTES_MCP: empty(hotesMcpSupplementaires)
    ? application.outputs.hoteSite
    : '${application.outputs.hoteSite},${hotesMcpSupplementaires}'
  APPLICATIONINSIGHTS_CONNECTION_STRING: supervision.outputs.chaineConnexionSuivi
  NODE_ENV: 'production'
  // L'application est déployée déjà construite : Azure ne doit pas tenter de
  // la reconstruire à sa façon.
  SCM_DO_BUILD_DURING_DEPLOYMENT: 'false'
  ENVIRONNEMENT: environnement
}

// Documents des candidats (CV, contrats, titres de séjour). Tant que la
// bibliothèque SharePoint n'est pas créée et autorisée (docs/EXPLOITATION.md,
// jour J), ils vont sur le disque PERSISTANT d'App Service (/home), qui
// survit aux redéploiements. Renseigner `idBibliothequeSharePoint` bascule
// sur SharePoint, sans changer une ligne de code : le choix se fait dans
// `src/lib/documents/stockage.ts`, à partir de ces réglages.
//
// DOSSIER_DOCUMENTS RESTE RENSEIGNÉ UNE FOIS SHAREPOINT BRANCHÉ : c'est là
// que l'envoi du jour J lit les documents de la base réelle restaurée
// (EXPLOITATION.md, section 3, étape 8). Sans lui, l'outil chercherait les
// fichiers dans le dossier de l'application, et les dirait tous manquants.
var reglagesDocuments = empty(idBibliothequeSharePoint)
  ? {
      STOCKAGE_DOCUMENTS: 'local'
      DOSSIER_DOCUMENTS: '/home/documents-candidats'
    }
  : {
      STOCKAGE_DOCUMENTS: 'sharepoint'
      DOSSIER_DOCUMENTS: '/home/documents-candidats'
      SHAREPOINT_DRIVE_ID: idBibliothequeSharePoint
      SHAREPOINT_DOSSIER_RACINE: 'Candidats'
    }

var reglageSecretEntra = empty(secretClientEntra)
  ? {}
  : {
      SECRET_CLIENT_ENTRA: '@Microsoft.KeyVault(VaultName=${nomCoffre};SecretName=secret-client-entra)'
    }

/*
  L'AUDIENCE QUE L'API ET LE SERVEUR MCP EXIGENT D'UN JETON (lot 6).

  Le paramètre servait déjà à Easy Auth, mais n'était jamais posé en réglage
  d'application : `principalEntra` lisait donc `undefined` et rendait `null`
  AVANT même de vérifier quoi que ce soit. Tout appel portant un jeton Entra
  valide recevait un 401, sans message — le refus est volontairement muet,
  pour ne pas aider qui cherche à fabriquer un jeton acceptable. Une soirée de
  recherche le jour de la mise en ligne, pour une ligne manquante ici.
*/
var reglageAudienceApi = {
  IDENTIFIANT_CLIENT_ENTRA: identifiantClientEntra
}

/*
  La clé qui chiffre les jetons de connexion Microsoft en base (règle 12).

  Sans elle, `src/lib/graph/chiffrement.ts` LÈVE avec un message explicite
  plutôt que de stocker un jeton en clair — c'est le bon comportement, mais il
  rend la connexion Microsoft inutilisable.
*/
var reglageChiffrement = empty(cleChiffrementJetons)
  ? {}
  : {
      CLE_CHIFFREMENT_JETONS: '@Microsoft.KeyVault(VaultName=${nomCoffre};SecretName=cle-chiffrement-jetons)'
    }

/*
  L'inscription Microsoft Graph, qui lit Outlook et Teams au nom de CHACUN.

  Les deux valeurs vont ensemble : `reglagesGraph()` exige le tenant, le
  client ET le secret, et rend `null` s'il en manque une. Poser l'identifiant
  sans le secret ne ferait donc rien de plus que de poser aucun des deux, mais
  laisserait croire le contraire dans le portail.
*/
var reglagesGraph = empty(identifiantClientGraph) || empty(secretClientGraph)
  ? {}
  : {
      IDENTIFIANT_CLIENT_GRAPH: identifiantClientGraph
      SECRET_CLIENT_GRAPH: '@Microsoft.KeyVault(VaultName=${nomCoffre};SecretName=secret-client-graph)'
    }

resource reglagesApplication 'Microsoft.Web/sites/config@2024-04-01' = {
  parent: siteExistant
  name: 'appsettings'
  properties: union(
    reglagesCommuns,
    reglagesDocuments,
    reglageSecretEntra,
    reglageAudienceApi,
    reglageChiffrement,
    reglagesGraph
  )
  dependsOn: [
    coffre
    baseDeDonnees
  ]
}

// -----------------------------------------------------------------------------
//  Connexion Microsoft (Easy Auth)
// -----------------------------------------------------------------------------
//  C'est App Service qui authentifie, AVANT que la moindre ligne de notre code
//  ne s'exécute : aucune bibliothèque d'authentification dans le projet, aucun
//  jeton à valider nous-mêmes. L'application reçoit l'identité prouvée dans
//  l'en-tête `X-MS-CLIENT-PRINCIPAL`, que la plate-forme pose elle-même et
//  qu'un appelant ne peut pas falsifier.
//
//  Le bloc se déploie TOUJOURS (audit du 16/11/2026, B2) : l'identifiant Entra
//  est un paramètre obligatoire. L'application, de son côté, refuse de
//  démarrer en mode « azure » si Easy Auth n'est pas actif
//  (WEBSITE_AUTH_ENABLED, `src/lib/authentification.ts`). En local, c'est
//  l'écran `/connexion` qui fabrique le même en-tête : le code qui lit
//  l'identité est identique dans les deux cas.

resource authentification 'Microsoft.Web/sites/config@2024-04-01' = {
  parent: siteExistant
  name: 'authsettingsV2'
  properties: {
    platform: {
      enabled: true
      runtimeVersion: '~1'
    }
    globalValidation: {
      // Rien n'atteint l'application sans connexion — y compris les actions de
      // formulaire, qui ne sont que des requêtes POST.
      requireAuthentication: true
      unauthenticatedClientAction: 'RedirectToLoginPage'
      redirectToProvider: 'azureactivedirectory'
      // Seule exception : la sonde de santé, qu'Azure interroge sans se
      // connecter et que le déploiement vérifie.
      excludedPaths: [
        '/sante'
      ]
    }
    identityProviders: {
      azureActiveDirectory: {
        enabled: true
        registration: {
          // `environment()` donne l'adresse de connexion Microsoft du cloud
          // courant, au lieu de la coder en dur.
          openIdIssuer: '${environment().authentication.loginEndpoint}${subscription().tenantId}/v2.0'
          clientId: identifiantClientEntra
          clientSecretSettingName: 'SECRET_CLIENT_ENTRA'
        }
        validation: {
          defaultAuthorizationPolicy: {
            allowedApplications: [
              identifiantClientEntra
            ]
          }
        }
      }
    }
    login: {
      tokenStore: {
        enabled: true
      }
    }
    httpSettings: {
      requireHttps: true
    }
  }
  dependsOn: [
    reglagesApplication
  ]
}

// -----------------------------------------------------------------------------
//  Résultats — ce qu'il faut noter après un déploiement
// -----------------------------------------------------------------------------

output urlSite string = application.outputs.urlSite
output nomSite string = application.outputs.nomSite
output idPlanAppService string = application.outputs.idPlan
output hoteBaseDeDonnees string = baseDeDonnees.outputs.hoteServeur
output nomCoffre string = coffre.outputs.nomCoffre
output adressesSortieApplication string = application.outputs.ipsSortie
