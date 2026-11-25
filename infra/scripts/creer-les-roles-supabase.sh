#!/usr/bin/env bash
# =============================================================================
#  Le rôle de l'application dans un projet Supabase, et sa clôture (25/11/2026)
# =============================================================================
#  Pendant de `creer-les-roles.sh` (le serveur Azure) pour la base chez
#  Supabase. Un PROJET par environnement, donc un rôle par projet :
#  `crm_prod` dans « vectio-crm-prod », `crm_recette` dans
#  « vectio-crm-recette ». La recette ne peut pas lire la production : ce ne
#  sont pas deux bases d'un même serveur, mais deux serveurs.
#
#  CE QU'IL FAIT, en administrateur (`postgres`), dans la base `postgres` :
#    1. le rôle de l'application, avec le mot de passe du coffre, LIMITÉ à
#       dix connexions (le connecteur en mode session en sert quinze, et
#       Supabase en garde pour lui) ; ni super-utilisateur, ni passe-droit
#       sur la sécurité par ligne ;
#    2. le droit de créer des tables dans le schéma `public` : c'est là que
#       les migrations créent le CRM, sous le nom du rôle ;
#    3. LA CLÔTURE des rôles publics de Supabase (`anon`, `authenticated`,
#       `service_role`) : plus aucun droit sur le schéma `public`, ni sur ce
#       qui s'y trouve, ni sur ce que le rôle y créera. Ces rôles sont ceux
#       de l'API de Supabase : même si elle était rallumée par erreur, elle
#       ne verrait rien du CRM ;
#    4. en production, la MARQUE `VECTIO-BASE-REELLE` sur la base, si
#       Supabase la laisse poser (le rôle `crm_prod` protège de toute façon,
#       `garde-base-locale.ts`).
#
#  Puis il lance `verifier-la-base-supabase.sh`, qui CONTRÔLE tout cela, et
#  le reste (SSL imposé, API, Auth, Storage, Realtime inutilisés).
#
#  IDEMPOTENT : un rôle existant reçoit simplement le mot de passe du coffre.
#  Les mots de passe sont lus au coffre et passés à `psql` par son entrée,
#  jamais affichés ni mis dans une ligne de commande.
#
#  Coût : 0 €.
#
#  Usage : bash infra/scripts/creer-les-roles-supabase.sh prod
#          bash infra/scripts/creer-les-roles-supabase.sh recette
# =============================================================================

source "$(dirname "$0")/commun.sh"

command -v psql >/dev/null || echouer "psql est absent de cette session Cloud Shell : choisissez Bash, pas PowerShell."

ENV="${1:-}"
COFFRE="$(coffre_de "$ENV")"
ROLE="crm_${ENV}"

PROJET="$(lire_secret "$COFFRE" supabase-projet)"
HOTE="$(lire_secret "$COFFRE" supabase-hote)"

etape "Création du rôle ${ROLE} dans le projet ${PROJET}"
export PGPASSWORD
PGPASSWORD="$(lire_secret "$COFFRE" mot-de-passe-admin-supabase)"
MDP_ROLE="$(lire_secret "$COFFRE" "mot-de-passe-${ROLE//_/-}")"

MARQUE=""
if [ "$ENV" = "prod" ]; then
  MARQUE="DO \$\$ BEGIN
  COMMENT ON DATABASE postgres IS 'VECTIO-BASE-REELLE';
  RAISE NOTICE 'marque posee';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'marque refusee par Supabase : le role crm_prod protege la base';
END \$\$;"
fi

# ⚠️ AUCUN ACCENT GRAVE dans ce bloc : il est lu par bash, qui EXÉCUTERAIT
# ce qu'ils entourent (constaté le 25/11/2026, sur un commentaire SQL).
psql "host=${HOTE} port=5432 dbname=postgres user=postgres.${PROJET} sslmode=require" \
  --quiet --set ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${ROLE}') THEN
    CREATE ROLE ${ROLE} LOGIN;
  END IF;
END
\$\$;
-- Rien d'autre que LOGIN, la limite et le mot de passe : chez Supabase,
-- l'administrateur n'est pas super-utilisateur, et nommer un attribut
-- réservé (super-utilisateur, passe-droit RLS…) lui est refusé, même pour le
-- retirer (constaté le 25/11/2026). Un rôle neuf n'en a aucun, et
-- verifier-la-base-supabase.sh le contrôle (contrôle 3).
ALTER ROLE ${ROLE} WITH LOGIN CONNECTION LIMIT 10 PASSWORD '${MDP_ROLE}';

-- L'administrateur doit être membre du rôle pour régler ce que celui-ci créera.
GRANT ${ROLE} TO postgres;

GRANT CONNECT ON DATABASE postgres TO ${ROLE};
-- Le droit de CRÉER dans la base, que le rôle aurait eu sur Azure en étant
-- propriétaire de la sienne : la première migration commence par
-- CREATE SCHEMA IF NOT EXISTS public, et PostgreSQL vérifie ce droit même
-- quand le schéma existe déjà (refus constaté le 25/11/2026, à la première
-- mise en production).
GRANT CREATE ON DATABASE postgres TO ${ROLE};
GRANT USAGE, CREATE ON SCHEMA public TO ${ROLE};

-- La clôture : les rôles de l'API de Supabase ne voient rien du CRM. PUBLIC
-- aussi : un droit donné à PUBLIC vaut pour anon et authenticated, et
-- PostgreSQL donne d'office l'usage du schéma public à tout le monde.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO postgres;
REVOKE ALL ON SCHEMA public FROM anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE ${ROLE} IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE ${ROLE} IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE ${ROLE} IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;
-- Ce que Supabase accorde d'office à ces rôles sur ce que l'administrateur crée :
-- le CRM n'y crée rien, mais une table créée un jour à la main depuis
-- l'écran de Supabase ne doit pas s'ouvrir toute seule.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;

${MARQUE}
SQL
unset PGPASSWORD MDP_ROLE
ok "${ROLE} : créé, limité à dix connexions, maître du schéma public"
ok "anon, authenticated, service_role : plus aucun droit sur le schéma public"

bash "$(dirname "$0")/verifier-la-base-supabase.sh" "$ENV"
