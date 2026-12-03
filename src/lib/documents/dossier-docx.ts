/**
 * =============================================================================
 *  Le dossier de compétences en Word (lot « Dossier de compétences »)
 * =============================================================================
 *  Portage de `docx_builder.py`, la méthode que Louis utilisait hors du CRM
 *  (décision du 02/12/2026) : on repère dans le modèle les paragraphes
 *  « modèles » de chaque rubrique — une ligne de compétence, une ligne de
 *  langue, un bloc formation, un bloc expérience —, on les CLONE autant de
 *  fois qu'il faut, on remplace leur texte, et l'on retire le contenu
 *  d'exemple. La mise en forme du modèle (polices, couleurs, puces) est donc
 *  celle du modèle, au paragraphe près.
 *
 *  TROIS PIÈGES QUE LE SCRIPT AVAIT RENCONTRÉS, gardés tels quels :
 *    · LA BARRE DÉCORATIVE sous un titre de rubrique est posée UNE fois. Ce
 *      n'est pas un séparateur : la cloner ferait des dizaines de rectangles.
 *    · EXPÉRIENCE ne saute de page que si la page 1 est pleine
 *      (`formationTientEnPage1`) : sinon on laisserait une page presque vide.
 *    · COMPÉTENCES, LANGUES et FORMATION s'enchaînent (« garder avec le
 *      suivant ») pour basculer d'un bloc, jamais coupées au milieu.
 *
 *  Le texte du candidat est posé en TEXTE, jamais interprété : une accolade
 *  dans un CV n'est pas un champ. Les champs du pied de page (le BM qui
 *  envoie le dossier) sont remplis AVANT, par le moteur des modèles.
 * =============================================================================
 */

import { DOMParser, XMLSerializer, type Document as DocumentXml, type Element } from "@xmldom/xmldom";
import PizZip from "pizzip";
import { ModeleIllisible, remplirModele } from "@/lib/documents/docx";
import { formationTientEnPage1, type Dossier } from "@/lib/dossier-competences";
import { normaliser } from "@/lib/utils";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

const TITRES = {
  competences: "competences",
  langues: "langues",
  formation: "formation",
  experience: "experience professionnelle",
} as const;
type Rubrique = keyof typeof TITRES;

/** Les rubriques sans lesquelles un modèle est refusé ; LANGUES est facultative, et SIGNALÉE. */
const RUBRIQUES_OBLIGATOIRES: readonly Rubrique[] = ["competences", "formation", "experience"];

/** L'ordre des enfants de `w:pPr` : Word refuse un fichier où il n'est pas suivi. */
const ORDRE_PPR = [
  "pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl", "numPr", "suppressLineNumbers",
  "pBdr", "shd", "tabs", "suppressAutoHyphens", "kinsoku", "wordWrap", "overflowPunct", "topLinePunct", "autoSpaceDE",
  "autoSpaceDN", "bidi", "adjustRightInd", "snapToGrid", "spacing", "ind", "contextualSpacing", "mirrorIndents",
  "suppressOverlap", "jc", "textDirection", "textAlignment", "textboxTightWrap", "outlineLvl", "divId", "cnfStyle",
  "rPr", "sectPr", "pPrChange",
];
const ORDRE_RPR = ["rStyle", "rFonts", "b", "bCs", "i", "iCs"];

// -----------------------------------------------------------------------------
//  Lire le XML
// -----------------------------------------------------------------------------

function enfants(element: Element): Element[] {
  const liste: Element[] = [];
  for (let n = element.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) liste.push(n as Element);
  return liste;
}

function nomLocal(element: Element): string {
  return element.localName ?? element.nodeName.replace(/^w:/, "");
}

function estParagraphe(element: Element): boolean {
  return element.namespaceURI === W && nomLocal(element) === "p";
}

function descendants(element: Element, nom: string): Element[] {
  return Array.from(element.getElementsByTagNameNS(W, nom)) as Element[];
}

