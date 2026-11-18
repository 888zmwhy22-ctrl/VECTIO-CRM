/**
 * =============================================================================
 *  Connexion à la base de données
 * =============================================================================
 *  Point d'entrée unique de l'application vers PostgreSQL. Tout le code lit et
 *  écrit à travers ce `db` : personne n'ouvre sa propre connexion.
 *
 *  POURQUOI UN SINGLETON MÉMORISÉ SUR `globalThis` : en développement, Next
 *  recharge les modules à chaque sauvegarde. Sans cette mémorisation, chaque
 *  rechargement créerait un nouveau pool de connexions, et la base finirait
 *  par les refuser.
 *
 *  Le réglage du client (moteur, pool, TLS) vit dans `client-prisma.ts`, qui
 *  sert aussi aux scripts d'administration.
 * =============================================================================
 */

import { creerClientPrisma } from "@/lib/client-prisma";

type ClientPrisma = ReturnType<typeof creerClientPrisma>;

const globalPourPrisma = globalThis as unknown as {
  prisma: ClientPrisma | undefined;
};

/**
 * LE CLIENT N'EST CRÉÉ QU'À SA PREMIÈRE UTILISATION (lot 3b). `next build`
 * charge le code de chaque route pour l'analyser, sans faire une seule
 * requête : un client créé au chargement exigeait donc `DATABASE_URL` pour
 * CONSTRUIRE, ce qui obligeait à donner l'adresse de la base — un secret — à
 * l'étape de construction. Désormais la construction n'en a pas besoin, et
 * une requête sans adresse échoue toujours, avec le même message clair
 * (`creerClientPrisma`).
 */
function clientReel(): ClientPrisma {
  if (!globalPourPrisma.prisma) {
    const client = creerClientPrisma();
    // En production le module n'est chargé qu'une fois ; la mémorisation sur
    // `globalThis` ne sert qu'au rechargement à chaud du développement, mais
    // elle ne coûte rien ailleurs.
    globalPourPrisma.prisma = client;
  }
  return globalPourPrisma.prisma;
}

/**
 * Le `db` de toute l'application : il se comporte exactement comme le client
 * Prisma (mêmes modèles, mêmes `$transaction`, `$queryRaw`…), qu'il relaie au
 * premier appel. Les méthodes sont liées au vrai client, pour que leur `this`
 * soit le bon.
 */
export const db = new Proxy({} as ClientPrisma, {
  get(_cible, propriete) {
    const reel = clientReel();
    const valeur = Reflect.get(reel, propriete, reel);
    return typeof valeur === "function" ? valeur.bind(reel) : valeur;
  },
});
