// =============================================================================
//  Alertes : ce qui réveille quelqu'un, et ce qui ne doit pas
// =============================================================================
//  La supervision COLLECTE (Application Insights, Log Analytics) ; les alertes
//  PRÉVIENNENT. Sans elles, un site tombé un samedi à 3 h du matin reste tombé
//  jusqu'au lundi, et une facture qui dérape ne se découvre qu'au relevé.
//
//  SIX ALERTES, ET PAS UNE DE PLUS (lot 3b : « base injoignable » s'ajoute). Le principe est celui de la règle 20 du
//  projet : « une alerte qui crie tout le temps ne se lit plus ». Chaque seuil
//  est donc choisi pour ne sonner que sur un fait qui demande une action, et
//  chaque fenêtre est assez large pour absorber un hoquet normal — un
//  redémarrage d'instance, une poignée de 500 passagers, un pic de processeur
//  pendant une migration.
//
//  TOUT EST CONDITIONNÉ À UNE ADRESSE. Sans destinataire, rien n'est créé :
//  une alerte que personne ne reçoit coûte de l'argent et donne l'illusion
//  d'être prévenu, ce qui est pire que de savoir qu'on ne l'est pas.
//
//  Coût : environ 0,09 € par alerte et par mois, le groupe d'action étant
//  gratuit. Moins d'un euro au total.
//
//  LOT 3b : posées sur la PRODUCTION seulement (la recette est faite pour
//  qu'on y casse), et sur le serveur de base partagé. Plus de budget ici :
//  l'alerte de budget vit sur l'ABONNEMENT (100 €/mois, posée par Louis), et
//  deux budgets qui se contrediraient ne diraient plus rien.
// =============================================================================

param environnement string

@description('Adresses e-mail prevenues, separees par des virgules. Vide : AUCUNE alerte n est creee.')
param destinataires string = ''

@description('Identifiant complet du site App Service a surveiller.')
param idSite string

@description('Identifiant complet du serveur PostgreSQL Azure a surveiller. Vide (base chez Supabase) : pas d alerte de base.')
param idServeurBase string = ''

@description('Identifiant complet du coffre, dont on surveille l echeance des secrets.')
param idCoffre string

@description('Region du coffre : un sujet Event Grid vit dans la meme region que sa source.')
param localisationCoffre string

var adresses = empty(destinataires) ? [] : split(replace(destinataires, ' ', ''), ',')
var alertesActives = !empty(adresses)
// Les trois alertes de base lisent des MÉTRIQUES DU SERVEUR AZURE. Base chez
// Supabase (25/11/2026) : elles n'ont rien à lire. Supabase envoie ses propres
// avis d'usage, et une base injoignable fait tomber `/sante`.
var alertesBase = alertesActives && !empty(idServeurBase)

// -----------------------------------------------------------------------------
//  À qui l'on parle
// -----------------------------------------------------------------------------
//  Un seul groupe pour les cinq alertes : le jour où l'on veut prévenir
//  quelqu'un d'autre, on change une adresse à un endroit, pas cinq.

resource groupeDAction 'Microsoft.Insights/actionGroups@2023-01-01' = if (alertesActives) {
  name: 'ag-vectio-crm-${environnement}'
  location: 'global'
  properties: {
    // Douze caractères maximum : c'est ce qui s'affiche en tête du courriel.
    groupShortName: take('vectio${environnement}', 12)
    enabled: true
    emailReceivers: [
      for (adresse, index) in adresses: {
        name: 'destinataire${index}'
        emailAddress: adresse
        // Schéma commun : le même format de message pour toutes les alertes,
        // ce qui les rend lisibles sans connaître leur source.
        useCommonAlertSchema: true
      }
    ]
  }
}

// -----------------------------------------------------------------------------
//  1. Le site ne répond plus
// -----------------------------------------------------------------------------
//  App Service interroge `/sante` tout seul (`healthCheckPath`) et redémarre
//  l'instance défaillante : cette alerte ne sert donc pas aux pannes d'une
//  minute, que la plate-forme répare seule. Elle sert au cas où le redémarrage
//  NE SUFFIT PAS — base injoignable, secret illisible, disque plein —, et
//  c'est pourquoi sa fenêtre est de quinze minutes.

