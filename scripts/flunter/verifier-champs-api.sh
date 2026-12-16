#!/usr/bin/env bash
# =============================================================================
#  Vérifier les champs de l'API Flunter sur de VRAIS appels (16/12/2026)
# =============================================================================
#  Avant les lots 2 et 3 de « Listes par BM », Louis veut savoir si l'API rend
#  bien, sur un appel réel :
#    · l'auteur de l'appel (`user.uuid`, `user.email`) ;
#    · la campagne de l'appel (`campaign.uuid`) ;
#    · l'heure réelle de l'appel (`createdAt`) ;
#  et si notre clé peut changer le PROPRIÉTAIRE d'une campagne
#  (`PUT /campaigns/{uuid}` avec `owner.uuid`).
#
#  À LANCER PAR LOUIS, DANS CLOUD SHELL (la clé ne vit que dans le coffre de
#  RECETTE, jamais sur le poste) :
#      bash scripts/flunter/verifier-champs-api.sh
#  ou, pour essayer aussi le changement de propriétaire :
#      bash scripts/flunter/verifier-champs-api.sh --tester-proprietaire
#
#  CE QUE LE SCRIPT AFFICHE : des NOMS de champs, des formats, des nombres et
#  des codes de réponse. JAMAIS un nom, un numéro ou une adresse complète : un
#  e-mail se lit « ***@domaine », un uuid « présent (36 car.) ».
#
#  CE QU'IL ÉCRIT : RIEN, sauf avec `--tester-proprietaire`, après une
#  confirmation tapée : il RÉÉCRIT le propriétaire ACTUEL d'une campagne
#  (même nom, même propriétaire). Rien ne change chez Flunter ; seul le code
#  de réponse dit si notre clé en a le droit.
# =============================================================================
set -euo pipefail

COFFRE="kv-vectio-crm-recette"
SECRET="flunter-cle-api"
API="https://api.flunter.com/v1"
NOMBRE=20

command -v jq >/dev/null || { echo "jq est requis (présent dans Cloud Shell)."; exit 1; }

# La clé : lue au coffre de recette, jamais affichée.
CLE="$(az keyvault secret show --vault-name "$COFFRE" --name "$SECRET" --query value -o tsv)"
[ -n "$CLE" ] || { echo "Clé Flunter introuvable dans ${COFFRE}."; exit 1; }

lire() { curl -sS -H "x-api-key: ${CLE}" -H "Accept: application/json" "$@"; }

echo "== 1. Les ${NOMBRE} derniers appels SORTANTS de l'organisation =="
REPONSE="$(lire -w '\n%{http_code}' "${API}/calls?limit=${NOMBRE}&page=1&sort%5BcreatedAt%5D=DESC&search%5BisIncoming%5D=false")"
CODE="$(printf '%s' "$REPONSE" | tail -n1)"
CORPS="$(printf '%s' "$REPONSE" | sed '$d')"
echo "Code de réponse : ${CODE}"
[ "$CODE" = "200" ] || { echo "Flunter refuse : arrêt."; exit 1; }

printf '%s' "$CORPS" | jq -r '
  def masque_email: if type == "string" and test("@") then "***@" + (split("@")[1]) else (if . == null then "ABSENT" else "illisible" end) end;
  def uuid: if type == "string" and (length > 0) then "présent (\(length) car.)" else "ABSENT" end;
  (.data.results // []) as $r
  | "Appels lus : \($r | length)",
    "Clés de l’appel : \(($r[0] // {}) | keys | join(", "))",
    "",
    "user.uuid présent       : \([$r[] | select((.user.uuid // "") != "")] | length) / \($r | length)",
    "user.email présent      : \([$r[] | select((.user.email // "") != "")] | length) / \($r | length)",
    "campaign.uuid présent   : \([$r[] | select((.campaign.uuid // "") != "")] | length) / \($r | length)",
    "campaign null (hors campagne) : \([$r[] | select(.campaign == null)] | length) / \($r | length)",
    "createdAt présent       : \([$r[] | select((.createdAt // "") != "")] | length) / \($r | length)",
    "",
    "Détail, appel par appel (aucune donnée personnelle) :",
    ($r[] | "  - user.uuid \(.user.uuid | uuid) · user.email \(.user.email | masque_email) · campaign.uuid \(.campaign.uuid // null | uuid) · createdAt \(.createdAt // "ABSENT")")
'

if [ "${1:-}" != "--tester-proprietaire" ]; then
  echo
  echo "Changement de propriétaire non essayé (relancer avec --tester-proprietaire)."
  exit 0
fi

echo
echo "== 2. Le propriétaire d'une campagne (réécrit À L'IDENTIQUE) =="
CAMPAGNE="$(printf '%s' "$CORPS" | jq -r '[.data.results[] | .campaign.uuid // empty][0] // empty')"
[ -n "$CAMPAGNE" ] || { echo "Aucun des derniers appels n'a de campagne : rien à essayer."; exit 0; }

DETAIL="$(lire -w '\n%{http_code}' "${API}/campaigns/${CAMPAGNE}")"
CODE_DETAIL="$(printf '%s' "$DETAIL" | tail -n1)"
CORPS_DETAIL="$(printf '%s' "$DETAIL" | sed '$d')"
echo "GET /campaigns/{uuid} : ${CODE_DETAIL}"
printf '%s' "$CORPS_DETAIL" | jq -r '(.data.campaign // .data // {}) | "Clés d'\''une campagne : \(keys | join(", "))", "owner.uuid présent : \(if (.owner.uuid // "") != "" then "oui" else "NON" end)"' || true
NOM="$(printf '%s' "$CORPS_DETAIL" | jq -r '(.data.campaign // .data // {}).name // empty')"
PROPRIETAIRE="$(printf '%s' "$CORPS_DETAIL" | jq -r '(.data.campaign // .data // {}).owner.uuid // empty')"
if [ -z "$NOM" ] || [ -z "$PROPRIETAIRE" ]; then
  echo "Nom ou propriétaire actuel illisible : je n'écris rien."
  exit 0
fi

read -r -p "Réécrire À L'IDENTIQUE le propriétaire de cette campagne (rien ne change) ? Tapez OUI : " REPONSE_LOUIS
[ "$REPONSE_LOUIS" = "OUI" ] || { echo "Rien n'est écrit."; exit 0; }

CODE_PUT="$(curl -sS -o /dev/null -w '%{http_code}' -X PUT -H "x-api-key: ${CLE}" -H "Content-Type: application/json" \
  -d "$(jq -n --arg nom "$NOM" --arg proprietaire "$PROPRIETAIRE" '{name: $nom, owner: {uuid: $proprietaire}}')" \
  "${API}/campaigns/${CAMPAGNE}")"
echo "PUT /campaigns/{uuid} (même nom, même propriétaire) : ${CODE_PUT}"
case "$CODE_PUT" in
  200|204) echo "→ notre clé peut changer le propriétaire d'une campagne." ;;
  401|403) echo "→ REFUSÉ : notre clé ne peut pas changer le propriétaire (droits de la clé)." ;;
  *) echo "→ réponse inattendue : à regarder ensemble." ;;
esac
unset CLE
