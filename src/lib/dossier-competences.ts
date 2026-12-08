/**
 * =============================================================================
 *  Le dossier de compétences — fonctions pures (lot « Dossier de compétences »)
 * =============================================================================
 *  Décisions de Louis du 02/12/2026, reprises du guide qu'il utilisait avec
 *  Claude hors du CRM (`GUIDE_EXTRACTION.md`) :
 *
 *    · NE RIEN PERDRE, NE RIEN INVENTER. Chaque ligne d'une expérience du CV
 *      devient une puce ; aucune n'est coupée, aucune n'est écrite par le CRM.
 *    · L'ORDRE CHRONOLOGIQUE NE CHANGE JAMAIS (du plus récent au plus
 *      ancien). Orienter vers un besoin ne fait que REMONTER, dans la liste
 *      des compétences et dans les missions de chaque expérience, ce qui cite
 *      les mots du besoin.
 *    · ANONYMISÉ : le trigramme (« L_CO ») remplace le nom, dans le document
 *      comme dans son nom de fichier (délit de marchandage). Ni adresse, ni
 *      téléphone, ni email du candidat.
 *    · LES ENTREPRISES EN MAJUSCULES.
 *
 *  SANS IA (règle 23) : ce que le guide demandait à un modèle de langage et
 *  que des règles ne savent pas faire est NOMMÉ (`CE_QUE_LE_CRM_NE_FAIT_PAS`),
 *  avec ce que le CRM fait à la place. Le brouillon se corrige à l'écran
 *  avant la génération : le CRM propose, le BM écrit (règle 24).
 * =============================================================================
 */

import { COMPETENCES } from "@/lib/referentiels";
import { competencesDuTexte } from "@/lib/cv/extraction";
import { lirePeriode, anneesDepuis, type Mois, type PeriodeLue } from "@/lib/cv/periodes-cv";
import { premierMois, type ExperienceLue } from "@/lib/cv/linkedin";
import { lireProfil } from "@/lib/cv/profil";
import { trigramme } from "@/lib/documents-mission";
import { normaliser } from "@/lib/utils";

export type LangueDossier = { langue: string; niveau: string | null };
export type FormationDossier = { annee: string | null; diplome: string; etablissement: string | null };
export type ExperienceDossier = {
  periode: string;
  entreprise: string;
  titre: string;
  contexte: string | null;
  missions: string[];
  environnement: string | null;
};

export type Dossier = {
  trigramme: string;
  poste: string;
  anneesExperience: string | null;
  competences: string[];
  langues: LangueDossier[];
  formations: FormationDossier[];
  experiences: ExperienceDossier[];
};

/**
 * LES LIMITES D'UN DOSSIER, écrites UNE fois (correctif du 08/12/2026) : le
 * schéma de la génération les applique, et `ajusterAuxLimites` y ramène tout
 * brouillon AVANT l'écran — qu'il vienne de la lecture du CV ou de Claude.
 * Avant, la génération refusait un brouillon que l'écran venait de proposer
 * (« 2015 - 2018 » faisait 11 caractères pour une année limitée à 10), avec
 * un message qui ne nommait aucun champ. Généreuses : elles ne protègent que
 * le modèle Word d'un texte démesuré.
 */
export const LIMITES_DOSSIER = {
  intitule: 150,
  poste: 200,
  anneesExperience: 120,
  ligneCompetences: 1000,
  langue: 80,
  niveau: 120,
  annee: 40,
  diplome: 400,
  etablissement: 400,
  periode: 120,
  entreprise: 200,
  titre: 300,
  contexte: 3000,
  mission: 2000,
  environnement: 2000,
  /** Nombres d'éléments. */
  lignes: 200,
  langues: 30,
  formations: 40,
  experiences: 60,
} as const;

/** Coupe un texte trop long, en le disant par « … ». */
function couper(texte: string, max: number): string {
  return texte.length > max ? `${texte.slice(0, max - 1).trimEnd()}…` : texte;
}

/**
 * Ramène un brouillon dans les limites, SANS rien inventer : un texte trop
 * long est coupé (« … »), une liste trop longue gardée en tête. Chaque coupe
 * est NOMMÉE (`coupes`), pour la liste « À vérifier » : le BM relit ce qui a
 * été raccourci plutôt que de le découvrir dans le fichier.
 */
export function ajusterAuxLimites<D extends Omit<Dossier, "trigramme">>(dossier: D): { dossier: D; coupes: string[] } {
  const L = LIMITES_DOSSIER;
  const coupes: string[] = [];
  const texte = (valeur: string, max: number, ou: string) => {
    if (valeur.length > max) coupes.push(`${ou} : raccourci à ${max} caractères.`);
    return couper(valeur, max);
  };
  const facultatif = (valeur: string | null, max: number, ou: string) => (valeur === null ? null : texte(valeur, max, ou));
  const liste = <T,>(valeurs: T[], max: number, ou: string) => {
    if (valeurs.length > max) coupes.push(`${ou} : ${valeurs.length} éléments, seuls les ${max} premiers sont gardés.`);
    return valeurs.slice(0, max);
  };

  // UNE LIGNE, UN CHAMP : un retour à la ligne dans un diplôme, une virgule
  // dans un nom de langue ou une barre dans une formation cassaient l'aller-
  // retour de l'éditeur (`lireLangues`, `lireFormations`) — un morceau de
  // diplôme finissait dans l'année, trop longue (correctif du 08/12/2026).
  const ligne = (valeur: string) => valeur.replace(/\s+/g, " ").trim();
  const ligneOuNull = (valeur: string | null) => (valeur === null ? null : ligne(valeur) || null);
  const sansBarre = (valeur: string) => valeur.replaceAll("|", "/");
  const sansVirgule = (valeur: string) => valeur.replace(/\s*,\s*/g, " / ");

  const ajuste = {
    ...dossier,
    poste: texte(ligne(dossier.poste), L.poste, "Intitulé du poste"),
    anneesExperience: facultatif(ligneOuNull(dossier.anneesExperience), L.anneesExperience, "Ancienneté"),
    competences: liste(dossier.competences.map(ligne).filter(Boolean), L.lignes, "Compétences").map((l, i) =>
      texte(l, L.ligneCompetences, `Compétences, ligne ${i + 1}`),
    ),
    langues: liste(
      dossier.langues.map((l) => ({ langue: ligne(sansVirgule(l.langue)), niveau: ligneOuNull(l.niveau) })).filter((l) => l.langue),
      L.langues,
      "Langues",
    ).map((l, i) => ({
      langue: texte(l.langue, L.langue, `Langue ${i + 1}`),
      niveau: facultatif(l.niveau, L.niveau, `Langue ${i + 1}, niveau`),
    })),
    formations: liste(
      dossier.formations
        .map((f) => ({
          annee: ligneOuNull(f.annee === null ? null : sansBarre(f.annee)),
          diplome: ligne(sansBarre(f.diplome)),
          etablissement: ligneOuNull(f.etablissement === null ? null : sansBarre(f.etablissement)),
        }))
        .filter((f) => f.diplome),
      L.formations,
      "Formation",
    ).map((f, i) => ({
      annee: facultatif(f.annee, L.annee, `Formation ${i + 1}, année`),
      diplome: texte(f.diplome, L.diplome, `Formation ${i + 1}, diplôme`),
      etablissement: facultatif(f.etablissement, L.etablissement, `Formation ${i + 1}, établissement`),
    })),
    experiences: liste(dossier.experiences, L.experiences, "Expériences").map((e, i) => ({
      ...e,
      periode: texte(ligne(e.periode), L.periode, `Expérience ${i + 1}, période`),
      entreprise: texte(ligne(e.entreprise), L.entreprise, `Expérience ${i + 1}, entreprise`),
      titre: texte(ligne(e.titre), L.titre, `Expérience ${i + 1}, poste occupé`),
      contexte: facultatif(e.contexte?.trim() || null, L.contexte, `Expérience ${i + 1}, contexte`),
      missions: liste(e.missions.map(ligne).filter(Boolean), L.lignes, `Expérience ${i + 1}, missions`).map((m, j) =>
        texte(m, L.mission, `Expérience ${i + 1}, mission ${j + 1}`),
      ),
      environnement: facultatif(e.environnement?.trim() || null, L.environnement, `Expérience ${i + 1}, environnement`),
    })),
  };
  return { dossier: ajuste, coupes };
}

