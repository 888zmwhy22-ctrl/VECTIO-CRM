# Autorités de certification de la base

Supabase signe les certificats de ses bases avec **sa propre autorité**, que
Node ne connaît pas. Plutôt que de couper la vérification du certificat — ce
qui laisserait n'importe qui se faire passer pour la base —, on l'ajoute à
celles que Node connaît, par un réglage d'App Service :
`NODE_EXTRA_CA_CERTS=/home/site/wwwroot/certificats/supabase-racine.crt`
(`infra/modules/site.bicep`). Le code ne sait pas qui héberge la base
(règle 13).

- `supabase-racine.crt` : l'autorité racine de Supabase, téléchargée depuis
  l'écran du projet (*Database → Settings → SSL Configuration → Download
  certificate*). **Un certificat d'autorité est public** : ce n'est pas un
  secret, il a sa place dans le dépôt. « Supabase Root 2021 CA », ajouté le
  25/11/2026, **valable jusqu'au 26/04/2031** ; empreinte SHA-256
  `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.

Ce dossier est copié dans le paquet livré par `deploiement.yml`, et
`infra/scripts/verifier-la-base-supabase.sh` vérifie, depuis Cloud Shell,
que le serveur présente bien un certificat signé par cette autorité.

Le jour du retour sur PostgreSQL Azure (`baseAzure = true`), le réglage
n'est plus posé : le serveur Azure est signé par une autorité publique.
