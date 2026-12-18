// =============================================================================
//  VECTIO CRM — La passe principale (lot 3b) : production ET recette
// =============================================================================
//  Une machine, un serveur de base, deux sites (décision du 18/11/2026) :
//
//    - le PLAN App Service Linux B2, une instance, sans mise à l'échelle ;
//    - deux SITES, `vectio-crm-prod` (l'équipe) et `vectio-crm-recette`
//      (données de démonstration), chacun avec sa connexion Microsoft ;
//    - le serveur PostgreSQL B1ms et ses deux bases — SEULEMENT si
//      `baseAzure` est vrai. Au 25/11/2026, Microsoft n'a plus de place pour
//      la gamme Burstable en France Central : la base vit chez Supabase, à
//      Paris, le temps qu'il en ait (docs/EXPLOITATION.md, section 3 bis) ;
//    - le stockage PRIVÉ des sauvegardes faites avant chaque mise en
//      production ;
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

// DÉCISION DU 25/11/2026 : FAUX tant que Microsoft n'a pas de place pour
// PostgreSQL B1ms en France Central. La base est alors chez Supabase (Paris),
// et rien de ce qui la concerne n'est créé ici : ni serveur, ni pare-feu, ni
// alertes de base. Le jour où Azure débloque, on le passe à VRAI et on suit
// « Revenir sur Azure PostgreSQL » (docs/EXPLOITATION.md, section 3 bis) :
// l'application ne change pas, seule l'adresse au coffre change.
@description('Vrai : la base est le serveur PostgreSQL Azure. Faux : elle est ailleurs (Supabase), et rien n est cree ici pour elle.')
param baseAzure bool = false

@secure()
@description('Mot de passe de l administrateur PostgreSQL Azure, lu dans le coffre de production. Ignore tant que baseAzure est faux.')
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

// 18/12/2026 (lot « RDV Outlook à confirmer ») : une inscription Outlook
// PROPRE à la recette, pour y vérifier la connexion Microsoft avant la
// production (règle 40). Vide par défaut : la recette reste sans connexion
// Microsoft tant que Louis n'a pas décidé d'en créer une
// (docs/EXPLOITATION.md, « Ouvrir Microsoft Graph en ligne »).
@description('Identifiant de l inscription « VECTIO CRM — Outlook (recette) ». Vide : pas de connexion Microsoft en recette.')
param identifiantClientGraphRecette string = ''

@description('Bibliotheques SharePoint des documents (drive id). Vide : disque de l application ; en production, depot ferme.')
param idBibliothequeSharePointProd string = ''
param idBibliothequeSharePointRecette string = ''

@description('Nom de domaine propre accepte par le serveur MCP, le jour ou il existe (ex. crm.vectio-consulting.fr).')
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

// L'autorité de certification de Supabase, livrée dans le paquet (voir
// `certificatBase`, modules/site.bicep). Sans objet avec le serveur Azure.
var certificatBase = baseAzure ? '' : '/home/site/wwwroot/certificats/supabase-racine.crt'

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
    certificatBase: certificatBase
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
    // Pas d'inscription Outlook en recette PAR DÉFAUT : une connexion
    // Microsoft y lit de vrais agendas face à des données de démonstration.
    // Depuis le 18/12/2026, Louis peut en poser une, à part de la production,
    // pour vérifier la recette avant d'allumer `AGENDA_OUTLOOK` en production.
    identifiantClientGraph: identifiantClientGraphRecette
    certificatBase: certificatBase
  }
}

// -----------------------------------------------------------------------------
//  La base
// -----------------------------------------------------------------------------
//  APRÈS les sites : son pare-feu s'ouvre à leurs adresses de sortie, qu'Azure
//  ne connaît qu'une fois les sites créés. Les deux sites partagent la
//  machine, donc ces adresses : `union` les dédoublonne.

module baseDeDonnees 'modules/postgres.bicep' = if (baseAzure) {
  name: 'base-de-donnees'
  params: {
    localisation: localisation
    nomServeur: 'psql-vectio-crm'
    motDePasseAdministrateur: motDePasseAdministrateurPostgres
    ipsSortieApplications: union(siteProd.outputs.ipsSortie, siteRecette.outputs.ipsSortie)
  }
}

// -----------------------------------------------------------------------------
//  Les sauvegardes faites avant chaque mise en production
// -----------------------------------------------------------------------------
//  Un `pg_dump` complet, déposé par le workflow « Mise en production » AVANT
//  les migrations, quel que soit l'hébergeur de la base. C'est ce qui permet
//  de revenir à l'instant d'avant une livraison, là où la sauvegarde
//  quotidienne de l'hébergeur peut avoir jusqu'à 24 heures.

module sauvegardes 'modules/sauvegardes.bicep' = {
  name: 'sauvegardes'
  params: {
    localisation: localisation
  }
}

// -----------------------------------------------------------------------------
//  Les droits des identités de déploiement GitHub
// -----------------------------------------------------------------------------
//  Chacune, et seulement sur son environnement :
//    - livrer le code sur SON site (« Contributeur de site web ») ;
//    - lire SON adresse de base, et aucun autre secret de son coffre ;
//    - avec `baseAzure` : ouvrir le pare-feu et sauvegarder le serveur (rôle
//      du socle) ;
//    - en production : déposer une sauvegarde dans le stockage privé.

module droitsDeploiementProd 'modules/droits-deploiement.bicep' = {
  name: 'droits-deploiement-prod'
  params: {
    environnement: 'prod'
    nomSite: 'vectio-crm-prod'
    nomServeur: 'psql-vectio-crm'
    baseAzure: baseAzure
    nomStockageSauvegardes: sauvegardes.outputs.nomCompte
    nomConteneurSauvegardes: sauvegardes.outputs.nomConteneur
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
    baseAzure: baseAzure
    // Rien pour la recette (décision du 25/11/2026) : ses données sont celles
    // de la démonstration, qu'on recharge.
    nomStockageSauvegardes: ''
    nomConteneurSauvegardes: ''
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
    // Vide sans serveur Azure : les alertes de base ne sont pas créées. Une
    // base injoignable fait tomber `/sante`, donc l'alerte « site
    // indisponible », quel que soit l'hébergeur.
    idServeurBase: baseAzure ? baseDeDonnees!.outputs.idServeur : ''
    idCoffre: coffreProd.id
    localisationCoffre: coffreProd.location
  }
}

// -----------------------------------------------------------------------------
//  Ce qu'il faut noter
// -----------------------------------------------------------------------------

output urlProduction string = 'https://${siteProd.outputs.hoteSite}'
output urlRecette string = 'https://${siteRecette.outputs.hoteSite}'
output hoteBaseDeDonnees string = baseAzure ? baseDeDonnees!.outputs.hoteServeur : '(Supabase : voir le coffre)'
output stockageSauvegardes string = sauvegardes.outputs.nomCompte
// Pour SharePoint (`Sites.Selected`) : l'identité de chaque site.
output identiteSiteProd string = siteProd.outputs.principalIdSite
output identiteSiteRecette string = siteRecette.outputs.principalIdSite
