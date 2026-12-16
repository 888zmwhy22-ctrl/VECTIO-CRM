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
#  CE QU'IL ÉCRIT : RIEN, sauf avec `--tester-proprietaire`. Il DEMANDE alors
#  l'uuid d'une campagne DE TEST (il n'en choisit jamais une lui-même) et
#  l'adresse du collègue à qui la confier, montre ce qu'il va faire, attend un
#  « OUI » tapé, puis :
#    1. confie la campagne au collègue ;
#    2. relit la campagne : le propriétaire a-t-il VRAIMENT changé ? (Flunter
#       IGNORE le changement, sans erreur, si la clé n'est pas celle d'un
#       manager : seul ce relevé le dit) ;
#    3. la rend à son propriétaire d'origine, et relit encore.
#  Chaque PUT envoie la campagne COMPLÈTE telle que l'API permet de l'écrire :
#  son nom ET son propriétaire (`name`, `owner.uuid`), les seuls champs que
#  `PUT /v1/campaigns/{uuid}` accepte — et la spécification précise que seuls
#  les champs fournis changent. Les contacts ne passent pas par ce PUT : le
#  script les compte avant et après pour le prouver.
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
echo "== 2. Changer le propriétaire d'une campagne DE TEST, puis le remettre =="
read -r -p "Uuid de la campagne de test : " CAMPAGNE
[[ "$CAMPAGNE" =~ ^[0-9a-fA-F-]{36}$ ]] || { echo "Ce n'est pas un uuid : arrêt."; exit 1; }
read -r -p "Adresse e-mail du collègue à qui la confier le temps du test : " EMAIL_CIBLE
[ -n "$EMAIL_CIBLE" ] || { echo "Adresse vide : arrêt."; exit 1; }

# Relit la campagne : rend « nom<TAB>propriétaire<TAB>nombre de contacts », ou échoue.
relire() {
  local reponse code corps
  reponse="$(lire -w '\n%{http_code}' "${API}/campaigns/${CAMPAGNE}")"
  code="$(printf '%s' "$reponse" | tail -n1)"
  corps="$(printf '%s' "$reponse" | sed '$d')"
  [ "$code" = "200" ] || { echo "GET /campaigns/{uuid} : ${code}" >&2; return 1; }
  printf '%s' "$corps" | jq -r '(.data.campaign // .data) | [.name // "", .owner.uuid // "", ((.contacts // []) | length | tostring)] | @tsv'
}
ecrire() { # $1 nom, $2 uuid du propriétaire : la campagne COMPLÈTE (nom + propriétaire)
  curl -sS -o /dev/null -w '%{http_code}' -X PUT -H "x-api-key: ${CLE}" -H "Content-Type: application/json" \
    -d "$(jq -n --arg nom "$1" --arg proprietaire "$2" '{name: $nom, owner: {uuid: $proprietaire}}')" \
    "${API}/campaigns/${CAMPAGNE}"
}

AVANT="$(relire)" || exit 1
IFS=$'\t' read -r NOM PROPRIETAIRE CONTACTS_AVANT <<< "$AVANT"
[ -n "$NOM" ] && [ -n "$PROPRIETAIRE" ] || { echo "Nom ou propriétaire de la campagne illisible : je n'écris rien."; exit 1; }

CIBLE="$(lire "${API}/users" | jq -r --arg e "$EMAIL_CIBLE" '[(.data | if type == "array" then . else (.results // .users // []) end)[] | select((.email // "" | ascii_downcase) == ($e | ascii_downcase)) | .uuid][0] // empty')"
[ -n "$CIBLE" ] || { echo "Aucun utilisateur Flunter avec cette adresse : je n'écris rien."; exit 1; }
[ "$CIBLE" != "$PROPRIETAIRE" ] || { echo "Ce collègue est déjà le propriétaire : choisissez quelqu'un d'autre."; exit 1; }

echo "Campagne « ${NOM} » · ${CONTACTS_AVANT} contact(s)."
echo "Le script va : la confier à ${EMAIL_CIBLE%%@*}@…, relire, puis la rendre à son propriétaire d'origine et relire."
read -r -p "Tapez OUI pour continuer : " REPONSE_LOUIS
[ "$REPONSE_LOUIS" = "OUI" ] || { echo "Rien n'est écrit."; exit 0; }

CODE_1="$(ecrire "$NOM" "$CIBLE")"
IFS=$'\t' read -r _ PROPRIETAIRE_1 CONTACTS_1 <<< "$(relire)"
CODE_2="$(ecrire "$NOM" "$PROPRIETAIRE")"
IFS=$'\t' read -r NOM_3 PROPRIETAIRE_3 CONTACTS_3 <<< "$(relire)"

echo "PUT vers le collègue : ${CODE_1} · propriétaire relu : $([ "$PROPRIETAIRE_1" = "$CIBLE" ] && echo "LE COLLÈGUE" || echo "INCHANGÉ") · contacts ${CONTACTS_1}"
echo "PUT de retour       : ${CODE_2} · propriétaire relu : $([ "$PROPRIETAIRE_3" = "$PROPRIETAIRE" ] && echo "D'ORIGINE" || echo "PAS D'ORIGINE — À REMETTRE À LA MAIN") · nom $([ "$NOM_3" = "$NOM" ] && echo inchangé || echo CHANGÉ) · contacts ${CONTACTS_3}"
if [ "$PROPRIETAIRE_1" = "$CIBLE" ]; then
  echo "→ notre clé PEUT changer le propriétaire d'une campagne."
elif [ "$CODE_1" = "200" ]; then
  echo "→ Flunter a répondu 200 mais N'A RIEN CHANGÉ : la clé n'est pas celle d'un manager (changement ignoré)."
else
  echo "→ REFUSÉ (${CODE_1}) : notre clé ne peut pas changer le propriétaire."
fi
unset CLE
