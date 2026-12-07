// =============================================================================
//  Un site du CRM (production ou recette), sur la machine partagée
// =============================================================================
//  Le site, son droit de lire SON coffre, ses réglages, la connexion
//  Microsoft (Easy Auth) et l'envoi de ses journaux. Appelé deux fois par
//  `infra/main.bicep`, avec deux jeux de valeurs.
// =============================================================================

param localisation string
param environnement string
param nomSite string
param idPlan string
param nomCoffre string
param idEspaceLogs string
param chaineConnexionSuivi string

@minLength(36)
@maxLength(36)
param identifiantClientEntra string

param idBibliothequeSharePoint string = ''
param identifiantClientGraph string = ''
param hotesMcpSupplementaires string = ''

// LA BASE CHEZ SUPABASE (25/11/2026) : Supabase signe les certificats de ses
// bases avec SA PROPRE autorité, que Node ne connaît pas. Plutôt que de
// désactiver la vérification — ce qui laisserait n'importe qui se faire
// passer pour la base —, on ajoute cette autorité à celles que Node connaît,
// par un RÉGLAGE (`NODE_EXTRA_CA_CERTS`) : le code ne sait pas qui héberge la
// base (règle 13). Le certificat est public ; il voyage dans le paquet
// (`certificats/`, copié par le workflow de livraison). Vide : rien n'est
// ajouté, comme avec le serveur Azure, signé par une autorité publique.
@description('Chemin, dans le paquet livre, d une autorite de certification a ajouter pour la base. Vide : aucune.')
param certificatBase string = ''

// -----------------------------------------------------------------------------
//  Le site
// -----------------------------------------------------------------------------

resource site 'Microsoft.Web/sites@2024-04-01' = {
  name: nomSite
  location: localisation
  kind: 'app,linux'
  // L'identité du site : elle lit son coffre, et c'est elle que SharePoint
  // autorisera sur un seul site (`Sites.Selected`).
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: idPlan
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|24-lts'
      // La sortie `standalone` de Next se lance ainsi (audit C9).
      appCommandLine: 'node server.js'
      alwaysOn: true
      http20Enabled: true
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      // Azure interroge cette sonde chaque minute et redémarre le site s'il
      // ne répond plus.
      healthCheckPath: '/sante'
      // UNE instance, toujours (audit C12, règle 30) : les annonces en direct
      // et la limitation de cadence vivent en mémoire.
      numberOfWorkers: 1
    }
  }
}

// -----------------------------------------------------------------------------
//  Son coffre : lire, et seulement le sien
// -----------------------------------------------------------------------------

resource coffre 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: nomCoffre
}

var roleLecteurDeSecrets = '4633458b-17de-408a-b874-0445c86b69e6'

resource droitDeLireLesSecrets 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: coffre
  name: guid(coffre.id, site.id, roleLecteurDeSecrets)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roleLecteurDeSecrets)
    principalId: site.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

// -----------------------------------------------------------------------------
//  Réglages
// -----------------------------------------------------------------------------
//  Les secrets ne sont que des RÉFÉRENCES au coffre : App Service les résout
//  au démarrage, l'application ne voit jamais le coffre et personne ne voit
//  la valeur dans le portail.

func reference(coffre string, secret string) string => '@Microsoft.KeyVault(VaultName=${coffre};SecretName=${secret})'

var reglagesCommuns = {
  DATABASE_URL: reference(nomCoffre, 'url-base-de-donnees')
  // « azure » : l'identité vient de l'en-tête posé par Easy Auth. Le CRM
  // refuse de démarrer si Easy Auth n'est pas actif (audit B2).
  AUTHENTIFICATION: 'azure'
  // Lot 10f : les semaines du CRM se calculent en heure de Paris ; Azure
  // tourne en UTC. Le CRM refuse de démarrer dans un autre fuseau.
  TZ: 'Europe/Paris'
  TENANT_ENTRA: subscription().tenantId
  IDENTIFIANT_CLIENT_ENTRA: identifiantClientEntra
  SECRET_CLIENT_ENTRA: reference(nomCoffre, 'secret-client-entra')
  // Lot I6 : la clé des empreintes de la liste d'opposition (HMAC-SHA256).
  // IRREMPLAÇABLE comme celle des jetons : changée, la liste ne reconnaît plus
  // personne, et le CRM refuse alors imports et anonymisations
  // (`src/lib/services/oppositions.ts`). Posée par `poser-les-secrets.sh`.
  CLE_EMPREINTES_OPPOSITION: reference(nomCoffre, 'cle-empreintes-opposition')
  // Lot « Connexions API » : clés de LECTURE de Qonto et de Flunter, posées
  // par Louis au coffre quand il le décide (EXPLOITATION § 4.7). Tant qu'un
  // secret manque, App Service laisse la référence non résolue, que le CRM
  // lit comme une ABSENCE (`secretDeLEnvironnement`) : « non configuré ».
  QONTO_IDENTIFIANT: reference(nomCoffre, 'qonto-identifiant')
  QONTO_CLE_SECRETE: reference(nomCoffre, 'qonto-cle-secrete')
  FLUNTER_CLE_API: reference(nomCoffre, 'flunter-cle-api')
  // Payfit (02/12/2026) : le journal comptable, en lecture. La clé porte le
  // seul droit « accounting:read » ; l'identifiant de l'entreprise se lit
  // dans l'adresse de Payfit.
  PAYFIT_CLE_API: reference(nomCoffre, 'payfit-cle-api')
  PAYFIT_ID_ENTREPRISE: reference(nomCoffre, 'payfit-id-entreprise')
  // Lot 20 : la clé de l'API Anthropic, posée par Louis au coffre quand il le
  // décide (EXPLOITATION § 4.9). Secret absent = référence non résolue = « clé
  // absente » : les interrupteurs « Activer Claude » restent grisés.
  // `IA_FOURNISSEUR` n'est VOLONTAIREMENT pas ici : c'est le geste de Louis,
  // et un redéploiement qui l'effacerait éteindrait l'IA, jamais l'inverse.
  CLE_API_ANTHROPIC: reference(nomCoffre, 'anthropic-cle-api')
  // Le serveur MCP n'accepte que ces hôtes (protection contre le « DNS
  // rebinding ») : le domaine Azure du site, plus un domaine propre un jour.
  HOTES_MCP: empty(hotesMcpSupplementaires)
    ? site.properties.defaultHostName
    : '${site.properties.defaultHostName},${hotesMcpSupplementaires}'
  // Application Insights (audit I12) : la chaîne de connexion ne suffisait
  // pas, rien n'envoyait. `~3` active l'instrumentation automatique de Node
  // par App Service, sans code ni dépendance.
  APPLICATIONINSIGHTS_CONNECTION_STRING: chaineConnexionSuivi
  ApplicationInsightsAgent_EXTENSION_VERSION: '~3'
  NODE_ENV: 'production'
  // L'application arrive déjà construite : Azure ne la reconstruit pas.
  SCM_DO_BUILD_DURING_DEPLOYMENT: 'false'
  ENVIRONNEMENT: environnement
}

