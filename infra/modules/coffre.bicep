// =============================================================================
//  Coffre à secrets (Azure Key Vault)
// =============================================================================
//  Les mots de passe ne doivent exister qu'à UN endroit, où personne ne les
//  lit. Ici, le coffre les garde et l'application les demande avec son
//  identité managée — il n'y a donc aucun mot de passe « pour aller chercher
//  les mots de passe », qui est le piège habituel.
//
//  Trois protections valent d'être connues :
//    - `enableRbacAuthorization` : les droits se donnent comme partout ailleurs
//      dans Azure, et se relisent dans « Contrôle d'accès ».
//    - `enableSoftDelete` : un secret supprimé est récupérable 90 jours.
//    - `enablePurgeProtection` (production seulement) : même un administrateur
//      ne peut pas effacer définitivement le coffre avant 90 jours. Volontaire,
//      et IRRÉVERSIBLE : c'est pourquoi le test ne l'active pas.
// =============================================================================

param nomCoffre string
param localisation string

@description('Identite managee de l application, qui aura le droit de lire les secrets.')
param principalIdApplication string

@description('Protection contre la purge. A reserver a la production : irreversible.')
param protegerContreLaPurge bool

@secure()
@description('Adresse de connexion complete a la base, mot de passe compris.')
param urlBaseDeDonnees string

@secure()
@description('Secret client Entra ID. Vide : aucun secret au coffre.')
param secretClientEntra string = ''

resource coffre 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: nomCoffre
  location: localisation
  properties: {
    sku: {
      family: 'A'
      name: 'standard'
    }
    tenantId: subscription().tenantId
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 90
    // `null` et non `false` : Azure refuse qu'on désactive explicitement cette
    // protection, elle ne se déclare donc que là où on la veut.
    enablePurgeProtection: protegerContreLaPurge ? true : null
    publicNetworkAccess: 'Enabled'
  }
}

// Rôle « Utilisateur de secrets Key Vault » : lire un secret, rien d'autre.
// L'identifiant est le même dans tout Azure.
var roleLecteurDeSecrets = '4633458b-17de-408a-b874-0445c86b69e6'

resource droitDeLireLesSecrets 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: coffre
  name: guid(coffre.id, principalIdApplication, roleLecteurDeSecrets)
  properties: {
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      roleLecteurDeSecrets
    )
    principalId: principalIdApplication
    principalType: 'ServicePrincipal'
  }
}

resource secretBaseDeDonnees 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: coffre
  name: 'url-base-de-donnees'
  properties: {
    value: urlBaseDeDonnees
  }
}

resource secretEntra 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(secretClientEntra)) {
  parent: coffre
  name: 'secret-client-entra'
  properties: {
    value: secretClientEntra
  }
}

output nomCoffre string = coffre.name

// L'attribution de droit doit être effective AVANT que l'application ne lise
// ses réglages : ce résultat sert à ordonner le déploiement.
output idDroitDeLire string = droitDeLireLesSecrets.id
