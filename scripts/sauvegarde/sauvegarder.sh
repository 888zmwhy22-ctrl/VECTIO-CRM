#!/bin/bash
# =============================================================================
#  Sauvegarde chiffrée de la base RÉELLE du poste
# =============================================================================
#  À la main :          npm run sauvegarde
#  Automatiquement :    par launchd (npm run sauvegarde:installer), avec
#                       l'option --si-necessaire
#
#  Ce que contient une sauvegarde — UN fichier, chiffré :
#    - base.dump    l'export complet de `vectio_reelle` (pg_dump, format
#                   « custom », celui que pg_restore relit) ;
#    - documents/   les CV et pièces déposés sur la base réelle
#                   (`.documents-reelle`), qui ne sont pas dans la base.
#
#  Le fichier n'existe JAMAIS en clair sur le disque : l'export sort du
#  conteneur, passe par tar puis par openssl, et n'est écrit qu'une fois
#  chiffré. Il est ensuite RELU — déchiffré et ouvert par pg_restore — avant
#  d'être gardé : une sauvegarde qu'on n'a jamais relue n'en est pas une.
#
#  Puis la ROTATION : on garde les 30 plus récentes, et on n'efface que des
#  fichiers dont le nom suit exactement notre modèle. Le dossier est partagé
#  sur OneDrive : rien d'autre n'y est touché.
#
#  Puis le RAPPEL : si la dernière sauvegarde réussie a plus de 3 jours, une
#  notification le dit — à chaque passage de launchd, jusqu'à ce que ce soit
#  réparé.
# =============================================================================

source "$(dirname "${BASH_SOURCE[0]}")/commun.sh"

SI_NECESSAIRE=false
[[ "${1:-}" == "--si-necessaire" ]] && SI_NECESSAIRE=true

# Une sauvegarde automatique qui échoue ne doit pas échouer EN SILENCE : tout
# échec passe par ici, qui notifie puis vérifie s'il faut aussi rappeler.
echec() {
  journaliser "ÉCHEC : $1"
  echo "❌ $1" >&2
  notifier "Sauvegarde impossible : $1"
  rappel_si_ancienne
  exit 1
}

DOSSIER="$(dossier_sauvegardes)" || echec "dossier de sauvegarde non configuré."
[[ -d "$DOSSIER" ]] || echec "le dossier de sauvegarde est introuvable : $DOSSIER (OneDrive est-il ouvert ?)"

if $SI_NECESSAIRE; then
  AGE="$(age_derniere_en_heures "$DOSSIER")"
  if [[ -n "$AGE" ]] && (( AGE < HEURES_ENTRE_DEUX )); then
    journaliser "Dernière sauvegarde il y a ${AGE} h : rien à faire."
    exit 0
  fi
fi

exiger_docker 2>/dev/null || echec "Docker ou la base locale ne répond pas."
base_existe "$BASE_REELLE" || echec "la base $BASE_REELLE n'existe pas sur ce poste."
CLE="$(lire_cle)" || echec "clé de chiffrement absente du Trousseau (npm run sauvegarde:cle)."
export CLE_SAUVEGARDE="$CLE"

NOM="${PREFIXE}$(date +%Y-%m-%d-%H%M%S)${EXTENSION}"
FINAL="$DOSSIER/$NOM"
PARTIEL="$FINAL.partiel"
# Dossier de travail privé : il ne reçoit que l'export, le temps de l'assembler
# avec les documents. Effacé quoi qu'il arrive.
TRAVAIL="$(mktemp -d)"
chmod 700 "$TRAVAIL"
trap 'rm -rf "${TRAVAIL:?}"; rm -f "${PARTIEL:?}"' EXIT

journaliser "Sauvegarde de $BASE_REELLE vers $FINAL"

# L'export sort par la sortie standard : pas de fichier dans le conteneur.
docker exec "$CONTENEUR" pg_dump -U "$UTILISATEUR_PG" --format=custom "$BASE_REELLE" \
  > "$TRAVAIL/base.dump" || echec "pg_dump a échoué."
mkdir "$TRAVAIL/documents"
if [[ -d "$DOCUMENTS_REELLE" ]]; then
  cp -R "$DOCUMENTS_REELLE/." "$TRAVAIL/documents/"
fi

# Les documents de l'archive, confrontés aux fiches de la base. Un fichier
# manquant n'arrête PAS la sauvegarde — le refuser ne le ferait pas
# réapparaître, et l'on perdrait aussi la base —, mais il est notifié.
if COMPTE_DOCS="$(controler_documents "$BASE_REELLE" "$TRAVAIL/documents")"; then
  journaliser "Documents : ${COMPTE_DOCS% *} fiche(s), ${COMPTE_DOCS#* } fichier(s) dans la sauvegarde."
else
  journaliser "ATTENTION : ${COMPTE_DOCS% *} fiche(s) document mais ${COMPTE_DOCS#* } fichier(s) seulement."
  notifier "Sauvegarde faite, mais des documents manquent dans .documents-reelle (voir le journal)."
fi

tar -C "$TRAVAIL" -cf - base.dump documents \
  | openssl enc -e "${CHIFFREMENT[@]}" -salt -pass env:CLE_SAUVEGARDE -out "$PARTIEL" \
  || echec "le chiffrement a échoué."

# --- Relecture : déchiffrer, ouvrir l'archive, faire lister l'export --------
openssl enc -d "${CHIFFREMENT[@]}" -pass env:CLE_SAUVEGARDE -in "$PARTIEL" \
  | tar -xOf - base.dump \
  | docker exec -i "$CONTENEUR" pg_restore --list > /dev/null \
  || echec "la sauvegarde produite ne se relit pas : elle n'a pas été gardée."

mv "$PARTIEL" "$FINAL"
indexer "$DOSSIER" "$NOM"
TAILLE="$(du -h "$FINAL" | cut -f1 | tr -d ' ')"
journaliser "OK : $NOM ($TAILLE), relue avec succès, ${COMPTE_DOCS#* }/${COMPTE_DOCS% *} document(s)."
echo "✅ Sauvegarde chiffrée : $FINAL ($TAILLE)"

# --- Rotation : les 30 plus récentes ----------------------------------------
# ⚠️ macOS marque chaque fichier OneDrive avec l'application qui l'a créé
# (attribut `com.apple.macl`). Une sauvegarde faite depuis le Terminal ne peut
# donc PAS être supprimée par la sauvegarde automatique — l'inverse, si. Un
# refus n'est pas un échec : le fichier est gardé, le journal le dit, et le
# prochain `npm run sauvegarde` tapé à la main le retirera.
TOUTES=()
while IFS= read -r f; do TOUTES+=("$f"); done < <(lister_sauvegardes "$DOSSIER")
EN_TROP=$(( ${#TOUTES[@]} - A_GARDER ))
RETIREES=0
for (( i = 0; i < EN_TROP; i++ )); do
  if rm -f -- "${TOUTES[$i]}" 2>/dev/null; then
    RETIREES=$(( RETIREES + 1 ))
    journaliser "Rotation : $(basename "${TOUTES[$i]}") retirée."
  else
    journaliser "Rotation : $(basename "${TOUTES[$i]}") gardée (faite depuis le Terminal, macOS refuse à la sauvegarde automatique de la retirer)."
  fi
done
echo "   $(( ${#TOUTES[@]} - RETIREES )) sauvegarde(s) conservée(s) (au plus $A_GARDER)."