resource alerteDisponibilite 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertesActives) {
  name: 'alerte-site-indisponible-${environnement}'
  location: 'global'
  properties: {
    description: 'Le site ne repond plus a sa sonde de sante depuis 15 minutes, malgre les redemarrages automatiques.'
    severity: 1
    enabled: true
    scopes: [idSite]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    autoMitigate: true
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          name: 'sante'
          metricNamespace: 'Microsoft.Web/sites'
          metricName: 'HealthCheckStatus'
          operator: 'LessThan'
          threshold: 100
          timeAggregation: 'Average'
          criterionType: 'StaticThresholdCriterion'
        }
      ]
    }
    actions: [
      {
        actionGroupId: groupeDAction.id
      }
    ]
  }
}

// -----------------------------------------------------------------------------
//  2. L'application échoue en série
// -----------------------------------------------------------------------------
//  Dix erreurs serveur en un quart d'heure, et non une seule : une erreur
//  isolée arrive (un fichier d'import illisible, une requête abandonnée), et
//  sonner dessus apprendrait à ignorer l'alerte.

resource alerteErreursServeur 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertesActives) {
  name: 'alerte-erreurs-serveur-${environnement}'
  location: 'global'
  properties: {
    description: 'Plus de dix erreurs 5xx en quinze minutes : ce n est plus un incident isole.'
    severity: 2
    enabled: true
    scopes: [idSite]
    evaluationFrequency: 'PT5M'
    windowSize: 'PT15M'
    autoMitigate: true
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          name: 'erreurs'
          metricNamespace: 'Microsoft.Web/sites'
          metricName: 'Http5xx'
          operator: 'GreaterThan'
          threshold: 10
          timeAggregation: 'Total'
          criterionType: 'StaticThresholdCriterion'
        }
      ]
    }
    actions: [
      {
        actionGroupId: groupeDAction.id
      }
    ]
  }
}

// -----------------------------------------------------------------------------
//  3. La base sature
// -----------------------------------------------------------------------------
//  Le processeur d'abord : une demi-heure au-dessus de 85 % n'est pas un pic,
//  c'est une requête qui ne passe plus. Un import ou une migration peuvent
//  tenir dix minutes à 100 % sans que cela n'inquiète — d'où la fenêtre.

resource alerteProcesseurBase 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertesBase) {
  name: 'alerte-processeur-base-${environnement}'
  location: 'global'
  properties: {
    description: 'Le processeur de la base depasse 85 % depuis une demi-heure : ce n est plus un pic.'
    severity: 2
    enabled: true
    scopes: [idServeurBase]
    evaluationFrequency: 'PT15M'
    windowSize: 'PT30M'
    autoMitigate: true
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          name: 'processeur'
          metricNamespace: 'Microsoft.DBforPostgreSQL/flexibleServers'
          metricName: 'cpu_percent'
          operator: 'GreaterThan'
          threshold: 85
          timeAggregation: 'Average'
          criterionType: 'StaticThresholdCriterion'
        }
      ]
    }
    actions: [
      {
        actionGroupId: groupeDAction.id
      }
    ]
  }
}

// LOT 3b — LA BASE NE RÉPOND PLUS. Le serveur publie chaque minute s'il est
// vivant (`is_db_alive`, 1 ou 0). Cinq minutes à zéro : ce n'est plus un
// redémarrage de maintenance, il faut regarder. Le serveur porte les DEUX
// bases : une seule alerte, sur le serveur.
resource alerteBaseInjoignable 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertesBase) {
  name: 'alerte-base-injoignable'
  location: 'global'
  properties: {
    description: 'Le serveur PostgreSQL ne repond plus depuis cinq minutes : production et recette sont sans base.'
    severity: 0
    enabled: true
    scopes: [idServeurBase]
    evaluationFrequency: 'PT1M'
    windowSize: 'PT5M'
    autoMitigate: true
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          name: 'vivante'
          metricNamespace: 'Microsoft.DBforPostgreSQL/flexibleServers'
          metricName: 'is_db_alive'
          operator: 'LessThan'
          threshold: 1
          timeAggregation: 'Maximum'
          criterionType: 'StaticThresholdCriterion'
        }
      ]
    }
    actions: [
      {
        actionGroupId: groupeDAction.id
      }
    ]
  }
}

