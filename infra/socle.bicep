// =============================================================================
//  VECTIO CRM — Le socle (lot 3b) : ce qui doit exister AVANT le reste
// =============================================================================
//  Première des deux passes, lancée depuis Azure Cloud Shell
//  (docs/EXPLOITATION.md, section 3). Elle crée ce qui ne coûte presque rien
//  et dont la passe principale a besoin :
//
//    - les deux COFFRES à secrets (production, recette). Les secrets y sont
//      écrits par `infra/scripts/poser-les-secrets.sh`, directement depuis
//      Cloud Shell : aucun ne passe par GitHub, par un fichier ou par un
//      écran (décision du 18/11/2026) ;
//    - l'ESPACE DE JOURNAUX partagé, avec son plafond quotidien ;
//    - les deux IDENTITÉS DE DÉPLOIEMENT de GitHub, à identifiants fédérés
//      (OIDC) : GitHub prouve qui il est à chaque exécution, sans secret ;
//    - le RÔLE PERSONNALISÉ qui leur permet d'ouvrir le pare-feu de la base
//      le temps d'une migration, et de la sauvegarder — rien d'autre.
//
//  POURQUOI DEUX PASSES : le mot de passe administrateur du serveur
//  PostgreSQL doit exister AVANT le serveur, et il doit naître dans un coffre.
//  Le coffre vient donc d'abord, seul.
// =============================================================================

targetScope = 'resourceGroup'

@description('Region Azure. France Central : les donnees restent en France.')
param localisation string = resourceGroup().location

@description('Identifiants d objet Entra des administrateurs (Louis, son associe) : ils posent et lisent les secrets. Jamais un compte partage.')
param administrateurs array

// LE DÉPÔT TEL QUE GITHUB LE SIGNE dans le jeton qu'il présente à Azure
// (constaté le 18/11/2026) : `repo:<compte>@<id du compte>/<dépôt>@<id du
// dépôt>`, avec les identifiants NUMÉRIQUES. Ce format résiste à un
// renommage : un dépôt recréé sous le même nom n'aurait pas le même numéro,
// et ne pourrait pas se faire passer pour celui-ci. La valeur exacte se lit
// dans le journal d'une exécution qui a échoué à se connecter (« subject
// claim »), ou dans l'API GitHub (`repos/<compte>/<dépôt>` : `owner.id`, `id`).
@description('Le prefixe du sujet OIDC de GitHub, sans l environnement : repo:compte@idcompte/depot@iddepot.')
param sujetDepotGithub string

var environnements = [
  'prod'
  'recette'
]

// -----------------------------------------------------------------------------
//  Journaux — un seul espace pour les deux environnements
// -----------------------------------------------------------------------------
//  Un seul espace, parce que les 5 Go offerts chaque mois le sont par compte
//  de facturation : deux espaces ne doubleraient pas la gratuité, ils
//  doubleraient les écrans à surveiller.
//
//  LE PLAFOND QUOTIDIEN (0,5 Go) est la garantie de coût de la supervision :
//  un composant qui se mettrait à écrire en boucle s'arrête d'être recueilli
//  à 0,5 Go par jour, au pire ~26 € dans le mois, au lieu d'une facture sans
//  limite. L'usage attendu est sous 1 Go par MOIS.

resource espaceLogs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-vectio-crm'
  location: localisation
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    // 30 jours : inclus dans le prix d'ingestion.
    retentionInDays: 30
    workspaceCapping: {
      dailyQuotaGb: json('0.5')
    }
  }
}

// -----------------------------------------------------------------------------
//  Coffres à secrets — un par environnement
// -----------------------------------------------------------------------------
//  Deux coffres et non un : l'identité de l'application de recette lit TOUT
//  son coffre, et ne doit rien pouvoir lire de la production.

resource coffres 'Microsoft.KeyVault/vaults@2023-07-01' = [
  for environnement in environnements: {
    name: 'kv-vectio-crm-${environnement}'
    location: localisation
    properties: {
      sku: {
        family: 'A'
        name: 'standard'
      }
      tenantId: subscription().tenantId
      enableRbacAuthorization: true
      // Indispensable à `getSecret()` dans le fichier de paramètres de la
      // passe principale : c'est ainsi que le mot de passe administrateur de
      // la base arrive au déploiement sans passer par personne.
      enabledForTemplateDeployment: true
      enableSoftDelete: true
      softDeleteRetentionInDays: environnement == 'prod' ? 90 : 7
      // La protection contre la purge est IRRÉVERSIBLE : réservée à la
      // production, où un secret effacé par erreur doit rester récupérable.
      enablePurgeProtection: environnement == 'prod' ? true : null
      publicNetworkAccess: 'Enabled'
    }
  }
]

