#!/usr/bin/env bash
# =============================================================================
#  Poser les secrets dans les coffres — sans qu'aucun ne soit affiché (lot 3b)
# =============================================================================
#  Chaque secret NAÎT ICI et va directement dans son coffre : aucun ne passe
#  par GitHub, par un fichier, par un écran ou par un message (décision du
#  18/11/2026). La commande n'affiche que des NOMS.
#
#  IDEMPOTENTE : un secret déjà présent n'est PAS remplacé. Relancer la
#  commande par doute ne change donc aucun mot de passe — ce qui couperait la
#  base de son application. Pour renouveler un secret client Entra (tous les
#  deux ans), voir `renouveler-un-secret-entra.sh`.
#
#  Coffre de PRODUCTION :
#    mot-de-passe-admin-postgres  l'administrateur du serveur (ne sert qu'aux rôles)
#    mot-de-passe-crm-prod        le rôle de connexion de la production
#    url-base-de-donnees          l'adresse complète, que lit l'application
#    secret-client-entra          la connexion des collaborateurs
#    secret-client-graph          « VECTIO CRM — Outlook (prod) »
#    cle-chiffrement-jetons       chiffre les jetons Microsoft en base
#    cle-empreintes-opposition    calcule les empreintes de la liste d'opposition
#  Coffre de RECETTE :
#    mot-de-passe-crm-recette, url-base-de-donnees, secret-client-entra,
#    cle-empreintes-opposition (une clé PROPRE à la recette)
#
#  ⚠️ Les secrets clients Entra exigent d'être PROPRIÉTAIRE des inscriptions
#  (c'est le cas si vous les avez créées) ou Administrateur d'applications
#  cloud. Sinon, votre associé lance cette même commande à votre place.
#
#  Coût : 0 € (quelques opérations de coffre, facturées 0,03 € les 10 000).
#
#  Usage : bash infra/scripts/poser-les-secrets.sh
# =============================================================================

source "$(dirname "$0")/commun.sh"

ECHEANCE="$(date -u -d '+2 years -1 day' +%Y-%m-%dT00:00:00Z)"

# Pose une valeur générée, si le secret n'existe pas déjà.
poser_genere() {
  local coffre="$1" nom="$2" valeur="$3"
  if secret_existe "$coffre" "$nom"; then
    ok "${nom} (${coffre}) : déjà présent, inchangé"
    return
  fi
  az keyvault secret set --vault-name "$coffre" --name "$nom" --value "$valeur" --query id -o none
  ok "${nom} (${coffre}) : posé"
}

# Crée un secret client sur une inscription Entra et le dépose au coffre, avec
# son ÉCHÉANCE : sans date, l'alerte d'expiration ne se déclencherait jamais.
poser_secret_entra() {
  local coffre="$1" nom="$2" inscription="$3"
  if secret_existe "$coffre" "$nom"; then
    ok "${nom} (${coffre}) : déjà présent, inchangé"
    return
  fi
  local id
  id="$(az ad app list --display-name "$inscription" --query "[0].appId" -o tsv)"
  [ -n "$id" ] || { avertir "${inscription} n'existe pas encore : ${nom} non posé (lancez d'abord inscrire-les-applications.sh)."; return; }
  # Gardé dans une variable, jamais affiché : un échec de Microsoft doit
  # arrêter la commande, pas poser un secret VIDE au coffre.
  local valeur
  valeur="$(az ad app credential reset --id "$id" --append --display-name "CRM $(date +%F)" --years 2 --query password -o tsv)"
  [ -n "$valeur" ] || echouer "Microsoft n'a rendu aucun secret pour ${inscription}."
  az keyvault secret set --vault-name "$coffre" --name "$nom" --expires "$ECHEANCE" --value "$valeur" --query id -o none
  ok "${nom} (${coffre}) : posé, échéance ${ECHEANCE%%T*}"
}

etape "Base de données"
poser_genere "$COFFRE_PROD" mot-de-passe-admin-postgres "$(mot_de_passe)"
poser_genere "$COFFRE_PROD" mot-de-passe-crm-prod "$(mot_de_passe)"
poser_genere "$COFFRE_RECETTE" mot-de-passe-crm-recette "$(mot_de_passe)"

# L'adresse se compose avec le mot de passe RELU au coffre : si celui-ci
# existait déjà, l'adresse reste cohérente avec lui.
adresse() {
  local coffre="$1" role="$2" base="$3"
  local mdp
  mdp="$(az keyvault secret show --vault-name "$coffre" --name "mot-de-passe-${role//_/-}" --query value -o tsv)"
  printf 'postgresql://%s:%s@%s:5432/%s?sslmode=require' "$role" "$mdp" "$HOTE_BASE" "$base"
}
poser_genere "$COFFRE_PROD" url-base-de-donnees "$(adresse "$COFFRE_PROD" crm_prod vectio_prod)"
poser_genere "$COFFRE_RECETTE" url-base-de-donnees "$(adresse "$COFFRE_RECETTE" crm_recette vectio_recette)"

etape "Connexion Microsoft"
poser_secret_entra "$COFFRE_PROD" secret-client-entra "VECTIO CRM (prod)"
poser_secret_entra "$COFFRE_RECETTE" secret-client-entra "VECTIO CRM (recette)"
poser_secret_entra "$COFFRE_PROD" secret-client-graph "VECTIO CRM — Outlook (prod)"
# 32 octets en base64 : la clé qui chiffre les jetons Microsoft en base. Elle
# est IRREMPLAÇABLE (les jetons chiffrés ne se relisent qu'avec elle) : c'est
# pourquoi le coffre de production est protégé contre la purge.
poser_genere "$COFFRE_PROD" cle-chiffrement-jetons "$(openssl rand -base64 32)"

etape "Liste d'opposition (lot I6)"
# 32 octets en base64 : la clé HMAC des empreintes de la liste d'opposition.
# UNE PAR ENVIRONNEMENT, jamais la même : une empreinte de recette ne doit
# rien apprendre de la production. IRREMPLAÇABLE : changée, les empreintes
# déjà posées ne correspondent plus à rien (docs/EXPLOITATION.md). « Déjà
# présent, inchangé » est donc la seule réponse acceptable à une relance.
poser_genere "$COFFRE_PROD" cle-empreintes-opposition "$(openssl rand -base64 32)"
poser_genere "$COFFRE_RECETTE" cle-empreintes-opposition "$(openssl rand -base64 32)"

etape "Terminé — aucune valeur n'a été affichée"
