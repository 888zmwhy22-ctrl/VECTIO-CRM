/**
 * =============================================================================
 *  Ce qu'on tire du texte d'un CV — par des règles, sans IA (lot 10e)
 * =============================================================================
 *  FONCTION PURE : du texte entre, des champs PROPOSÉS sortent. Rien n'est
 *  écrit, et tout est modifiable à l'écran avant qu'on décide quoi que ce
 *  soit — une règle se trompe, et c'est la personne qui source qui tranche.
 *
 *  CE QUI EST SÛR et ce qui ne l'est pas, dans l'ordre :
 *    - email, téléphone, LinkedIn : des formes reconnaissables, presque
 *      toujours justes. Ce sont aussi les clés du dédoublonnage ;
 *    - le nom : les premières lignes, sinon l'adresse email ;
 *    - le poste, la ville, l'expérience : des indices, souvent justes ;
 *    - les compétences : celles du référentiel (`COMPETENCES`), comparées sur
 *      des mots ENTIERS, sans accents ni majuscules.
 * =============================================================================
 */

import { COMPETENCES } from "@/lib/referentiels";
import { cleEmail, cleLinkedin, cleTelephone } from "@/lib/dedoublonnage";
import { normaliser } from "@/lib/utils";

export type ChampsLusDansLeCv = {
  prenom: string | null;
  nom: string | null;
  email: string | null;
  telephone: string | null;
  linkedinUrl: string | null;
  titre: string | null;
  localisation: string | null;
  anneesExperience: number | null;
  /** Libellés du référentiel, dans l'ordre où ils apparaissent dans le CV. */
  competences: string[];
};

export const AUCUN_CHAMP_LU: ChampsLusDansLeCv = {
  prenom: null,
  nom: null,
  email: null,
  telephone: null,
  linkedinUrl: null,
  titre: null,
  localisation: null,
  anneesExperience: null,
  competences: [],
};

// -----------------------------------------------------------------------------
//  Coordonnées
// -----------------------------------------------------------------------------

