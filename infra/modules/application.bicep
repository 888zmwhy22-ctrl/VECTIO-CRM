// =============================================================================
//  Application : le plan App Service et le site
// =============================================================================
//  Le PLAN est la machine louée ; le SITE est l'application qui tourne dessus.
//  Un même plan peut héberger plusieurs sites : c'est ce qui permet au test et
//  à la production de partager une seule machine Basic B1 (environ 11,50 €
//  par mois pour les deux) au lieu de deux.
//
//  Quand `groupeDuPlanPartage` est renseigné, ce déploiement ne crée AUCUN
//  plan : il accroche le site au plan `plan-vectio-crm` du groupe de
//  ressources indiqué. Donner plus tard une machine dédiée à la production ne
//  demandera que de vider ce paramètre.
// =============================================================================

param localisation string
param nomSite string
param idEspaceLogs string

@description('Groupe de ressources portant le plan a reutiliser. Vide : un plan est cree ici.')
param groupeDuPlanPartage string = ''

var creerPlan = empty(groupeDuPlanPartage)
var nomPlan = 'plan-vectio-crm'

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = if (creerPlan) {
  name: nomPlan
  location: localisation
  // `reserved: true` est la façon d'Azure de dire « Linux ». Sans lui, on
  // obtiendrait un plan Windows, qui ne sait pas servir notre application.
  kind: 'linux'
  sku: {
    name: 'B1'
    tier: 'Basic'
    // ⚠️ UNE SEULE INSTANCE, ET LE CODE Y COMPTE. Depuis le lot 9b, l'annonce
    // d'ouverture de compte passe par un relais qui vit dans la mémoire du
    // processus (`src/lib/annonces.ts`). À deux instances, chacune
    // n'avertirait que les écrans qui lui sont branchés, et la moitié de
    // l'équipe ne verrait rien — sans le moindre message d'erreur.
    // Augmenter ce nombre demande donc de remplacer ce relais par un relais
    // partagé AU MÊME MOMENT (voir `docs/EXPLOITATION.md`, section 1).
    capacity: 1
  }
  properties: {
    reserved: true
  }
}

var idPlan = creerPlan
  ? plan.id
  : resourceId(subscription().subscriptionId, groupeDuPlanPartage, 'Microsoft.Web/serverfarms', nomPlan)

resource site 'Microsoft.Web/sites@2024-04-01' = {
  name: nomSite
  location: localisation
  kind: 'app,linux'
  // Identité managée : c'est « le compte » de l'application. C'est à elle
  // qu'on donne le droit de lire les secrets du coffre, ce qui évite d'avoir
  // un mot de passe quelque part pour aller chercher les mots de passe.
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: idPlan
    // Toute requête en clair est redirigée vers HTTPS.
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|22-lts'
      // L'application est déployée déjà construite : il n'y a qu'à la lancer.
      appCommandLine: 'node server.js'
      // Sans « toujours actif », Azure endort le site après 20 minutes sans
      // visite, et le premier utilisateur de la matinée attendrait 30 secondes.
      alwaysOn: true
      http20Enabled: true
      minTlsVersion: '1.2'
      // Le dépôt de fichiers par FTP n'a aucune raison d'être : le seul chemin
      // vers la production est GitHub Actions.
      ftpsState: 'Disabled'
      // Azure interroge cette adresse : si elle cesse de répondre, le site est
      // redémarré tout seul (voir `src/app/sante/route.ts`).
      healthCheckPath: '/sante'
      numberOfWorkers: 1
    }
  }
}

// Les journaux du serveur web partent vers Log Analytics : sans cela, ils sont
// perdus au redémarrage, c'est-à-dire exactement quand on en a besoin.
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

output nomSite string = site.name
output urlSite string = 'https://${site.properties.defaultHostName}'

// Le nom d'hôte seul, sans protocole : c'est sous cette forme que le serveur
// MCP compare l'en-tête `Host` de chaque requête à sa liste d'hôtes acceptés.
output hoteSite string = site.properties.defaultHostName
// L'identifiant complet de la ressource : les alertes s'y accrochent.
output idSite string = site.id
output principalIdApplication string = site.identity.principalId
output idPlan string = idPlan

// Adresses par lesquelles l'application sort sur Internet. Ce sont elles que
// le pare-feu de la base doit autoriser.
output ipsSortie string = site.properties.possibleOutboundIpAddresses
