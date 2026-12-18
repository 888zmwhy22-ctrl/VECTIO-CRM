/**
 * =============================================================================
 *  Le nom d'un candidat, lu dans le NOM DU FICHIER de son CV (18/12/2026)
 * =============================================================================
 *  Lot « Import CV robuste » : le nom d'un fichier est la donnée la plus sûre
 *  d'un paquet de CV — c'est celui que l'équipe a tapé en le rangeant, selon
 *  la convention « NOM(S) Prénom.ext ». Le texte d'un CV, lui, se trompe :
 *  « Centres d'intérêt », « Connaissances techniques » ont été pris pour des
 *  noms au premier import. Le nom du fichier passe donc EN PREMIER, le texte
 *  ne sert que de secours.
 *
 *  Fonctions PURES, sans IA ni réseau (règle 23) :
 *    · un mot tout en MAJUSCULES est le nom de famille, où qu'il soit ;
 *    · sinon, si le texte du CV a lu les MÊMES mots, son ordre fait foi
 *      (« CV_Zoé_Connue.pdf » et « Zoé CONNUE » en tête du CV) ;
 *    · sinon la convention : le dernier mot est le prénom, le reste le nom.
 *  Les mots parasites (« CV », « 2024 », « (1) », « copie »…) sont retirés.
 *  Moins de deux mots, plus de cinq, ou un intitulé de poste : aucun nom.
 * =============================================================================
 */

import { capitaliser, PAS_UN_NOM } from "@/lib/cv/extraction";
import { normaliser } from "@/lib/utils";

export type NomLu = { prenom: string; nom: string };

/** Les mots d'un nom de fichier qui ne sont jamais un nom de personne. */
const MOTS_PARASITES = new Set([
  "cv",
  "curriculum",
  "vitae",
  "resume",
  "dossier",
  "dc",
  "competences",
  "profil",
  "profile",
  "linkedin",
  "copie",
  "copy",
  "final",
  "version",
  "vf",
  "fr",
  "en",
  "francais",
  "anglais",
  "english",
  "french",
  "maj",
  "nouveau",
  "new",
  "et",
]);

/** Les particules gardées quand elles sont collées au nom (« DE LA FONTAINE »). */
const PARTICULES = new Set(["de", "du", "des", "le", "la", "d", "van", "von", "der", "den", "di", "da", "dos", "el", "al", "ben"]);

const enMajuscules = (mot: string) => mot.length > 1 && mot === mot.toUpperCase() && mot !== mot.toLowerCase();

/** Le nom du fichier, sans dossier ni extension, en NFC (macOS envoie du NFD). */
function racineDuFichier(nomFichier: string): string {
  const base = nomFichier.normalize("NFC").split(/[\\/]/).pop() ?? "";
  return base.replace(/\.[a-z0-9]{1,5}$/i, "");
}

