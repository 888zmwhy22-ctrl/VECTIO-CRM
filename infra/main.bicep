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

@description('Identifiant d application Entra ID. Vide : connexion Microsoft non activee.')
param identifiantClientEntra string = ''

@secure()
@description('Secret client de la meme inscription Entra ID.')
param secretClientEntra string = ''

@description('Adresses e-mail recevant le role ADMIN a la premiere connexion, separees par des virgules.')
param administrateursInitiaux string = ''

@description('Adresse IP publique du poste administrateur, pour le pare-feu de la base.')
param adresseIpAdministrateur string = ''

@description('Identifiant (drive id) de la bibliotheque SharePoint des documents candidats. Vide : documents sur le disque persistant de l application.')
param idBibliothequeSharePoint string = ''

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
  ADMINISTRATEURS_INITIAUX: administrateursInitiaux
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
var reglagesDocuments = empty(idBibliothequeSharePoint)
  ? {
      STOCKAGE_DOCUMENTS: 'local'
      DOSSIER_DOCUMENTS: '/home/documents-candidats'
    }
  : {
      STOCKAGE_DOCUMENTS: 'sharepoint'
      SHAREPOINT_DRIVE_ID: idBibliothequeSharePoint
      SHAREPOINT_DOSSIER_RACINE: 'Candidats'
    }

var reglageSecretEntra = empty(secretClientEntra)
  ? {}
  : {
      SECRET_CLIENT_ENTRA: '@Microsoft.KeyVault(VaultName=${nomCoffre};SecretName=secret-client-entra)'
    }

resource reglagesApplication 'Microsoft.Web/sites/config@2024-04-01' = {
  parent: siteExistant
  name: 'appsettings'
  properties: union(reglagesCommuns, reglagesDocuments, reglageSecretEntra)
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
//  Le bloc ne se déploie que si une inscription Entra ID existe. Au lot 3a,
//  c'est le menu « Vous êtes » qui fabrique le même en-tête en local : le code
//  qui lit l'identité est identique dans les deux cas.

resource authentification 'Microsoft.Web/sites/config@2024-04-01' = if (!empty(identifiantClientEntra)) {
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
