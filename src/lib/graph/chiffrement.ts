/**
 * =============================================================================
 *  Chiffrement des jetons de connexion
 * =============================================================================
 *  Un jeton de rafraîchissement Microsoft vaut un mot de passe : il rouvre
 *  l'accès à une boîte mail sans rien redemander, et il est valable des mois.
 *  La règle 12 interdit les secrets en clair — y compris en base, y compris
 *  dans une sauvegarde. Une sauvegarde de base égarée ne doit pas être une
 *  sauvegarde des boîtes mail du groupe.
 *
 *  AES-256-GCM, et pas autre chose : il chiffre ET authentifie. Un octet
 *  modifié en base fait échouer le déchiffrement au lieu de rendre un jeton
 *  silencieusement faux. `node:crypto` suffit, aucune bibliothèque de plus.
 *
 *  LA CLÉ N'EST PAS DANS LE DÉPÔT. Elle vit dans `.env` sur le poste, dans
 *  Key Vault en ligne. La perdre ne perd aucune donnée métier : chacun
 *  reconnecte son compte, et rien d'autre n'est à refaire.
 * =============================================================================
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHME = "aes-256-gcm";
/** 12 octets : la taille recommandée pour GCM, et celle qu'il optimise. */
const TAILLE_VECTEUR = 12;
const TAILLE_CLE = 32;

/**
 * La clé, lue à chaque appel plutôt que mise en cache : en ligne, Key Vault la
 * fournit par la configuration, et une rotation ne doit pas demander un
 * redémarrage.
 */
function cle(): Buffer {
  const brute = process.env.CLE_CHIFFREMENT_JETONS;
  if (!brute) {
    throw new Error(
      "CLE_CHIFFREMENT_JETONS est absente : la connexion Microsoft ne peut pas stocker ses jetons. Voir docs/EXPLOITATION.md, section 2 bis, étape D.",
    );
  }

  const clef = Buffer.from(brute, "base64");
  if (clef.length !== TAILLE_CLE) {
    throw new Error(
      `CLE_CHIFFREMENT_JETONS doit faire ${TAILLE_CLE} octets en base64 (elle en fait ${clef.length}).`,
    );
  }
  return clef;
}

/**
 * Chiffre un secret. Le résultat contient tout ce qu'il faut pour le relire :
 * vecteur d'initialisation, marque d'authentification et texte chiffré,
 * séparés par des points — rien d'autre à stocker à côté.
 */
export function chiffrer(secret: string): string {
  const vecteur = randomBytes(TAILLE_VECTEUR);
  const chiffreur = createCipheriv(ALGORITHME, cle(), vecteur);
  const chiffre = Buffer.concat([chiffreur.update(secret, "utf8"), chiffreur.final()]);

  return [
    vecteur.toString("base64"),
    chiffreur.getAuthTag().toString("base64"),
    chiffre.toString("base64"),
  ].join(".");
}

/**
 * Déchiffre un secret, ou `null` si c'est impossible.
 *
 * POURQUOI `null` PLUTÔT QU'UNE EXCEPTION : un jeton illisible — clé changée,
 * ligne abîmée — n'est pas une panne du CRM, c'est une connexion à refaire.
 * L'écran doit proposer « reconnectez votre compte », pas une erreur 500.
 */
export function dechiffrer(enveloppe: string): string | null {
  const [vecteur, marque, chiffre] = enveloppe.split(".");
  if (!vecteur || !marque || !chiffre) return null;

  try {
    const dechiffreur = createDecipheriv(ALGORITHME, cle(), Buffer.from(vecteur, "base64"));
    dechiffreur.setAuthTag(Buffer.from(marque, "base64"));

    return Buffer.concat([
      dechiffreur.update(Buffer.from(chiffre, "base64")),
      dechiffreur.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
