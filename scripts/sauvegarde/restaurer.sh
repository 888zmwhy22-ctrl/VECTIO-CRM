#!/bin/bash
# =============================================================================
#  Restaurer une sauvegarde chiffrée dans une base du poste
# =============================================================================
#  npm run restaurer -- <fichier.tar.enc> <base-cible>
#  npm run restaurer -- <fichier.tar.enc> vectio_reelle --mettre-de-cote
#
#  ON NE RESTAURE JAMAIS PAR-DESSUS UNE BASE : la cible doit ne pas exister,
#  et la commande la crée. Pour remplacer la base réelle (abîmée, effacée par
#  erreur), `--mettre-de-cote` RENOMME d'abord l'actuelle en
#  `vectio_reelle_avant_AAAAMMJJ_HHMM` : rien n'est supprimé, on peut revenir
#  en arrière. La place libérée, la sauvegarde y est restaurée et reçoit la
#  marque de la base réelle.
#
#  Les documents de la sauvegarde ne sont recopiés que vers la base réelle
#  (`.documents-reelle`), et seulement si ce dossier n'existe pas ou est vide :
#  sinon ils restent dans la sauvegarde, et la commande le dit.
#
#  La clé est lue dans le Trousseau. Sur un autre poste (Mac perdu), la
#  commande la demande : c'est la copie du gestionnaire de mots de passe.
#
#  Le jour J (mise en ligne), la base ne se restaure PAS par cette commande
#  mais vers Azure : docs/EXPLOITATION.md, section 3, étape 8.
# =============================================================================

source "$(dirname "${BASH_SOURCE[0]}")/commun.sh"

FICHIER="${1:-}"
CIBLE="${2:-}"
METTRE_DE_COTE=false
[[ "${3:-}" == "--mettre-de-cote" ]] && METTRE_DE_COTE=true

if [[ -z "$FICHIER" || -z "$CIBLE" ]]; then
  echo "Usage : npm run restaurer -- <fichier.tar.enc> <base-cible> [--mettre-de-cote]" >&2
  exit 1
fi
[[ -f "$FICHIER" ]] || { echo "Fichier introuvable : $FICHIER" >&2; exit 1; }
# Le nom de la base entre dans des commandes SQL : on n'accepte que des
# lettres minuscules, des chiffres et le tiret bas.
[[ "$CIBLE" =~ ^[a-z][a-z0-9_]{0,62}$ ]] || { echo "Nom de base invalide : $CIBLE" >&2; exit 1; }

exiger_docker

if base_existe "$CIBLE"; then
  if $METTRE_DE_COTE; then
    DE_COTE="${CIBLE}_avant_$(date +%Y%m%d_%H%M)"
    echo "La base $CIBLE est mise de côté sous le nom $DE_COTE (rien n'est supprimé)."
    # Une base ne se renomme que si personne n'y est connecté.
    docker exec "$CONTENEUR" psql -U "$UTILISATEUR_PG" -d postgres -v ON_ERROR_STOP=1 -qc \
      "ALTER DATABASE \"$CIBLE\" RENAME TO \"$DE_COTE\"" \
      || { echo "Renommage impossible : arrêtez npm run dev (Ctrl+C) et fermez Prisma Studio, puis relancez." >&2; exit 1; }
  else
    echo "La base $CIBLE existe déjà. On ne restaure jamais par-dessus une base." >&2
    echo "Choisissez un autre nom, ou ajoutez --mettre-de-cote pour la renommer d'abord." >&2
    exit 1
  fi
fi

if CLE="$(lire_cle 2>/dev/null)"; then :; else
  read -r -s -p "Clé de chiffrement (copie du gestionnaire de mots de passe) : " CLE; echo
fi
export CLE_SAUVEGARDE="$CLE"

TRAVAIL="$(mktemp -d)"
chmod 700 "$TRAVAIL"
trap 'rm -rf "${TRAVAIL:?}"' EXIT

echo "Déchiffrement…"
openssl enc -d "${CHIFFREMENT[@]}" -pass env:CLE_SAUVEGARDE -in "$FICHIER" | tar -C "$TRAVAIL" -xf - \
  || { echo "Déchiffrement impossible : mauvaise clé, ou fichier abîmé." >&2; exit 1; }

docker exec "$CONTENEUR" psql -U "$UTILISATEUR_PG" -d postgres -v ON_ERROR_STOP=1 -qc "CREATE DATABASE \"$CIBLE\""
echo "Restauration dans ${CIBLE}…"
# `--no-owner --no-privileges` : la sauvegarde ne dépend pas des comptes de la
# base d'origine. `--exit-on-error` : une restauration à moitié faite qui se
# dirait réussie serait le pire des résultats.
docker exec -i "$CONTENEUR" pg_restore -U "$UTILISATEUR_PG" -d "$CIBLE" \
  --no-owner --no-privileges --exit-on-error < "$TRAVAIL/base.dump"

# Chaque fiche document de la base restaurée retrouve-t-elle son fichier dans
# la sauvegarde ? C'est ici qu'on le sait, pour TOUTE cible — une base d'essai
# comprise, où les fichiers ne sont pas recopiés.
if COMPTE_DOCS="$(controler_documents "$CIBLE" "$TRAVAIL/documents")"; then
  echo "Documents : ${COMPTE_DOCS% *} fiche(s), chacune retrouve son fichier dans la sauvegarde."
else
  echo "⚠️  Documents : ${COMPTE_DOCS% *} fiche(s), ${COMPTE_DOCS#* } fichier(s) seulement (liste ci-dessus)."
fi

if [[ "$CIBLE" == "$BASE_REELLE" ]]; then
  docker exec "$CONTENEUR" psql -U "$UTILISATEUR_PG" -d postgres -qc \
    "COMMENT ON DATABASE \"$CIBLE\" IS '$MARQUE_BASE_REELLE'"
  NB_DOCS="$(find "$TRAVAIL/documents" -type f | wc -l | tr -d ' ')"
  if (( NB_DOCS > 0 )); then
    if [[ -z "$(ls -A "$DOCUMENTS_REELLE" 2>/dev/null)" ]]; then
      mkdir -p "$DOCUMENTS_REELLE" && cp -R "$TRAVAIL/documents/." "$DOCUMENTS_REELLE/"
      echo "$NB_DOCS document(s) recopié(s) dans .documents-reelle."
    else
      echo "⚠️  .documents-reelle n'est pas vide : les $NB_DOCS document(s) de la sauvegarde n'y ont pas été recopiés."
    fi
  fi
fi

echo
echo "✅ Restauration terminée dans $CIBLE. Ce qu'elle contient :"
docker exec "$CONTENEUR" psql -U "$UTILISATEUR_PG" -d "$CIBLE" -c \
  "SELECT (SELECT count(*) FROM utilisateurs) AS utilisateurs,
          (SELECT count(*) FROM comptes)      AS comptes,
          (SELECT count(*) FROM contacts)     AS contacts,
          (SELECT count(*) FROM besoins)      AS besoins,
          (SELECT count(*) FROM _prisma_migrations) AS migrations"
