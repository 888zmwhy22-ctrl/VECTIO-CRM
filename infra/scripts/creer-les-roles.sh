#!/usr/bin/env bash
# =============================================================================
#  Les deux rôles de connexion de la base (lot 3b)
# =============================================================================
#  `crm_prod` n'entre que dans `vectio_prod`, `crm_recette` que dans
#  `vectio_recette`. Chacun POSSÈDE sa base : les migrations y créent les
#  tables sous son nom, et l'administrateur du serveur ne sert plus à rien
#  ensuite.
#
#  Pose aussi la MARQUE « VECTIO-BASE-REELLE » sur `vectio_prod` : dès sa
#  naissance, la base de production est refusée aux commandes qui détruisent
#  ou fabriquent des données (`exigerBaseJetable`, règle 12).
#
#  Le pare-feu s'ouvre à l'adresse de Cloud Shell le temps du script, puis se
#  referme — y compris si le script échoue en route.
#
#  IDEMPOTENT : un rôle existant reçoit simplement le mot de passe du coffre.
#  Les mots de passe sont lus au coffre et passés à `psql` par son entrée,
#  jamais affichés ni mis dans une ligne de commande.
#
#  Coût : 0 €.
#
#  Usage : bash infra/scripts/creer-les-roles.sh
# =============================================================================

source "$(dirname "$0")/commun.sh"

command -v psql >/dev/null || echouer "psql est absent de cette session Cloud Shell : choisissez Bash, pas PowerShell."

lire() { az keyvault secret show --vault-name "$1" --name "$2" --query value -o tsv; }

etape "Ouverture du pare-feu à Cloud Shell, le temps du script"
IP="$(ip_publique)"
az postgres flexible-server firewall-rule create --resource-group "$GROUPE" --name "$SERVEUR" \
  --rule-name cloud-shell --start-ip-address "$IP" --end-ip-address "$IP" -o none
trap 'az postgres flexible-server firewall-rule delete --resource-group "$GROUPE" --name "$SERVEUR" --rule-name cloud-shell --yes -o none && ok "Pare-feu refermé"' EXIT
ok "Ouvert à ${IP}"

etape "Création des rôles"
export PGPASSWORD
PGPASSWORD="$(lire "$COFFRE_PROD" mot-de-passe-admin-postgres)"
MDP_PROD="$(lire "$COFFRE_PROD" mot-de-passe-crm-prod)"
MDP_RECETTE="$(lire "$COFFRE_RECETTE" mot-de-passe-crm-recette)"

psql "host=${HOTE_BASE} port=5432 dbname=postgres user=vectioadmin sslmode=require" \
  --quiet --set ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'crm_prod') THEN
    CREATE ROLE crm_prod LOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'crm_recette') THEN
    CREATE ROLE crm_recette LOGIN;
  END IF;
END
\$\$;
ALTER ROLE crm_prod WITH LOGIN PASSWORD '${MDP_PROD}';
ALTER ROLE crm_recette WITH LOGIN PASSWORD '${MDP_RECETTE}';

-- L'administrateur doit être membre d'un rôle pour lui donner une base.
GRANT crm_prod TO vectioadmin;
GRANT crm_recette TO vectioadmin;
ALTER DATABASE vectio_prod OWNER TO crm_prod;
ALTER DATABASE vectio_recette OWNER TO crm_recette;

-- Personne n'entre par défaut ; chacun dans sa base, et seulement elle.
REVOKE ALL ON DATABASE vectio_prod FROM PUBLIC;
REVOKE ALL ON DATABASE vectio_recette FROM PUBLIC;
GRANT CONNECT ON DATABASE vectio_prod TO crm_prod;
GRANT CONNECT ON DATABASE vectio_recette TO crm_recette;

COMMENT ON DATABASE vectio_prod IS 'VECTIO-BASE-REELLE';
SQL
unset PGPASSWORD MDP_PROD MDP_RECETTE
ok "crm_prod → vectio_prod, crm_recette → vectio_recette"
ok "vectio_prod porte la marque VECTIO-BASE-REELLE"

etape "Vérification : la recette ne peut pas entrer en production"
export PGPASSWORD
PGPASSWORD="$(lire "$COFFRE_RECETTE" mot-de-passe-crm-recette)"
if psql "host=${HOTE_BASE} port=5432 dbname=vectio_prod user=crm_recette sslmode=require" -c 'select 1' >/dev/null 2>&1; then
  echouer "crm_recette entre dans vectio_prod : les droits ne sont pas posés comme prévu."
fi
unset PGPASSWORD
ok "Refusé, comme prévu"
