/**
 * =============================================================================
 *  Le suivi d'un panel de prospection : codes, couleurs et numéros
 * =============================================================================
 *  Correctif « import des panels » (25/11/2026). Les panels Excel de MISTRAL
 *  et de CONSULTING portent leur suivi de deux façons :
 *
 *    · une colonne « S », à valeurs imposées (RDV, ECHANGE, CHAOTIQUE, X,
 *      EXTERNE, HS, DANGER) ;
 *    · la COULEUR DE FOND de la ligne, selon la légende du fichier — et dans
 *      le panel CONSULTING, environ 180 lignes ne sont classées QUE par elle.
 *
 *  LA COLONNE PRIME, LA COULEUR NE SERT QUE SI ELLE EST VIDE (décision de
 *  Louis du 25/11/2026). Une couleur se pose d'un clic et se recopie avec la
 *  mise en forme d'une ligne voisine ; un code se tape.
 *
 *  Tout ici est PUR : aucune base, aucun fichier. Le moteur d'import décide
 *  quand l'appliquer (règle 5 : on ne remplace pas un statut déjà travaillé).
 * =============================================================================
 */

import type { StatutContact } from "@/lib/referentiels";
import { normaliser } from "@/lib/utils";

export const CODES_SUIVI = ["RDV", "ECHANGE", "CHAOTIQUE", "X", "EXTERNE", "HS", "DANGER"] as const;
export type CodeSuivi = (typeof CODES_SUIVI)[number];

/** Étiquettes posées par l'import. Leur NOM est la clé : ne pas le changer. */
export const ETIQUETTE_EXTERNE = "Externe (prestataire chez le client)";
export const ETIQUETTE_HORS_CIBLE = "Hors cible";
/**
 * Posée sur le COMPTE quand on y a croisé un prestataire : le recours à la
 * prestation y est constaté. Le score de compte du lot D pourra la lire ; ce
 * correctif ne touche à aucun de ses fichiers.
 */
export const ETIQUETTE_PRESTATION_CONSTATEE = "Recours à la prestation constaté";

export type EffetSuivi = {
  /** Statut à poser sur un contact encore « À contacter ». */
  statut: StatutContact | null;
  /** Opposition au démarchage : définitive, posée même sur une fiche travaillée. */
  opposition: boolean;
  etiquetteContact: string | null;
  etiquetteCompte: string | null;
  /**
   * 22/12/2026 (décision de Louis) : la ligne atteste un rendez-vous. Le moteur
   * le CONSIGNE en P+ par le service ordinaire (`creerActivite`), qui range le
   * contact dans « Déjà rencontré » (règle 79) — donc hors de toute
   * prospection à froid (règle 94).
   */
  rendezVous: boolean;
  libelle: string;
};

/**
 * Ce que chaque code veut dire dans le CRM. La table est celle validée par
 * Louis le 25/11/2026 ; `libelle` reprend la légende des panels.
 */
export const EFFETS_SUIVI: Record<CodeSuivi, EffetSuivi> = {
  // 22/12/2026 (décision de Louis) : un RDV n'est plus un statut posé, c'est
  // un FAIT consigné — un P+ au nom du BM de la ligne, que le service traduit
  // lui-même en statut (« Rencontré » s'il a eu lieu, règle 85). « Intéressé »
  // n'est plus posé par l'import : il faisait doublon avec « Contacté ».
  RDV: { statut: null, opposition: false, etiquetteContact: null, etiquetteCompte: null, rendezVous: true, libelle: "Rendez-vous obtenu ou réalisé" },
  ECHANGE: { statut: "CONTACTE", opposition: false, etiquetteContact: null, etiquetteCompte: null, rendezVous: false, libelle: "Échange intéressant, à rappeler" },
  CHAOTIQUE: { statut: "CONTACTE", opposition: false, etiquetteContact: null, etiquetteCompte: null, rendezVous: false, libelle: "Échange chaotique, à rappeler quand même" },
  X: { statut: "PAS_INTERESSE", opposition: false, etiquetteContact: null, etiquetteCompte: null, rendezVous: false, libelle: "Plus rien à en tirer" },
  // Un prestataire n'est pas un décideur : son statut ne bouge pas, mais sa
  // présence dit que le compte achète de la prestation.
  EXTERNE: {
    statut: null,
    opposition: false,
    etiquetteContact: ETIQUETTE_EXTERNE,
    etiquetteCompte: ETIQUETTE_PRESTATION_CONSTATEE,
    rendezVous: false,
    libelle: "Externe (prestataire chez le client)",
  },
  HS: { statut: "PAS_INTERESSE", opposition: false, etiquetteContact: ETIQUETTE_HORS_CIBLE, etiquetteCompte: null, rendezVous: false, libelle: "Hors cible (mauvais poste ou métier)" },
  // La personne a demandé à ne plus être contactée : règle 4.
  DANGER: { statut: null, opposition: true, etiquetteContact: null, etiquetteCompte: null, rendezVous: false, libelle: "Signalement : ne pas appeler" },
};

