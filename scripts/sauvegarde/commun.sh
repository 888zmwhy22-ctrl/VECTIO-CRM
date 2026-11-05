# =============================================================================
#  Sauvegarde de la base réelle — ce que partagent les commandes
# =============================================================================
#  Chargé par `sauvegarder.sh`, `restaurer.sh`, `etat.sh`, `creer-cle.sh` et
#  `installer.sh`. Rien ne s'exécute ici : on y décrit, une fois, où sont les
#  choses et comment on chiffre.
#
#  POURQUOI DU SHELL ET NON DU TYPESCRIPT comme les autres scripts : la
#  sauvegarde automatique est lancée par launchd, le planificateur du Mac, qui
#  ne charge pas le profil du terminal. Node y est introuvable (fnm l'installe
#  dans un dossier qui change à chaque session), alors que `bash`, `openssl`,
#  `tar` et le Trousseau sont toujours là. Moins de pièces, moins de pannes à
#  trois heures du matin.
#
#  POURQUOI HORS DE L'APPLICATION : aucune tâche planifiée ne vit dans le CRM
#  (règles 16 et 20). Ce n'est pas le CRM qui se sauvegarde, c'est le Mac qui
#  sauvegarde une base.
# =============================================================================

set -euo pipefail

# launchd lance les commandes avec un PATH minimal : on y ajoute les endroits
# où Docker Desktop range sa commande.
export PATH="$HOME/.docker/bin:/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin:/usr/bin:/bin:/usr/sbin:/sbin"

DEPOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CONTENEUR="vectio-postgres"
UTILISATEUR_PG="vectio"
BASE_REELLE="vectio_reelle"
MARQUE_BASE_REELLE="VECTIO-BASE-REELLE"
DOCUMENTS_REELLE="$DEPOT/.documents-reelle"

# Combien de sauvegardes on garde. Une par jour : un mois de recul.
A_GARDER=30
# Au-delà, on prévient. Trois jours : un week-end Mac éteint ne crie pas.
JOURS_AVANT_RAPPEL=3
# En mode automatique, une sauvegarde plus récente que ceci suffit : launchd
# passe plusieurs fois par jour, on ne veut qu'une sauvegarde par jour.
HEURES_ENTRE_DEUX=20

# Le Trousseau du Mac garde la clé : jamais un fichier, jamais le dépôt
# (règle 12). Une copie vit dans le gestionnaire de mots de passe de Louis —
# sans elle, une sauvegarde est illisible si le Mac disparaît.
SERVICE_TROUSSEAU="VECTIO CRM - sauvegardes base reelle"
COMPTE_TROUSSEAU="vectio-crm"

# ⚠️ NE JAMAIS CHANGER CES DEUX RÉGLAGES : ils sont nécessaires pour RELIRE
# les sauvegardes existantes. Les changer rendrait illisibles toutes celles
# qui ont été faites avant. PBKDF2 avec 600 000 tours : ce que recommande
# l'OWASP pour dériver une clé d'un secret, et l'option est présente dans
# l'`openssl` livré avec macOS.
CHIFFREMENT=(-aes-256-cbc -pbkdf2 -iter 600000 -md sha256)

PREFIXE="vectio-reelle-"
EXTENSION=".tar.enc"
JOURNAL="$HOME/Library/Logs/vectio-crm-sauvegarde.log"
ETIQUETTE_LAUNCHD="fr.vectio.crm.sauvegarde"
PLIST="$HOME/Library/LaunchAgents/$ETIQUETTE_LAUNCHD.plist"