// Le disque ensuite, et celui-là prévient TÔT : à 80 %, il reste des semaines
// pour agrandir le volume. Une base pleine, en revanche, refuse les écritures
// d'un coup — et la seule chose qu'on puisse faire dans l'urgence est
// d'agrandir, ce qui prend du temps et ne se décide pas à 3 h du matin.
resource alerteDisqueBase 'Microsoft.Insights/metricAlerts@2018-03-01' = if (alertesBase) {
  name: 'alerte-disque-base-${environnement}'
  location: 'global'
  properties: {
    description: 'Le stockage de la base depasse 80 %. Agrandir le volume avant qu il ne soit plein.'
    severity: 1
    enabled: true
    scopes: [idServeurBase]
    evaluationFrequency: 'PT30M'
    windowSize: 'PT1H'
    autoMitigate: true
    criteria: {
      'odata.type': 'Microsoft.Azure.Monitor.SingleResourceMultipleMetricCriteria'
      allOf: [
        {
          name: 'disque'
          metricNamespace: 'Microsoft.DBforPostgreSQL/flexibleServers'
          metricName: 'storage_percent'
          operator: 'GreaterThan'
          threshold: 80
          timeAggregation: 'Average'
          criterionType: 'StaticThresholdCriterion'
        }
      ]
    }
    actions: [
      {
        actionGroupId: groupeDAction.id
      }
    ]
  }
}

// -----------------------------------------------------------------------------
//  4. Un secret arrive à échéance
// -----------------------------------------------------------------------------
//  CE N'EST PAS UNE MÉTRIQUE : rien ne « mesure » l'approche d'une date. Azure
//  l'annonce par un ÉVÉNEMENT, que le coffre émet trente jours avant. On passe
//  donc par Event Grid, dont la destination « alerte Azure Monitor » rejoint
//  le même groupe d'action que les quatre autres — le destinataire reçoit un
//  message de la même forme, sans savoir que le chemin est différent.
//
//  ⚠️ L'événement n'existe QUE si le secret porte une échéance : c'est
//  `infra/scripts/poser-les-secrets.sh` (et `renouveler-un-secret-entra.sh`)
//  qui la pose, avec `--expires`. Sans elle, ce sujet est créé et ne dira
//  jamais rien.

resource sujetCoffre 'Microsoft.EventGrid/systemTopics@2022-06-15' = if (alertesActives) {
  name: 'evgt-coffre-vectio-crm-${environnement}'
  location: localisationCoffre
  properties: {
    source: idCoffre
    topicType: 'Microsoft.KeyVault.vaults'
  }
}

resource alerteEcheanceSecret 'Microsoft.EventGrid/systemTopics/eventSubscriptions@2025-02-15' = if (alertesActives) {
  parent: sujetCoffre
  name: 'echeance-des-secrets'
  properties: {
    // EXIGÉ par Azure pour une destination « alerte Azure Monitor » : seul le
    // format CloudEvents 1.0 est accepté (« Invalid Event Delivery Schema »,
    // constaté au premier déploiement, le 25/11/2026).
    eventDeliverySchema: 'CloudEventSchemaV1_0'
    destination: {
      endpointType: 'MonitorAlert'
      properties: {
        severity: 'Sev2'
        description: 'Un secret du coffre arrive a echeance ou vient d expirer. Renouveler l inscription d application, puis remettre la valeur au coffre.'
        actionGroups: [groupeDAction.id]
      }
    }
    filter: {
      // Les deux : « bientôt » laisse le temps d'agir, « expiré » dit qu'on ne
      // l'a pas fait — et c'est alors la connexion Microsoft qui est tombée.
      includedEventTypes: [
        'Microsoft.KeyVault.SecretNearExpiry'
        'Microsoft.KeyVault.SecretExpired'
      ]
    }
  }
}

// -----------------------------------------------------------------------------
//  5. La facture dérape
// -----------------------------------------------------------------------------
//  Deux seuils, et le second est le plus utile : 80 % de CONSOMMÉ constate,
//  100 % de PRÉVU anticipe. Une base de restauration oubliée ou un
//  environnement de test laissé allumé — les deux causes de dérive que
//  `docs/EXPLOITATION.md` décrit — se voient dans la prévision bien avant de
//  se voir dans le relevé.
//
//  Gratuit, et c'est la seule alerte que le portail demandait jusqu'ici de
//  cocher à la main : dans six mois, personne ne se souviendrait de l'avoir
//  fait, ni avec quel montant.

output alertesCreees bool = alertesActives
output nomGroupeDAction string = alertesActives ? groupeDAction.name : ''
