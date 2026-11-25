#!/usr/bin/env bash
# =============================================================================
#  Ce que partagent les scripts Cloud Shell du lot 3b
# =============================================================================
#  Les NOMS sont des constantes : ce sont ceux que décrit `infra/`, et une
#  commande qui les lirait ailleurs pourrait viser une autre ressource.
#
#  Rappel des pièges connus (AGENTS.md) : `${NOM}` entre accolades devant tout
#  caractère non ASCII, sinon bash colle le premier octet de « … » au nom.
# =============================================================================

set -euo pipefail

GROUPE="rg-vectio-crm"
SERVEUR="psql-vectio-crm"
HOTE_BASE="${SERVEUR}.postgres.database.azure.com"
COFFRE_PROD="kv-vectio-crm-prod"
COFFRE_RECETTE="kv-vectio-crm-recette"
# L'application Microsoft Graph elle-même, dont on demande des droits.
MICROSOFT_GRAPH="00000003-0000-0000-c000-000000000000"

# Les messages vont sur la sortie d'ERREUR : une fonction qui rend une valeur
# par `$(…)` ne doit rien capturer d'autre que cette valeur.
etape() { printf '\n\033[1m▶ %s\033[0m\n' "$*" >&2; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$*" >&2; }
avertir() { printf '  \033[33m!\033[0m %s\n' "$*" >&2; }
echouer() { printf '\n\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

# Un secret existe-t-il déjà dans ce coffre ?
secret_existe() {
  az keyvault secret show --vault-name "$1" --name "$2" --query id -o tsv >/dev/null 2>&1
}

# Un mot de passe long, sans caractère qui casserait une adresse de base.
mot_de_passe() {
  openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | cut -c1-40
}

# L'adresse IP publique de la machine qui lance la commande (Cloud Shell).
ip_publique() {
  curl -fsS https://api.ipify.org
}

# -----------------------------------------------------------------------------
#  La base chez Supabase (décision du 25/11/2026)
# -----------------------------------------------------------------------------
#  Deux projets, un par environnement : « vectio-crm-prod » (offre Pro) et
#  « vectio-crm-recette » (offre gratuite, dans une organisation à part). Leur
#  identifiant et l'adresse de leur connecteur sont rangés dans le coffre de
#  l'environnement par `poser-la-base-supabase.sh` : ce ne sont pas des
#  secrets, mais les scripts doivent les lire au même endroit que le reste.
#
#  AUCUNE CLÉ SUPABASE (anon, service_role) n'est demandée, rangée ni
#  utilisée : le CRM parle à PostgreSQL, jamais aux API de Supabase.

# Le coffre d'un environnement (« prod » ou « recette »), ou un arrêt.
coffre_de() {
  case "${1:-}" in
    prod) echo "$COFFRE_PROD" ;;
    recette) echo "$COFFRE_RECETTE" ;;
    *) echouer "Précisez l'environnement : prod ou recette." ;;
  esac
}

lire_secret() { az keyvault secret show --vault-name "$1" --name "$2" --query value -o tsv; }

# L'autorité de certification de Supabase, livrée avec le dépôt
# (`certificats/`), et celle du système, pour le cas où le connecteur serait
# signé par une autorité publique.
CERTIFICAT_SUPABASE="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/certificats/supabase-racine.crt"
CERTIFICATS_SYSTEME="/etc/ssl/certs/ca-certificates.crt"
