// =============================================================================
//  Paramètres de la passe principale (lot 3b)
// =============================================================================
//  RIEN DE SECRET ICI, ET RIEN DE PERSONNEL. Les valeurs viennent de
//  l'environnement de la commande Cloud Shell qui déploie
//  (docs/EXPLOITATION.md, section 3) :
//
//    ABONNEMENT     l'identifiant de l'abonnement (`az account show`) ;
//    ENTRA_PROD     l'identifiant de « VECTIO CRM (prod) » ;
//    ENTRA_RECETTE  l'identifiant de « VECTIO CRM (recette) » ;
//    ENTRA_OUTLOOK  l'identifiant de « VECTIO CRM — Outlook (prod) » (facultatif) ;
//    ENTRA_OUTLOOK_RECETTE  celui de « VECTIO CRM — Outlook (recette) »
//                   (facultatif, 18/12/2026) ;
//    EMAILS_ALERTES qui prévenir (l'adresse n'est donc jamais dans le dépôt) ;
//    SHAREPOINT_PROD / SHAREPOINT_RECETTE  les bibliothèques, une fois créées ;
//    BASE_AZURE     « true » le jour où la base revient sur PostgreSQL Azure
//                   (absente : la base est chez Supabase, décision du
//                   25/11/2026).
//
//  Le mot de passe administrateur de la base est lu DANS LE COFFRE par
//  `getSecret` : la commande ne le voit pas, et l'historique des déploiements
//  Azure non plus.
// =============================================================================

using '../main.bicep'

param baseAzure = bool(readEnvironmentVariable('BASE_AZURE', 'false'))

param motDePasseAdministrateurPostgres = az.getSecret(
  readEnvironmentVariable('ABONNEMENT'),
  'rg-vectio-crm',
  'kv-vectio-crm-prod',
  'mot-de-passe-admin-postgres'
)

// SANS valeur par défaut : une variable oubliée arrête la compilation sur
// son nom, au lieu de passer une chaîne vide que `main.bicep` refuserait
// (36 caractères exigés) avec un message moins parlant.
param identifiantClientEntraProd = readEnvironmentVariable('ENTRA_PROD')
param identifiantClientEntraRecette = readEnvironmentVariable('ENTRA_RECETTE')
param identifiantClientGraph = readEnvironmentVariable('ENTRA_OUTLOOK', '')
param identifiantClientGraphRecette = readEnvironmentVariable('ENTRA_OUTLOOK_RECETTE', '')
param idBibliothequeSharePointProd = readEnvironmentVariable('SHAREPOINT_PROD', '')
param idBibliothequeSharePointRecette = readEnvironmentVariable('SHAREPOINT_RECETTE', '')
param hotesMcpSupplementaires = readEnvironmentVariable('HOTES_MCP_SUPPLEMENTAIRES', '')
param emailsAlertes = readEnvironmentVariable('EMAILS_ALERTES', '')
