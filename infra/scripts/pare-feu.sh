#!/usr/bin/env bash
# =============================================================================
#  Ouvrir ou refermer le pare-feu de la base à UNE adresse (lot 3b)
# =============================================================================
#  Pour un geste ponctuel depuis un poste : la migration de la base réelle du
#  Mac le jour J, une restauration. On referme TOUJOURS juste après : une
#  règle oubliée est une porte ouverte.
#
#  Usage : bash infra/scripts/pare-feu.sh ouvrir <nom> <adresse-ip>
#          bash infra/scripts/pare-feu.sh fermer <nom>
#          bash infra/scripts/pare-feu.sh lister
#
#  Coût : 0 €.
# =============================================================================

source "$(dirname "$0")/commun.sh"

case "${1:-}" in
  ouvrir)
    [ -n "${2:-}" ] && [ -n "${3:-}" ] || echouer "Usage : pare-feu.sh ouvrir <nom> <adresse-ip>"
    az postgres flexible-server firewall-rule create --resource-group "$GROUPE" --name "$SERVEUR" \
      --rule-name "$2" --start-ip-address "$3" --end-ip-address "$3" -o none
    ok "Ouvert à ${3} (règle « ${2} »). Pensez à le refermer : pare-feu.sh fermer ${2}"
    ;;
  fermer)
    [ -n "${2:-}" ] || echouer "Usage : pare-feu.sh fermer <nom>"
    az postgres flexible-server firewall-rule delete --resource-group "$GROUPE" --name "$SERVEUR" \
      --rule-name "$2" --yes -o none
    ok "Règle « ${2} » retirée"
    ;;
  lister)
    az postgres flexible-server firewall-rule list --resource-group "$GROUPE" --name "$SERVEUR" \
      --query "[].{regle:name, adresse:startIpAddress}" -o table
    ;;
  *) echouer "Précisez ouvrir, fermer ou lister." ;;
esac
