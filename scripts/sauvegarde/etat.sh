#!/bin/bash
# =============================================================================
#  Où en sont les sauvegardes ?   npm run sauvegarde:etat
# =============================================================================
#  La dernière, leur nombre, la clé, la sauvegarde automatique, et les
#  dernières lignes du journal. Ne modifie rien.
# =============================================================================

source "$(dirname "${BASH_SOURCE[0]}")/commun.sh"
set +e

DOSSIER="$(dossier_sauvegardes)" || exit 1
echo "Dossier : $DOSSIER"
NB="$(lister_sauvegardes "$DOSSIER" | wc -l | tr -d ' ')"
DERNIERE="$(lister_sauvegardes "$DOSSIER" | tail -1)"
if [[ -z "$DERNIERE" ]]; then
  echo "⚠️  Aucune sauvegarde."
else
  AGE="$(age_derniere_en_heures "$DOSSIER")"
  echo "Dernière : $(basename "$DERNIERE") — il y a ${AGE} h  ($NB conservée(s), au plus $A_GARDER)"
  (( AGE >= JOURS_AVANT_RAPPEL * 24 )) && echo "⚠️  Plus de $JOURS_AVANT_RAPPEL jours : lancez npm run sauvegarde"
fi

if security find-generic-password -s "$SERVICE_TROUSSEAU" -a "$COMPTE_TROUSSEAU" >/dev/null 2>&1; then
  echo "Clé : présente dans le Trousseau."
else
  echo "⚠️  Clé : absente (npm run sauvegarde:cle)."
fi

if launchctl print "gui/$(id -u)/$ETIQUETTE_LAUNCHD" >/dev/null 2>&1; then
  echo "Sauvegarde automatique : active (launchd, $ETIQUETTE_LAUNCHD)."
else
  echo "⚠️  Sauvegarde automatique : non installée (npm run sauvegarde:installer)."
fi

if [[ -f "$JOURNAL" ]]; then
  echo; echo "Journal ($JOURNAL) :"; tail -5 "$JOURNAL"
fi