// -----------------------------------------------------------------------------
//  L'aller-retour de l'éditeur : langues et formations s'y corrigent en texte
// -----------------------------------------------------------------------------
//  Ici, et non dans l'écran, pour que le test de la règle « ce que l'écran
//  propose passe sa propre validation » (règle 68) le parcoure aussi.

const enLignes = (texte: string) => texte.split("\n").map((ligne) => ligne.trim()).filter(Boolean);

/** « Anglais, courant » ↔ { langue, niveau } : la première virgule sépare. */
export function languesEnTexte(dossier: Dossier): string {
  return dossier.langues.map((l) => (l.niveau ? `${l.langue}, ${l.niveau}` : l.langue)).join("\n");
}
export function lireLanguesEditees(texte: string) {
  return enLignes(texte).map((ligne) => {
    const [langue, ...reste] = ligne.split(",");
    return { langue: langue.trim(), niveau: reste.join(",").trim() || null };
  });
}

/** « 2018 | Master | Université » ↔ { annee, diplome, etablissement }. */
export function formationsEnTexte(dossier: Dossier): string {
  return dossier.formations.map((f) => [f.annee ?? "", f.diplome, f.etablissement ?? ""].join(" | ")).join("\n");
}
export function lireFormationsEditees(texte: string) {
  return enLignes(texte).map((ligne) => {
    const [annee, diplome, etablissement] = ligne.split("|").map((morceau) => morceau.trim());
    return { annee: annee || null, diplome: diplome || annee || "", etablissement: etablissement || null };
  });
}

/** Ce que le guide confiait à une IA, et ce que le CRM fait à la place. */
export const CE_QUE_LE_CRM_NE_FAIT_PAS: readonly { tache: string; aLaPlace: string }[] = [
  {
    tache: "Reformuler chaque réalisation en puce, verbe d'action en tête",
    aLaPlace: "les lignes du CV sont reprises telles quelles, recollées quand une phrase est coupée en fin de ligne",
  },
  {
    tache: "Rédiger le contexte d'une expérience",
    aLaPlace: "repris seulement quand le CV a une ligne « Contexte », « Projet » ou « Client » ; sinon le champ reste vide",
  },
  {
    tache: "Regrouper les compétences par thème",
    aLaPlace: "regroupées par famille du référentiel du CRM ; ce qu'il ne connaît pas va dans « Autres »",
  },
  {
    tache: "Reprendre le vocabulaire du besoin client",
    aLaPlace: "seul l'ORDRE change : ce qui cite les mots du besoin remonte, rien n'est réécrit",
  },
  {
    tache: "Estimer un niveau de langue non précisé",
    aLaPlace: "le niveau reste vide et la langue est signalée à vérifier",
  },
  {
    tache: "Écrire le texte de présentation (pitch) de l'email",
    aLaPlace: "un canevas factuel — poste, ancienneté, entreprises, compétences — à réécrire",
  },
  {
    tache: "Lire un PDF scanné",
    aLaPlace: "refusé et nommé : il faut un CV dont le texte se sélectionne",
  },
];

// -----------------------------------------------------------------------------
//  Les rubriques du CV
// -----------------------------------------------------------------------------

type Rubrique = "EXPERIENCE" | "COMPETENCES" | "LANGUES" | "FORMATION" | "AUTRE";

