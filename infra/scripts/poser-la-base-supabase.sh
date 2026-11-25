#!/usr/bin/env bash
# =============================================================================
#  Ranger au coffre ce qu'il faut pour joindre la base Supabase (25/11/2026)
# =============================================================================
#  Microsoft n'a plus de place pour PostgreSQL B1ms en France Central : la base
#  vit chez Supabase, à Paris, en attendant (docs/EXPLOITATION.md, section
#  3 bis). Ce script range, dans le coffre de l'environnement choisi :
#
#    supabase-projet               l'identifiant du projet (non secret)
#    supabase-hote                 l'adresse du connecteur (non secret)
#    mot-de-passe-admin-supabase   le mot de passe du rôle `postgres` du projet
#    url-base-de-donnees           l'adresse que lit l'application — REMPLACÉE
#
#  Le mot de passe du rôle de l'application (`mot-de-passe-crm-prod` ou
#  `mot-de-passe-crm-recette`) existe déjà : il a été généré par
#  `poser-les-secrets.sh`, et il est RÉUTILISÉ tel quel.
#
#  L'ADRESSE DE LA BASE EST REMPLACÉE, et c'est voulu : elle désignait le
#  serveur Azure, qui n'a jamais existé. Le coffre garde l'ancienne version
#  (Key Vault versionne chaque secret). Le jour du retour sur Azure, c'est
#  `poser-les-secrets.sh` qui la recompose (EXPLOITATION, section 3 bis).
#
#  Le connecteur est en MODE SESSION, port 5432 : c'est le seul qui accepte à
#  la fois les migrations de Prisma et l'application, et il répond en IPv4 —
#  la connexion directe de Supabase n'est joignable qu'en IPv6, que ni GitHub
#  ni App Service ne parlent.
#
#  Le mot de passe administrateur se COLLE (il naît dans l'écran de Supabase) :
#  il ne s'affiche pas, n'entre pas dans l'historique, et va directement au
#  coffre. Rien d'autre n'est demandé : aucune clé d'API de Supabase.
#
#  Coût : 0 €.
#
#  Usage : bash infra/scripts/poser-la-base-supabase.sh prod
#          bash infra/scripts/poser-la-base-supabase.sh recette
# =============================================================================

source "$(dirname "$0")/commun.sh"

ENV="${1:-}"
COFFRE="$(coffre_de "$ENV")"
ROLE="crm_${ENV}"

etape "Le projet Supabase « vectio-crm-${ENV} »"
printf '  Identifiant du projet (Project ID, 20 lettres) : '
read -r PROJET
[[ "$PROJET" =~ ^[a-z]{20}$ ]] || echouer "Un identifiant de projet Supabase fait 20 lettres minuscules. Rien n'a été rangé."

printf '  Hôte du connecteur en mode session (se termine par .pooler.supabase.com) : '
read -r HOTE
[[ "$HOTE" =~ ^aws-[0-9]+-eu-west-3\.pooler\.supabase\.com$ ]] \
  || echouer "L'hôte doit être celui de PARIS (eu-west-3), par exemple aws-0-eu-west-3.pooler.supabase.com. Le projet est-il bien à Paris ? Rien n'a été rangé."

printf '  Mot de passe de la base (Database password) — rien ne s'"'"'affiche : '
read -rs MDP_ADMIN
printf '\n'
[ "${#MDP_ADMIN}" -ge 16 ] || echouer "Ce mot de passe fait moins de 16 caractères : générez-en un dans Supabase (« Generate a password »). Rien n'a été rangé."

secret_existe "$COFFRE" "mot-de-passe-${ROLE//_/-}" \
  || echouer "mot-de-passe-${ROLE//_/-} manque dans ${COFFRE} : lancez d'abord poser-les-secrets.sh."

etape "Rangement dans ${COFFRE}"
az keyvault secret set --vault-name "$COFFRE" --name supabase-projet --value "$PROJET" --query id -o none
ok "supabase-projet"
az keyvault secret set --vault-name "$COFFRE" --name supabase-hote --value "$HOTE" --query id -o none
ok "supabase-hote"
az keyvault secret set --vault-name "$COFFRE" --name mot-de-passe-admin-supabase --value "$MDP_ADMIN" --query id -o none
unset MDP_ADMIN
ok "mot-de-passe-admin-supabase"

MDP_ROLE="$(lire_secret "$COFFRE" "mot-de-passe-${ROLE//_/-}")"
az keyvault secret set --vault-name "$COFFRE" --name url-base-de-donnees \
  --value "postgresql://${ROLE}.${PROJET}:${MDP_ROLE}@${HOTE}:5432/postgres?sslmode=require" --query id -o none
unset MDP_ROLE
ok "url-base-de-donnees → ${ROLE}.${PROJET}@${HOTE}:5432/postgres (l'ancienne version reste dans l'historique du coffre)"

etape "Terminé — aucune valeur secrète n'a été affichée. Suite : creer-les-roles-supabase.sh ${ENV}"
