#!/usr/bin/env bash
# =============================================================================
#  Renouveler un secret client Entra avant son échéance (tous les deux ans)
# =============================================================================
#  L'alerte « échéance d'un secret » prévient 30 jours avant. Ce script crée un
#  NOUVEAU secret sur l'inscription, le dépose au coffre comme nouvelle
#  version (App Service la lit au redémarrage suivant), puis redémarre le site.
#  L'ancien secret reste valide jusqu'à son échéance : rien ne coupe.
#
#  ⚠️ Propriétaire de l'inscription, ou Administrateur d'applications cloud.
#
#  Usage : bash infra/scripts/renouveler-un-secret-entra.sh prod|recette|outlook
# =============================================================================

source "$(dirname "$0")/commun.sh"

case "${1:-}" in
  prod)    COFFRE="$COFFRE_PROD";    NOM=secret-client-entra; INSCRIPTION="VECTIO CRM (prod)";           SITE=vectio-crm-prod ;;
  recette) COFFRE="$COFFRE_RECETTE"; NOM=secret-client-entra; INSCRIPTION="VECTIO CRM (recette)";        SITE=vectio-crm-recette ;;
  outlook) COFFRE="$COFFRE_PROD";    NOM=secret-client-graph; INSCRIPTION="VECTIO CRM — Outlook (prod)"; SITE=vectio-crm-prod ;;
  *) echouer "Précisez prod, recette ou outlook." ;;
esac

ID="$(az ad app list --display-name "$INSCRIPTION" --query "[0].appId" -o tsv)"
[ -n "$ID" ] || echouer "Inscription introuvable : ${INSCRIPTION}."
ECHEANCE="$(date -u -d '+2 years -1 day' +%Y-%m-%dT00:00:00Z)"

VALEUR="$(az ad app credential reset --id "$ID" --append --display-name "CRM $(date +%F)" --years 2 --query password -o tsv)"
[ -n "$VALEUR" ] || echouer "Microsoft n'a rendu aucun secret pour ${INSCRIPTION}."
az keyvault secret set --vault-name "$COFFRE" --name "$NOM" --expires "$ECHEANCE" --value "$VALEUR" --query id -o none
ok "${NOM} renouvelé, échéance ${ECHEANCE%%T*}"

az webapp restart --resource-group "$GROUPE" --name "$SITE"
ok "${SITE} redémarré : il lit la nouvelle version"