// « Agent des secrets Key Vault » : poser, lire, renouveler un secret. Donné
// nommément à chaque administrateur, sur chaque coffre.
var roleAgentDesSecrets = 'b86a8fe4-44ce-4948-aee5-eccb2c155cd7'

resource droitsAdministrateurs 'Microsoft.Authorization/roleAssignments@2022-04-01' = [
  for paire in flatten(map(range(0, length(environnements)), i => map(administrateurs, a => {
    coffre: i
    administrateur: a
  }))): {
    scope: coffres[paire.coffre]
    name: guid(coffres[paire.coffre].id, paire.administrateur, roleAgentDesSecrets)
    properties: {
      roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roleAgentDesSecrets)
      principalId: paire.administrateur
      principalType: 'User'
    }
  }
]

// -----------------------------------------------------------------------------
//  Identités de déploiement de GitHub — sans aucun secret
// -----------------------------------------------------------------------------
//  Une identité managée par environnement, et un identifiant fédéré qui ne
//  l'ouvre QU'À l'environnement GitHub du même nom. Le workflow de la recette
//  ne peut donc pas se faire passer pour celui de la production : GitHub
//  signe le nom de l'environnement dans le jeton qu'il présente.
//
//  Les droits qu'elles reçoivent sont posés par la passe principale, sur des
//  ressources qui n'existent pas encore ici (le site, le serveur).

var environnementGithub = {
  prod: 'production'
  recette: 'recette'
}

resource identitesDeploiement 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = [
  for environnement in environnements: {
    name: 'id-deploiement-${environnement}'
    location: localisation
  }
]

@batchSize(1)
resource identifiantsFederes 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials@2023-01-31' = [
  for (environnement, i) in environnements: {
    parent: identitesDeploiement[i]
    name: 'github-${environnementGithub[environnement]}'
    properties: {
      issuer: 'https://token.actions.githubusercontent.com'
      subject: '${sujetDepotGithub}:environment:${environnementGithub[environnement]}'
      audiences: [
        'api://AzureADTokenExchange'
      ]
    }
  }
]

// -----------------------------------------------------------------------------
//  Le rôle « ouvrir le pare-feu et sauvegarder la base »
// -----------------------------------------------------------------------------
//  Le moins possible : poser et retirer une règle de pare-feu le temps d'une
//  migration, et déclencher une sauvegarde à la demande avant de mettre la
//  production à jour. Ni modifier, ni arrêter, ni supprimer le serveur.

resource rolePareFeuEtSauvegarde 'Microsoft.Authorization/roleDefinitions@2022-04-01' = {
  name: guid(resourceGroup().id, 'vectio-crm-pare-feu-et-sauvegarde')
  properties: {
    roleName: 'VECTIO CRM - pare-feu et sauvegarde de la base (${resourceGroup().name})'
    description: 'Ouvrir et refermer le pare-feu du serveur PostgreSQL le temps d une migration, et declencher une sauvegarde a la demande. Rien d autre.'
    type: 'CustomRole'
    assignableScopes: [
      resourceGroup().id
    ]
    permissions: [
      {
        actions: [
          'Microsoft.DBforPostgreSQL/flexibleServers/read'
          'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules/read'
          'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules/write'
          'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules/delete'
          'Microsoft.DBforPostgreSQL/flexibleServers/backups/read'
          'Microsoft.DBforPostgreSQL/flexibleServers/backups/write'
          'Microsoft.DBforPostgreSQL/locations/operationResults/read'
          'Microsoft.DBforPostgreSQL/locations/azureAsyncOperation/read'
        ]
        notActions: []
      }
    ]
  }
}

// -----------------------------------------------------------------------------
//  Ce qu'il faut noter : les identifiants de déploiement vont dans les
//  variables (non secrètes) des environnements GitHub.
// -----------------------------------------------------------------------------

output idEspaceLogs string = espaceLogs.id
output clientIdDeploiementProd string = identitesDeploiement[0].properties.clientId
output clientIdDeploiementRecette string = identitesDeploiement[1].properties.clientId
output idRolePareFeuEtSauvegarde string = rolePareFeuEtSauvegarde.id
