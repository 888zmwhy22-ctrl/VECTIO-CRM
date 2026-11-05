#!/bin/bash
# =============================================================================
#  Sauvegarde automatique quotidienne — l'agent launchd du Mac
# =============================================================================
#  npm run sauvegarde:installer              installe (ou réinstalle)
#  npm run sauvegarde:installer -- --retirer  désinstalle
#
#  launchd est le planificateur intégré à macOS. L'agent lance
#  `sauvegarder.sh --si-necessaire` à l'ouverture de session, puis à 9 h 30,
#  13 h et 18 h. Si le Mac dormait à l'heure dite, launchd rattrape le passage
#  au réveil ; s'il était éteint, c'est l'ouverture de session qui rattrape.
#  « Si nécessaire » : une sauvegarde de moins de 20 heures suffit — on en
#  obtient UNE par jour, et chaque passage revérifie l'âge de la dernière pour
#  le rappel des 3 jours.
#
#  Le fichier de l'agent est écrit dans ~/Library/LaunchAgents, hors du
#  dépôt : il contient le chemin du dépôt sur CE Mac.
# =============================================================================

source "$(dirname "${BASH_SOURCE[0]}")/commun.sh"

DOMAINE="gui/$(id -u)"
launchctl bootout "$DOMAINE/$ETIQUETTE_LAUNCHD" 2>/dev/null || true

if [[ "${1:-}" == "--retirer" ]]; then
  rm -f "$PLIST"
  echo "Sauvegarde automatique retirée."
  exit 0
fi

dossier_sauvegardes >/dev/null
mkdir -p "$(dirname "$PLIST")" "$(dirname "$JOURNAL")"

passage() {
  printf '    <dict><key>Hour</key><integer>%s</integer><key>Minute</key><integer>%s</integer></dict>\n' "$1" "$2"
}

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$ETIQUETTE_LAUNCHD</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>$DEPOT/scripts/sauvegarde/sauvegarder.sh</string>
    <string>--si-necessaire</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>StartCalendarInterval</key>
  <array>
$(passage 9 30)
$(passage 13 0)
$(passage 18 0)
  </array>
  <key>StandardOutPath</key><string>$JOURNAL</string>
  <key>StandardErrorPath</key><string>$JOURNAL</string>
</dict>
</plist>
PLIST

plutil -lint "$PLIST" >/dev/null
launchctl bootstrap "$DOMAINE" "$PLIST"
echo "✅ Sauvegarde automatique installée : à l'ouverture de session, puis à 9 h 30, 13 h et 18 h."
echo "   Journal : $JOURNAL"