/**
 * La légende des panels, couleur de fond (ARGB, telle qu'Excel l'écrit) →
 * code. Ce ne sont PAS des couleurs d'interface (règle 1) : ce sont des
 * identifiants lus dans un fichier. Le cyan de la « ligne sélectionnée »
 * (FF08F1FF) n'est volontairement pas ici : il ne classe rien.
 */
export const COULEURS_SUIVI: Readonly<Record<string, CodeSuivi>> = {
  FF00B0F0: "RDV",
  FF92D050: "ECHANGE",
  FFFFC000: "CHAOTIQUE",
  FFFF0000: "X",
  FFFFFF00: "EXTERNE",
  FF7030A0: "HS",
  FF002060: "DANGER",
};

export type ClassementSuivi = { code: CodeSuivi; parCouleur: boolean } | null;

/** Lit la colonne « S » : exacte, sans casse ni accent. Toute autre valeur vaut rien. */
export function lireCodeSuivi(valeur: string | null): CodeSuivi | null {
  if (!valeur) return null;
  const cle = normaliser(valeur).toUpperCase();
  return (CODES_SUIVI as readonly string[]).includes(cle) ? (cle as CodeSuivi) : null;
}

/**
 * Le classement d'une ligne : la colonne d'abord, la couleur ensuite.
 * `parCouleur` dit au compte rendu combien de lignes n'ont été classées que
 * par leur couleur — c'est la part la moins sûre, et elle doit se voir.
 */
export function classerLigne(codeColonne: string | null, couleurFond: string | null): ClassementSuivi {
  const code = lireCodeSuivi(codeColonne);
  if (code) return { code, parCouleur: false };
  const parCouleur = couleurFond ? COULEURS_SUIVI[couleurFond.toUpperCase()] : undefined;
  return parCouleur ? { code: parCouleur, parCouleur: true } : null;
}

// -----------------------------------------------------------------------------
//  La date d'un rendez-vous, lue dans le commentaire de la ligne
// -----------------------------------------------------------------------------

/**
 * La date d'un RDV écrite dans le commentaire (« RDV le 12/03/2026 », « vu le
 * 5-2-25 »), sinon `null` — l'import prend alors sa propre date.
 *
 * VIDE PLUTÔT QU'INVENTÉE (règle 3) : seule une date COMPLÈTE (jour, mois,
 * année) et réelle compte ; « 12/03 » sans année est ambigu et ne vaut rien.
 * Plusieurs dates DIFFÉRENTES dans le texte : aucune n'est sûre, rien n'est
 * retenu. Une date avant 2000 ou à plus d'un an d'ici est une faute de frappe.
 * Le rendez-vous est posé à 9 h, heure locale (on ne sait pas l'heure).
 */
export function dateDuCommentaire(texte: string | null, maintenant: Date): Date | null {
  if (!texte) return null;
  const trouvees = new Map<string, Date>();
  for (const [, j, m, a] of texte.matchAll(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/g)) {
    const jour = Number(j);
    const mois = Number(m);
    const annee = a.length === 2 ? 2000 + Number(a) : Number(a);
    const date = new Date(annee, mois - 1, jour, 9, 0, 0, 0);
    // Le 31/02 se ramènerait au 3 mars : on refuse ce que le calendrier refuse.
    if (date.getFullYear() !== annee || date.getMonth() !== mois - 1 || date.getDate() !== jour) continue;
    const dansUnAn = new Date(maintenant);
    dansUnAn.setFullYear(dansUnAn.getFullYear() + 1);
    if (annee < 2000 || date > dansUnAn) continue;
    trouvees.set(`${annee}-${mois}-${jour}`, date);
  }
  return trouvees.size === 1 ? [...trouvees.values()][0] : null;
}

// -----------------------------------------------------------------------------
//  Numéros de téléphone
// -----------------------------------------------------------------------------

export type NumerosLus = {
  /** Mobile professionnel, ou le seul numéro quand rien ne le qualifie. */
  mobile: string | null;
  mobilePerso: string | null;
  /** Ce qu'on n'a pas su ranger, gardé tel quel pour les notes. */
  autres: string[];
  /** Le « x » de FullEnrich : enrichissement tenté, aucun numéro trouvé. */
  sansResultat: boolean;
  /** Vrai si la cellule distinguait « perso » et « pro ». */
  separes: boolean;
};

const AUCUN: NumerosLus = { mobile: null, mobilePerso: null, autres: [], sansResultat: false, separes: false };

/** Un numéro plausible : au moins neuf chiffres. */
function estUnNumero(texte: string): boolean {
  return (texte.match(/\d/g) ?? []).length >= 9;
}

