#!/usr/bin/env bash
# =============================================================================
#  Copier une base vers une base en ligne VIDE, et prouver que rien ne manque
# =============================================================================
#  Lot 3b, généralisé le 25/11/2026 : la base en ligne est chez Supabase (Paris)
#  en attendant que Microsoft ait de la place pour PostgreSQL en France
#  Central. Le même script sert aux deux voyages :
#
#    DEPUIS LE MAC, la démonstration vers la recette :
#      --source vectio_dev    --cible recette
#
#    La base réelle du Mac ne va PAS en production (décision du 25/11/2026 :
#    la production démarre vide, `npm run initialiser-production`). La
#    combinaison n'existe donc plus : elle ne peut pas partir par mégarde.
#
#    LE JOUR OÙ AZURE DÉBLOQUE, d'une base en ligne à l'autre :
#      --source en-ligne      --cible prod      Supabase → Azure, la production
#      --source en-ligne      --cible recette   Supabase → Azure, la recette
#
#  Toute autre combinaison est refusée : les vraies données ne vont JAMAIS en
#  recette, la démonstration jamais en production. Et pour une source en
#  ligne, la source et la cible doivent être LE MÊME environnement (le rôle
#  `crm_prod` des deux côtés, ou `crm_recette`) sur DEUX hébergeurs différents.
#
#  CE QU'IL FAIT, et il s'arrête au premier écart :
#    1. il reconnaît la cible (Supabase ou Azure) d'après son adresse, et
#       vérifie qu'elle est VIDE (aucune table dans le schéma `public`) ;
#    2. il compte les lignes de chaque table de la source ;
#    3. il copie le schéma `public` — le CRM, et rien d'autre : chez Supabase,
#       les schémas `auth`, `storage`… appartiennent à Supabase — par
#       `pg_dump | psql`, en UNE transaction (`--single-transaction`) : une
#       copie interrompue ne laisse rien à moitié. Aucun fichier en clair sur
#       le disque. Les lignes qui (re)créent le schéma `public` lui-même sont
#       retirées au passage : il existe déjà dans la cible, et chez Supabase
#       seul Supabase peut le créer (« permission denied for database
#       postgres », constaté le 25/11/2026). Même chose pour l'option de
#       colonne `pg_attver`, propre au PostgreSQL de Supabase : un PostgreSQL
#       ordinaire (Azure, le Mac) la refuse (« unrecognized parameter »,
#       constaté au test de restauration du 25/11/2026). Elle ne porte
#       aucune donnée ;
#    4. il compte les lignes de chaque table côté cible et COMPARE. Un seul
#       écart, et il le dit et échoue ;
#    5. en production, il tente de reposer la marque VECTIO-BASE-REELLE (chez
#       Supabase, seul l'administrateur le peut : c'est alors le RÔLE
#       `crm_prod` qui protège la base, `garde-base-locale.ts`).
#
#  Il n'efface RIEN, ni sur le Mac ni dans la source en ligne. Il ne touche
#  pas aux documents (s'il y en a, il le signale).
#
#  LES ADRESSES se collent quand le script les demande (Key Vault → secret
#  `url-base-de-donnees` → « Afficher la valeur secrète ») : elles ne
#  s'affichent pas, n'entrent pas dans l'historique, et ne passent dans aucune
#  ligne de commande (elles vont au conteneur par l'environnement).
#
#  AVANT DE LANCER : la cible doit accepter ce Mac. Supabase : rien à faire
#  (aucun filtrage par adresse, décision du 25/11/2026). Azure : ouvrir le
#  pare-feu depuis Cloud Shell (`bash infra/scripts/pare-feu.sh ouvrir
#  poste-mac <ip>`), et le refermer juste après. Pour une source EN LIGNE,
#  ARRÊTER D'ABORD LE SITE (EXPLOITATION, section 3 bis) : une écriture faite
#  pendant la copie serait perdue.
#
#  Usage : npm run transferer-la-base -- --source vectio_dev --cible recette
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
avertir() { printf '  \033[33m!\033[0m %s\n' "$*"; }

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
  "vectio_dev>recette" | "en-ligne>prod" | "en-ligne>recette") ;;
  *) echouer "Combinaisons permises : --source vectio_dev --cible recette, --source en-ligne --cible prod|recette. La base réelle du Mac ne va pas en production (décision du 25/11/2026)." ;;