function texteDe(p: Element): string {
  return descendants(p, "t").map((t) => t.textContent ?? "").join("");
}

/** Vide : rien que des blancs ou des caractères de mise en forme invisibles (U+202C…). */
const estVide = (p: Element) => texteDe(p).replace(/\p{Cf}/gu, "").trim() === "";
const estPuce = (p: Element) => descendants(p, "numPr").length > 0;
const aUnDessin = (p: Element) =>
  descendants(p, "drawing").length > 0 || descendants(p, "pict").length > 0 || p.getElementsByTagName("mc:AlternateContent").length > 0;
function aUnFiletHaut(p: Element): boolean {
  const pBdr = descendants(p, "pBdr")[0];
  return !!pBdr && descendants(pBdr, "top").length > 0;
}

function titreDe(p: Element): Rubrique | null {
  const t = normaliser(texteDe(p));
  return (Object.keys(TITRES) as Rubrique[]).find((cle) => TITRES[cle] === t) ?? null;
}

// -----------------------------------------------------------------------------
//  Écrire le XML
// -----------------------------------------------------------------------------

function creer(doc: DocumentXml, nom: string): Element {
  return doc.createElementNS(W, `w:${nom}`);
}

function poserDansLOrdre(parent: Element, enfant: Element, ordre: readonly string[]): void {
  const nom = nomLocal(enfant);
  for (const existant of enfants(parent)) {
    if (nomLocal(existant) === nom) {
      parent.replaceChild(enfant, existant);
      return;
    }
  }
  const rangEnfant = ordre.indexOf(nom);
  const suivant = enfants(parent).find((e) => ordre.indexOf(nomLocal(e)) > rangEnfant);
  parent.insertBefore(enfant, suivant ?? null);
}

function proprietes(doc: DocumentXml, p: Element): Element {
  const existant = enfants(p).find((e) => nomLocal(e) === "pPr");
  if (existant) return existant;
  const pPr = creer(doc, "pPr");
  p.insertBefore(pPr, p.firstChild);
  return pPr;
}

function garderAvecLeSuivant(doc: DocumentXml, p: Element, oui = true): void {
  const pPr = proprietes(doc, p);
  const existant = enfants(pPr).find((e) => nomLocal(e) === "keepNext");
  if (!oui) {
    if (existant) pPr.removeChild(existant);
    return;
  }
  poserDansLOrdre(pPr, creer(doc, "keepNext"), ORDRE_PPR);
}

function sautDePageAvant(doc: DocumentXml, p: Element): void {
  poserDansLOrdre(proprietes(doc, p), creer(doc, "pageBreakBefore"), ORDRE_PPR);
}

function espaceApres(doc: DocumentXml, p: Element, points: number): void {
  const pPr = proprietes(doc, p);
  const spacing = enfants(pPr).find((e) => nomLocal(e) === "spacing") ?? creer(doc, "spacing");
  spacing.setAttributeNS(W, "w:after", String(points * 20));
  if (!spacing.parentNode) poserDansLOrdre(pPr, spacing, ORDRE_PPR);
}

/** Taquet à droite à 18,4 cm (en vingtièmes de point) : la période à gauche, l'entreprise à droite. */
function taquetADroite(doc: DocumentXml, p: Element): void {
  const pPr = proprietes(doc, p);
  const tabs = enfants(pPr).find((e) => nomLocal(e) === "tabs") ?? creer(doc, "tabs");
  const tab = creer(doc, "tab");
  tab.setAttributeNS(W, "w:val", "right");
  tab.setAttributeNS(W, "w:pos", String(Math.round((18.4 / 2.54) * 1440)));
  tabs.appendChild(tab);
  if (!tabs.parentNode) poserDansLOrdre(pPr, tabs, ORDRE_PPR);
}

function runs(p: Element): Element[] {
  return descendants(p, "r");
}

