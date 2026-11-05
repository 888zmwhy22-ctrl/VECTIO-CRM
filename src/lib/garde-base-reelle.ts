/**
 * =============================================================================
 *  Garde-fou : « cette base est-elle la base RÉELLE ? » — la question au serveur
 * =============================================================================
 *  `garde-base-locale.ts` lit l'ADRESSE. C'est nécessaire, et insuffisant :
 *  une adresse sans nom de base laisse le pilote prendre `PGDATABASE`, et une
 *  base renommée ne s'appelle plus `vectio_reelle`. Ici, on se connecte et on
 *  demande au serveur deux choses qu'aucune adresse ne peut travestir : le nom
 *  de la base qu'il sert (`current_database()`) et la marque posée dessus à sa
 *  création (`COMMENT ON DATABASE`, voir `MARQUE_BASE_REELLE`).
 *
 *  Chaque commande qui détruit ou fabrique des données appelle
 *  `exigerBaseJetable` avant d'écrire quoi que ce soit : `db:seed`,
 *  `db:reset`, `db:vider`, `test:import`, `test:ecrans`. Les tests, eux,
 *  vérifient la même chose dans `tests/preparation-globale.ts`.
 *
 *  L'import du client est RELATIF, comme dans `client-prisma.ts` : ce fichier
 *  est chargé par des scripts `tsx` et par la préparation des tests.
 * =============================================================================
 */

import { creerClientPrisma } from "./client-prisma";
import {
  exigerBaseLocale,
  natureDeLaBase,
  refusBaseReelle,
  type NatureDeBase,
} from "./garde-base-locale";

export type IdentiteDeBase = { nom: string; commentaire: string | null; nature: NatureDeBase };

/** Le minimum d'un client Prisma dont on a besoin : une requête SQL brute. */
type ClientSql = { $queryRawUnsafe<T>(requete: string): Promise<T> };

/**
 * Le nom de la base que le serveur sert À CETTE CONNEXION, et la marque
 * qu'elle porte. La requête est fixe, sans aucun paramètre : rien d'extérieur
 * n'y entre.
 */
export async function lireIdentiteDeLaBase(client: ClientSql): Promise<IdentiteDeBase> {
  const [ligne] = await client.$queryRawUnsafe<{ nom: string; commentaire: string | null }[]>(
    `SELECT current_database() AS nom,
            shobj_description(d.oid, 'pg_database') AS commentaire
       FROM pg_database d
      WHERE d.datname = current_database()`,
  );
  return { ...ligne, nature: natureDeLaBase(ligne.nom, ligne.commentaire) };
}

/**
 * Interrompt la commande si la base n'est pas jetable : distante, ou réelle
 * d'après son adresse, ou réelle d'après le serveur lui-même.
 *
 * Il n'y a AUCUN paramètre pour passer outre, et c'est délibéré (voir
 * `refusBaseReelle`). La connexion ouverte ici est refermée avant de rendre la
 * main : le script ouvre ensuite la sienne, avec ses propres réglages.
 */
export async function exigerBaseJetable(
  commande: string,
  url: string | undefined = process.env.DATABASE_URL,
): Promise<void> {
  exigerBaseLocale(commande, url);

  const client = creerClientPrisma(url);
  try {
    const identite = await lireIdentiteDeLaBase(client);
    if (identite.nature === "reelle") throw new Error(refusBaseReelle(commande));
  } finally {
    await client.$disconnect();
  }
}
