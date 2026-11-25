#!/usr/bin/env bash
# =============================================================================
#  Contrôler qu'un projet Supabase est fermé comme convenu (25/11/2026)
# =============================================================================
#  Lancé à la fin de `creer-les-roles-supabase.sh`, et à relancer quand on
#  veut : il n'écrit RIEN. Chaque contrôle dit OK ou ÉCHEC ; un seul échec,
#  et la commande échoue — on ne met pas en service une base qui n'est pas
#  fermée.
#
#    1. le rôle de l'application entre, en connexion chiffrée ET VÉRIFIÉE
#       (certificat du serveur contrôlé contre l'autorité de Supabase, livrée
#       dans `certificats/`) ;
#    2. une connexion NON chiffrée est refusée (« Enforce SSL ») ;
#    3. le rôle de l'application n'a aucun passe-droit (super-utilisateur,
#       sécurité par ligne, création de rôles ou de bases) ;
#    4. `anon` et `authenticated` — les rôles de l'API de Supabase — n'ont
#       AUCUN droit sur le schéma `public`, ni sur une table, une séquence
#       ou une fonction du CRM, ni par défaut sur ce que créeront le rôle de
#       l'application et l'administrateur ;
#    5. l'API de données est AVEUGLE : aucun des trois rôles par lesquels
#       elle passe (`anon`, `authenticated`, `service_role`) n'entre dans le
#       schéma `public`. Éteinte dans l'écran (étape S3), elle reste
#       connectée à la base pour la surveiller (constaté le 25/11/2026) :
#       compter ses connexions ne prouve rien, ses droits si ;
#    6. Auth, Storage et Realtime ne servent à rien : aucun utilisateur,
#       aucun espace de fichiers, aucune table du CRM diffusée ;
#    7. aucune clé d'API de Supabase n'est rangée dans le coffre.
#
#  Coût : 0 €.
#
#  Usage : bash infra/scripts/verifier-la-base-supabase.sh prod
#          bash infra/scripts/verifier-la-base-supabase.sh recette
# =============================================================================

source "$(dirname "$0")/commun.sh"

command -v psql >/dev/null || echouer "psql est absent de cette session Cloud Shell : choisissez Bash, pas PowerShell."

ENV="${1:-}"
COFFRE="$(coffre_de "$ENV")"
ROLE="crm_${ENV}"

PROJET="$(lire_secret "$COFFRE" supabase-projet)"
HOTE="$(lire_secret "$COFFRE" supabase-hote)"
ECHECS=0
echec() { printf '  \033[31m✗\033[0m %s\n' "$*" >&2; ECHECS=$((ECHECS + 1)); }

etape "Projet ${PROJET} (${ENV}) — contrôles"