esac
ROLE="crm_${CIBLE}"

docker exec "$CONTENEUR" pg_isready -q >/dev/null 2>&1 \
  || echouer "Le conteneur ${CONTENEUR} ne répond pas : lancez d'abord npm run db:local (ses outils PostgreSQL 17 font la copie)."

# Quel hébergeur, et est-ce bien l'environnement attendu ? Rien d'autre ne
# passe : une adresse mal collée arrête tout AVANT la première écriture.
#   Supabase : postgresql://crm_prod.<projet>:…@….pooler.supabase.com:5432/postgres?…
#   Azure    : postgresql://crm_prod:…@psql-vectio-crm.postgres.database.azure.com:5432/vectio_prod?…
hebergeur() {
  local url="$1"
  case "$url" in
    postgresql://"${ROLE}".*@*.pooler.supabase.com:5432/postgres\?*sslmode=require*) echo "supabase" ;;
    postgresql://"${ROLE}":*@*.postgres.database.azure.com:5432/vectio_"${CIBLE}"\?*sslmode=require*) echo "azure" ;;
    *) echo "" ;;
  esac
}

lire_adresse() {
  local quoi="$1" variable="$2"
  printf '  Adresse de %s — collez-la puis Entrée (rien ne s'"'"'affiche, c'"'"'est normal) : ' "$quoi"
  read -rs "${variable?}"
  printf '\n'
}

etape "Adresse de la base CIBLE (${CIBLE})"
lire_adresse "la cible" PGURL
CHEZ="$(hebergeur "$PGURL")"
[ -n "$CHEZ" ] || echouer "Cette adresse ne désigne pas la base « ${CIBLE} » (rôle ${ROLE}, connexion chiffrée, et pour Supabase le connecteur en mode session, port 5432). Rien n'a été fait."
ok "Reconnue : ${CHEZ}, rôle ${ROLE}"
export PGURL

if [ "$SOURCE" = "en-ligne" ]; then
  etape "Adresse de la base SOURCE (${CIBLE}, l'hébergeur que l'on quitte)"
  lire_adresse "la source" PGSOURCE
  DE="$(hebergeur "$PGSOURCE")"
  [ -n "$DE" ] || echouer "Cette adresse ne désigne pas la base « ${CIBLE} » d'un hébergeur connu. Rien n'a été fait."
  [ "$DE" != "$CHEZ" ] || echouer "La source et la cible sont toutes deux chez ${CHEZ} : ce script fait passer une base d'un hébergeur à l'autre."
  ok "Reconnue : ${DE} → ${CHEZ}"
  export PGSOURCE
fi

# Toutes les commandes passent par le conteneur (PostgreSQL 17) et reçoivent
# l'adresse par l'environnement (`-e PGURL`, sans valeur dans la ligne).
cible_psql() { docker exec -i -e PGURL "$CONTENEUR" sh -c 'psql "$PGURL" -v ON_ERROR_STOP=1 -At "$@"' -- "$@"; }
if [ "$SOURCE" = "en-ligne" ]; then
  source_psql() { docker exec -i -e PGSOURCE "$CONTENEUR" sh -c 'psql "$PGSOURCE" -v ON_ERROR_STOP=1 -At "$@"' -- "$@"; }
  source_dump() { docker exec -e PGSOURCE "$CONTENEUR" sh -c 'pg_dump --format=plain --schema=public --no-owner --no-privileges "$PGSOURCE"'; }
  NOM_SOURCE="${DE}"
