/**
 * =============================================================================
 *  Flunter — quel numéro part, et pourquoi un contact ne part pas
 * =============================================================================
 *  Correctif du 14/12/2026 (décision de Louis) : Flunter n'appelle que des
 *  numéros FRANÇAIS, au format E.164 (« +33612345678 »). Un numéro étranger,
 *  ou un numéro sans indicatif clair, RESTE sur la fiche — c'est une donnée
 *  du contact, le CRM ne la touche pas — mais il ne part pas : le contact est
 *  écarté de l'envoi et NOMMÉ avec sa raison (règle 26). L'écart se décide
 *  ici, au moment de l'envoi, sur le numéro normalisé (`cleTelephone`).
 *
 *  Fonction PURE : ni base ni réseau, testée seule.
 * =============================================================================
 */

import { cleTelephone } from "@/lib/dedoublonnage";

/** Un numéro français complet : +33, puis neuf chiffres sans zéro de tête. */
const FRANCAIS_E164 = /^\+33[1-9]\d{8}$/;

export const MOTIF_SANS_NUMERO = "Aucun numéro de téléphone lisible.";
export const MOTIF_NUMERO_NON_VALIDE = "Numéro non valide (incomplet ou sans indicatif clair) : il reste sur la fiche, à corriger.";

/**
 * Les indicatifs pays à DEUX chiffres (plan de l'UIT) ; 1 et 7 en ont un, tous
 * les autres trois. Sans cette liste, « +49 151… » se lirait « +491 ».
 */
const INDICATIFS_A_DEUX_CHIFFRES = new Set([
  "20", "27", "30", "31", "32", "33", "34", "36", "39", "40", "41", "43", "44", "45", "46", "47", "48", "49",
  "51", "52", "53", "54", "55", "56", "57", "58", "60", "61", "62", "63", "64", "65", "66",
  "81", "82", "84", "86", "90", "91", "92", "93", "94", "95", "98",
]);

/** L'indicatif d'un numéro international (« +49 »). */
export function indicatifDe(cle: string): string {
  const chiffres = cle.replace(/\D/g, "");
  if (/^[17]/.test(chiffres)) return `+${chiffres[0]}`;
  if (INDICATIFS_A_DEUX_CHIFFRES.has(chiffres.slice(0, 2))) return `+${chiffres.slice(0, 2)}`;
  return `+${chiffres.slice(0, 3)}`;
}

/** « Numéro étranger (+49) » : l'indicatif seul, jamais le numéro entier. */
export function motifNumeroEtranger(cle: string): string {
  return `Numéro étranger (${indicatifDe(cle)}) : Flunter n'appelle que des numéros français. Il reste sur la fiche.`;
}

export type NumeroFlunter = { numero: string } | { motif: string };

/**
 * Le numéro à envoyer : le premier numéro FRANÇAIS valide, dans l'ordre où le
 * mode appel compose — mobile, téléphone, mobile personnel. Sinon, la raison
 * pour laquelle le contact ne part pas : un numéro étranger d'abord (il est
 * lisible, on sait dire pourquoi), puis un numéro illisible, puis aucun.
 */
export function numeroPourFlunter(contact: {
  mobile: string | null;
  telephone: string | null;
  mobilePerso: string | null;
}): NumeroFlunter {
  const saisis = [contact.mobile, contact.telephone, contact.mobilePerso].filter(
    (valeur): valeur is string => typeof valeur === "string" && valeur.trim() !== "",
  );
  const cles = saisis.map(cleTelephone);
  const francais = cles.find((cle): cle is string => cle !== null && FRANCAIS_E164.test(cle));
  if (francais) return { numero: francais };

  const etranger = cles.find((cle): cle is string => cle !== null && cle.startsWith("+") && !cle.startsWith("+33"));
  if (etranger) return { motif: motifNumeroEtranger(etranger) };
  if (saisis.length > 0) return { motif: MOTIF_NUMERO_NON_VALIDE };
  return { motif: MOTIF_SANS_NUMERO };
}
