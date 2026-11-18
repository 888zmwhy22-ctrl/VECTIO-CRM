#!/usr/bin/env bash
# =============================================================================
#  Copier une base du Mac vers Azure, et prouver que rien ne manque (lot 3b)
# =============================================================================
#  Deux usages, et seulement deux :
#
#    --source vectio_reelle --cible prod      le jour J : la base réelle
#    --source vectio_dev    --cible recette   les données de démonstration
#
#  Toute autre combinaison est refusée : les vraies données ne vont JAMAIS en
#  recette, la démonstration jamais en production.
#
#  CE QU'IL FAIT, et il s'arrête au premier écart :
#    1. il vérifie que la base Azure visée est VIDE (aucune table) ;
#    2. pour la base réelle, il fait d'abord une dernière sauvegarde ;
#    3. il compte les lignes de chaque table du Mac ;
#    4. il copie par `pg_dump | pg_restore`, d'un conteneur à l'autre, en UNE
#       transaction (`--single-transaction`) : une copie interrompue ne laisse
#       rien à moitié. Aucun fichier en clair sur le disque ;
#    5. il compte les lignes de chaque table côté Azure et COMPARE. Un seul
#       écart, et il le dit et échoue ;
#    6. en production, il repose la marque VECTIO-BASE-REELLE.
#
#  Il n'efface RIEN sur le Mac. Il ne touche pas aux documents (la base
#  réelle n'en a aucun au 18/11/2026 ; s'il y en a, il le signale).
#
#  L'ADRESSE DE LA BASE AZURE se colle quand le script la demande (Key Vault
#  → secret `url-base-de-donnees` → « Afficher la valeur secrète ») : elle ne
#  s'affiche pas, n'entre pas dans l'historique, et ne passe dans aucune ligne
#  de commande (elle va aux conteneurs par l'environnement).
#
#  Le pare-feu de la base doit être ouvert à l'adresse du Mac, depuis Cloud
#  Shell : `bash infra/scripts/pare-feu.sh ouvrir poste-mac <ip>` — et refermé
#  juste après.
#
#  Usage : npm run migrer-vers-azure -- --source vectio_reelle --cible prod
#
#  Il n'appelle pas `exigerBaseJetable`, et c'est voulu, comme
#  `creer-fondateur` : il existe pour écrire dans une base EN LIGNE, qu'il
#  exige vide, et il nomme la base visée avant d'écrire.
# =============================================================================

set -euo pipefail

CONTENEUR="vectio-postgres"
DOSSIER="$(cd "$(dirname "$0")" && pwd)"
COMPTAGE="${DOSSIER}/sql/compter-lignes.sql"

echouer() { printf '\n\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
etape() { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$*"; }

SOURCE=""
CIBLE=""
while [ $# -gt 0 ]; do
  case "$1" in
    --source) SOURCE="${2:-}"; shift 2 ;;
    --cible) CIBLE="${2:-}"; shift 2 ;;
    *) echouer "Option inconnue : $1" ;;
  esac
done

case "${SOURCE}>${CIBLE}" in
  "vectio_reelle>prod") BASE_CIBLE="vectio_prod" ;;
  "vectio_dev>recette") BASE_CIBLE="vectio_recette" ;;
  *) echouer "Seules deux copies sont permises : --source vectio_reelle --cible prod, ou --source vectio_dev --cible recette." ;;
esac

docker exec "$CONTENEUR" pg_isready -q >/dev/null 2>&1 \
  || echouer "Le conteneur ${CONTENEUR} ne répond pas : lancez d'abord npm run db:local."

etape "Adresse de la base Azure « ${BASE_CIBLE} »"
printf '  Collez-la puis Entrée (rien ne s'"'"'affiche, c'"'"'est normal) : '
read -rs PGURL
printf '\n'
export PGURL
case "$PGURL" in
  postgresql://*.postgres.database.azure.com:*/"${BASE_CIBLE}"\?*) ok "Adresse reconnue : serveur Azure, base ${BASE_CIBLE}" ;;
  *) echouer "Cette adresse ne désigne pas la base ${BASE_CIBLE} d'un serveur Azure. Rien n'a été fait." ;;
esac

# Toutes les commandes Azure passent par le conteneur (PostgreSQL 17, comme
# Azure) et reçoivent l'adresse par l'environnement (`-e PGURL`, sans valeur).
azure_psql() { docker exec -i -e PGURL "$CONTENEUR" sh -c 'psql "$PGURL" -v ON_ERROR_STOP=1 -At "$@"' -- "$@"; }
local_psql() { docker exec -i "$CONTENEUR" psql -U vectio -d "$SOURCE" -v ON_ERROR_STOP=1 -At "$@"; }

etape "La base Azure est-elle vide ?"
TABLES="$(azure_psql -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")" \
  || echouer "Connexion refusée. Le pare-feu est-il ouvert à l'adresse de ce Mac ? (infra/scripts/pare-feu.sh ouvrir poste-mac …)"
[ "$TABLES" = "0" ] || echouer "${BASE_CIBLE} contient déjà ${TABLES} table(s). Une copie exige une base vide : rien n'a été fait."
ok "Vide"

DOCUMENTS="$(local_psql -c 'SELECT count(*) FROM documents' 2>/dev/null || echo 0)"
if [ "$DOCUMENTS" != "0" ]; then
  printf '  \033[33m!\033[0m %s fiche(s) document : leurs fichiers ne voyagent pas avec la base (EXPLOITATION, section 3, documents).\n' "$DOCUMENTS"
fi

if [ "$SOURCE" = "vectio_reelle" ]; then
  etape "Dernière sauvegarde de la base réelle, avant de la copier"
  npm run --silent sauvegarde
fi

etape "Comptage des lignes sur le Mac (${SOURCE})"
AVANT="$(local_psql < "$COMPTAGE")"
ok "$(printf '%s\n' "$AVANT" | wc -l | tr -d ' ') tables comptées"

etape "Copie ${SOURCE} → Azure ${BASE_CIBLE} (une seule transaction)"
docker exec "$CONTENEUR" pg_dump -U vectio --format=custom "$SOURCE" \
  | docker exec -i -e PGURL "$CONTENEUR" sh -c \
      'pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$PGURL"'
ok "Copiée"

if [ "$BASE_CIBLE" = "vectio_prod" ]; then
  azure_psql -c "COMMENT ON DATABASE vectio_prod IS 'VECTIO-BASE-REELLE'" >/dev/null
  ok "Marque VECTIO-BASE-REELLE reposée sur vectio_prod"
fi

etape "Comptage des lignes sur Azure, et comparaison"
APRES="$(azure_psql < "$COMPTAGE")"
if [ "$AVANT" = "$APRES" ]; then
  printf '%s\n' "$AVANT" | awk -F'|' '{ printf "  %-45s %10s\n", $1, $2 }'
  ok "Identique table par table : $(printf '%s\n' "$AVANT" | awk -F'|' '{ s += $2 } END { print s }') lignes au total"
else
  printf '\n  Table|Mac|Azure\n'
  join -t'|' -a1 -a2 -e '—' -o 0,1.2,2.2 <(printf '%s\n' "$AVANT" | sort) <(printf '%s\n' "$APRES" | sort) \
    | awk -F'|' '$2 != $3 { printf "  \033[31m%-45s %10s %10s\033[0m\n", $1, $2, $3 }'
  echouer "Des tables diffèrent : la copie n'est PAS conforme. Ne mettez rien en service ; demandez à Claude Code."
fi

unset PGURL
etape "Terminé. Refermez le pare-feu depuis Cloud Shell : bash infra/scripts/pare-feu.sh fermer poste-mac"