# --- Le dossier de destination ----------------------------------------------
# Il vient du `.env` (jamais versionné) : c'est un chemin du poste de Louis,
# qui n'a rien à faire dans le dépôt.
dossier_sauvegardes() {
  # Une variable d'environnement l'emporte sur le `.env` : c'est ainsi qu'on
  # éprouve la rotation et le rappel dans un dossier d'essai.
  local valeur="${DOSSIER_SAUVEGARDES:-}"
  [[ -z "$valeur" ]] && valeur="$(grep -E '^DOSSIER_SAUVEGARDES=' "$DEPOT/.env" 2>/dev/null | tail -1 | cut -d= -f2- || true)"
  valeur="${valeur%\"}"; valeur="${valeur#\"}"
  if [[ -z "$valeur" ]]; then
    echo "DOSSIER_SAUVEGARDES n'est pas renseigné dans .env (voir docs/EXPLOITATION.md, section 2 quinquies)." >&2
    return 1
  fi
  # Un chemin DANS le dépôt finirait un jour dans Git, chiffré ou non.
  case "$valeur/" in
    "$DEPOT"/*) echo "DOSSIER_SAUVEGARDES ne doit pas être dans le dépôt." >&2; return 1 ;;
  esac
  echo "$valeur"
}

lire_cle() {
  security find-generic-password -s "$SERVICE_TROUSSEAU" -a "$COMPTE_TROUSSEAU" -w 2>/dev/null || {
    echo "Clé de chiffrement absente du Trousseau : npm run sauvegarde:cle" >&2
    return 1
  }
}

# Les sauvegardes, de la plus ancienne à la plus récente. Le nom porte la date
# (AAAA-MM-JJ-HHMMSS) : l'ordre alphabétique EST l'ordre chronologique, et il
# ne dépend pas des dates de fichier, que OneDrive peut réécrire.
#
# ⚠️ SOUS LAUNCHD, macOS INTERDIT DE LISTER UN DOSSIER OneDrive (« Operation
# not permitted ») tout en laissant lire, écrire et supprimer un fichier dont
# on connaît le nom. Trouvé en installant l'agent : la sauvegarde automatique
# se croyait sans aucune sauvegarde, en refaisait une à chaque passage et ne
# faisait jamais tourner les anciennes. D'où cet INDEX local, qui tient les
# noms. Chaque fois que le dossier se laisse lister (une commande tapée dans
# le Terminal), l'index est réécrit d'après lui : un fichier retiré à la main
# dans OneDrive en sort, et l'index ne dérive pas. Un index PAR DOSSIER : un
# essai dans un dossier temporaire ne doit pas effacer la mémoire du vrai.
index_de() {
  echo "$HOME/Library/Application Support/VECTIO CRM/sauvegardes-$(md5 -q -s "$1").txt"
}

lister_sauvegardes() {
  local dossier="$1" liste nom INDEX
  INDEX="$(index_de "$dossier")"
  mkdir -p "$(dirname "$INDEX")"
  if liste="$(find "$dossier" -maxdepth 1 -type f -name "${PREFIXE}*${EXTENSION}" -print 2>/dev/null)"; then
    printf '%s\n' "$liste" | sed '/^$/d' | sort | while IFS= read -r chemin; do basename "$chemin"; done > "$INDEX"
  fi
  [[ -f "$INDEX" ]] || return 0
  sort -u "$INDEX" | while IFS= read -r nom; do
    [[ -n "$nom" && -f "$dossier/$nom" ]] && echo "$dossier/$nom"
  done
  return 0
}

indexer() {
  local INDEX
  INDEX="$(index_de "$1")"
  mkdir -p "$(dirname "$INDEX")"
  echo "$2" >> "$INDEX"
}

# Âge de la dernière sauvegarde, en heures (vide s'il n'y en a aucune).
age_derniere_en_heures() {
  local derniere horodatage epoque
  derniere="$(lister_sauvegardes "$1" | tail -1)"
  [[ -z "$derniere" ]] && return 0
  horodatage="$(basename "$derniere" "$EXTENSION")"; horodatage="${horodatage#"$PREFIXE"}"
  epoque="$(date -j -f "%Y-%m-%d-%H%M%S" "$horodatage" +%s 2>/dev/null)" || return 0
  echo $(( ($(date +%s) - epoque) / 3600 ))
}

journaliser() {
  echo "$(date '+%Y-%m-%d %H:%M:%S')  $*"
}

# Une notification macOS : c'est le rappel, et il passe même quand aucun
# terminal n'est ouvert.
notifier() {
  local message="${1//\"/\'}"
  osascript -e "display notification \"$message\" with title \"VECTIO CRM — sauvegarde\" sound name \"Basso\"" >/dev/null 2>&1 || true
}

# Le RAPPEL : si la dernière sauvegarde réussie a plus de 3 jours — ou s'il
# n'y en a aucune —, une notification le dit.
rappel_si_ancienne() {
  local dossier age
  dossier="$(dossier_sauvegardes 2>/dev/null)" || return 0
  age="$(age_derniere_en_heures "$dossier")"
  if [[ -z "$age" ]]; then
    notifier "Aucune sauvegarde de la base réelle n'existe encore. Lancez : npm run sauvegarde"
  elif (( age >= JOURS_AVANT_RAPPEL * 24 )); then
    notifier "Aucune sauvegarde de la base réelle depuis $(( age / 24 )) jours. Lancez : npm run sauvegarde"
  fi
}

# --- Chaque fiche document a-t-elle son fichier ? ---------------------------
# CV, dossiers de compétences, contrats, ordres de mission : la base ne garde
# qu'une CLÉ (`cleStockage`, « candidat/document.pdf »), le fichier vit à côté.
# Une sauvegarde qui aurait la fiche sans le fichier aurait l'air complète et
# ne le serait pas : on confronte donc les deux, à la sauvegarde comme à la
# restauration. Un fichier effacé par l'anonymisation (`fichierEffaceLe`)
# n'est pas attendu. Écrit `ATTENDUS PRESENTS` sur la sortie, et les clés
# manquantes sur la sortie d'erreur ; échoue s'il en manque une.
controler_documents() {
  local base="$1" dossier="$2" attendus=0 presents=0 cle
  while IFS= read -r cle; do
    [[ -z "$cle" ]] && continue
    attendus=$(( attendus + 1 ))
    if [[ -f "$dossier/$cle" ]]; then
      presents=$(( presents + 1 ))
    else
      echo "   document manquant : $cle" >&2
    fi
  done < <(docker exec "$CONTENEUR" psql -U "$UTILISATEUR_PG" -d "$base" -tAc \
    'SELECT "cleStockage" FROM documents WHERE "fichierEffaceLe" IS NULL ORDER BY 1')
  echo "$attendus $presents"
  (( attendus == presents ))
}

exiger_docker() {
  if ! docker exec "$CONTENEUR" pg_isready -U "$UTILISATEUR_PG" -q >/dev/null 2>&1; then
    echo "La base locale ne répond pas : lancez Docker Desktop, puis npm run db:local." >&2
    return 1
  fi
}

base_existe() {
  [[ "$(docker exec "$CONTENEUR" psql -U "$UTILISATEUR_PG" -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname = '$1'")" == "1" ]]
}
