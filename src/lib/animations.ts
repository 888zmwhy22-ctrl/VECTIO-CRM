/**
 * =============================================================================
 *  Les animations (lot G) — ce qui se juge sans base ni écran
 * =============================================================================
 *  Décision de Louis du 08/12/2026 : une image, un GIF ou une courte vidéo
 *  MP4, déposés dans Administration › Animations et montrés à un R+, à un D+
 *  et à l'ouverture d'un compte.
 *
 *  LE FICHIER EST CONTRÔLÉ PAR SON CONTENU, pas par son nom : la signature des
 *  premiers octets doit être celle du format annoncé, et un programme déguisé
 *  est refusé (`refusExecutable`, le contrôle commun des dépôts, audit I4).
 *  Une animation n'est PAS un document : elle ne va pas dans SharePoint et ne
 *  passe donc pas par `verifierFichierDocument`, qui refuse tout en production
 *  tant que SharePoint n'est pas branché.
 *
 *  LE POIDS EST BORNÉ ET AFFICHÉ (« taille limitée, poids affiché ») : une
 *  animation se télécharge à chaque écran connecté au moment de l'annonce.
 *
 *  Ce fichier ne dépend ni de Next.js ni de la base : l'écran l'importe.
 * =============================================================================
 */

import { refusExecutable } from "@/lib/contenu-fichier";

/** Le poids maximal d'une animation : 5 Mo. */
export const TAILLE_MAX_ANIMATION = 5 * 1024 * 1024;

type Format = { mime: string; anime: boolean; signature: (octets: Uint8Array) => boolean };

const commencePar = (octets: Uint8Array, attendus: number[], decalage = 0) =>
  attendus.every((octet, rang) => octets[decalage + rang] === octet);

/** Les formats acceptés, par extension. `anime` : ce qui bouge, que « réduire les animations » masque. */
export const FORMATS_ANIMATION: Record<string, Format> = {
  ".png": { mime: "image/png", anime: false, signature: (o) => commencePar(o, [0x89, 0x50, 0x4e, 0x47]) },
  ".jpg": { mime: "image/jpeg", anime: false, signature: (o) => commencePar(o, [0xff, 0xd8, 0xff]) },
  ".jpeg": { mime: "image/jpeg", anime: false, signature: (o) => commencePar(o, [0xff, 0xd8, 0xff]) },
  ".gif": { mime: "image/gif", anime: true, signature: (o) => commencePar(o, [0x47, 0x49, 0x46, 0x38]) },
  // Un WebP peut être animé : on le traite comme tel, par prudence.
  ".webp": {
    mime: "image/webp",
    anime: true,
    signature: (o) => commencePar(o, [0x52, 0x49, 0x46, 0x46]) && commencePar(o, [0x57, 0x45, 0x42, 0x50], 8),
  },
  // MP4 : la boîte « ftyp » commence au quatrième octet.
  ".mp4": { mime: "video/mp4", anime: true, signature: (o) => commencePar(o, [0x66, 0x74, 0x79, 0x70], 4) },
};

export const EXTENSIONS_ANIMATION = Object.keys(FORMATS_ANIMATION);

/** Ce qu'accepte le sélecteur de fichier de l'écran. */
export const ACCEPTE_ANIMATION = EXTENSIONS_ANIMATION.join(",");

/** Un type MIME qui bouge (GIF, WebP, vidéo) : masqué quand on a demandé moins d'animations. */
export function typeAnime(typeMime: string): boolean {
  return Object.values(FORMATS_ANIMATION).some((format) => format.mime === typeMime && format.anime);
}

export const estUneVideo = (typeMime: string) => typeMime.startsWith("video/");

/** « 840 Ko », « 2,4 Mo » : le poids tel qu'on le lit. */
export function formaterPoids(octets: number): string {
  if (octets < 1024 * 1024) return `${Math.max(1, Math.round(octets / 1024))} Ko`;
  return `${(octets / (1024 * 1024)).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
}

export type MediaVerifie = { nom: string; typeMime: string; tailleOctets: number; contenu: Uint8Array };

/** Le contrôle d'un fichier reçu : taille, format, signature, programme déguisé. Rien n'est écrit. */
export function verifierMediaAnimation(fichier: {
  nom: string;
  tailleOctets: number;
  contenu: Uint8Array;
}): { ok: true; media: MediaVerifie } | { ok: false; message: string } {
  if (fichier.tailleOctets === 0) return { ok: false, message: "Aucun fichier sélectionné." };
  if (fichier.tailleOctets > TAILLE_MAX_ANIMATION) {
    return {
      ok: false,
      message: `Le fichier pèse ${formaterPoids(fichier.tailleOctets)} : une animation ne dépasse pas ${formaterPoids(TAILLE_MAX_ANIMATION)}.`,
    };
  }
  const point = fichier.nom.lastIndexOf(".");
  const extension = point >= 0 ? fichier.nom.slice(point).toLowerCase() : "";
  const format = FORMATS_ANIMATION[extension];
  if (!format) {
    return { ok: false, message: `Format non accepté. Formats possibles : ${EXTENSIONS_ANIMATION.join(", ")}.` };
  }
  const executable = refusExecutable(fichier.contenu);
  if (executable) return { ok: false, message: executable };
  if (!format.signature(fichier.contenu)) {
    return { ok: false, message: `Ce fichier n'est pas un vrai « ${extension} » : son contenu ne correspond pas à son extension.` };
  }
  const nom = fichier.nom.split(/[\\/]/).pop() ?? fichier.nom;
  return { ok: true, media: { nom, typeMime: format.mime, tailleOctets: fichier.tailleOctets, contenu: fichier.contenu } };
}