else
  source_psql() { docker exec -i "$CONTENEUR" psql -U vectio -d "$SOURCE" -v ON_ERROR_STOP=1 -At "$@"; }
  source_dump() { docker exec "$CONTENEUR" pg_dump -U vectio --format=plain --schema=public --no-owner --no-privileges "$SOURCE"; }
  NOM_SOURCE="le Mac (${SOURCE})"
fi

etape "La base cible est-elle vide ?"
TABLES="$(cible_psql -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")" \
  || echouer "Connexion refusée. Azure : le pare-feu est-il ouvert à ce Mac ? Supabase : le projet est-il en pause (EXPLOITATION, section 3 bis) ?"
[ "$TABLES" = "0" ] || echouer "La cible contient déjà ${TABLES} table(s). Une copie exige une base vide : rien n'a été fait."
ok "Vide"

DOCUMENTS="$(source_psql -c 'SELECT count(*) FROM documents' 2>/dev/null || echo 0)"
if [ "$DOCUMENTS" != "0" ]; then
  avertir "${DOCUMENTS} fiche(s) document : leurs fichiers ne voyagent pas avec la base (EXPLOITATION, section 3, documents)."
fi

etape "Comptage des lignes de la source (${NOM_SOURCE})"
AVANT="$(source_psql < "$COMPTAGE")"
ok "$(printf '%s\n' "$AVANT" | wc -l | tr -d ' ') tables comptées"

etape "Copie ${NOM_SOURCE} → ${CHEZ} (une seule transaction)"
# Le schéma `public` existe dans toute base neuve : on ne copie que ce qu'il
# contient. `pipefail` : un échec de pg_dump arrête tout, comme un échec de psql.
set -o pipefail
source_dump \
  | sed -e '/^CREATE SCHEMA public;$/d' -e '/^COMMENT ON SCHEMA public IS /d' -e '/^ALTER SCHEMA public OWNER TO /d' \
        -e '/ SET (pg_attver=[0-9]*);$/d' \
  | docker exec -i -e PGURL "$CONTENEUR" sh -c \
      'psql "$PGURL" --quiet --no-psqlrc --set ON_ERROR_STOP=1 --single-transaction >/dev/null'
ok "Copiée"

if [ "$CIBLE" = "prod" ]; then
  MARQUE="$(cible_psql -c "DO \$\$ BEGIN EXECUTE format('COMMENT ON DATABASE %I IS %L', current_database(), 'VECTIO-BASE-REELLE'); RAISE NOTICE 'posee'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'refusee'; END \$\$;" 2>&1 || true)"
  case "$MARQUE" in
    *posee*) ok "Marque VECTIO-BASE-REELLE posée" ;;
    *) avertir "Marque non posée par ${ROLE} (normal chez Supabase : creer-les-roles-supabase.sh la pose en administrateur). Le rôle crm_prod protège la base." ;;
  esac
fi

etape "Comptage des lignes de la cible, et comparaison"
APRES="$(cible_psql < "$COMPTAGE")"
if [ "$AVANT" = "$APRES" ]; then
  printf '%s\n' "$AVANT" | awk -F'|' '{ printf "  %-45s %10s\n", $1, $2 }'
  ok "Identique table par table : $(printf '%s\n' "$AVANT" | awk -F'|' '{ s += $2 } END { print s }') lignes au total"
else
  printf '\n  Table|Source|Cible\n'
  join -t'|' -a1 -a2 -e '—' -o 0,1.2,2.2 <(printf '%s\n' "$AVANT" | sort) <(printf '%s\n' "$APRES" | sort) \
    | awk -F'|' '$2 != $3 { printf "  \033[31m%-45s %10s %10s\033[0m\n", $1, $2, $3 }'
  echouer "Des tables diffèrent : la copie n'est PAS conforme. Ne mettez rien en service ; demandez à Claude Code."
fi

unset PGURL PGSOURCE
if [ "$CHEZ" = "azure" ]; then
  etape "Terminé. Refermez le pare-feu depuis Cloud Shell : bash infra/scripts/pare-feu.sh fermer poste-mac"
else
  etape "Terminé."
fi
