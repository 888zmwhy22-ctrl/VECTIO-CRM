// =============================================================================
//  Base de données (Azure Database for PostgreSQL — Flexible Server)
// =============================================================================
//  Taille retenue : B1ms (1 vCPU, 2 Go), niveau « Burstable ». C'est la plus
//  petite offre sérieuse, largement suffisante pour 5 à 10 utilisateurs
//  internes, et la seule à ce prix (environ 12 € par mois). Elle s'arrête et
//  se redémarre à la demande : un environnement de test arrêté ne coûte plus
//  que son stockage.
//
//  RÉSEAU : la base est joignable depuis Internet, mais FERMÉE par un
//  pare-feu qui n'autorise que trois sources — l'application, le poste de
//  l'administrateur, et le temps d'un déploiement la machine de build. Le
//  réseau privé (VNet) serait plus étanche, mais empêcherait d'appliquer les
//  migrations depuis GitHub et de restaurer une sauvegarde depuis un poste,
//  pour un bénéfice faible : la connexion exige de toute façon TLS et un mot
//  de passe. À reconsidérer si le CRM porte un jour des données de paie.
// =============================================================================

param nomServeur string
param localisation string
param nomBaseDeDonnees string
param utilisateurAdministrateur string

@secure()
param motDePasseAdministrateur string

@description('Duree de conservation des sauvegardes automatiques, en jours (7 a 35).')
@minValue(7)
@maxValue(35)
param retentionSauvegardeJours int

@description('Adresses de sortie de l application, separees par des virgules.')
param ipsSortieApplication string = ''

@description('Adresse IP publique du poste administrateur. Vide : aucune regle.')
param adresseIpAdministrateur string = ''

resource serveur 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: nomServeur
  location: localisation
  sku: {
    name: 'Standard_B1ms'
    tier: 'Burstable'
  }
  properties: {
    // Même version majeure que le conteneur de développement : une requête
    // validée en local se comporte pareil en ligne.
    version: '17'
    administratorLogin: utilisateurAdministrateur
    administratorLoginPassword: motDePasseAdministrateur
    storage: {
      storageSizeGB: 32
      // La base grandit toute seule si elle sature, plutôt que de tomber en
      // panne d'écriture un vendredi soir.
      autoGrow: 'Enabled'
    }
    backup: {
      backupRetentionDays: retentionSauvegardeJours
      // La redondance géographique n'existe pas sur le niveau Burstable. La
      // compensation est documentée dans docs/EXPLOITATION.md : un export
      // mensuel conservé hors d'Azure.
      geoRedundantBackup: 'Disabled'
    }
    highAvailability: {
      // Pas de seconde instance en veille : elle doublerait la facture pour
      // une application interne qui tolère quelques minutes de coupure.
      mode: 'Disabled'
    }
    network: {
      publicNetworkAccess: 'Enabled'
    }
    createMode: 'Default'
  }
}

resource base 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: serveur
  name: nomBaseDeDonnees
  properties: {
    charset: 'UTF8'
    // Même collation que le conteneur local : les noms accentués se trient
    // dans le même ordre ici et là.
    collation: 'en_US.utf8'
  }
}

var ipsApplication = empty(ipsSortieApplication) ? [] : split(ipsSortieApplication, ',')

// Une règle par adresse de sortie de l'application. @batchSize(1) est
// indispensable : PostgreSQL flexible server n'accepte qu'une modification de
// pare-feu à la fois, et les créations simultanées échouent en conflit.
@batchSize(1)
resource reglesApplication 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = [
  for (ip, index) in ipsApplication: {
    parent: serveur
    name: 'application-${index}'
    properties: {
      startIpAddress: trim(ip)
      endIpAddress: trim(ip)
    }
  }
]

resource reglePosteAdministrateur 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = if (!empty(adresseIpAdministrateur)) {
  parent: serveur
  name: 'poste-administrateur'
  properties: {
    startIpAddress: adresseIpAdministrateur
    endIpAddress: adresseIpAdministrateur
  }
  dependsOn: [
    reglesApplication
  ]
}

// L'identifiant complet de la ressource : les alertes s'y accrochent.
output idServeur string = serveur.id
output nomServeur string = serveur.name
output hoteServeur string = serveur.properties.fullyQualifiedDomainName
output nomBaseDeDonnees string = base.name
