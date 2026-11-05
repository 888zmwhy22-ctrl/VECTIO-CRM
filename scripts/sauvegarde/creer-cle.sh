#!/bin/bash
# =============================================================================
#  La clé de chiffrement des sauvegardes — créée UNE fois
# =============================================================================
#  npm run sauvegarde:cle             crée la clé, la range dans le Trousseau,
#                                     la place dans le presse-papiers
#  npm run sauvegarde:cle -- --copier recopie la clé existante dans le
#                                     presse-papiers (pour le gestionnaire)
#
#  LA CLÉ N'EST JAMAIS AFFICHÉE, ni écrite dans un fichier : elle va du
#  Trousseau au presse-papiers, et Louis la colle lui-même dans son
#  gestionnaire de mots de passe. Un terminal garde son historique ; une
#  conversation avec un assistant aussi.
#
#  ELLE NE S'ÉCRASE JAMAIS. Remplacer la clé rendrait illisibles toutes les
#  sauvegardes déjà faites : la commande refuse si une clé existe, et il n'y a
#  pas d'option pour passer outre.
# =============================================================================

source "$(dirname "${BASH_SOURCE[0]}")/commun.sh"

if security find-generic-password -s "$SERVICE_TROUSSEAU" -a "$COMPTE_TROUSSEAU" >/dev/null 2>&1; then
  if [[ "${1:-}" == "--copier" ]]; then
    lire_cle | tr -d '\n' | pbcopy
    echo "📋 Clé copiée dans le presse-papiers. Collez-la dans votre gestionnaire de mots de passe,"
    echo "   puis copiez autre chose pour la retirer du presse-papiers."
    exit 0
  fi
  echo "La clé existe déjà dans le Trousseau. Elle n'est jamais remplacée : les sauvegardes"
  echo "existantes deviendraient illisibles. Pour la recopier :  npm run sauvegarde:cle -- --copier"
  exit 0
fi

# 32 octets aléatoires : la force de la clé ne dépend pas d'un mot choisi.
CLE="$(openssl rand -base64 32)"
# `-T /usr/bin/security` : la commande `security`, celle qu'appelle la
# sauvegarde automatique, peut la lire sans faire surgir de fenêtre.
security add-generic-password -s "$SERVICE_TROUSSEAU" -a "$COMPTE_TROUSSEAU" \
  -l "$SERVICE_TROUSSEAU" -T /usr/bin/security -w "$CLE"
printf '%s' "$CLE" | pbcopy
unset CLE

cat <<'TEXTE'
✅ Clé créée et rangée dans le Trousseau du Mac (« VECTIO CRM - sauvegardes base reelle »).

📋 Elle est dans votre presse-papiers. MAINTENANT :
   1. ouvrez votre gestionnaire de mots de passe ;
   2. créez une entrée « VECTIO CRM — clé des sauvegardes » et collez-y la clé ;
   3. copiez n'importe quel autre texte pour la retirer du presse-papiers.

   Sans cette copie, si ce Mac est perdu, AUCUNE sauvegarde ne pourra être relue.
TEXTE