/**
 * Remplace tout le texte d'un paragraphe : la première « run » qui porte du
 * texte le reçoit (sa mise en forme fait foi), les autres sont vidées de leur
 * texte — un dessin qu'elles porteraient reste.
 */
function poserTexte(doc: DocumentXml, p: Element, texte: string, italique = false): void {
  // Les enveloppes de sens d'écriture (`w:bdo`, `w:dir`) qui ne portent que
  // des caractères invisibles partent : y poser le texte le rendrait
  // invisible dans certaines visionneuses.
  for (const nom of ["bdo", "dir"]) {
    for (const enveloppe of descendants(p, nom)) {
      if (estVide(enveloppe) && !aUnDessin(enveloppe)) enveloppe.parentNode?.removeChild(enveloppe);
    }
  }
  const avecTexte = runs(p).filter((r) => enfants(r).some((e) => ["t", "tab", "br"].includes(nomLocal(e))));
  let cible = avecTexte[0];
  if (!cible) {
    cible = creer(doc, "r");
    const modele = runs(p)[0];
    const rPr = modele && enfants(modele).find((e) => nomLocal(e) === "rPr");
    if (rPr) cible.appendChild(rPr.cloneNode(true));
    p.appendChild(cible);
  }
  for (const r of avecTexte) {
    for (const e of enfants(r)) if (["t", "tab", "br"].includes(nomLocal(e))) r.removeChild(e);
  }
  texte.split("\t").forEach((morceau, index) => {
    if (index > 0) cible.appendChild(creer(doc, "tab"));
    if (morceau === "") return;
    const t = creer(doc, "t");
    t.setAttribute("xml:space", "preserve");
    t.appendChild(doc.createTextNode(morceau));
    cible.appendChild(t);
  });
  if (italique) {
    let rPr = enfants(cible).find((e) => nomLocal(e) === "rPr");
    if (!rPr) {
      rPr = creer(doc, "rPr");
      cible.insertBefore(rPr, cible.firstChild);
    }
    poserDansLOrdre(rPr, creer(doc, "i"), ORDRE_RPR);
  }
}

function cloner(p: Element): Element {
  return p.cloneNode(true) as Element;
}

function insererApres(ancre: Element, nouveau: Element): Element {
  ancre.parentNode!.insertBefore(nouveau, ancre.nextSibling);
  return nouveau;
}

function retirer(elements: readonly Element[]): void {
  for (const e of elements) e.parentNode?.removeChild(e);
}

// -----------------------------------------------------------------------------
//  Repérer les paragraphes-modèles
// -----------------------------------------------------------------------------

type Reperes = {
  corps: Element;
  entete: Element[];
  titres: Partial<Record<Rubrique, Element>>;
  barres: Partial<Record<Rubrique, Element>>;
  competence: Element;
  ligneVide: Element;
  langue: Element | null;
  formation1: Element;
  formation2: Element;
  date: Element;
  intitule: Element;
  puce: Element;
  filet: Element;
  /** Contexte (en italique) et environnement technique : une ligne simple. */
  ligneSimple: Element;
  environnement: Element | null;
};

/** Les paragraphes entre deux repères du corps (exclus). */
function entre(corps: Element, debut: Element, fin: Element | null): Element[] {
  const tous = enfants(corps);
  const i = tous.indexOf(debut);
  const j = fin ? tous.indexOf(fin) : tous.length;
  return tous.slice(i + 1, j).filter(estParagraphe);
}

function barreSous(corps: Element, titre: Element): Element | null {
  const tous = enfants(corps);
  const i = tous.indexOf(titre);
  return tous.slice(i + 1, i + 3).find((e) => estParagraphe(e) && aUnDessin(e)) ?? null;
}

function titreSuivant(titres: Partial<Record<Rubrique, Element>>, corps: Element, apres: Element): Element | null {
  const tous = enfants(corps);
  const rang = tous.indexOf(apres);
  return (
    Object.values(titres)
      .filter((t): t is Element => !!t && tous.indexOf(t) > rang)
      .sort((a, b) => tous.indexOf(a) - tous.indexOf(b))[0] ?? null
  );
}