/**
 * Lit la cellule « ALL MOBILE PHONE NUMBERS (FULLENRICH) » telle qu'on la
 * trouve dans les panels :
 *
 *   · « x »                                → aucun numéro, enrichissement tenté ;
 *   · « 06 12 34 56 78 »                   → mobile ;
 *   · « Perso : 06… ⏎ Pro : 07… »          → mobile perso et mobile pro, séparés ;
 *   · « +336… ⏎ ⏎ +337… » (sans étiquette) → le premier en mobile, les autres
 *                                            gardés pour les notes : on ne sait
 *                                            pas lequel est le bon.
 *
 * Tout ce qui n'est pas lisible part dans `autres` : on ne jette jamais un
 * numéro, on ne l'invente pas non plus.
 */
export function lireNumeros(valeur: string | null): NumerosLus {
  if (!valeur) return AUCUN;
  const texte = valeur.trim();
  if (!texte) return AUCUN;
  if (/^x$/i.test(texte)) return { ...AUCUN, sansResultat: true };

  const morceaux = texte
    .split(/\r?\n|;|&|\s\/\s/)
    .map((morceau) => morceau.trim())
    .filter(Boolean);

  let pro: string | null = null;
  let perso: string | null = null;
  const sansEtiquette: string[] = [];
  const autres: string[] = [];

  for (const morceau of morceaux) {
    const etiquette = /^(perso(?:nnel)?|pro(?:fessionnel)?)\s*[:：-]?\s*(.*)$/i.exec(morceau);
    const numero = (etiquette ? etiquette[2] : morceau).trim();
    if (!estUnNumero(numero)) {
      // « Pro : » sans numéro derrière ne dit rien ; tout autre texte se garde.
      if (!etiquette || numero) autres.push(morceau);
      continue;
    }
    if (etiquette && /^perso/i.test(etiquette[1])) {
      if (perso) autres.push(numero);
      else perso = numero;
    } else if (etiquette) {
      if (pro) autres.push(numero);
      else pro = numero;
    } else if (!sansEtiquette.includes(numero)) {
      sansEtiquette.push(numero);
    }
  }

  const separes = perso !== null || pro !== null;
  // Sans étiquette, le premier numéro est le mobile (c'était déjà le cas avant
  // ce correctif) ; s'il y avait déjà un « pro », les numéros nus vont aux notes.
  const mobile = pro ?? sansEtiquette.shift() ?? null;
  autres.push(...sansEtiquette);

  return { mobile, mobilePerso: perso, autres, sansResultat: false, separes };
}

// -----------------------------------------------------------------------------
//  Initiales de Business Manager
// -----------------------------------------------------------------------------

/** Les lettres d'un texte, sans accent, en majuscules : « Gaëtan » → « GAETAN ». */
function lettres(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

/**
 * Vrai si `valeur` peut être les initiales de cette personne : « LDB » pour
 * Louis Dubarry, « GCH » pour Gaëtan Ch…, « JFM » pour Jean-François M….
 *
 * La règle : le début de la valeur est l'initiale du prénom (ou les
 * initiales d'un prénom composé) ; le reste COMMENCE par l'initiale du nom
 * et ses lettres suivantes s'y retrouvent DANS L'ORDRE (« DB » dans
 * « DuBarry », « CH » dans « CHevalier »). Deux à quatre lettres seulement :
 * au-delà, c'est un mot, pas des initiales.
 *
 * Ce n'est qu'une PROPOSITION pour l'écran d'import : deux personnes qui
 * correspondent, et l'on ne propose personne.
 */
export function correspondAuxInitiales(valeur: string, prenom: string, nom: string): boolean {
  const code = valeur.trim();
  if (!/^[A-Za-z]{2,4}$/.test(code)) return false;
  const v = code.toUpperCase();
  const nomLettres = lettres(nom);
  if (!nomLettres) return false;

  const partiesPrenom = prenom.split(/[\s-]+/).map(lettres).filter(Boolean);
  const prefixes = new Set([partiesPrenom.map((p) => p[0]).join(""), partiesPrenom[0]?.[0] ?? ""]);

  for (const prefixe of prefixes) {
    if (!prefixe || !v.startsWith(prefixe)) continue;
    const reste = v.slice(prefixe.length);
    if (!reste || reste[0] !== nomLettres[0]) continue;
    // Les lettres suivantes, dans l'ordre, quelque part dans le nom.
    let position = 1;
    let toutes = true;
    for (const lettre of reste.slice(1)) {
      const trouvee = nomLettres.indexOf(lettre, position);
      if (trouvee < 0) {
        toutes = false;
        break;
      }
      position = trouvee + 1;
    }
    if (toutes) return true;
  }
  return false;
}
