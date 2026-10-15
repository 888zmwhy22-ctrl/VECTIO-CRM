/**
 * =============================================================================
 *  Outils partagés par les tests
 * =============================================================================
 *  Les entrées sont volontairement MINIMALES : seuls les champs obligatoires
 *  sont fournis. C'est ainsi que l'API et le serveur MCP appelleront les
 *  services, sans formulaire pour envoyer chaque champ vide.
 * =============================================================================
 */

import { db } from "@/lib/db";
import type { Contexte } from "@/lib/services/contexte";
import type { ResultatService } from "@/lib/services/contexte";

let compteur = 0;

/** Suffixe unique, pour que deux créations dans un même test ne se heurtent pas. */
function unique(): string {
  compteur += 1;
  return `${Date.now()}-${compteur}`;
}

export async function creerUtilisateur(role = "COMMERCIAL") {
  return db.utilisateur.create({
    data: { email: `bm-${unique()}@vectio.test`, prenom: "Alex", nom: "Martin", role },
  });
}

/**
 * Contexte d'appel d'un service.
 *
 * Le rôle par défaut est ADMIN, volontairement : les tests de règles métier
 * (archivage, journal, RGPD, doublons) ne doivent pas échouer pour une
 * question de droits, qui n'est pas leur sujet. Les droits ont leurs propres
 * tests, où le rôle est toujours explicite — voir `tests/services/droits.test.ts`.
 */
export function contexteDe(
  utilisateurId: string | null,
  surcharge: Partial<Contexte> = {},
): Contexte {
  return {
    utilisateurId,
    role: "ADMIN",
    entite: "mistral",
    origine: "INTERFACE",
    ...surcharge,
  };
}

export async function creerCompte(nom = "Banque Exemple") {
  return db.compte.create({ data: { nom } });
}

export async function creerContact(donnees: { email?: string; optOut?: boolean } = {}) {
  return db.contact.create({
    data: { prenom: "Camille", nom: "Rivière", ...donnees },
  });
}

/**
 * Extrait les données d'un résultat réussi, ou fait échouer le test avec le
 * message du service — bien plus parlant qu'un « undefined » trois lignes
 * plus loin.
 */
export function attendreReussite<T>(resultat: ResultatService<T>): T {
  if (!resultat.succes) {
    throw new Error(
      `Échec inattendu : ${resultat.message} ${JSON.stringify(resultat.erreurs ?? {})}`,
    );
  }
  return resultat.donnees;
}

/** Extrait un échec, ou fait échouer le test si le service a accepté. */
export function attendreEchec<T>(resultat: ResultatService<T>) {
  if (resultat.succes) throw new Error("Le service a accepté une entrée qu'il devait refuser.");
  return resultat;
}
