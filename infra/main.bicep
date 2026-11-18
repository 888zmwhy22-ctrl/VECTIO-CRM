// =============================================================================
//  VECTIO CRM — La passe principale (lot 3b) : production ET recette
// =============================================================================
//  Une machine, un serveur de base, deux sites (décision du 18/11/2026) :
//
//    - le PLAN App Service Linux B2, une instance, sans mise à l'échelle ;
//    - deux SITES, `vectio-crm-prod` (l'équipe) et `vectio-crm-recette`
//      (données de démonstration), chacun avec sa connexion Microsoft ;
//    - le serveur PostgreSQL B1ms et ses deux bases ;
//    - Application Insights, un composant par site, dans l'espace du socle ;
//    - les droits des identités de déploiement GitHub ;
//    - les alertes de la production.
//
//  Se déploie APRÈS `infra/socle.bicep` et `infra/scripts/poser-les-secrets.sh`,
//  depuis Azure Cloud Shell, toujours précédé d'un `what-if`
//  (docs/EXPLOITATION.md, section 3). Le mot de passe administrateur de la
//  base arrive du coffre par `getSecret()` (infra/parametres/principal.bicepparam) :
//  il n'est saisi, affiché ni recopié par personne.
//
//  ⚠️ CETTE PASSE CRÉE LES RESSOURCES PAYANTES. Aucune n'est créée sans
//  l'accord explicite de Louis (principe 10 de docs/VISION.md).
// =============================================================================

targetScope = 'resourceGroup'

@description('Region Azure. France Central : les donnees restent en France.')
param localisation string = resourceGroup().location

@secure()
@description('Mot de passe de l administrateur PostgreSQL, lu dans le coffre de production.')
param motDePasseAdministrateurPostgres string

// OBLIGATOIRES (audit B2) : sans inscription Entra, pas d'Easy Auth, donc
// pas de site. Un GUID fait 36 caractères ; vide ou tronqué, le déploiement
// ÉCHOUE au lieu d'ouvrir le site.
@minLength(36)
@maxLength(36)
@description('Identifiant de l inscription Entra « VECTIO CRM (prod) ».')
param identifiantClientEntraProd string

@minLength(36)
@maxLength(36)
@description('Identifiant de l inscription Entra « VECTIO CRM (recette) ».')
param identifiantClientEntraRecette string

@description('Identifiant de l inscription « VECTIO CRM — Outlook (prod) ». Vide : connexion Microsoft des collaborateurs inactive.')
param identifiantClientGraph string = ''

@description('Bibliotheques SharePoint des documents (drive id). Vide : disque de l application ; en production, depot ferme.')
param idBibliothequeSharePointProd string = ''
param idBibliothequeSharePointRecette string = ''

@description('Nom de domaine propre accepte par le serveur MCP, le jour ou il existe (ex. crm.vectio.fr).')
param hotesMcpSupplementaires string = ''

@description('Adresses prevenues par les alertes de production, separees par des virgules. Passees a la commande, jamais ecrites dans le depot.')
param emailsAlertes string

// -----------------------------------------------------------------------------
//  Ce que le socle a créé
// -----------------------------------------------------------------------------

resource espaceLogs 'Microsoft.OperationalInsights/workspaces@2023-09-01' existing = {
  name: 'log-vectio-crm'
}

resource coffreProd 'Microsoft.KeyVault/vaults@2023-07-01' existing = {
  name: 'kv-vectio-crm-prod'
}

// -----------------------------------------------------------------------------
//  La machine
// -----------------------------------------------------------------------------
//  B2 : 2 cœurs, 3,5 Go de mémoire, pour les deux sites. `capacity: 1` et
//  AUCUNE règle de mise à l'échelle automatique, nulle part dans ce dossier
//  (décision du 18/11/2026, audit C12) : les annonces en direct et la
//  limitation de cadence vivent en mémoire, une seconde instance les
//  couperait en deux. `tests/architecture.test.ts` le vérifie.

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: 'plan-vectio-crm'
  location: localisation
  kind: 'linux'
  sku: {
    name: 'B2'
    tier: 'Basic'
    capacity: 1
  }
  properties: {
    reserved: true
  }
}

// -----------------------------------------------------------------------------
//  Supervision : un composant Application Insights par site
// -----------------------------------------------------------------------------

resource suivis 'Microsoft.Insights/components@2020-02-02' = [
  for environnement in ['prod', 'recette']: {
    name: 'appi-vectio-crm-${environnement}'
    location: localisation
    kind: 'web'
    properties: {
      Application_Type: 'web'
      WorkspaceResourceId: espaceLogs.id
      // Tout est gardé : le volume est faible, et le plafond de l'espace
      // (0,5 Go par jour) borne le coût quoi qu'il arrive.
      SamplingPercentage: 100
    }
  }
]