/** Les mots porteurs d'un nom de fichier, dans l'ordre. */
function motsDuFichier(nomFichier: string): string[] {
  const racine = racineDuFichier(nomFichier)
    // « (1) », « [copie] » : ce qu'un système de fichiers ajoute.
    .replace(/[([{][^)\]}]*[)\]}]/g, " ")
    .replace(/[_.,;+]+/g, " ")
    // Un tiret ENTOURÉ d'espaces sépare ; collé, il relie (« Jean-Pierre »).
    .replace(/\s-\s|^-|-$/g, " ");
  const mots = racine.split(/\s+/).filter(Boolean);
  const gardes: string[] = [];
  for (const [rang, mot] of mots.entries()) {
    if (!/^[\p{L}][\p{L}'’-]*$/u.test(mot)) continue; // chiffres, dates, « v2 »
    const cle = normaliser(mot);
    if (/^v\d+$/.test(cle)) continue;
    // Une particule se garde dans un nom (« DE LA FONTAINE Jean », « Jean de
    // la Fontaine ») : en majuscules, ou après un mot gardé — jamais seule en
    // tête ni en dernier (« CV de Jean Dupont »).
    if (PARTICULES.has(cle)) {
      if (rang < mots.length - 1 && (enMajuscules(mot) || gardes.length > 0)) gardes.push(mot);
      continue;
    }
    if (MOTS_PARASITES.has(cle)) continue;
    gardes.push(mot);
  }
  return gardes;
}

/**
 * Prénom et nom lus dans le nom du fichier, ou `null` s'il ne dit rien.
 * `luDansLeTexte` (facultatif) : le nom que la lecture du CV a trouvé ; s'il
 * porte EXACTEMENT les mêmes mots, son découpage prénom / nom fait foi.
 */
export function nomDuFichier(nomFichier: string, luDansLeTexte?: { prenom?: string | null; nom?: string | null } | null): NomLu | null {
  const mots = motsDuFichier(nomFichier);
  if (mots.length < 2 || mots.length > 5) return null;
  // Un intitulé (« Ingénieur DevOps.pdf ») n'est pas un nom : même vocabulaire
  // que la lecture du texte.
  if (PAS_UN_NOM.test(normaliser(mots.join(" ")))) return null;

  const majuscules = mots.filter(enMajuscules);
  if (majuscules.length > 0 && majuscules.length < mots.length) {
    return {
      prenom: capitaliser(mots.filter((mot) => !enMajuscules(mot)).join(" ")),
      nom: capitaliser(majuscules.join(" ")),
    };
  }

  if (luDansLeTexte?.prenom && luDansLeTexte.nom) {
    const duTexte = cleDeNom(`${luDansLeTexte.prenom} ${luDansLeTexte.nom}`);
    if (duTexte === cleDeNom(mots.join(" "))) {
      const cle = new Set(normaliser(luDansLeTexte.prenom).split(/[\s'’-]+/));
      const prenom = mots.filter((mot) => cle.has(normaliser(mot)));
      const nom = mots.filter((mot) => !cle.has(normaliser(mot)));
      if (prenom.length > 0 && nom.length > 0) return { prenom: capitaliser(prenom.join(" ")), nom: capitaliser(nom.join(" ")) };
    }
  }

  // La convention de l'équipe : « NOM(S) Prénom ».
  return { prenom: capitaliser(mots[mots.length - 1]), nom: capitaliser(mots.slice(0, -1).join(" ")) };
}

/** Les mots d'un nom, sans accents ni casse, triés : l'ordre ne compte pas. */
function cleDeNom(texte: string): string {
  return normaliser(texte)
    .split(/[\s'’-]+/)
    .filter(Boolean)
    .sort()
    .join(" ");
}

/**
 * Deux noms désignent-ils la même personne ? Vrai dès qu'ils partagent un mot
 * (sans accents ni casse) : « Jean-Pierre Dupont » et « Dupont JP » aussi.
 * C'est le garde-fou de la réparation : un nom qui partage un mot avec celui
 * du fichier a pu être tapé, on n'y touche pas ; « Centres d'intérêt » face à
 * « Dupont Jean » n'en partage aucun, c'est une mauvaise lecture.
 */
export function nomsConcordent(a: { prenom?: string | null; nom?: string | null }, b: NomLu): boolean {
  const mots = (nom: { prenom?: string | null; nom?: string | null }) =>
    new Set(
      normaliser(`${nom.prenom ?? ""} ${nom.nom ?? ""}`)
        .split(/[\s'’-]+/)
        .filter((mot) => mot.length > 1),
    );
  const deB = mots(b);
  return [...mots(a)].some((mot) => deB.has(mot));
}

/** Les écritures possibles d'un même nom de fichier en base (NFC ou NFD selon le navigateur). */
export function variantesDuNomDeFichier(nomFichier: string): string[] {
  const base = (nomFichier.split(/[\\/]/).pop() ?? nomFichier).slice(0, 200);
  return [...new Set([base, base.normalize("NFC"), base.normalize("NFD")])];
}