# --- 1. Le rôle de l'application, en connexion vérifiée ----------------------
export PGPASSWORD
PGPASSWORD="$(lire_secret "$COFFRE" "mot-de-passe-${ROLE//_/-}")"
CONNEXION_ROLE="host=${HOTE} port=5432 dbname=postgres user=${ROLE}.${PROJET}"
[ -f "$CERTIFICAT_SUPABASE" ] || echouer "Le certificat de Supabase manque (${CERTIFICAT_SUPABASE}) : il doit être dans le dépôt avant toute mise en service."
if psql "${CONNEXION_ROLE} sslmode=verify-full sslrootcert=${CERTIFICAT_SUPABASE}" -Atc 'select 1' >/dev/null 2>&1; then
  ok "1. ${ROLE} entre, certificat du serveur vérifié par l'autorité de Supabase"
elif psql "${CONNEXION_ROLE} sslmode=verify-full sslrootcert=${CERTIFICATS_SYSTEME}" -Atc 'select 1' >/dev/null 2>&1; then
  ok "1. ${ROLE} entre, certificat du serveur vérifié par une autorité publique"
else
  echec "1. ${ROLE} n'entre pas en connexion vérifiée (mot de passe, rôle absent, projet en pause, ou certificat qui ne correspond pas)"
fi

# --- 2. Le chiffrement est imposé ---------------------------------------------
if psql "${CONNEXION_ROLE} sslmode=disable" -Atc 'select 1' >/dev/null 2>&1; then
  echec "2. une connexion NON chiffrée est acceptée : cochez « Enforce SSL on incoming connections » (Database → Settings)"
else
  ok "2. connexion non chiffrée refusée"
fi
unset PGPASSWORD

# --- 3 à 6. Vus de l'administrateur --------------------------------------------
export PGPASSWORD
PGPASSWORD="$(lire_secret "$COFFRE" mot-de-passe-admin-supabase)"
admin() { psql "host=${HOTE} port=5432 dbname=postgres user=postgres.${PROJET} sslmode=require" -At --set ON_ERROR_STOP=1 -c "$1"; }

valeur() { admin "$1" 2>/dev/null || echo "?"; }

PASSE_DROITS="$(valeur "SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb FROM pg_roles WHERE rolname = '${ROLE}'")"
[ "$PASSE_DROITS" = "f" ] && ok "3. ${ROLE} n'a aucun passe-droit" || echec "3. ${ROLE} a un passe-droit, ou n'existe pas (${PASSE_DROITS})"

SCHEMA="$(valeur "SELECT count(*) FROM (VALUES ('anon'), ('authenticated')) r(nom) WHERE has_schema_privilege(r.nom, 'public', 'USAGE') OR has_schema_privilege(r.nom, 'public', 'CREATE')")"
# `has_*_privilege` plutôt que `information_schema` : celui-ci ne montre que
# les droits dont on est l'auteur ou le bénéficiaire, et les tables du CRM
# appartiennent au rôle de l'application.
OBJETS="$(valeur "SELECT (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, (VALUES ('anon'), ('authenticated')) r(nom)
                          WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
                            AND has_table_privilege(r.nom, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'))
                       + (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, (VALUES ('anon'), ('authenticated')) r(nom)
                          WHERE n.nspname = 'public' AND c.relkind = 'S' AND has_sequence_privilege(r.nom, c.oid, 'USAGE, SELECT, UPDATE'))
                       + (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace, (VALUES ('anon'), ('authenticated')) r(nom)
                          WHERE n.nspname = 'public' AND has_function_privilege(r.nom, p.oid, 'EXECUTE'))")"
# Seuls comptent les droits par défaut des rôles qui CRÉENT les objets du
# CRM : le rôle de l'application (les migrations) et l'administrateur. Ceux
# des rôles internes de Supabase (`supabase_admin`…) ne valent que pour ce
# qu'ILS créent ; on ne peut pas les modifier, et on les nomme sans les
# compter (constaté le 25/11/2026 : 24 droits, ceux d'un seul rôle).
DEFAUT="$(valeur "SELECT count(*) FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace, aclexplode(d.defaclacl) a
                   WHERE n.nspname = 'public'
                     AND d.defaclrole IN (SELECT oid FROM pg_roles WHERE rolname IN ('${ROLE}', 'postgres'))
                     AND a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon', 'authenticated'))")"
INTERNES="$(valeur "SELECT coalesce(string_agg(DISTINCT pg_get_userbyid(d.defaclrole), ', '), '') FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace, aclexplode(d.defaclacl) a
                     WHERE n.nspname = 'public'
                       AND d.defaclrole NOT IN (SELECT oid FROM pg_roles WHERE rolname IN ('${ROLE}', 'postgres'))
                       AND a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon', 'authenticated'))")"
if [ "$SCHEMA" = "0" ] && [ "$OBJETS" = "0" ] && [ "$DEFAUT" = "0" ]; then
  ok "4. anon et authenticated : aucun droit sur le schéma public, ses objets, ni par défaut"
  [ -z "$INTERNES" ] || avertir "   (droits par défaut de ${INTERNES}, rôle·s interne·s de Supabase : ils ne valent que pour ce que ce rôle crée, et le schéma reste fermé)"
else
  echec "4. anon ou authenticated gardent des droits (schéma ${SCHEMA}, objets ${OBJETS}, par défaut ${DEFAUT}) : relancez creer-les-roles-supabase.sh ${ENV}"
fi

API="$(valeur "SELECT count(*) FROM (VALUES ('anon'), ('authenticated'), ('service_role')) r(nom)
                WHERE has_schema_privilege(r.nom, 'public', 'USAGE') OR has_schema_privilege(r.nom, 'public', 'CREATE')")"
[ "$API" = "0" ] && ok "5. API de données aveugle : ni anon, ni authenticated, ni service_role n'entrent dans le schéma public" \
  || echec "5. ${API} rôle·s de l'API entrent dans le schéma public : relancez creer-les-roles-supabase.sh ${ENV}, et vérifiez « Data API » éteinte (Project Settings → Data API)"

UTILISATEURS="$(valeur "SELECT count(*) FROM auth.users")"
ESPACES="$(valeur "SELECT count(*) FROM storage.buckets")"
DIFFUSEES="$(valeur "SELECT count(*) FROM pg_publication_tables WHERE pubname LIKE 'supabase_realtime%' AND schemaname = 'public'")"
if [ "$UTILISATEURS" = "0" ] && [ "$ESPACES" = "0" ] && [ "$DIFFUSEES" = "0" ]; then
  ok "6. Auth, Storage, Realtime : inutilisés (0 utilisateur, 0 espace de fichiers, 0 table diffusée)"
else
  echec "6. Auth ${UTILISATEURS} utilisateur·s, Storage ${ESPACES} espace·s, Realtime ${DIFFUSEES} table·s : le CRM n'en utilise aucun"
fi

if [ "$ENV" = "prod" ]; then
  MARQUE="$(valeur "SELECT coalesce(shobj_description(oid, 'pg_database'), '') FROM pg_database WHERE datname = 'postgres'")"
  [ "$MARQUE" = "VECTIO-BASE-REELLE" ] && ok "   marque VECTIO-BASE-REELLE posée" \
    || avertir "   marque VECTIO-BASE-REELLE absente (Supabase la refuse) : le rôle crm_prod protège la base"
fi
unset PGPASSWORD

# --- 7. Aucune clé d'API de Supabase au coffre ---------------------------------
CLES="$(az keyvault secret list --vault-name "$COFFRE" --query "[].name" -o tsv | grep -Eic 'anon|service-?role|jwt|cle-api|api-key' || true)"
[ "$CLES" = "0" ] && ok "7. aucune clé d'API de Supabase dans ${COFFRE}" \
  || echec "7. ${CLES} secret·s de ${COFFRE} ressemblent à une clé d'API de Supabase : le CRM n'en a pas besoin, retirez-les"

if [ "$ECHECS" -gt 0 ]; then
  echouer "${ECHECS} contrôle·s en échec : la base n'est pas fermée comme convenu. Ne la mettez pas en service."
fi
etape "Tout est conforme."
