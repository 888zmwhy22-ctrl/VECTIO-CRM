// =============================================================================
//  Les droits d'une identité de déploiement GitHub (lot 3b)
// =============================================================================
//  Le moins possible, et seulement sur SON environnement :
//
//    1. livrer le code sur SON site — « Contributeur de site web » sur ce
//       site seul, pas sur la machine ni sur l'autre site ;
//    2. lire l'adresse de SA base — « Utilisateur des secrets Key Vault » sur
//       le seul secret `url-base-de-donnees` de son coffre, pas sur le coffre
//       entier (le secret client Entra y est aussi) ;
//    3. ouvrir le pare-feu le temps d'une migration et sauvegarder la base —
//       le rôle personnalisé du socle, sur le serveur.
//
//  La recette ne peut donc ni livrer la production, ni lire son adresse de
//  base. Le serveur est partagé : les deux identités peuvent l'ouvrir et le
//  sauvegarder, mais aucune ne peut le modifier ni le supprimer.
// =============================================================================

param environnement string
param nomSite string
param nomServeur string

resource identite 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' existing = {
  name: 'id-deploiement-${environnement}'
}

resource site 'Microsoft.Web/sites@2024-04-01' existing = {
  name: nomSite
}

resource coffre 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: 'kv-vectio-crm-${environnement}'
}

// Posé par `infra/scripts/poser-les-secrets.sh` AVANT cette passe.
resource adresseDeLaBase 'Microsoft.KeyVault/vaults/secrets@2023-07-01' existing = {
  parent: coffre
  name: 'url-base-de-donnees'
}

resource serveur 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' existing = {
  name: nomServeur
}

var roleContributeurSiteWeb = 'de139f84-1756-47ae-9be6-808fbbe84772'
var roleLecteurDeSecrets = '4633458b-17de-408a-b874-0445c86b69e6'
var rolePareFeuEtSauvegarde = guid(resourceGroup().id, 'vectio-crm-pare-feu-et-sauvegarde')

resource livrerLeSite 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: site
  name: guid(site.id, identite.id, roleContributeurSiteWeb)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roleContributeurSiteWeb)
    principalId: identite.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource lireLAdresseDeLaBase 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: adresseDeLaBase
  name: guid(adresseDeLaBase.id, identite.id, roleLecteurDeSecrets)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roleLecteurDeSecrets)
    principalId: identite.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource ouvrirEtSauvegarderLaBase 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: serveur
  name: guid(serveur.id, identite.id, rolePareFeuEtSauvegarde)
  properties: {
    // Un rôle personnalisé vit à l'échelle de l'abonnement, même déclaré ici.
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', rolePareFeuEtSauvegarde)
    principalId: identite.properties.principalId
    principalType: 'ServicePrincipal'
  }
}