const RUBRIQUES: readonly { rubrique: Rubrique; motif: RegExp }[] = [
  { rubrique: "EXPERIENCE", motif: /^(experiences?( professionnelles?)?|parcours( professionnel)?|experience|work experience|emplois?)$/ },
  { rubrique: "COMPETENCES", motif: /^(competences( techniques| cles| fonctionnelles)?|principales competences|top skills|skills|savoir-faire|environnement technique|outils)$/ },
  { rubrique: "LANGUES", motif: /^(langues?|languages?)$/ },
  { rubrique: "FORMATION", motif: /^(formations?( academiques?)?|education|diplomes?|etudes|cursus)$/ },
  {
    rubrique: "AUTRE",
    motif: /^(certifications?|centres? d'interets?|interets|loisirs|hobbies|projets( personnels| academiques)?|benevolat|volunteer experience|resume|summary|profil|a propos|coordonnees|contact|references?|publications?|distinctions?|honors-awards)$/,
  },
];

function rubriqueDe(ligne: string): Rubrique | null {
  const t = normaliser(ligne).replace(/[:•\-–—_*#]+$/g, "").replace(/^[•\-–—_*#\s]+/, "").trim();
  if (t.length > 40) return null;
  return RUBRIQUES.find((r) => r.motif.test(t))?.rubrique ?? null;
}

/** Les lignes du texte, nettoyées, avec la rubrique dans laquelle chacune tombe. */
function lignesRangees(texte: string): { ligne: string; rubrique: Rubrique | null; titre: boolean }[] {
  const lignes = texte
    .replace(/&amp;/g, "&")
    .split(/\r?\n/)
    .map((ligne) => ligne.replace(/\s+/g, " ").trim())
    .filter((ligne) => ligne !== "" && !/^page \d+ (?:of|sur|de) \d+$/i.test(ligne));
  let courante: Rubrique | null = null;
  return lignes.map((ligne) => {
    const rubrique = rubriqueDe(ligne);
    if (rubrique) {
      courante = rubrique;
      return { ligne, rubrique, titre: true };
    }
    return { ligne, rubrique: courante, titre: false };
  });
}

const PUCE = /^(?:[•●▪▫◦‣∙·○■□➢➤►▶✓✔→*]|[-–—](?=\s)|o(?=\s))\s*/;

/** Retire la puce, et dit s'il y en avait une. */
function sansPuce(ligne: string): { texte: string; puce: boolean } {
  const puce = PUCE.test(ligne);
  return { texte: ligne.replace(PUCE, "").trim(), puce };
}

/**
 * RECOLLER, SANS COUPER : une ligne sans puce qui commence par une minuscule,
 * après une ligne qui ne finit pas sa phrase, en est la suite. Une sous-liste
 * (« permettant : / l'ingestion, / la transformation ») reste une puce par
 * élément : le guide les voulait réunies, mais choisir lesquelles serait
 * réécrire.
 */
export function recollerLignes(lignes: readonly string[]): string[] {
  const puces: string[] = [];
  for (const brute of lignes) {
    const { texte, puce } = sansPuce(brute);
    if (!texte) continue;
    const precedente = puces.at(-1);
    const suite = !puce && precedente !== undefined && /^[a-zà-ÿ(]/.test(texte) && !/[.;!?:]$/.test(precedente);
    if (suite) puces[puces.length - 1] = `${precedente} ${texte}`;
    else puces.push(texte);
  }
  return puces;
}

// -----------------------------------------------------------------------------
//  Les expériences
// -----------------------------------------------------------------------------

const MOIS_LONGS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

function moisEnClair(texte: string | null): string | null {
  const trouve = texte ? /^(\d{4})-(\d{2})$/.exec(texte) : null;
  if (!trouve) return null;
  return `${MOIS_LONGS[Number(trouve[2]) - 1]} ${trouve[1]}`;
}

/** « Depuis Mars 2021 » pour le poste actuel, sinon « Mars 2021 – Avril 2023 ». */
export function periodeEnClair(experience: Pick<ExperienceLue, "debut" | "fin" | "enCours">): string {
  const debut = moisEnClair(experience.debut);
  if (!debut) return "";
  if (experience.enCours) return `Depuis ${debut}`;
  const fin = moisEnClair(experience.fin);
  return fin ? `${debut} – ${fin}` : debut;
}

export function enMajuscules(texte: string): string {
  return texte.trim().toLocaleUpperCase("fr-FR");
}

/** Le rang d'un « AAAA-MM », pour trier ; un début inconnu va en dernier. */
function rang(texte: string | null): number {
  const trouve = texte ? /^(\d{4})-(\d{2})$/.exec(texte) : null;
  return trouve ? Number(trouve[1]) * 12 + Number(trouve[2]) : -1;
}

const CONTEXTE = /^(?:contexte|projet|client|mission)\s*:\s*/i;
const ENVIRONNEMENT = /^(?:environnement(?: technique)?|technologies?|outils|stack(?: technique)?|technos?)\s*:\s*/i;

/**
 * Les lignes qui appartiennent à chaque expérience : de la ligne qui la nomme
 * jusqu'à celle qui nomme la suivante. L'entreprise, l'intitulé et la
 * période ne sont pas des missions.
 */
function experiencesDuTexte(lignes: ReturnType<typeof lignesRangees>, lues: readonly ExperienceLue[]): ExperienceDossier[] {
  const corps = lignes.map((l) => l.ligne);
  const normales = corps.map((ligne) => normaliser(ligne));
  // Où commence chaque expérience : la première ligne, après la précédente,
  // qui cite son entreprise ou son intitulé.
  const debuts: number[] = [];
  // On cherche dans la rubrique Expérience quand le CV en a une : l'intitulé
  // du poste figure aussi en tête du CV, sous le nom.
  const rubriqueExperience = lignes.findIndex((l) => l.titre && l.rubrique === "EXPERIENCE");
  let depuis = rubriqueExperience >= 0 ? rubriqueExperience + 1 : 0;
  for (const lue of lues) {
    const cibles = [lue.entreprise, lue.role].filter((t): t is string => !!t).map((t) => normaliser(t));
    let trouve = -1;
    for (let i = depuis; i < normales.length && trouve < 0; i++) {
      if (lignes[i].titre) continue;
      if (cibles.some((cible) => cible.length >= 2 && normales[i].includes(cible))) trouve = i;
    }
    debuts.push(trouve);
    if (trouve >= 0) depuis = trouve + 1;
  }

  return lues.map((lue, index) => {
    const debut = debuts[index];
    const suivants = debuts.slice(index + 1).filter((d) => d > debut);
    let fin = suivants.length > 0 ? Math.min(...suivants) : corps.length;
    // Une autre rubrique (formation, langues…) arrête l'expérience.
    for (let i = debut + 1; i < fin; i++) {
      if (lignes[i].titre && lignes[i].rubrique !== "EXPERIENCE") {
        fin = i;
        break;
      }
    }
    const entete = [lue.entreprise, lue.role].filter((t): t is string => !!t).map((t) => normaliser(t));
    const bloc = debut < 0 ? [] : corps.slice(debut, fin).filter((ligne, rangDansBloc) => {
      const t = normaliser(ligne);
      if (rangDansBloc === 0 && entete.some((e) => t.includes(e))) return false;
      if (entete.includes(t)) return false;
      if (lirePeriode(ligne) && ligne.length < 60) return false;
      if (lignes[debut + rangDansBloc].titre) return false;
      return true;
    });

    const contexte: string[] = [];
    const environnement: string[] = [];
    const missions: string[] = [];
    for (const ligne of bloc) {
      const { texte } = sansPuce(ligne);
      // « Contexte : » est une étiquette ; « Projet : » et « Client : » disent quelque chose.
      if (CONTEXTE.test(texte)) contexte.push(texte.replace(/^contexte\s*:\s*/i, ""));
      else if (ENVIRONNEMENT.test(texte)) environnement.push(texte.replace(ENVIRONNEMENT, ""));
      else missions.push(ligne);
    }
    return {
      periode: periodeEnClair(lue),
      entreprise: enMajuscules(lue.entreprise),
      titre: lue.role ?? "",
      contexte: contexte.length > 0 ? contexte.join(" ") : null,
      missions: recollerLignes(missions),
      environnement: environnement.length > 0 ? environnement.join(", ") : null,
    };
  });
}

// -----------------------------------------------------------------------------
//  Compétences, langues, formations
// -----------------------------------------------------------------------------

const FAMILLES = new Map(COMPETENCES.map((c) => [normaliser(c.libelle), c.famille]));
const ORDRE_FAMILLES = [...new Set(COMPETENCES.map((c) => c.famille))];
export const FAMILLE_AUTRES = "Autres";

/**
 * Les compétences, une ligne par famille du référentiel (« Cloud : AWS,
 * Azure »). Celles qu'il ne connaît pas vont dans « Autres », jamais à la
 * corbeille. Les lignes de la rubrique Compétences du CV qui apportent un mot
 * de plus sont reprises telles quelles : toute technologie citée reste.
 */
export function regrouperCompetences(saisies: readonly string[], lignesDuCv: readonly string[] = []): string[] {
  const parFamille = new Map<string, string[]>();
  const vues = new Set<string>();
  for (const brute of saisies) {
    const competence = brute.trim();
    const cle = normaliser(competence);
    if (!competence || vues.has(cle)) continue;
    vues.add(cle);
    const famille = FAMILLES.get(cle) ?? FAMILLE_AUTRES;
    parFamille.set(famille, [...(parFamille.get(famille) ?? []), competence]);
  }
  const lignes = [...ORDRE_FAMILLES, FAMILLE_AUTRES]
    .filter((famille) => parFamille.has(famille))
    .map((famille) => `${famille} : ${parFamille.get(famille)!.join(", ")}`);

  const couverts = new Set([...vues].flatMap((cle) => cle.split(/[\s/]+/)));
  for (const ligne of recollerLignes(lignesDuCv)) {
    const mots = normaliser(ligne)
      .split(/[\s,;/|()]+/)
      .map((mot) => mot.replace(/[.:]+$/, ""))
      .filter((mot) => mot.length >= 2);
    if (mots.some((mot) => !couverts.has(mot)) && !lignes.includes(ligne)) lignes.push(ligne);
  }
  return lignes;
}

/** « Anglais : courant », « Anglais (B2) », « Anglais - courant ». */
export function lireLangue(ligne: string): LangueDossier | null {
  const { texte } = sansPuce(ligne);
  const trouve = /^([\p{L}' ]{2,30}?)\s*([:(–—,-])\s*(.+)$/u.exec(texte);
  if (trouve) {
    // « Anglais (B2) » : la parenthèse fermante part avec l'ouvrante, pas une autre.
    const niveau = trouve[2] === "(" ? trouve[3].replace(/\)\s*$/, "") : trouve[3];
    return { langue: trouve[1].trim(), niveau: niveau.trim() || null };
  }
  if (/^[\p{L}' ]{2,30}$/u.test(texte)) return { langue: texte, niveau: null };
  return null;
}

const ANNEE = /\b(19[5-9]\d|20\d{2})\b/g;

/**
 * Les formations : une ligne qui porte une année ouvre une entrée (sa
 * dernière année fait foi), la ligne suivante sans année est l'établissement.
 * Un export LinkedIn met l'établissement AVANT le diplôme daté : une ligne
 * sans année suivie d'une ligne datée en est l'établissement.
 */
export function lireFormations(lignes: readonly string[]): FormationDossier[] {
  const formations: FormationDossier[] = [];
  const nettes = lignes.map((ligne) => sansPuce(ligne).texte).filter(Boolean);
  for (let i = 0; i < nettes.length; i++) {
    const ligne = nettes[i];
    const annees = ligne.match(ANNEE);
    if (!annees) continue;
    const annee = annees.at(-1)!;
    const diplome = ligne
      .replace(/[·•]?\s*\(?\s*(?:19|20)\d{2}(?:\s*[-–]\s*(?:(?:19|20)\d{2}|aujourd'hui|present))?\s*\)?/gi, " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s:,·•—–-]+|[\s:,·•—–-]+$/g, "");
    const avant = i > 0 && !nettes[i - 1].match(ANNEE) && !formations.some((f) => f.etablissement === nettes[i - 1]) ? nettes[i - 1] : null;
    const apres = nettes[i + 1] && !nettes[i + 1].match(ANNEE) ? nettes[i + 1] : null;
    const linkedin = /·|\(\s*(?:19|20)\d{2}/.test(ligne);
    const etablissement = linkedin ? (avant ?? apres) : (apres ?? avant);
    if (etablissement === apres && apres) i++;
    formations.push({ annee, diplome: diplome || (etablissement ?? ""), etablissement: diplome ? etablissement : null });
  }
  return formations.sort((a, b) => Number(b.annee ?? 0) - Number(a.annee ?? 0));
}

// -----------------------------------------------------------------------------
//  Le brouillon
// -----------------------------------------------------------------------------

export type CandidatDuDossier = {
  prenom: string;
  nom: string;
  titre: string | null;
  competences: string | null;
  anneesExperience: number | null;
};

export function anneesEnClair(annees: number | null): string | null {
  if (annees === null || annees <= 0) return null;
  return `${annees} an${annees > 1 ? "s" : ""} d'expérience`;
}

/**
 * Le brouillon du dossier, lu dans le texte du CV et sur la fiche. Rien n'y
 * est rédigé : tout vient de l'un ou de l'autre.
 */
export function brouillonDuDossier(texteCv: string, candidat: CandidatDuDossier, maintenant: Date): Dossier {
  const profil = lireProfil(texteCv, maintenant);
  const lignes = lignesRangees(texteCv);
  const dans = (rubrique: Rubrique) => lignes.filter((l) => !l.titre && l.rubrique === rubrique).map((l) => l.ligne);

  // L'ordre chronologique, figé : le plus récent d'abord, le poste actuel en tête.
  const lues = [...profil.experiences].sort(
    (a, b) => Number(b.enCours) - Number(a.enCours) || rang(b.debut) - rang(a.debut),
  );
  const debut: Mois | null = premierMois(profil.experiences);

  const posteEgare = dans("LANGUES").find(estUnIntitule) ?? null;

  const saisies = [
    ...(candidat.competences ?? "").split(/[,;\n]/),
    ...profil.champs.competences,
    ...competencesDuTexte(texteCv),
  ];
  return {
    trigramme: trigramme(candidat.prenom, candidat.nom),
    // Sur un CV en deux colonnes, l'intitulé du poste tombe parfois dans la
    // rubrique voisine (sous LANGUES, souvent) : il y sert de poste à défaut
    // d'un autre, et n'y passe jamais pour une langue.
    // « Chef de projet — 12 ans d'expérience » : l'ancienneté a son propre champ.
    poste: (candidat.titre ?? profil.champs.titre ?? posteEgare ?? "").replace(/\s*[—–,|-]\s*\d+\s*(?:ans?|years?)\b.*$/i, "").trim(),
    anneesExperience: anneesEnClair(
      candidat.anneesExperience ?? profil.champs.anneesExperience ?? (debut ? anneesDepuis(debut, maintenant) : null),
    ),
    competences: regrouperCompetences(saisies, dans("COMPETENCES")),
    langues: dans("LANGUES").filter((ligne) => !estUnIntitule(ligne)).map(lireLangue).filter((l): l is LangueDossier => l !== null),
    formations: lireFormations(dans("FORMATION")),
    // Un export LinkedIn a sa forme fixe, déjà bien lue ; un CV classique
    // s'ancre sur ses dates, et ne retombe sur l'ancienne lecture que s'il
    // n'a ni rubrique Expérience ni dates.
    experiences: (profil.origine === "CV" ? experiencesParPeriodes(lignes, lues) : null) ?? experiencesDuTexte(lignes, lues),
  };
}

// -----------------------------------------------------------------------------
//  Les expériences d'un CV classique : ancrées sur leurs dates (recette du 04/12/2026)
// -----------------------------------------------------------------------------
//  La lecture des périodes de `lireProfil` sert le pré-remplissage : elle ne
//  dit pas OÙ chaque expérience commence ni ce qui lui appartient. Sur un CV
//  dont les dates sont seules sur leur ligne, ou au-dessous de l'intitulé et de
//  l'entreprise, le dossier sortait mal coupé, voire vide. Ici, chaque ligne
//  de dates de la rubrique Expérience OUVRE une expérience, et la FORME du CV
//  se lit sur la première : des lignes d'en-tête au-dessus (forme LinkedIn,
//  « intitulé, entreprise, dates ») ou aucune (« dates, puis en-tête »). Tout
//  ce qui suit, jusqu'à l'en-tête suivant, devient contexte, missions ou
//  environnement : rien ne se perd.

const CONTRAT = /^(cdi|cdd|freelance|independante?|stage|alternance|interim|temps plein|temps partiel|full[- ]time|part[- ]time|portage salarial|salariee?|contrat pro(fessionnalisation)?)$/;
const DUREE = /\(?\b\d+\s*(?:ans?|mois|years?|yrs?|months?)\b(?:\s*(?:et\s*)?\d+\s*(?:mois|months?))?\)?/gi;
const ROLE =
  /\b(chef|cheffe|responsable|directeur|directrice|manager|consultante?|ingenieure?|developpeuse|developpeur|analyste?|architecte|lead|stagiaire|technicienne?|administrat(?:eur|rice)|experte?|product owner|scrum master|devops|engineer|developer|charge|chargee|assistante?|controleur|controleuse|auditeur|auditrice|formateur|formatrice|head|cto|cio|dsi|pmo|moa|moe|amoa|designer|testeur|testeuse|business analyst|commerciale?|ceo|fondateur|fondatrice|gerante?)\b/;
const SEPARATEURS_ENTETE = /\s+[|·•@—–-]\s+|\s+chez\s+|\s+at\s+/;
const BORDS = /^[\s|·•,;:—–-]+|[\s|·•,;:—–-]+$/g;

/** Une ligne courte, sans niveau ni ponctuation, qui nomme un métier : un intitulé de poste. */
function estUnIntitule(ligne: string): boolean {
  const { texte } = sansPuce(ligne);
  return texte.length <= 60 && !/[:(),;.]/.test(texte) && ROLE.test(normaliser(texte));
}

/** Les mois sont-ils écrits ? « 2013 – 2017 » ne devient pas « Janvier 2013 – Décembre 2017 ». */
function periodeEcrite(periode: PeriodeLue): string {
  const avecMois = /(?<!\d)\d{1,2}\s*[/.-]\s*\d{2,4}|\b(janv|fevr|fev|mars|avr|mai|juin|juil|aout|sept|oct|nov|dec|jan|feb|mar|apr|may|jun|jul|aug|sep)/.test(periode.ecrit);
  const enTexte = (mois: Mois) => `${mois.annee}-${String(mois.mois).padStart(2, "0")}`;
  if (avecMois) {
    return periodeEnClair({ debut: periode.debut ? enTexte(periode.debut) : null, fin: periode.fin ? enTexte(periode.fin) : null, enCours: periode.enCours });
  }
  const debut = periode.debut?.annee;
  if (!debut) return "";
  if (periode.enCours) return `Depuis ${debut}`;
  return periode.fin && periode.fin.annee !== debut ? `${debut} – ${periode.fin.annee}` : String(debut);
}

/** La ligne de dates sans ses dates ni sa durée : ce qui reste est un en-tête (« ENTREPRISE — Titre »). */
function resteDeLaLigne(ligne: string, periode: PeriodeLue): string {
  const normale = normaliser(ligne);
  const position = normale.indexOf(periode.ecrit);
  const reste =
    position >= 0 && normale.length === ligne.length
      ? `${ligne.slice(0, position)} ${ligne.slice(position + periode.ecrit.length)}`
      : "";
  return reste.replace(DUREE, " ").replace(/\s+/g, " ").replace(BORDS, "").trim();
}

/** Une ligne qui peut être un intitulé ou une entreprise : courte, sans puce ni ponctuation finale. */
function enteteProbable(ligne: string): boolean {
  return !PUCE.test(ligne) && ligne.length <= 90 && !CONTEXTE.test(ligne) && !ENVIRONNEMENT.test(ligne) && !/[.;:!?]$/.test(ligne) && !lirePeriode(ligne);
}

/** L'intitulé et l'entreprise d'un en-tête ; la lecture du profil départage quand elle les a trouvés. */
function titreEtEntreprise(entete: readonly string[], lue: ExperienceLue | undefined): { titre: string; entreprise: string } {
  const texte = normaliser(entete.join(" "));
  if (lue?.entreprise && lue.role && texte.includes(normaliser(lue.entreprise)) && texte.includes(normaliser(lue.role))) {
    return { titre: lue.role, entreprise: lue.entreprise };
  }
  const morceaux = entete
    .flatMap((ligne) => ligne.split(SEPARATEURS_ENTETE))
    .map((morceau) => morceau.replace(DUREE, " ").replace(/\s+/g, " ").replace(BORDS, "").trim())
    .filter((morceau) => morceau && !CONTRAT.test(normaliser(morceau)));
  const estRole = (morceau: string) => ROLE.test(normaliser(morceau));
  const enCapitales = (morceau: string) => /\p{L}/u.test(morceau) && morceau === morceau.toLocaleUpperCase("fr-FR");
  const entreprise =
    morceaux.find((m) => enCapitales(m) && !estRole(m)) ?? morceaux.find((m) => !estRole(m)) ?? (morceaux.length > 1 ? morceaux[1] : "");
  const titre = morceaux.find((m) => m !== entreprise && estRole(m)) ?? morceaux.find((m) => m !== entreprise) ?? "";
  return { titre, entreprise };
}

function experiencesParPeriodes(
  lignes: ReturnType<typeof lignesRangees>,
  lues: readonly ExperienceLue[],
): ExperienceDossier[] | null {
  const titreExperience = lignes.findIndex((l) => l.titre && l.rubrique === "EXPERIENCE");
  if (titreExperience < 0) return null;
  // La rubrique, jusqu'à la rubrique suivante.
  const zone: string[] = [];
  for (let i = titreExperience + 1; i < lignes.length && !(lignes[i].titre && lignes[i].rubrique !== "EXPERIENCE"); i++) {
    if (!lignes[i].titre) zone.push(lignes[i].ligne);
  }
  const ancres = zone
    .map((ligne, index) => ({ index, periode: ligne.length <= 120 ? lirePeriode(ligne) : null }))
    .filter((a): a is { index: number; periode: PeriodeLue } => a.periode !== null);
  if (ancres.length === 0) return null;

  // La forme du CV, lue sur la première expérience : combien de lignes d'en-tête AU-DESSUS des dates.
  let auDessus = 0;
  if (!resteDeLaLigne(zone[ancres[0].index], ancres[0].periode)) {
    while (auDessus < 2 && ancres[0].index - auDessus - 1 >= 0 && enteteProbable(zone[ancres[0].index - auDessus - 1])) auDessus += 1;
  }

  const blocs = ancres.map((ancre, rangAncre) => {
    const precedente = rangAncre > 0 ? ancres[rangAncre - 1].index : -1;
    const reste = resteDeLaLigne(zone[ancre.index], ancre.periode);
    const entete: string[] = [];
    let debut = ancre.index;
    let finEntete = ancre.index;
    if (reste) entete.push(reste);
    else if (auDessus > 0) {
      for (let i = ancre.index - 1; i > precedente && i >= ancre.index - auDessus && enteteProbable(zone[i]); i--) {
        entete.unshift(zone[i]);
        debut = i;
      }
    } else if (ancre.index + 1 < zone.length && enteteProbable(zone[ancre.index + 1])) {
      entete.push(zone[ancre.index + 1]);
      finEntete = ancre.index + 1;
    }
    return { ancre, entete, debut, finEntete };
  });

  return blocs.map((bloc, rangBloc) => {
    const finCorps = rangBloc + 1 < blocs.length ? blocs[rangBloc + 1].debut : zone.length;
    const corps = zone.slice(bloc.finEntete + 1, finCorps);
    const lue = lues.find(
      (experience) =>
        bloc.ancre.periode.debut &&
        experience.debut === `${bloc.ancre.periode.debut.annee}-${String(bloc.ancre.periode.debut.mois).padStart(2, "0")}`,
    );
    const { titre, entreprise } = titreEtEntreprise(bloc.entete, lue);
    const contexte: string[] = [];
    const environnement: string[] = [];
    const missions: string[] = [];
    for (const ligne of corps) {
      const { texte } = sansPuce(ligne);
      if (CONTEXTE.test(texte)) contexte.push(texte.replace(/^contexte\s*:\s*/i, ""));
      else if (ENVIRONNEMENT.test(texte)) environnement.push(texte.replace(ENVIRONNEMENT, ""));
      else missions.push(ligne);
    }
    return {
      periode: periodeEcrite(bloc.ancre.periode),
      entreprise: enMajuscules(entreprise),
      titre,
      contexte: contexte.length > 0 ? contexte.join(" ") : null,
      missions: recollerLignes(missions),
      environnement: environnement.length > 0 ? environnement.join(", ") : null,
    };
  });
}

// -----------------------------------------------------------------------------
//  Orienter vers un besoin : l'ordre seulement
// -----------------------------------------------------------------------------

const MOTS_VIDES = new Set(
  "avec dans pour des les une sur par aux est sont nous vous leur leurs plus tres ainsi cette ces son ses notre nos votre vos mission missions client clients projet equipe equipes poste profil recherche besoin experience ans annees".split(" "),
);

/** Les mots qui comptent dans un besoin : ses compétences connues, et ses mots de plus de trois lettres. */
export function motsDuBesoin(texte: string): string[] {
  const connues = competencesDuTexte(texte).map((c) => normaliser(c));
  const mots = normaliser(texte)
    .split(/[^\p{L}\p{N}+#.]+/u)
    .map((mot) => mot.replace(/\.+$/, ""))
    .filter((mot) => mot.length > 3 && !MOTS_VIDES.has(mot));
  return [...new Set([...connues, ...mots])];
}

function score(texte: string, mots: readonly string[]): number {
  const t = ` ${normaliser(texte)} `;
  return mots.filter((mot) => t.includes(mot)).length;
}

/** Tri STABLE par pertinence : à égalité, l'ordre d'origine. Rien n'est retiré. */
function remonter(liste: readonly string[], mots: readonly string[]): string[] {
  return liste
    .map((texte, index) => ({ texte, index, score: score(texte, mots) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entree) => entree.texte);
}

/**
 * LE DOSSIER ORIENTÉ : mêmes lignes, même nombre, mêmes expériences dans le
 * même ordre ; seules les compétences et les missions de chaque expérience
 * changent de place.
 */
export function orienterVersBesoin(dossier: Dossier, texteBesoin: string): Dossier {
  const mots = motsDuBesoin(texteBesoin);
  if (mots.length === 0) return dossier;
  return {
    ...dossier,
    competences: remonter(dossier.competences, mots),
    experiences: dossier.experiences.map((experience) => ({ ...experience, missions: remonter(experience.missions, mots) })),
  };
}

// -----------------------------------------------------------------------------
//  Ce qui reste à vérifier, le canevas du pitch, le nom du fichier
// -----------------------------------------------------------------------------

export function pointsAVerifier(dossier: Dossier): string[] {
  const points: string[] = [];
  if (!dossier.poste.trim()) points.push("L'intitulé du poste est vide.");
  if (!dossier.anneesExperience) points.push("L'ancienneté est vide.");
  if (dossier.competences.length === 0) points.push("Aucune compétence.");
  if (dossier.experiences.length === 0) points.push("Aucune expérience n'a été reconnue dans le CV : à saisir.");
  for (const langue of dossier.langues) {
    if (!langue.niveau) points.push(`${langue.langue} : niveau non précisé dans le CV.`);
  }
  for (const formation of dossier.formations) {
    if (!formation.etablissement) points.push(`Formation « ${formation.diplome} » : établissement non reconnu.`);
  }
  for (const experience of dossier.experiences) {
    const nom = experience.entreprise || "Une expérience";
    if (!experience.periode) points.push(`${nom} : période non reconnue.`);
    if (experience.missions.length === 0) points.push(`${nom} : aucune mission reconnue sous cette expérience.`);
  }
  return points;
}

/**
 * L'ANONYMAT, VÉRIFIÉ : le nom de famille, l'email ou le téléphone du
 * candidat ne doivent figurer nulle part — un CV les porte souvent dans une
 * ligne qu'on recopie sans y penser. Rend où ils apparaissent ; vide = sûr.
 */
export function fuitesDIdentite(
  dossier: Dossier,
  identite: { nom: string; email: string | null; telephone: string | null },
): string[] {
  const textes: [string, string][] = [
    ["l'en-tête", `${dossier.poste} ${dossier.anneesExperience ?? ""}`],
    ["les compétences", dossier.competences.join(" ")],
    ["les langues", dossier.langues.map((l) => `${l.langue} ${l.niveau ?? ""}`).join(" ")],
    ["les formations", dossier.formations.map((f) => `${f.diplome} ${f.etablissement ?? ""}`).join(" ")],
    ...dossier.experiences.map((e): [string, string] => [
      `l'expérience ${e.entreprise || e.titre || "sans nom"}`,
      [e.periode, e.entreprise, e.titre, e.contexte ?? "", e.environnement ?? "", ...e.missions].join(" "),
    ]),
  ];
  const nom = normaliser(identite.nom);
  const chiffres = (identite.telephone ?? "").replace(/\D/g, "").slice(-9);
  const email = identite.email ? normaliser(identite.email) : null;
  const motNom = nom.length >= 3 ? new RegExp(`(?<![\\p{L}])${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "u") : null;
  return textes
    .filter(([, texte]) => {
      const t = normaliser(texte);
      return (
        (motNom !== null && motNom.test(t)) ||
        (email !== null && t.includes(email)) ||
        (chiffres.length === 9 && texte.replace(/\D/g, "").includes(chiffres))
      );
    })
    .map(([ou]) => ou);
}

/** Le canevas du pitch : des faits du dossier, à réécrire. Aucun adjectif. */
export function canevasPitch(dossier: Dossier): string {
  const entreprises = [...new Set(dossier.experiences.map((e) => e.entreprise).filter(Boolean))].slice(0, 3);
  const competences = dossier.competences
    .flatMap((ligne) => ligne.replace(/^[^:]{1,40}:\s*/, "").split(/,\s*/))
    .filter(Boolean)
    .slice(0, 4);
  const phrases = [
    `Le candidat (réf. ${dossier.trigramme})${dossier.poste ? `, ${dossier.poste}` : ""}${dossier.anneesExperience ? `, ${dossier.anneesExperience}` : ""}.`,
  ];
  if (entreprises.length > 0) phrases.push(`Parcours récent : ${entreprises.join(", ")}.`);
  if (competences.length > 0) phrases.push(`Compétences : ${competences.join(", ")}.`);
  return phrases.join(" ");
}

/**
 * L'INTITULÉ COURT D'UN BESOIN, pour un nom de fichier (lot I) : majuscules,
 * sans accents, des tirets entre les mots, 30 caractères au plus coupés à un
 * mot — « Data Engineer GCP » → « DATA-ENGINEER-GCP ».
 */
export function intituleCourt(titre: string): string {
  const mots = titre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9+#]+/)
    .filter(Boolean);
  let court = "";
  for (const mot of mots) {
    const suivant = court ? `${court}-${mot}` : mot;
    if (suivant.length > 30) break;
    court = suivant;
  }
  return court || (mots[0] ?? "").slice(0, 30);
}

/**
 * LE NOM DU FICHIER (décision de Louis du 08/12/2026) : le trigramme, puis
 * l'intitulé court du besoin — « L_DU_DEVOPS.docx » ; sans besoin, le
 * trigramme seul — « L_DU.docx ». Jamais le nom du candidat.
 */
export function nomFichierDossier(code: string, titreBesoin: string | null): string {
  const court = titreBesoin ? intituleCourt(titreBesoin) : "";
  return `${court ? `${code}_${court}` : code}.docx`;
}

// -----------------------------------------------------------------------------
//  La page 1 (constantes de `docx_builder.py`, calibrées sur le modèle Vectio)
// -----------------------------------------------------------------------------

const CARACTERES_PAR_LIGNE = 98;
const HAUTEUR_LIGNE = 12.6;
const ECART_PARAGRAPHE = 22.0;
const DECALAGE_TITRE_COMPETENCES = 32.8;
const FIN_COMPETENCES_VERS_LANGUES = 12.6;
const DECALAGE_TITRE_LANGUES = 14.7;
const HAUTEUR_LIGNE_LANGUE = 14.6;
const FIN_LANGUES_VERS_FORMATION = 15.3;
const DECALAGE_TITRE_FORMATION = 32.3;
const HAUTEUR_LIGNE_FORMATION = 14.6;
const ECART_FORMATION = 22.7;
const ENTETE_VERS_COMPETENCES = 98.7;
const HAUT_DE_PAGE = 131.6;
/** Marge de sécurité avant le pied de page (~785). */
const LIMITE_PAGE_1 = 760;

function lignesEstimees(texte: string): number {
  return Math.max(1, Math.ceil(texte.trim().length / CARACTERES_PAR_LIGNE));
}

/**
 * COMPÉTENCES, LANGUES et FORMATION tiennent-elles ensemble sur la page 1 ?
 * Si oui, EXPÉRIENCE commence en haut de la page 2 ; sinon rien n'est forcé,
 * pour ne jamais laisser une page presque vide.
 */
export function formationTientEnPage1(competences: readonly string[], langues: readonly unknown[], formations: readonly unknown[]): boolean {
  let y = HAUT_DE_PAGE + ENTETE_VERS_COMPETENCES + DECALAGE_TITRE_COMPETENCES;
  const lignesCompetences = competences.length > 0 ? competences : [""];
  lignesCompetences.forEach((ligne, i) => {
    y += (lignesEstimees(ligne) - 1) * HAUTEUR_LIGNE;
    y += i < lignesCompetences.length - 1 ? ECART_PARAGRAPHE : FIN_COMPETENCES_VERS_LANGUES;
  });
  y += DECALAGE_TITRE_LANGUES;
  const nLangues = langues.length || 1;
  for (let j = 0; j < nLangues; j++) y += j < nLangues - 1 ? HAUTEUR_LIGNE_LANGUE : FIN_LANGUES_VERS_FORMATION;
  y += DECALAGE_TITRE_FORMATION;
  const nFormations = formations.length || 1;
  for (let k = 0; k < nFormations; k++) y += k < nFormations - 1 ? HAUTEUR_LIGNE_FORMATION + ECART_FORMATION : HAUTEUR_LIGNE_FORMATION;
  return y + HAUTEUR_LIGNE <= LIMITE_PAGE_1;
}

// -----------------------------------------------------------------------------
//  Lot 20 : le CV PSEUDONYMISÉ avant de partir chez Claude
// -----------------------------------------------------------------------------

const VARIANTES: Record<string, string> = {
  a: "aàâä", c: "cç", e: "eéèêë", i: "iîï", o: "oôö", u: "uùûü", y: "yÿ",
};

/** Un mot qui se retrouve avec ou sans accents, sans tenir compte de la casse. */
function motifSansAccent(mot: string): string {
  return [...normaliser(mot)]
    .map((lettre) => (VARIANTES[lettre] ? `[${VARIANTES[lettre]}${VARIANTES[lettre].toLocaleUpperCase("fr-FR")}]` : lettre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("");
}

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
/**
 * Un numéro : 9 chiffres au moins, avec ou sans indicatif, espaces, points ou
 * tirets — SUR UNE LIGNE : traverser un retour à la ligne avalait le code
 * postal de la ligne suivante.
 */
const TELEPHONE = /(?:\+\d{1,3}[ \t.-]?)?(?:\(0\)[ \t.-]?)?\d(?:[ \t.-]?\d){8,13}/g;
const PROFIL_EN_LIGNE = /(?:https?:\/\/)?(?:[\w-]+\.)?(?:linkedin\.com|github\.com|gitlab\.com|malt\.fr|viadeo\.com)\/\S*/gi;
const ADRESSE = /^.*\b\d{1,4}\s*(?:bis|ter)?,?\s+(?:rue|avenue|av\.|boulevard|bd|allée|allee|chemin|place|impasse|route|quai|cours)\b.*$/gimu;
const CODE_POSTAL_VILLE = /^\s*\d{5}\s+[\p{L}' -]{2,40}\s*$/gmu;
// Une étiquette restée seule une fois son lien ou son numéro retiré
// (« LinkedIn : », « Tél. : ») ne dit plus rien et trahit ce qui a été ôté.
const ETIQUETTE_ORPHELINE = /^[ \t]*(?:linkedin|github|gitlab|malt|viadeo|e-?mail|courriel|t[ée]l[ée]?(?:phone)?\.?|mobile|portable|adresse)[ \t]*:?[ \t]*$/gimu;

/**
 * Ce que Claude reçoit du CV : le texte, SANS le nom (remplacé par le
 * trigramme), sans email, numéro, profil en ligne ni adresse postale — même
 * ceux d'une autre personne, qu'on ne sait pas distinguer et qui n'aident pas
 * à écrire un dossier. Le prénom seul est remplacé aussi : un CV signe souvent
 * « Lowen » au bas d'une lettre. Les DATES (« 2018 – 2023 ») ne ressemblent
 * pas à un numéro : il faut neuf chiffres d'affilée.
 */
export function pseudonymiserCv(
  texte: string,
  identite: { prenom: string; nom: string },
  code: string,
): string {
  let resultat = texte
    .replace(PROFIL_EN_LIGNE, "")
    .replace(EMAIL, "")
    .replace(TELEPHONE, "")
    .replace(ADRESSE, "")
    .replace(ETIQUETTE_ORPHELINE, "")
    .replace(CODE_POSTAL_VILLE, "");
  const mots = [...`${identite.prenom} ${identite.nom}`.split(/[\s-]+/)].filter((mot) => normaliser(mot).length >= 2);
  // Les plus longs d'abord : « Jean-Marc » avant « Jean ».
  for (const mot of mots.sort((a, b) => b.length - a.length)) {
    resultat = resultat.replace(new RegExp(`(?<![\\p{L}])${motifSansAccent(mot)}(?![\\p{L}])`, "giu"), code);
  }
  // « L_CO L_CO » quand prénom et nom se suivaient.
  return resultat.replace(new RegExp(`${code}(?:[\\s-]+${code})+`, "g"), code);
}

/** Le besoin, sans le nom du client : il ne sert pas à ordonner un dossier. */
export function besoinSansClient(texte: string, client: string | null): string {
  if (!client || normaliser(client).length < 2) return texte;
  return texte.replace(new RegExp(`(?<![\\p{L}])${motifSansAccent(client).replace(/\s+/g, "\\s+")}(?![\\p{L}])`, "giu"), "le client");
}
