// =============================================================================
//  Le stockage privé des sauvegardes de la production (25/11/2026)
// =============================================================================
//  Avant chaque mise en production, le workflow « Mise en production » fait
//  un `pg_dump` COMPLET de la base et le dépose ici, AVANT les migrations.
//  C'est ce qui permet de revenir à l'instant d'avant une livraison, quel que
//  soit l'hébergeur de la base (Supabase aujourd'hui, Azure demain) : la
//  sauvegarde quotidienne d'un hébergeur peut avoir jusqu'à 24 heures.
//
//  PRIVÉ, ET SANS CLÉ :
//    - aucun accès public, aucun conteneur lisible de l'extérieur ;
//    - les clés d'accès du compte sont DÉSACTIVÉES (`allowSharedKeyAccess`) :
//      on n'y entre qu'avec une identité Entra et un rôle. Une clé de compte
//      serait un secret de plus, qui ouvre tout et ne dit pas qui s'en sert ;
//    - seule l'identité de déploiement de la PRODUCTION peut y déposer, sur
//      ce seul conteneur (`droits-deploiement.bicep`). Pour LIRE une
//      sauvegarde, Louis se donne le rôle le temps d'une restauration
//      (docs/EXPLOITATION.md, section 7).
//
//  CONSERVATION : 90 JOURS, puis la sauvegarde est effacée par Azure. Une
//  sauvegarde est une copie des données personnelles du CRM : la garder sans
//  fin contredirait les durées du registre RGPD. 90 jours, c'est aussi la
//  durée de vie des paquets livrés : on ne revient jamais plus loin. Ce n'est
//  pas une donnée métier qu'on efface (règle 16) mais une COPIE qu'on fait
//  tourner, comme la sauvegarde quotidienne du Mac (`scripts/sauvegarde/`).
//
//  Coût : quelques Mo par sauvegarde, une par semaine — quelques centimes
//  par mois.
// =============================================================================

param localisation string

// Un nom de compte de stockage est UNIQUE DANS TOUT AZURE (3 à 24 minuscules
// et chiffres). Fixe plutôt que tiré au hasard : le workflow doit le
// connaître sans rien lire d'autre.
var nomCompte = 'stvectiocrmsauvegardes'
var nomConteneur = 'sauvegardes-prod'

resource compte 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: nomCompte
  location: localisation
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    accessTier: 'Cool'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    defaultToOAuthAuthentication: true
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    publicNetworkAccess: 'Enabled'
  }
}

resource serviceBlob 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: compte
  name: 'default'
  properties: {
    // Une sauvegarde effacée par erreur se récupère pendant 7 jours.
    deleteRetentionPolicy: {
      enabled: true
      days: 7
    }
  }
}

resource conteneur 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: serviceBlob
  name: nomConteneur
  properties: {
    publicAccess: 'None'
  }
}

resource rotation 'Microsoft.Storage/storageAccounts/managementPolicies@2023-05-01' = {
  parent: compte
  name: 'default'
  properties: {
    policy: {
      rules: [
        {
          name: 'sauvegardes-90-jours'
          enabled: true
          type: 'Lifecycle'
          definition: {
            filters: {
              blobTypes: [
                'blockBlob'
              ]
              prefixMatch: [
                '${nomConteneur}/'
              ]
            }
            actions: {
              baseBlob: {
                delete: {
                  daysAfterCreationGreaterThan: 90
                }
              }
            }
          }
        }
      ]
    }
  }
}

output nomCompte string = compte.name
output nomConteneur string = conteneur.name