function premierEmail(texte: string): string | null {
  for (const trouve of texte.matchAll(/[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    const cle = cleEmail(trouve[0]);
    if (cle) return cle;
  }
  return null;
}

/**
 * Le premier numéro que `cleTelephone` accepte. On garde l'ÉCRITURE du CV
 * (« 06 12 34 56 78 ») : c'est elle qu'on lira à l'écran ; la clé se calcule
 * à l'enregistrement, comme pour une saisie.
 */
function premierTelephone(texte: string): string | null {
  const motif = /(?:\+\d{1,3}[\s.-]?(?:\(0\)[\s.-]?)?|00\d{2}[\s.-]?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/g;
  for (const trouve of texte.matchAll(motif)) {
    const ecrit = trouve[0].trim();
    if (cleTelephone(ecrit)) return ecrit;
  }
  return null;
}

function premierLinkedin(texte: string): string | null {
  const trouve = /(?:https?:\/\/)?(?:[\w-]+\.)?linkedin\.com\/in\/[^\s/?#,;)]+/i.exec(texte);
  if (!trouve || !cleLinkedin(trouve[0])) return null;
  return /^https?:\/\//i.test(trouve[0]) ? trouve[0] : `https://${trouve[0]}`;
}

// -----------------------------------------------------------------------------
//  Identité
// -----------------------------------------------------------------------------

/** Mots qui disent qu'une ligne n'est PAS un nom de personne. */
export const PAS_UN_NOM =
  /curriculum|vitae|\bcv\b|profil|contact|email|e-mail|tel|telephone|adresse|linkedin|experience|competences|formation|ingenieur|developpeur|consultant|chef|data|devops|engineer|manager|architecte|analyste|freelance|disponible|permis|\bne\b|\bnee\b/;

export function capitaliser(mot: string): string {
  return mot
    .toLowerCase()
    .replace(/(^|[-' ’])(\p{L})/gu, (_tout, avant: string, lettre: string) => avant + lettre.toUpperCase());
}

/** « Kevin WEBER », « WEBER Kevin », « Kevin Weber » → prénom et nom. */
function decouperNom(ligne: string): { prenom: string; nom: string } | null {
  const mots = ligne.split(/\s+/).filter(Boolean);
  if (mots.length < 2 || mots.length > 4) return null;

  // Un mot tout en MAJUSCULES est le nom de famille, où qu'il soit.
  const majuscules = mots.filter((mot) => mot.length > 1 && mot === mot.toUpperCase());
  if (majuscules.length > 0 && majuscules.length < mots.length) {
    return {
      prenom: capitaliser(mots.filter((mot) => !majuscules.includes(mot)).join(" ")),
      nom: capitaliser(majuscules.join(" ")),
    };
  }
  return { prenom: capitaliser(mots[0]), nom: capitaliser(mots.slice(1).join(" ")) };
}

function nomDesPremieresLignes(lignes: string[]): { prenom: string; nom: string; index: number } | null {
  for (const [index, ligne] of lignes.slice(0, 8).entries()) {
    if (ligne.length > 45 || /\d|@|\//.test(ligne)) continue;
    if (!/^[\p{L}][\p{L}' ’-]+$/u.test(ligne)) continue;
    if (PAS_UN_NOM.test(normaliser(ligne))) continue;
    const decoupe = decouperNom(ligne);
    if (decoupe) return { ...decoupe, index };
  }
  return null;
}

/** « kevin.weber@… » → Kevin Weber. Faute de mieux : un pseudo ne donne rien. */
function nomDeLEmail(email: string | null): { prenom: string; nom: string } | null {
  const local = email?.split("@")[0] ?? "";
  const morceaux = local.split(/[._-]/).filter((morceau) => /^\p{L}{2,}$/u.test(morceau));
  if (morceaux.length !== 2) return null;
  return { prenom: capitaliser(morceaux[0]), nom: capitaliser(morceaux[1]) };
}

// -----------------------------------------------------------------------------
//  Poste, ville, expérience
// -----------------------------------------------------------------------------

const MOTS_DE_POSTE =
  /ingenieur|developpeur|developer|engineer|consultant|chef de projet|architecte|analyste|analyst|administrateur|devops|data|scrum|product owner|technicien|tech lead|lead dev|responsable|directeur|manager|testeur|qa\b|expert|fullstack|full stack|backend|frontend/;

function titreDuCv(lignes: string[], apresIndex: number): string | null {
  const debut = Math.max(0, apresIndex + 1);
  for (const ligne of lignes.slice(debut, debut + 10)) {
    if (ligne.length < 4 || ligne.length > 80 || /@|https?:/.test(ligne)) continue;
    if (MOTS_DE_POSTE.test(normaliser(ligne))) return ligne.replace(/[|•·]+/g, " ").replace(/\s+/g, " ").trim();
  }
  return null;
}

/** Les villes les plus fréquentes dans nos CV, pour un CV qui n'écrit pas de code postal. */
const VILLES = [
  "Paris", "Lyon", "Marseille", "Toulouse", "Nice", "Nantes", "Montpellier", "Strasbourg",
  "Bordeaux", "Lille", "Rennes", "Reims", "Toulon", "Grenoble", "Dijon", "Angers", "Nîmes",
  "Clermont-Ferrand", "Le Mans", "Aix-en-Provence", "Brest", "Tours", "Amiens", "Limoges",
  "Metz", "Besançon", "Perpignan", "Orléans", "Rouen", "Caen", "Nancy", "Sophia Antipolis",
  "La Défense", "Boulogne-Billancourt", "Niort", "Pau", "Bayonne", "La Rochelle", "Annecy",
  "Mulhouse", "Saint-Étienne", "Le Havre", "Poitiers", "Valence", "Lausanne", "Genève",
  "Bruxelles", "Luxembourg",
];

function villeDuCv(texte: string): string | null {
  // « 69003 Lyon » : le code postal est l'indice le plus sûr. Sur la MÊME
  // ligne seulement (`[ \t]`, pas `\s`) : sinon le titre en majuscules qui
  // suit (« EXPÉRIENCES ») se collait à la ville (lot « Pré-remplissage »).
  const postal = /\b\d{5}[ \t]+([\p{Lu}][\p{L}' ’-]+(?:[ \t][\p{Lu}][\p{L}' ’-]+)?)/u.exec(texte);
  if (postal) return capitaliser(postal[1].trim());

  const normalise = normaliser(texte);
  for (const ville of VILLES) {
    const motif = new RegExp(`(^|[^\\p{L}])${echapper(normaliser(ville))}([^\\p{L}]|$)`, "u");
    if (motif.test(normalise)) return ville;
  }
  return null;
}

function anneesDuCv(texte: string): number | null {
  const normalise = normaliser(texte);
  const motifs = [
    /(\d{1,2})\s*\+?\s*ans? d['’ ]?\s*experience/,
    /experience\s*:?\s*(\d{1,2})\s*\+?\s*ans?/,
    /(\d{1,2})\s*\+?\s*years? (?:of )?experience/,
  ];
  for (const motif of motifs) {
    const trouve = motif.exec(normalise);
    const annees = trouve ? Number(trouve[1]) : NaN;
    if (annees > 0 && annees <= 50) return annees;
  }
  return null;
}

// -----------------------------------------------------------------------------
//  Compétences
// -----------------------------------------------------------------------------

function echapper(valeur: string): string {
  return valeur.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * Un mot ENTIER : ni lettre, ni chiffre, ni « + » ou « # » collé avant ou
 * après — « Java » n'est pas dans « JavaScript », « C » n'est pas dans « C++ ».
 */
function motifMotEntier(mot: string, drapeaux: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}+#.])${echapper(mot)}(?![\\p{L}\\p{N}+#&-])`, drapeaux);
}

/**
 * Les libellés COURTS (« R », « Go ») se cherchent tels quels, majuscule
 * comprise : en minuscules, « go » et « r » se trouvent partout.
 */
const LONGUEUR_LIBELLE_STRICT = 2;

export function competencesDuTexte(texte: string): string[] {
  const normalise = normaliser(texte);
  const trouvees: { libelle: string; position: number }[] = [];

  for (const competence of COMPETENCES) {
    const positions: number[] = [];
    if (competence.libelle.length <= LONGUEUR_LIBELLE_STRICT) {
      const trouve = motifMotEntier(competence.libelle, "u").exec(texte);
      if (trouve) positions.push(trouve.index);
    } else {
      const trouve = motifMotEntier(normaliser(competence.libelle), "u").exec(normalise);
      if (trouve) positions.push(trouve.index);
    }
    for (const synonyme of competence.synonymes ?? []) {
      const trouve = motifMotEntier(normaliser(synonyme), "u").exec(normalise);
      if (trouve) positions.push(trouve.index);
    }
    if (positions.length > 0) trouvees.push({ libelle: competence.libelle, position: Math.min(...positions) });
  }

  return trouvees.sort((a, b) => a.position - b.position).map((trouvee) => trouvee.libelle);
}

/**
 * AJOUTER SANS RÉÉCRIRE (décision du lot 10e) : les compétences détectées se
 * mettent À LA SUITE du texte existant, et seules celles qui n'y sont pas
 * déjà. Ce qui a été saisi à la main reste tel quel, mot pour mot.
 */
export function ajouterCompetences(existant: string | null | undefined, detectees: readonly string[]): string | null {
  const texte = existant?.trim() ?? "";
  const dejaLa = normaliser(texte);
  const nouvelles = detectees.filter(
    (libelle) => !motifMotEntier(normaliser(libelle), "u").test(dejaLa),
  );
  if (nouvelles.length === 0) return texte === "" ? null : texte;
  return texte === "" ? nouvelles.join(", ") : `${texte}, ${nouvelles.join(", ")}`;
}

// -----------------------------------------------------------------------------
//  L'ensemble
// -----------------------------------------------------------------------------

export function analyserTexteCv(texte: string): ChampsLusDansLeCv {
  if (!texte.trim()) return { ...AUCUN_CHAMP_LU };

  const lignes = texte
    .split(/\r?\n/)
    .map((ligne) => ligne.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const email = premierEmail(texte);
  const nomLu = nomDesPremieresLignes(lignes);
  const identite = nomLu ?? nomDeLEmail(email);

  return {
    prenom: identite?.prenom ?? null,
    nom: identite?.nom ?? null,
    email,
    telephone: premierTelephone(texte),
    linkedinUrl: premierLinkedin(texte),
    titre: titreDuCv(lignes, nomLu?.index ?? -1),
    localisation: villeDuCv(texte),
    anneesExperience: anneesDuCv(texte),
    competences: competencesDuTexte(texte),
  };
}