// -----------------------------------------------------------------------------
//  Les deux sites
// -----------------------------------------------------------------------------

module siteProd 'modules/site.bicep' = {
  name: 'site-prod'
  params: {
    localisation: localisation
    environnement: 'prod'
    nomSite: 'vectio-crm-prod'
    idPlan: plan.id
    nomCoffre: 'kv-vectio-crm-prod'
    idEspaceLogs: espaceLogs.id
    chaineConnexionSuivi: suivis[0].properties.ConnectionString
    identifiantClientEntra: identifiantClientEntraProd
    idBibliothequeSharePoint: idBibliothequeSharePointProd
    identifiantClientGraph: identifiantClientGraph
    hotesMcpSupplementaires: hotesMcpSupplementaires
  }
}

module siteRecette 'modules/site.bicep' = {
  name: 'site-recette'
  params: {
    localisation: localisation
    environnement: 'recette'
    nomSite: 'vectio-crm-recette'
    idPlan: plan.id
    nomCoffre: 'kv-vectio-crm-recette'
    idEspaceLogs: espaceLogs.id
    chaineConnexionSuivi: suivis[1].properties.ConnectionString
    identifiantClientEntra: identifiantClientEntraRecette
    idBibliothequeSharePoint: idBibliothequeSharePointRecette
    // Pas d'inscription Outlook en recette : une connexion Microsoft y
    // ouvrirait de vraies boîtes aux lettres sur des données de démonstration.
    identifiantClientGraph: ''
  }
}

// -----------------------------------------------------------------------------
//  La base
// -----------------------------------------------------------------------------
//  APRÈS les sites : son pare-feu s'ouvre à leurs adresses de sortie, qu'Azure
//  ne connaît qu'une fois les sites créés. Les deux sites partagent la
//  machine, donc ces adresses : `union` les dédoublonne.

module baseDeDonnees 'modules/postgres.bicep' = {
  name: 'base-de-donnees'
  params: {
    localisation: localisation
    nomServeur: 'psql-vectio-crm'
    motDePasseAdministrateur: motDePasseAdministrateurPostgres
    ipsSortieApplications: union(siteProd.outputs.ipsSortie, siteRecette.outputs.ipsSortie)
  }
}

// -----------------------------------------------------------------------------
//  Les droits des identités de déploiement GitHub
// -----------------------------------------------------------------------------
//  Chacune, et seulement sur son environnement :
//    - livrer le code sur SON site (« Contributeur de site web ») ;
//    - lire SON adresse de base, et aucun autre secret de son coffre ;
//    - ouvrir le pare-feu et sauvegarder la base (rôle du socle).

module droitsDeploiementProd 'modules/droits-deploiement.bicep' = {
  name: 'droits-deploiement-prod'
  params: {
    environnement: 'prod'
    nomSite: 'vectio-crm-prod'
    nomServeur: 'psql-vectio-crm'
  }
  dependsOn: [
    siteProd
    baseDeDonnees
  ]
}

module droitsDeploiementRecette 'modules/droits-deploiement.bicep' = {
  name: 'droits-deploiement-recette'
  params: {
    environnement: 'recette'
    nomSite: 'vectio-crm-recette'
    nomServeur: 'psql-vectio-crm'
  }
  dependsOn: [
    siteRecette
    baseDeDonnees
  ]
}

// -----------------------------------------------------------------------------
//  Alertes — la production, et le serveur de base
// -----------------------------------------------------------------------------

module alertes 'modules/alertes.bicep' = {
  name: 'alertes'
  params: {
    environnement: 'prod'
    destinataires: emailsAlertes
    idSite: siteProd.outputs.idSite
    idServeurBase: baseDeDonnees.outputs.idServeur
    idCoffre: coffreProd.id
    localisationCoffre: coffreProd.location
  }
}

// -----------------------------------------------------------------------------
//  Ce qu'il faut noter
// -----------------------------------------------------------------------------

output urlProduction string = 'https://${siteProd.outputs.hoteSite}'
output urlRecette string = 'https://${siteRecette.outputs.hoteSite}'
output hoteBaseDeDonnees string = baseDeDonnees.outputs.hoteServeur
// Pour SharePoint (`Sites.Selected`) : l'identité de chaque site.
output identiteSiteProd string = siteProd.outputs.principalIdSite
output identiteSiteRecette string = siteRecette.outputs.principalIdSite