/** Ce que le gabarit passe aux écrans : l'animation de chaque événement, sans son contenu. */
export type AnimationActive = { id: string; typeMime: string };
export type AnimationsActives = Partial<Record<EvenementCelebre | "OUVERTURE_COMPTE", AnimationActive>>;

/** Lot K : le son de chaque événement, sans son contenu. */
export type SonsActifs = Partial<Record<EvenementCelebre | "OUVERTURE_COMPTE", { id: string }>>;

/** L'adresse d'un média, servie par `/animations/[id]`. */
export const adresseAnimation = (id: string) => `/animations/${id}`;

/** L'adresse d'un son, servie par `/animations/son/[id]` (lot K). */
export const adresseSon = (id: string) => `/animations/son/${id}`;

/**
 * Lot K : combien de temps durent les deux grandes célébrations. Le R+ cinq
 * secondes ; l'ouverture de compte, le sommet, huit.
 */
export const DUREE_RPLUS_MS = 5000;
export const DUREE_OUVERTURE_MS = 8000;

/** L'événement de fenêtre par lequel un R+ ou un D+ demande son animation. */
export const EVENEMENT_CELEBRATION = "vectio:celebration";

/** Les gestes qui se célèbrent chez leur auteur ; l'ouverture de compte a son annonce (règle 30). */
export type EvenementCelebre = "R_PLUS" | "D_PLUS" | "RT" | "RH_PLUS" | "PALIER_CONSULTANTS";

/**
 * Où et combien de temps : les petits gestes dans le coin, les grands au
 * centre. Le R+ n'est plus ici depuis le lot K : il a sa propre annonce,
 * diffusée à toute l'équipe (`AnnonceRPlus`) ; ses valeurs restent pour un
 * `celebrer` qui le demanderait encore, et qui ne montrerait rien.
 */
export const PRESENTATION_CELEBRATION: Record<EvenementCelebre, { enCoin: boolean; dureeMs: number }> = {
  RT: { enCoin: true, dureeMs: 4000 },
  R_PLUS: { enCoin: false, dureeMs: DUREE_RPLUS_MS },
  D_PLUS: { enCoin: false, dureeMs: 5000 },
  RH_PLUS: { enCoin: false, dureeMs: 5000 },
  PALIER_CONSULTANTS: { enCoin: false, dureeMs: 6000 },
};

/**
 * Le palier atteint par un D+ (lot I) : le multiple de `pas` que le nombre de
 * consultants SIMULTANÉMENT en mission atteint POUR LA PREMIÈRE FOIS grâce à
 * cette mission — comparé avec et sans elle, sur `premiersPaliers` (le calcul
 * du variable, lot B). Un palier est dû à cette mission s'il n'existerait pas
 * sans elle, ou seulement plus tard — ET s'il tombe le jour où elle démarre :
 * une mission démarrée il y a un mois ne « fait » pas le palier qu'une autre
 * vient d'atteindre. `null` : aucun.
 */
export function palierNouveau(
  avec: readonly { seuil: number; jour: string }[],
  sans: readonly { seuil: number; jour: string }[],
  jourDuDemarrage: string,
): number | null {
  const sansElle = new Map(sans.map((palier) => [palier.seuil, palier.jour]));
  const nouveaux = avec
    .filter((palier) => palier.jour === jourDuDemarrage && sansElle.get(palier.seuil) !== palier.jour)
    .map((palier) => palier.seuil);
  return nouveaux.length > 0 ? Math.max(...nouveaux) : null;
}

export type Celebration = { evenement: EvenementCelebre; titre: string; detail: string | null };

export function celebrer(celebration: Celebration) {
  window.dispatchEvent(new CustomEvent(EVENEMENT_CELEBRATION, { detail: celebration }));
}
