/**
 * =============================================================================
 *  Le son des célébrations (lot K, décision de Louis du 08/12/2026)
 * =============================================================================
 *  Un MP3 court par événement, cinq secondes au plus. LA DURÉE SE MESURE ICI,
 *  sur les trames du fichier, jamais d'après ce que dit le navigateur : une
 *  donnée entrante se revalide côté serveur (règle 3), et un poids ne dit pas
 *  une durée (un MP3 à 32 kbit/s tient une minute dans 240 Ko).
 *
 *  LE FICHIER DOIT ÊTRE UN MP3 DE BOUT EN BOUT : une étiquette ID3 en tête,
 *  puis des trames MPEG « Layer III » qui s'enchaînent exactement, puis au
 *  plus une étiquette de fin. Ce qui reste au-delà — un programme collé à la
 *  suite, un autre format renommé — fait REFUSER le fichier.
 *
 *  Fonctions pures, sans Next ni base : testées telles quelles.
 * =============================================================================
 */

/** Cinq secondes, plus une tolérance de 100 ms : les encodeurs ajoutent leur propre silence de bord. */
export const DUREE_MAX_SON_MS = 5000;
const TOLERANCE_MS = 100;

/** 512 Ko : cinq secondes à 320 kbit/s pèsent 200 Ko. */
export const TAILLE_MAX_SON = 512 * 1024;

export const ACCEPTE_SON = ".mp3,audio/mpeg";

/** Débits Layer III, en kbit/s : MPEG-1, puis MPEG-2 et 2.5. L'indice 0 (« libre ») et 15 sont refusés. */
const DEBITS_MPEG1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const DEBITS_MPEG2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const FREQUENCES: Record<number, readonly number[]> = {
  3: [44100, 48000, 32000], // MPEG-1
  2: [22050, 24000, 16000], // MPEG-2
  0: [11025, 12000, 8000], // MPEG-2.5
};

type Trame = { longueur: number; echantillons: number; frequence: number };

/** L'en-tête d'une trame Layer III à cette position, ou `null`. */
function lireTrame(octets: Uint8Array, position: number): Trame | null {
  if (position + 4 > octets.length) return null;
  const [a, b, c] = [octets[position], octets[position + 1], octets[position + 2]];
  if (a !== 0xff || (b & 0xe0) !== 0xe0) return null;
  const version = (b >> 3) & 0b11; // 1 = réservé
  const couche = (b >> 1) & 0b11; // 01 = Layer III
  if (version === 1 || couche !== 0b01) return null;
  const indiceDebit = c >> 4;
  const indiceFrequence = (c >> 2) & 0b11;
  if (indiceDebit === 0 || indiceDebit === 15 || indiceFrequence === 3) return null;
  const mpeg1 = version === 3;
  const debit = (mpeg1 ? DEBITS_MPEG1 : DEBITS_MPEG2)[indiceDebit] * 1000;
  const frequence = FREQUENCES[version][indiceFrequence];
  const bourrage = (c >> 1) & 1;
  const longueur = Math.floor(((mpeg1 ? 144 : 72) * debit) / frequence) + bourrage;
  return { longueur, echantillons: mpeg1 ? 1152 : 576, frequence };
}

/** La taille d'une étiquette ID3v2 en tête (0 s'il n'y en a pas). */
function tailleId3(octets: Uint8Array): number {
  if (octets.length < 10 || octets[0] !== 0x49 || octets[1] !== 0x44 || octets[2] !== 0x33) return 0;
  // Taille « synchsafe » : 7 bits utiles par octet.
  const taille = ((octets[6] & 0x7f) << 21) | ((octets[7] & 0x7f) << 14) | ((octets[8] & 0x7f) << 7) | (octets[9] & 0x7f);
  const pied = octets[5] & 0x10 ? 10 : 0;
  return 10 + taille + pied;
}

/**
 * La durée d'un MP3, en millisecondes, mesurée trame par trame — ou `null`
 * si le contenu n'est pas un MP3 de bout en bout.
 */
export function dureeMp3Ms(octets: Uint8Array): number | null {
  let position = tailleId3(octets);
  let secondes = 0;
  let trames = 0;
  while (position < octets.length) {
    const trame = lireTrame(octets, position);
    if (!trame) break;
    // Une dernière trame tronquée compte pour ce qu'elle contient : rien.
    if (position + trame.longueur > octets.length) break;
    secondes += trame.echantillons / trame.frequence;
    trames += 1;
    position += trame.longueur;
  }
  if (trames === 0) return null;
  // Au-delà des trames : au plus une étiquette ID3v1 (128 octets, « TAG »)
  // ou les restes d'une trame coupée. Plus d'un kilo-octet de « reste », et
  // quelque chose d'autre se cache derrière le son : refusé.
  if (octets.length - position > 1024) return null;
  return Math.round(secondes * 1000);
}

export type SonVerifie = { nom: string; typeMime: "audio/mpeg"; tailleOctets: number; dureeMs: number; contenu: Uint8Array };

/** Le contrôle du dépôt : format, poids, durée. Un refus dit quoi changer. */
export function verifierSonAnimation(fichier: {
  nom: string;
  tailleOctets: number;
  contenu: Uint8Array;
}): { ok: true; son: SonVerifie } | { ok: false; message: string } {
  const nom = fichier.nom.trim();
  if (!nom || fichier.contenu.length === 0) return { ok: false, message: "Choisissez un fichier MP3." };
  if (!nom.toLowerCase().endsWith(".mp3")) return { ok: false, message: "Le son doit être un fichier MP3." };
  if (fichier.contenu.length > TAILLE_MAX_SON) {
    return { ok: false, message: `Ce son pèse plus de ${TAILLE_MAX_SON / 1024} Ko : un son de cinq secondes pèse bien moins.` };
  }
  const dureeMs = dureeMp3Ms(fichier.contenu);
  if (dureeMs === null) return { ok: false, message: "Ce fichier n'est pas un MP3 lisible." };
  if (dureeMs > DUREE_MAX_SON_MS + TOLERANCE_MS) {
    return { ok: false, message: `Ce son dure ${formaterDuree(dureeMs)} : cinq secondes au plus.` };
  }
  return { ok: true, son: { nom, typeMime: "audio/mpeg", tailleOctets: fichier.contenu.length, dureeMs, contenu: fichier.contenu } };
}

/** « 4,2 s » */
export function formaterDuree(dureeMs: number): string {
  return `${(Math.round(dureeMs / 100) / 10).toLocaleString("fr-FR")} s`;
}
