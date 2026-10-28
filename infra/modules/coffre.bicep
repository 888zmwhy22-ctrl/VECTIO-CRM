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

@secure()
@description('Cle de chiffrement des jetons Microsoft, 32 octets en base64. Vide : aucun secret au coffre.')
param cleChiffrementJetons string = ''

@secure()
@description('Secret client de l inscription Microsoft Graph. Vide : aucun secret au coffre.')
param secretClientGraph string = ''

@description('Echeance des identifiants des inscriptions Entra et Graph, au format AAAA-MM-JJ. Vide : aucune echeance enregistree, donc aucune alerte possible.')
param dateEcheanceInscriptions string = ''

/*
  L'ÉCHÉANCE DOIT ÊTRE ENREGISTRÉE POUR QUE L'ALERTE EXISTE.

  Un secret sans date de fin ne déclenche jamais `SecretNearExpiry` : Azure n'a
  rien à comparer. C'est le piège de ce mécanisme — on croit l'avoir branché,
  et il se tait pour toujours. La date est donc posée sur les deux secrets
  clients, qui sont les seuls du coffre à expirer : l'adresse de la base, elle,
  ne périme pas.
*/
var attributsAvecEcheance = empty(dateEcheanceInscriptions)
  ? {}
  : {
      exp: dateTimeToEpoch(dateTimeAdd('${dateEcheanceInscriptions}T00:00:00Z', 'PT0S'))
    }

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
  properties: union({ value: secretClientEntra }, empty(attributsAvecEcheance) ? {} : { attributes: attributsAvecEcheance })
}

/*
  Clé de chiffrement des jetons de connexion Microsoft.

  ELLE EST IRREMPLAÇABLE, et c'est la seule du projet dans ce cas : les jetons
  déjà chiffrés en base ne se relisent qu'avec elle. La perdre n'oblige pas à
  « la régénérer » — elle oblige chaque collaborateur à reconnecter son compte
  Microsoft, et les jetons stockés deviennent du bruit. D'où le coffre, et sa
  suppression douce de 90 jours.
*/
resource secretCleChiffrement 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(cleChiffrementJetons)) {
  parent: coffre
  name: 'cle-chiffrement-jetons'
  properties: {
    value: cleChiffrementJetons
  }
}

// Secret de l'inscription d'application Microsoft Graph. C'est une inscription
// DISTINCTE de celle d'Easy Auth : l'une prouve qui se connecte, l'autre
// autorise le CRM à lire Outlook et Teams au nom de chacun.
resource secretGraph 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(secretClientGraph)) {
  parent: coffre
  name: 'secret-client-graph'
  properties: union({ value: secretClientGraph }, empty(attributsAvecEcheance) ? {} : { attributes: attributsAvecEcheance })
}

// L'identifiant complet du coffre : c'est lui qu'Event Grid observe pour
// signaler un secret qui approche de son échéance.
output idCoffre string = coffre.id
output localisationCoffre string = coffre.location
output nomCoffre string = coffre.name

// L'attribution de droit doit être effective AVANT que l'application ne lise
// ses réglages : ce résultat sert à ordonner le déploiement.
output idDroitDeLire string = droitDeLireLesSecrets.id
