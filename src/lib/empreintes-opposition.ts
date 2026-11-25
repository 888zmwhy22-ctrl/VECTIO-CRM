/**
 * =============================================================================
 *  Empreintes de la liste d'opposition (lot I6, règle 4)
 * =============================================================================
 *  Quand un contact opposé au démarchage est anonymisé, ses coordonnées
 *  disparaissent. Sans trace, le prochain fichier importé le ferait renaître
 *  — et on l'appellerait de nouveau, ce que la règle 4 interdit. On garde donc
 *  une EMPREINTE de chacune de ses coordonnées, et rien d'autre.
 *
 *  HMAC-SHA256 AVEC UNE CLÉ SECRÈTE, PAS UN SHA-256 SIMPLE (décision de Louis
 *  du 26/11/2026) : il n'existe qu'environ cent millions de numéros mobiles
 *  français, et un SHA-256 simple se retrouve en les essayant tous en
 *  quelques secondes. Sans la clé, une empreinte HMAC ne se retrouve pas.
 *
 *  LA CLÉ : `CLE_EMPREINTES_OPPOSITION`, 32 octets en base64. Dans le `.env`
 *  du poste, dans le coffre de CHAQUE environnement en ligne (secret
 *  `cle-empreintes-opposition`, posé par `infra/scripts/poser-les-secrets.sh`),
 *  jamais dans le dépôt. `docs/EXPLOITATION.md` dit comment la créer.
 *
 *  SI ELLE CHANGE, les empreintes déjà posées ne correspondent plus à rien :
 *  la liste deviendrait MUETTE, et les personnes opposées reviendraient par
 *  le premier import. C'est pourquoi chaque empreinte porte l'identifiant de
 *  la clé qui l'a calculée (`identifiantDeCle`) : une clé différente se VOIT,
 *  et imports, créations et anonymisations REFUSENT tant que la bonne clé
 *  n'est pas remise. Une clé perdue ne se remplace pas : les valeurs d'origine
 *  n'existent plus nulle part.
 *
 *  Fonctions pures (la clé se lit dans l'environnement à chaque appel, comme
 *  `src/lib/graph/chiffrement.ts`, pour qu'une rotation de coffre ne demande
 *  pas de redémarrage).
 * =============================================================================
 */

import { createHmac } from "node:crypto";
import { cleEmail, cleLinkedin, cleNom, cleTelephone } from "@/lib/dedoublonnage";
import type { NatureEmpreinte } from "@/lib/referentiels";

const TAILLE_CLE = 32;

/** La clé, ou `null` si elle n'est pas configurée. Lève si elle est mal formée. */
export function cleEmpreintes(): Buffer | null {
  const brute = process.env.CLE_EMPREINTES_OPPOSITION;
  if (!brute) return null;
  const cle = Buffer.from(brute, "base64");
  if (cle.length !== TAILLE_CLE) {
    throw new Error(
      `CLE_EMPREINTES_OPPOSITION doit faire ${TAILLE_CLE} octets en base64 (elle en fait ${cle.length}).`,
    );
  }
  return cle;
}

/**
 * Identifiant court et NON SECRET d'une clé : la reconnaître sans la
 * révéler. C'est lui qui fait qu'une clé changée se voit.
 */
export function identifiantDeCle(cle: Buffer): string {
  return createHmac("sha256", cle).update("vectio-crm:identifiant-de-cle").digest("hex").slice(0, 12);
}

/**
 * L'empreinte d'une valeur DÉJÀ NORMALISÉE. La nature entre dans le calcul :
 * un identifiant LinkedIn fait de chiffres ne doit pas ressembler à un
 * téléphone.
 */
export function empreinte(cle: Buffer, nature: NatureEmpreinte, valeur: string): string {
  return createHmac("sha256", cle).update(`${nature}:${valeur}`).digest("hex");
}

export type CoordonneesPourOpposition = {
  email?: string | null;
  emailPerso?: string | null;
  telephone?: string | null;
  mobile?: string | null;
  mobilePerso?: string | null;
  linkedinUrl?: string | null;
  /**
   * Le nom DANS SON ENTREPRISE : la seule chose que l'on sache d'un ancien
   * manager cité par un candidat. Sans compte, un nom seul ne désigne
   * personne (deux homonymes existent partout) : il n'est pas retenu.
   */
  prenom?: string | null;
  nom?: string | null;
  compteId?: string | null;
};

/**
 * Les valeurs normalisées dont on calcule l'empreinte — la même
 * normalisation que le dédoublonnage, pour que « Jean.Dupont@X.FR » et
 * « jean.dupont@x.fr », « 06 12 34 56 78 » et « +33612345678 », ou un lien
 * LinkedIn avec ou sans paramètres désignent la même personne :
 *   - email : en minuscules, sans espaces ni « mailto: » ;
 *   - téléphone : au format international (+33 pour la France) ;
 *   - LinkedIn : l'identifiant du profil, sans paramètres ni barre finale ;
 *   - nom : ses mots sans accents ni majuscules, triés, précédés du compte.
 */
export function valeursNormalisees(
  coordonnees: CoordonneesPourOpposition,
): { nature: NatureEmpreinte; valeur: string }[] {
  const valeurs = new Map<string, { nature: NatureEmpreinte; valeur: string }>();
  const ajouter = (nature: NatureEmpreinte, valeur: string | null) => {
    if (valeur) valeurs.set(`${nature}:${valeur}`, { nature, valeur });
  };
  ajouter("EMAIL", cleEmail(coordonnees.email));
  ajouter("EMAIL", cleEmail(coordonnees.emailPerso));
  ajouter("TELEPHONE", cleTelephone(coordonnees.telephone));
  ajouter("TELEPHONE", cleTelephone(coordonnees.mobile));
  ajouter("TELEPHONE", cleTelephone(coordonnees.mobilePerso));
  ajouter("LINKEDIN", cleLinkedin(coordonnees.linkedinUrl));
  const nom = cleNom(coordonnees.prenom, coordonnees.nom);
  if (coordonnees.compteId && nom) ajouter("NOM_COMPTE", `${coordonnees.compteId}:${nom}`);
  return [...valeurs.values()];
}

/** Les empreintes de toutes les coordonnées d'une personne. */
export function empreintesDe(
  cle: Buffer,
  coordonnees: CoordonneesPourOpposition,
): { nature: NatureEmpreinte; empreinte: string }[] {
  return valeursNormalisees(coordonnees).map(({ nature, valeur }) => ({
    nature,
    empreinte: empreinte(cle, nature, valeur),
  }));
}
