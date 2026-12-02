/**
 * =============================================================================
 *  Lire un export PDF LinkedIn (lot « Pré-remplissage »)
 * =============================================================================
 *  « Plus › Enregistrer au format PDF » sur un profil LinkedIn produit un
 *  document de forme FIXE, en français comme en anglais : une colonne
 *  (coordonnées, principales compétences, langues, certifications), puis le
 *  nom, le titre du profil, le lieu, et les rubriques Résumé, Expérience,
 *  Formation. Le texte qu'on en tire suit cet ordre — vérifié le 02/12/2026
 *  sur deux exports réels (FR et EN) du profil de Louis, qui ne sont PAS dans
 *  le dépôt : les tests utilisent un profil inventé de même forme.
 *
 *  FONCTION PURE, sans IA ni réseau (règle 23) : du texte entre, des champs
 *  PROPOSÉS sortent, que l'écran laisse corriger avant tout enregistrement.
 *
 *  DEUX PIÈGES DE LA MISE EN PAGE, appris sur les exports réels :
 *    - une adresse trop longue pour la colonne est COUPÉE en deux lignes
 *      (« louis.dubarry@vectio-consul » / « ting.com ») : les éléments de la
 *      colonne se recollent avant d'être lus ;
 *    - plusieurs postes dans la même entreprise sont REGROUPÉS sous son nom,
 *      avec la durée totale (« ALTEN » / « 2 ans 8 mois »), et les postes
 *      suivants n'en répètent pas le nom. La durée totale dit jusqu'où
 *      remonte le groupe : un poste qui commence avant n'en fait pas partie.
 * =============================================================================
 */

import { cleLinkedin, cleTelephone, cleEmail } from "@/lib/dedoublonnage";
import { normaliser } from "@/lib/utils";
import {
  lireDuree,
  lirePeriode,
  moisDe,
  moisDuRang,
  rangMois,
  versTexteMois,
  type Mois,
} from "@/lib/cv/periodes-cv";

/** Une expérience lue, telle qu'elle sera PROPOSÉE à l'écran. */
export type ExperienceLue = {
  entreprise: string;
  role: string | null;
  /** « AAAA-MM ». */
  debut: string | null;
  /** « AAAA-MM », vide si en cours. */
  fin: string | null;
  enCours: boolean;
  /**
   * Vrai pour ce qui vient d'un CV classique, où la mise en page est libre :
   * l'écran la marque « à vérifier ». Un export LinkedIn a une forme fixe.
   */
  aVerifier: boolean;
};

export type ProfilLinkedin = {
  prenom: string | null;
  nom: string | null;
  email: string | null;
  telephone: string | null;
  linkedinUrl: string | null;
  /** Le titre du profil (« Data Engineer chez X »). */
  titre: string | null;
  /** Le lieu affiché sous le titre (« Lyon, Auvergne-Rhône-Alpes, France »). */
  localisation: string | null;
  /** Les « Principales compétences » déclarées, telles qu'écrites. */
  competences: string[];
  experiences: ExperienceLue[];
};

// -----------------------------------------------------------------------------
//  Les rubriques
// -----------------------------------------------------------------------------

const RUBRIQUES_COLONNE = [
  "coordonnees",
  "contact",
  "principales competences",
  "top skills",
  "langues",
  "languages",
  "certifications",
  "honors-awards",
  "distinctions",
  "prix et distinctions",
  "publications",
  "patents",
  "brevets",
];
const RUBRIQUES_COORDONNEES = ["coordonnees", "contact"];
const RUBRIQUES_COMPETENCES = ["principales competences", "top skills"];
const RUBRIQUES_PRINCIPALES = ["resume", "summary", "experience", "formation", "education"];
const RUBRIQUES_EXPERIENCE = ["experience"];
const RUBRIQUES_APRES_EXPERIENCE = ["formation", "education", "benevolat", "volunteer experience"];

function rubrique(ligne: string): string {
  return normaliser(ligne);
}

/** « Page 1 of 3 », « Page 2 sur 3 » : le pied de page coupe une expérience en deux. */
const PIED_DE_PAGE = /^page \d+ (?:of|sur|de) \d+$/;

