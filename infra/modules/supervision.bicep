// =============================================================================
//  Supervision : journaux et suivi des erreurs
// =============================================================================
//  Application Insights enregistre les erreurs, les requêtes lentes et les
//  pages les plus consultées. C'est la première chose à ouvrir quand « le site
//  ne marche pas » : on y voit si l'application répond, et sinon pourquoi.
//
//  L'espace Log Analytics est le magasin où tout cela atterrit. Les deux sont
//  séparés parce qu'Azure facture le stockage (l'espace) et non l'outil.
//  Les 5 premiers Go par mois sont offerts : à notre échelle, la facture
//  restera nulle ou de quelques euros.
// =============================================================================

param environnement string
param localisation string

resource espaceLogs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-vectio-crm-${environnement}'
  location: localisation
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    // 30 jours : assez pour comprendre un incident de la semaine passée, pas
    // assez pour accumuler des données personnelles dans les journaux.
    retentionInDays: 30
  }
}

resource suiviErreurs 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-vectio-crm-${environnement}'
  location: localisation
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: espaceLogs.id
    // Pas de prélèvement partiel : à notre volume, on garde tout, sinon
    // l'erreur rare — justement celle qu'on cherche — serait écartée.
    SamplingPercentage: 100
  }
}

output idEspaceLogs string = espaceLogs.id
output chaineConnexionSuivi string = suiviErreurs.properties.ConnectionString