/** Ce qui manque au modèle, nommé : vide = le modèle convient. */
export type AnalyseModeleDossier = { manques: string[]; signalements: string[] };

function reperer(doc: DocumentXml): { reperes: Reperes | null; analyse: AnalyseModeleDossier } {
  const manques: string[] = [];
  const signalements: string[] = [];
  const corps = doc.getElementsByTagNameNS(W, "body")[0] as Element | undefined;
  if (!corps) return { reperes: null, analyse: { manques: ["le corps du document"], signalements } };

  const titres: Partial<Record<Rubrique, Element>> = {};
  for (const p of enfants(corps).filter(estParagraphe)) {
    const rubrique = titreDe(p);
    if (rubrique && !titres[rubrique]) titres[rubrique] = p;
  }
  for (const rubrique of RUBRIQUES_OBLIGATOIRES) {
    if (!titres[rubrique]) manques.push(`le titre « ${TITRES[rubrique].toUpperCase()} »`);
  }
  if (!titres.langues) signalements.push("Pas de rubrique LANGUES : les langues du candidat ne s'imprimeront pas.");
  if (manques.length > 0) return { reperes: null, analyse: { manques, signalements } };

  const tCompetences = titres.competences!;
  const tFormation = titres.formation!;
  const tExperience = titres.experience!;
  const tous = enfants(corps);

  // L'en-tête : les trois premières lignes écrites avant COMPÉTENCES —
  // trigramme, poste, ancienneté.
  const entete = tous.slice(0, tous.indexOf(tCompetences)).filter((e) => estParagraphe(e) && !estVide(e) && !aUnDessin(e)).slice(0, 3);
  if (entete.length < 3) manques.push("les trois lignes d'en-tête (trigramme, poste, ancienneté) avant COMPÉTENCES");

  const zoneCompetences = entre(corps, tCompetences, titreSuivant(titres, corps, tCompetences));
  const ecrites = zoneCompetences.filter((p) => !estVide(p) && !aUnDessin(p));
  // Un modèle en puces (Consulting) : chaque ligne est une puce ; sinon (Mistral) une ligne simple.
  const competence = ecrites.find(estPuce) ?? ecrites[0] ?? null;
  const ligneSimpleCompetence = ecrites.find((p) => !estPuce(p)) ?? null;
  const vide = (zone: Element[]) => zone.find((p) => estVide(p) && !aUnDessin(p) && !aUnFiletHaut(p)) ?? null;
  const ligneVide = vide(zoneCompetences);

  const langue = titres.langues
    ? (entre(corps, titres.langues, titreSuivant(titres, corps, titres.langues)).find((p) => !estVide(p)) ?? null)
    : null;
  if (titres.langues && !langue) manques.push("une ligne de langue sous LANGUES");

  const zoneFormation = entre(corps, tFormation, titreSuivant(titres, corps, tFormation));
  const rangFormation = zoneFormation.findIndex((p) => !estVide(p) && !aUnDessin(p));
  const formation1 = rangFormation >= 0 ? zoneFormation[rangFormation] : null;
  const formation2 = rangFormation >= 0 ? (zoneFormation[rangFormation + 1] ?? null) : null;

  const zoneExperience = entre(corps, tExperience, null);
  const ecritesExperience = zoneExperience.filter((p) => !estVide(p) && !aUnDessin(p));
  const environnement = ecritesExperience.find((p) => !estPuce(p) && /^environnement/.test(normaliser(texteDe(p)))) ?? null;
  const nonPuces = ecritesExperience.filter((p) => !estPuce(p) && p !== environnement);
  const date = nonPuces[0] ?? null;
  const intitule = nonPuces[1] ?? null;
  const puce = ecritesExperience.find(estPuce) ?? null;
  const filet = zoneExperience.find((p) => estVide(p) && aUnFiletHaut(p) && !aUnDessin(p)) ?? null;

  const nommes: [string, Element | null][] = [
    ["une ligne de compétence", competence],
    ["un paragraphe vide", ligneVide],
    ["une première ligne de formation (année, diplôme)", formation1],
    ["une seconde ligne de formation (établissement)", formation2],
    ["une ligne période / entreprise", date],
    ["une ligne d'intitulé de poste", intitule],
    ["une puce de mission", puce],
  ];
  for (const [nom, element] of nommes) if (!element) manques.push(nom);
  if (manques.length > 0) return { reperes: null, analyse: { manques, signalements } };

  return {
    reperes: {
      corps,
      entete,
      titres,
      barres: {
        competences: barreSous(corps, tCompetences) ?? undefined,
        formation: barreSous(corps, tFormation) ?? undefined,
        experience: barreSous(corps, tExperience) ?? undefined,
      },
      competence: cloner(competence!),
      ligneVide: cloner(ligneVide!),
      langue: langue ? cloner(langue) : null,
      formation1: cloner(formation1!),
      formation2: cloner(formation2!),
      date: cloner(date!),
      intitule: cloner(intitule!),
      puce: cloner(puce!),
      filet: cloner(filet ?? ligneVide!),
      ligneSimple: cloner(environnement ?? ligneSimpleCompetence ?? competence!),
      environnement: environnement ? cloner(environnement) : null,
    },
    analyse: { manques, signalements },
  };
}