/** Les entités HTML que l'export laisse dans le résumé (« &amp; »). */
function decoderEntites(texte: string): string {
  return texte
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function lignesDe(texte: string): string[] {
  return decoderEntites(texte)
    .split(/\r?\n/)
    .map((ligne) => ligne.replace(/\s+/g, " ").trim())
    .filter((ligne) => ligne !== "" && !PIED_DE_PAGE.test(normaliser(ligne)));
}

/**
 * Est-ce un export LinkedIn ? Trois signes ensemble : la rubrique des
 * coordonnées en tête, une adresse de profil suivie de « (LinkedIn) », et la
 * rubrique Expérience ou Formation. Un CV qui cite son profil LinkedIn n'a
 * pas les trois.
 */
export function estExportLinkedin(texte: string): boolean {
  const lignes = lignesDe(texte);
  const enTete = lignes.slice(0, 3).some((ligne) => RUBRIQUES_COORDONNEES.includes(rubrique(ligne)));
  const profil = /linkedin\.com\/in\/[\s\S]{0,80}?\(linkedin\)/i.test(texte);
  const rubriques = lignes.some((ligne) => [...RUBRIQUES_EXPERIENCE, "formation", "education"].includes(rubrique(ligne)));
  return enTete && profil && rubriques;
}

// -----------------------------------------------------------------------------
//  La colonne : coordonnées et compétences
// -----------------------------------------------------------------------------

/** Ce qui suit une coordonnée de la colonne : « (LinkedIn) », « (Mobile) »… */
const SUFFIXE_COORDONNEE = /\((?:linkedin|company|entreprise|mobile|portable|home|domicile|work|travail|personal|personnel|other|autre|blog|portfolio)\)$/i;

/**
 * Recolle les éléments de la rubrique Coordonnées : une ligne qui ne finit
 * pas un élément se poursuit sur la suivante, sans espace — c'est une
 * adresse coupée par la largeur de la colonne.
 */
function elementsCoordonnees(lignes: string[]): string[] {
  const elements: string[] = [];
  let courant = "";
  for (const [index, ligne] of lignes.entries()) {
    courant += ligne;
    const suivante = lignes[index + 1];
    const finit =
      SUFFIXE_COORDONNEE.test(ligne) ||
      suivante === undefined ||
      /^(?:www\.|https?:|\+|\(|\d)/i.test(suivante) ||
      suivante.includes("@");
    if (finit) {
      elements.push(courant);
      courant = "";
    }
  }
  return elements;
}

function lireCoordonnees(lignes: string[]) {
  let email: string | null = null;
  let telephone: string | null = null;
  let linkedinUrl: string | null = null;
  for (const element of elementsCoordonnees(lignes)) {
    const sans = element.replace(SUFFIXE_COORDONNEE, "").trim();
    if (!linkedinUrl && /linkedin\.com\/in\//i.test(sans) && cleLinkedin(sans)) {
      linkedinUrl = /^https?:\/\//i.test(sans) ? sans : `https://${sans}`;
    } else if (!email && sans.includes("@") && cleEmail(sans)) {
      email = cleEmail(sans);
    } else if (!telephone && /^\+?[\d\s().-]{8,}$/.test(sans) && cleTelephone(sans)) {
      telephone = sans;
    }
  }
  return { email, telephone, linkedinUrl };
}

// -----------------------------------------------------------------------------
//  Le nom, le titre, le lieu
// -----------------------------------------------------------------------------

function capitaliser(mot: string): string {
  return mot
    .toLowerCase()
    .replace(/(^|[-' ’])(\p{L})/gu, (_tout, avant: string, lettre: string) => avant + lettre.toUpperCase());
}

/** « Louis Dubarry » → « louis-dubarry », comme LinkedIn fabrique ses adresses. */
function enIdentifiant(ligne: string): string {
  return normaliser(ligne)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Une ligne qui peut être un nom : 2 à 5 mots, des lettres. */
function ressembleAUnNom(ligne: string): boolean {
  if (ligne.length > 60 || /[\d@|/,()]/.test(ligne)) return false;
  const mots = ligne.split(" ").filter(Boolean);
  return mots.length >= 2 && mots.length <= 5 && /^[\p{L}' ’.-]+(?: [\p{L}' ’.-]+)+$/u.test(ligne);
}

/**
 * Prénom et nom. LinkedIn écrit le nom tel que la personne l'a saisi, et
 * c'est aussi ce qu'on garde ; seul un mot tout en majuscules est remis en
 * forme. Le premier mot est le prénom, sauf s'il est le seul en minuscules
 * devant un nom en MAJUSCULES (« WEBER Kevin »).
 */
function decouperNom(ligne: string): { prenom: string; nom: string } {
  const mots = ligne.split(" ").filter(Boolean);
  const majuscules = mots.filter((mot) => mot.length > 1 && mot === mot.toUpperCase());
  if (majuscules.length > 0 && majuscules.length < mots.length) {
    return {
      prenom: mots.filter((mot) => !majuscules.includes(mot)).join(" "),
      nom: capitaliser(majuscules.join(" ")),
    };
  }
  const mise = (mot: string) => (mot === mot.toUpperCase() ? capitaliser(mot) : mot);
  return { prenom: mise(mots[0]), nom: mots.slice(1).map(mise).join(" ") };
}

/**
 * La ligne du nom, entre la dernière rubrique de la colonne et la première
 * rubrique principale. D'abord celle qui donne l'adresse du profil
 * (« louis-dubarry-4a5b… » commence par « louis-dubarry ») ; à défaut, la
 * dernière ligne qui ressemble à un nom, en laissant au moins une ligne de
 * titre après elle.
 */
function indexDuNom(lignes: string[], debut: number, fin: number, linkedinUrl: string | null): number | null {
  const identifiant = cleLinkedin(linkedinUrl) ?? "";
  if (identifiant) {
    for (let index = debut; index < fin; index++) {
      const candidat = enIdentifiant(lignes[index]);
      if (candidat.includes("-") && identifiant.startsWith(candidat) && ressembleAUnNom(lignes[index])) return index;
    }
  }
  for (let index = fin - 2; index >= debut; index--) {
    if (ressembleAUnNom(lignes[index])) return index;
  }
  return null;
}

// -----------------------------------------------------------------------------
//  Les expériences
// -----------------------------------------------------------------------------

type Groupe = { entreprise: string; premierRang: number };

/**
 * Les expériences de la rubrique Expérience. Chaque poste a la même forme :
 * l'entreprise (sauf dans un groupe), l'intitulé, la période, puis le lieu et
 * la description. On part donc des lignes de PÉRIODE : l'intitulé est juste
 * au-dessus, l'entreprise au-dessus de l'intitulé — ou au-dessus de la durée
 * totale, si c'est le premier poste d'un groupe.
 */
function lireExperiences(lignes: string[], maintenant: Date): ExperienceLue[] {
  const debut = lignes.findIndex((ligne) => RUBRIQUES_EXPERIENCE.includes(rubrique(ligne)));
  if (debut < 0) return [];
  const finRelative = lignes.slice(debut + 1).findIndex((ligne) => RUBRIQUES_APRES_EXPERIENCE.includes(rubrique(ligne)));
  const fin = finRelative < 0 ? lignes.length : debut + 1 + finRelative;

  const experiences: ExperienceLue[] = [];
  let groupe: Groupe | null = null;

  for (let index = debut + 3; index < fin; index++) {
    const periode = ligneDePeriode(lignes[index]);
    if (!periode || !periode.debut) continue;

    const role = lignes[index - 1];
    const avant = lignes[index - 2];
    const dureeGroupe = lireDuree(avant);
    let entreprise: string | null = null;

    if (dureeGroupe !== null && index - 3 > debut) {
      // Premier poste d'un groupe : l'entreprise est au-dessus de la durée.
      entreprise = lignes[index - 3];
      const finRang = periode.fin ? rangMois(periode.fin) : rangMois(moisDe(maintenant));
      groupe = { entreprise, premierRang: finRang - dureeGroupe + 1 };
    } else if (groupe && rangMois(periode.debut) >= groupe.premierRang - 1) {
      // Un poste suivant du groupe : il ne répète pas l'entreprise.
      entreprise = groupe.entreprise;
    } else {
      entreprise = index - 2 > debut ? avant : null;
      groupe = null;
    }
    if (!entreprise) continue;

    experiences.push({
      entreprise,
      role: role || null,
      debut: versTexteMois(periode.debut),
      fin: periode.fin ? versTexteMois(periode.fin) : null,
      enCours: periode.enCours,
      aVerifier: false,
    });
  }
  return experiences;
}

/**
 * Une ligne de période LinkedIn : la période SEULE, suivie au plus de sa
 * durée entre parenthèses. Une description qui cite des années n'en est pas.
 */
function ligneDePeriode(ligne: string): { debut: Mois | null; fin: Mois | null; enCours: boolean } | null {
  const sansDuree = ligne.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const periode = lirePeriode(sansDuree);
  if (!periode) return null;
  if (normaliser(sansDuree) !== periode.ecrit.trim()) return null;
  return periode;
}

// -----------------------------------------------------------------------------
//  L'ensemble
// -----------------------------------------------------------------------------

export function analyserExportLinkedin(texte: string, maintenant: Date): ProfilLinkedin {
  const lignes = lignesDe(texte);

  const principale = lignes.findIndex((ligne) => RUBRIQUES_PRINCIPALES.includes(rubrique(ligne)));
  const finColonne = principale < 0 ? lignes.length : principale;

  // Les rubriques de la colonne, et où chacune commence.
  const rubriques = lignes
    .slice(0, finColonne)
    .map((ligne, index) => ({ cle: rubrique(ligne), index }))
    .filter((entree) => RUBRIQUES_COLONNE.includes(entree.cle));
  const finDe = (position: number) => rubriques[position + 1]?.index ?? finColonne;

  const posCoordonnees = rubriques.findIndex((r) => RUBRIQUES_COORDONNEES.includes(r.cle));
  const coordonnees =
    posCoordonnees >= 0
      ? lireCoordonnees(lignes.slice(rubriques[posCoordonnees].index + 1, finDe(posCoordonnees)))
      : { email: null, telephone: null, linkedinUrl: null };

  // Le nom se cherche après la DERNIÈRE rubrique de la colonne : c'est elle
  // qui le précède directement.
  const derniere = rubriques.at(-1);
  const debutIdentite = derniere ? derniere.index + 1 : 0;
  const indexNom = indexDuNom(lignes, debutIdentite, finColonne, coordonnees.linkedinUrl);

  const identite = indexNom === null ? null : decouperNom(lignes[indexNom]);
  const apresNom = indexNom === null ? [] : lignes.slice(indexNom + 1, finColonne);
  // Après le nom : le titre (une ou plusieurs lignes), puis le lieu.
  const localisation = apresNom.length >= 2 ? apresNom.at(-1) ?? null : null;
  const titre = (apresNom.length >= 2 ? apresNom.slice(0, -1) : apresNom).join(" ").trim() || null;

  // Les compétences déclarées : de la rubrique jusqu'à la suivante, ou
  // jusqu'au nom quand elle est la dernière de la colonne.
  const posCompetences = rubriques.findIndex((r) => RUBRIQUES_COMPETENCES.includes(r.cle));
  const competences =
    posCompetences >= 0
      ? lignes.slice(
          rubriques[posCompetences].index + 1,
          Math.min(finDe(posCompetences), indexNom ?? finColonne),
        )
      : [];

  return {
    prenom: identite?.prenom ?? null,
    nom: identite?.nom ?? null,
    ...coordonnees,
    titre,
    localisation,
    competences,
    experiences: lireExperiences(lignes, maintenant),
  };
}

/** Le premier mois d'une liste d'expériences, pour estimer une ancienneté. */
export function premierMois(experiences: readonly ExperienceLue[]): Mois | null {
  const rangs = experiences
    .map((experience) => experience.debut)
    .filter((debut): debut is string => Boolean(debut))
    .map((debut) => rangMois({ annee: Number(debut.slice(0, 4)), mois: Number(debut.slice(5, 7)) }));
  return rangs.length ? moisDuRang(Math.min(...rangs)) : null;
}
