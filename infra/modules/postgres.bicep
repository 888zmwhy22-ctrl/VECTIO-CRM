// =============================================================================
//  PostgreSQL — un serveur, deux bases (lot 3b)
// =============================================================================
//  Un seul serveur Flexible B1ms pour la production et la recette : les 750
//  heures B1ms et les 32 Go offerts pendant 12 mois couvrent UN serveur, et
//  le CRM n'en demande pas plus. Deux BASES, et deux RÔLES de connexion
//  (`crm_prod`, `crm_recette`), chacun limité à la sienne : la recette ne
//  peut pas lire la production, même par erreur de configuration. Les rôles
//  sont créés en SQL par `infra/scripts/creer-les-roles.sh`, que la plate-
//  forme ne sait pas décrire.
// =============================================================================

param localisation string
param nomServeur string

@secure()
@description('Mot de passe de l administrateur du serveur. Il ne sert qu a creer les deux roles ; il vit dans le coffre de production.')
param motDePasseAdministrateur string

@description('Adresses de sortie des applications, dedoublonnees.')
param ipsSortieApplications array

var utilisateurAdministrateur = 'vectioadmin'

// VERSION DE L'INTERFACE AZURE : 2025-08-01, celle qu'emploie le portail
// (constat du 19/11/2026). Avec 2024-08-01, Azure refusait Burstable B1ms en
// France Central (« SkuNotAvailable ») là où le portail, pour les mêmes
// réglages, le crée. Ne pas revenir à une version plus ancienne sans
// vérifier ce point.
resource serveur 'Microsoft.DBforPostgreSQL/flexibleServers@2025-08-01' = {
  name: nomServeur
  location: localisation
  sku: {
    name: 'Standard_B1ms'
    tier: 'Burstable'
  }
  properties: {
    version: '17'
    administratorLogin: utilisateurAdministrateur
    administratorLoginPassword: motDePasseAdministrateur
    storage: {
      // SSD PREMIUM (v1), IMPOSÉ — constat du 19/11/2026. Sans type précisé,
      // Azure choisit désormais en France Central le « SSD Premium v2 », qui
      // n'accepte PAS le niveau Burstable : la création échouait avec un
      // trompeur « SkuNotAvailable » (le portail, lui, l'écrit : « Burstable
      // n'est pas pris en charge pour le serveur avec SSD Premium v2 »).
      // Le SSD Premium v1 accepte B1ms, et c'est lui que couvrent les 32 Go
      // offerts pendant 12 mois.
      type: 'Premium_LRS'
      storageSizeGB: 32
      // Le niveau de performance du disque, comme le portail l'écrit pour
      // 32 Go (P4). Précisé plutôt que laissé au défaut d'Azure, qui a
      // changé une fois déjà (le type de disque, ci-dessus).
      tier: 'P4'
      // DÉCISION DU 18/11/2026 : PAS D'AUGMENTATION AUTOMATIQUE. Un stockage
      // qui grandit seul grandit aussi la facture, et ne se réduit jamais.
      // L'alerte à 80 % prévient avant qu'il soit plein ; agrandir est alors
      // une décision humaine.
      autoGrow: 'Disabled'
    }
    backup: {
      // 7 jours de restauration à n'importe quel instant, gratuits à ce
      // volume. Avant chaque mise à jour de la production, le workflow
      // ajoute une sauvegarde à la demande.
      backupRetentionDays: 7
      geoRedundantBackup: 'Disabled'
    }
    highAvailability: {
      mode: 'Disabled'
    }
    network: {
      // Accès public FILTRÉ par le pare-feu ci-dessous (audit C2) : un réseau
      // privé coûterait plus que le reste de l'hébergement réuni.
      publicNetworkAccess: 'Enabled'
    }
    authConfig: {
      passwordAuth: 'Enabled'
      activeDirectoryAuth: 'Disabled'
    }
    createMode: 'Default'
  }
}

// La même collation qu'en local (`en_US.utf8`) : un tri dépend d'elle.
// Une opération à la fois : le serveur refuse deux changements simultanés.
@batchSize(1)
resource bases 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2025-08-01' = [
  for nom in [
    'vectio_prod'
    'vectio_recette'
  ]: {
    parent: serveur
    name: nom
    properties: {
      charset: 'UTF8'
      collation: 'en_US.utf8'
    }
  }
]

// Une règle par adresse de sortie des applications. Les règles temporaires
// (GitHub le temps d'une migration, Cloud Shell, le Mac le jour J) sont posées
// et retirées par commande, jamais déclarées ici.
@batchSize(1)
resource reglesApplications 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2025-08-01' = [
  for (ip, index) in ipsSortieApplications: {
    parent: serveur
    name: 'application-${index}'
    properties: {
      startIpAddress: trim(ip)
      endIpAddress: trim(ip)
    }
    dependsOn: [
      bases
    ]
  }
]

output idServeur string = serveur.id
output nomServeur string = serveur.name
output hoteServeur string = serveur.properties.fullyQualifiedDomainName
