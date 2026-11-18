#!/usr/bin/env bash
# =============================================================================
#  Une mise en production part-elle à cette heure-ci ? (règle 40, choix B)
# =============================================================================
#  Rythme décidé le 18/11/2026 : une mise en production par semaine, HORS
#  HEURES DE BUREAU (du lundi au vendredi, de 8 h à 19 h, heure de Paris), sauf
#  correction urgente. Une livraison qui se passe mal en pleine journée coupe
#  l'équipe au travail ; le soir, on a le temps de revenir en arrière.
#
#  Lancé par le workflow « Mise en production » AVANT toute autre étape. Sort
#  en 0 si l'on peut partir, en 1 sinon, avec la raison.
#
#  Entrées (variables d'environnement) :
#    URGENCE  « true » si la case « Correction urgente » est cochée ;
#    RETOUR   le commit demandé : non vide, c'est un RETOUR ARRIÈRE, qui part
#             à toute heure — il rend ce qui tournait déjà, et c'est une panne ;
#    JOUR     1 (lundi) à 7 (dimanche) — par défaut, maintenant à Paris ;
#    HEURE    0 à 23 — par défaut, maintenant à Paris.
#  JOUR et HEURE ne servent qu'aux tests (`tests/mise-en-ligne.test.ts`).
#
#  Les jours fériés ne sont pas reconnus : un lundi de Pâques compte comme un
#  jour de bureau, et il suffit de cocher la case.
# =============================================================================
set -euo pipefail

URGENCE="${URGENCE:-false}"
RETOUR="${RETOUR:-}"
JOUR="${JOUR:-$(TZ=Europe/Paris date +%u)}"
HEURE="$((10#${HEURE:-$(TZ=Europe/Paris date +%H)}))"

if [ -n "${RETOUR}" ]; then
  echo "::notice::Retour arrière vers ${RETOUR} : il part à toute heure."
  exit 0
fi

if [ "${JOUR}" -ge 6 ] || [ "${HEURE}" -lt 8 ] || [ "${HEURE}" -ge 19 ]; then
  echo "Hors heures de bureau : la mise en production peut partir."
  exit 0
fi

if [ "${URGENCE}" = "true" ]; then
  echo "::warning::Correction urgente : mise en production pendant les heures de bureau, à la demande."
  exit 0
fi

echo "::error::Heures de bureau (du lundi au vendredi, de 8 h à 19 h) : la mise en production attend le soir ou le week-end. Pour une correction urgente, relancez en cochant « Correction urgente » (docs/EXPLOITATION.md, section 4)."
exit 1
