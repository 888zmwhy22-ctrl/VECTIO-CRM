// =============================================================================
//  Paramètres de l'environnement de TEST
// =============================================================================
//  À déployer APRÈS la production : il réutilise la machine créée par celle-ci,
//  ce qui divise la facture par deux. Conséquence à connaître : le test et la
//  production partagent le processeur. Pour donner au test sa propre machine,
//  vider `groupeDuPlanPartage` — environ 11,50 € de plus par mois.
// =============================================================================

using '../main.bicep'

param environnement = 'test'

// Le plan App Service vit dans le groupe de ressources de la production.
param groupeDuPlanPartage = 'rg-vectio-crm-prod'

param motDePassePostgres = readEnvironmentVariable('MOT_DE_PASSE_POSTGRES', '')

param identifiantClientEntra = readEnvironmentVariable('IDENTIFIANT_CLIENT_ENTRA', '')
param secretClientEntra = readEnvironmentVariable('SECRET_CLIENT_ENTRA', '')

param administrateursInitiaux = readEnvironmentVariable('ADMINISTRATEURS_INITIAUX', '')

param adresseIpAdministrateur = readEnvironmentVariable('IP_ADMINISTRATEUR', '')

// Bibliothèque SharePoint des documents candidats : vide tant qu'elle n'est
// pas créée et autorisée (docs/EXPLOITATION.md, « Documents des candidats »).
param idBibliothequeSharePoint = readEnvironmentVariable('ID_BIBLIOTHEQUE_SHAREPOINT', '')
