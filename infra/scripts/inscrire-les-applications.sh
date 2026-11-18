#!/usr/bin/env bash
# =============================================================================
#  Inscrire le CRM auprès de Microsoft Entra (lot 3b)
# =============================================================================
#  ⚠️ EXIGE le rôle « Administrateur d'applications cloud » (ou que le tenant
#  laisse chacun inscrire des applications). Sans lui, l'associé administrateur
#  global lance CETTE MÊME COMMANDE à votre place : elle ne dépend d'aucune
#  variable posée avant elle.
#
#  Crée — ou retrouve, si elle existe déjà : la commande se relance sans
#  rien dupliquer — trois inscriptions :
#
#    1. « VECTIO CRM (prod) »      — la connexion des collaborateurs (Easy Auth) ;
#    2. « VECTIO CRM (recette) »   — la même, pour la recette ;
#    3. « VECTIO CRM — Outlook (prod) » — la connexion Microsoft de chacun,
#       QUATRE droits délégués : offline_access, User.Read, Calendars.Read,
#       Mail.Send (décision du 18/11/2026).
#
#  Pour chacune : l'adresse de retour exacte, l'application d'entreprise,
#  « Affectation requise : Oui », le co-propriétaire (votre associé), et le
#  LIEN DE CONSENTEMENT à lui transmettre. Aucun secret n'est créé ici : c'est
#  `poser-les-secrets.sh`, qui les écrit directement dans le coffre.
#
#  Coût : 0 €. Entra ne facture pas les inscriptions d'application.
#
#  Usage : bash infra/scripts/inscrire-les-applications.sh <adresse-de-l-associe>
# =============================================================================

source "$(dirname "$0")/commun.sh"

ASSOCIE="${1:-}"
[ -n "$ASSOCIE" ] || echouer "Indiquez l'adresse Microsoft de votre associé : il devient co-propriétaire des inscriptions."

TENANT="$(az account show --query tenantId -o tsv)"
ID_ASSOCIE="$(az ad user show --id "$ASSOCIE" --query id -o tsv)" \
  || echouer "Compte introuvable dans l'annuaire : ${ASSOCIE}."

# L'identifiant d'un droit délégué de Microsoft Graph, lu chez Microsoft par
# son NOM : aucun identifiant recopié à la main.
droit_graph() {
  az ad sp show --id "$MICROSOFT_GRAPH" \
    --query "oauth2PermissionScopes[?value=='$1'].id | [0]" -o tsv
}

# Crée l'inscription si elle n'existe pas, et rend son identifiant.
inscription() {
  local nom="$1" retour="$2"
  local id
  id="$(az ad app list --display-name "$nom" --query "[0].appId" -o tsv)"
  if [ -z "$id" ]; then
    id="$(az ad app create --display-name "$nom" \
      --sign-in-audience AzureADMyOrg \
      --web-redirect-uris "$retour" \
      --query appId -o tsv)"
    ok "Inscription créée : ${nom}"
  else
    az ad app update --id "$id" --web-redirect-uris "$retour" >&2
    ok "Inscription déjà là, adresse de retour vérifiée : ${nom}"
  fi
  printf '%s' "$id"
}

# Les droits délégués d'une inscription, remplacés par EXACTEMENT ceux-ci.
declarer_droits() {
  local id="$1"; shift
  local acces=""
  for droit in "$@"; do
    acces="${acces}{\"id\":\"$(droit_graph "$droit")\",\"type\":\"Scope\"},"
  done
  az ad app update --id "$id" \
    --required-resource-accesses "[{\"resourceAppId\":\"${MICROSOFT_GRAPH}\",\"resourceAccess\":[${acces%,}]}]"
}

# L'application d'entreprise, l'affectation obligatoire, le co-propriétaire.
completer() {
  local id="$1"
  az ad sp show --id "$id" >/dev/null 2>&1 || az ad sp create --id "$id" >/dev/null
  az ad sp update --id "$id" --set appRoleAssignmentRequired=true
  az ad app owner add --id "$id" --owner-object-id "$ID_ASSOCIE" 2>/dev/null || true
}

etape "Connexion des collaborateurs — production"
PROD="$(inscription "VECTIO CRM (prod)" "https://vectio-crm-prod.azurewebsites.net/.auth/login/aad/callback")"
az ad app update --id "$PROD" --enable-id-token-issuance true
declarer_droits "$PROD" User.Read
completer "$PROD"

etape "Connexion des collaborateurs — recette"
RECETTE="$(inscription "VECTIO CRM (recette)" "https://vectio-crm-recette.azurewebsites.net/.auth/login/aad/callback")"
az ad app update --id "$RECETTE" --enable-id-token-issuance true
declarer_droits "$RECETTE" User.Read
completer "$RECETTE"

etape "Connexion Microsoft de chacun — « VECTIO CRM — Outlook (prod) »"
OUTLOOK="$(inscription "VECTIO CRM — Outlook (prod)" "https://vectio-crm-prod.azurewebsites.net/utilisateur/connexions/retour")"
declarer_droits "$OUTLOOK" offline_access User.Read Calendars.Read Mail.Send
completer "$OUTLOOK"

etape "À transmettre à votre associé — un lien par inscription"
cat <<FIN

  Consentement d'administrateur, à ouvrir connecté avec SON compte :

  1. VECTIO CRM (prod) — User.Read
     https://login.microsoftonline.com/${TENANT}/adminconsent?client_id=${PROD}

  2. VECTIO CRM (recette) — User.Read
     https://login.microsoftonline.com/${TENANT}/adminconsent?client_id=${RECETTE}

  3. VECTIO CRM — Outlook (prod) — offline_access, User.Read, Calendars.Read, Mail.Send
     https://login.microsoftonline.com/${TENANT}/adminconsent?client_id=${OUTLOOK}

  Identifiants (non secrets) à garder pour la suite :
     ENTRA_PROD=${PROD}
     ENTRA_RECETTE=${RECETTE}
     ENTRA_OUTLOOK=${OUTLOOK}
FIN