// Documents des candidats. Sans bibliothèque SharePoint, le disque persistant
// d'App Service — et, en PRODUCTION, le CRM refuse alors tout dépôt
// (`refusDepotSansSharePoint`, audit I8). `DOSSIER_DOCUMENTS` reste renseigné
// une fois SharePoint branché : c'est là que le transfert du jour J lit.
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

// L'inscription « VECTIO CRM — Outlook (prod) » : quatre droits délégués
// (décision du 18/11/2026). Son secret et la clé qui chiffre les jetons sont
// posés au coffre par `poser-les-secrets.sh` en même temps que l'identifiant
// est renseigné ici.
var reglagesGraph = empty(identifiantClientGraph)
  ? {}
  : {
      IDENTIFIANT_CLIENT_GRAPH: identifiantClientGraph
      SECRET_CLIENT_GRAPH: reference(nomCoffre, 'secret-client-graph')
      CLE_CHIFFREMENT_JETONS: reference(nomCoffre, 'cle-chiffrement-jetons')
    }

var reglagesCertificat = empty(certificatBase) ? {} : { NODE_EXTRA_CA_CERTS: certificatBase }

resource reglages 'Microsoft.Web/sites/config@2024-04-01' = {
  parent: site
  name: 'appsettings'
  properties: union(reglagesCommuns, reglagesDocuments, reglagesGraph, reglagesCertificat)
  // Le droit de lire le coffre AVANT les références : sinon le premier
  // démarrage échoue sur un secret illisible.
  dependsOn: [
    droitDeLireLesSecrets
  ]
}

// -----------------------------------------------------------------------------
//  Connexion Microsoft (Easy Auth)
// -----------------------------------------------------------------------------
//  App Service authentifie AVANT que la moindre ligne du CRM ne s'exécute, et
//  pose l'identité prouvée dans `X-MS-CLIENT-PRINCIPAL`. Toujours déployé
//  (audit B2) : l'identifiant Entra est obligatoire.

resource authentification 'Microsoft.Web/sites/config@2024-04-01' = {
  parent: site
  name: 'authsettingsV2'
  properties: {
    platform: {
      enabled: true
      runtimeVersion: '~1'
    }
    globalValidation: {
      requireAuthentication: true
      unauthenticatedClientAction: 'RedirectToLoginPage'
      redirectToProvider: 'azureactivedirectory'
      // Seule exception : la sonde de santé.
      excludedPaths: [
        '/sante'
      ]
    }
    identityProviders: {
      azureActiveDirectory: {
        enabled: true
        registration: {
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
    reglages
  ]
}

// -----------------------------------------------------------------------------
//  Journaux vers l'espace partagé (plafonné à 0,5 Go par jour)
// -----------------------------------------------------------------------------

resource journaux 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  scope: site
  name: 'vers-log-analytics'
  properties: {
    workspaceId: idEspaceLogs
    logs: [
      {
        category: 'AppServiceHTTPLogs'
        enabled: true
      }
      {
        category: 'AppServiceConsoleLogs'
        enabled: true
      }
      {
        category: 'AppServiceAppLogs'
        enabled: true
      }
      {
        category: 'AppServicePlatformLogs'
        enabled: true
      }
    ]
  }
}

output idSite string = site.id
output nomSite string = site.name
output hoteSite string = site.properties.defaultHostName
output principalIdSite string = site.identity.principalId
output ipsSortie array = split(site.properties.possibleOutboundIpAddresses, ',')