function lire(contenu: Uint8Array): { zip: PizZip; doc: DocumentXml } {
  let zip: PizZip;
  try {
    zip = new PizZip(contenu);
  } catch {
    throw new ModeleIllisible("Ce fichier n'est pas un document Word (.docx) lisible.");
  }
  const xml = zip.file("word/document.xml")?.asText();
  if (!xml) throw new ModeleIllisible("Ce fichier Word n'a pas de corps de document.");
  return { zip, doc: new DOMParser().parseFromString(xml, "text/xml") as unknown as DocumentXml };
}

/** Le modèle convient-il ? Appelé au dépôt : un modèle qu'on ne saurait pas remplir est refusé. */
export function analyserModeleDossier(contenu: Uint8Array): AnalyseModeleDossier {
  return reperer(lire(contenu).doc).analyse;
}

// -----------------------------------------------------------------------------
//  Construire
// -----------------------------------------------------------------------------

/**
 * Le dossier en Word. `pied` remplit les champs du modèle (le BM qui
 * l'envoie) ; le contenu du dossier est posé ensuite, en texte.
 */
export function construireDossier(modele: Uint8Array, dossier: Dossier, pied: Record<string, string | null>): Uint8Array {
  const { zip, doc } = lire(remplirModele(modele, pied));
  const { reperes, analyse } = reperer(doc);
  if (!reperes) throw new ModeleIllisible(`Modèle de dossier incomplet, rubriques introuvables : ${analyse.manques.join(", ")}.`);
  const r = reperes;
  const t = r.titres;

  // 1) L'en-tête : le trigramme, jamais le nom.
  poserTexte(doc, r.entete[0], dossier.trigramme);
  poserTexte(doc, r.entete[1], dossier.poste);
  poserTexte(doc, r.entete[2], dossier.anneesExperience ?? "");

  // 2) COMPÉTENCES (+ LANGUES) : un bloc insécable.
  const remplacerZone = (titre: Element) => retirer(entre(r.corps, titre, titreSuivant(t, r.corps, titre)));

  garderAvecLeSuivant(doc, t.competences!);
  remplacerZone(t.competences!);
  let ancre = t.competences!;
  if (r.barres.competences) {
    ancre = insererApres(ancre, cloner(r.barres.competences));
    garderAvecLeSuivant(doc, ancre);
  }
  dossier.competences.forEach((ligne, i) => {
    const nouvelle = insererApres(ancre, cloner(r.competence));
    poserTexte(doc, nouvelle, ligne);
    garderAvecLeSuivant(doc, nouvelle);
    if (i < dossier.competences.length - 1) espaceApres(doc, nouvelle, 8);
    ancre = nouvelle;
  });

  if (t.langues && r.langue) {
    garderAvecLeSuivant(doc, t.langues);
    remplacerZone(t.langues);
    ancre = t.langues;
    dossier.langues.forEach((langue, i) => {
      const nouvelle = insererApres(ancre, cloner(r.langue!));
      poserTexte(doc, nouvelle, langue.niveau ? `${langue.langue}, ${langue.niveau}` : langue.langue);
      garderAvecLeSuivant(doc, nouvelle, i < dossier.langues.length - 1);
      ancre = nouvelle;
    });
  }

  // 3) FORMATION : insécable, sauf sa dernière ligne.
  garderAvecLeSuivant(doc, t.formation!);
  remplacerZone(t.formation!);
  ancre = t.formation!;
  if (r.barres.formation) {
    ancre = insererApres(ancre, cloner(r.barres.formation));
    garderAvecLeSuivant(doc, ancre);
  }
  dossier.formations.forEach((formation, i) => {
    const ligne1 = insererApres(ancre, cloner(r.formation1));
    poserTexte(doc, ligne1, `${formation.annee ?? ""} \t ${formation.diplome}`);
    garderAvecLeSuivant(doc, ligne1);
    const ligne2 = insererApres(ligne1, cloner(r.formation2));
    poserTexte(doc, ligne2, `\t ${formation.etablissement ?? ""}`);
    ancre = ligne2;
    if (i < dossier.formations.length - 1) {
      garderAvecLeSuivant(doc, ligne2);
      espaceApres(doc, ligne2, 8);
    }
  });

  // 4) EXPÉRIENCE : en haut de la page 2 seulement si la page 1 est pleine.
  garderAvecLeSuivant(doc, t.experience!);
  if (formationTientEnPage1(dossier.competences, dossier.langues, dossier.formations)) sautDePageAvant(doc, t.experience!);
  retirer(entre(r.corps, t.experience!, null));
  ancre = t.experience!;
  if (r.barres.experience) {
    ancre = insererApres(ancre, cloner(r.barres.experience));
    garderAvecLeSuivant(doc, ancre);
  }
  dossier.experiences.forEach((experience, i) => {
    if (i > 0) {
      ancre = insererApres(ancre, cloner(r.ligneVide));
      ancre = insererApres(ancre, cloner(r.ligneVide));
    }
    const date = insererApres(ancre, cloner(r.date));
    poserTexte(doc, date, `${experience.periode}\t${experience.entreprise}`);
    taquetADroite(doc, date);
    garderAvecLeSuivant(doc, date);
    ancre = date;

    const intitule = insererApres(ancre, cloner(r.intitule));
    poserTexte(doc, intitule, experience.titre);
    garderAvecLeSuivant(doc, intitule);
    ancre = intitule;

    if (experience.contexte?.trim()) {
      const contexte = insererApres(ancre, cloner(r.ligneSimple));
      poserTexte(doc, contexte, experience.contexte.trim(), true);
      garderAvecLeSuivant(doc, contexte);
      ancre = contexte;
    }

    ancre = insererApres(ancre, cloner(r.filet));
    for (const mission of experience.missions) {
      const puce = insererApres(ancre, cloner(r.puce));
      poserTexte(doc, puce, mission);
      ancre = puce;
    }
    if (experience.environnement?.trim()) {
      ancre = insererApres(ancre, cloner(r.ligneVide));
      const environnement = insererApres(ancre, cloner(r.environnement ?? r.ligneSimple));
      poserTexte(doc, environnement, `Environnement technique : ${experience.environnement.trim()}`);
      ancre = environnement;
    }
  });

  zip.file("word/document.xml", new XMLSerializer().serializeToString(doc as never));
  return zip.generate({ type: "uint8array", compression: "DEFLATE" });
}
