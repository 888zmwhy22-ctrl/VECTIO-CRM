/**
 * =============================================================================
 *  Recherche de profils : le CV et les commentaires (fonctions pures)
 * =============================================================================
 *  Lot « Recherche de profils par l'IA » (décisions de Louis du 08/12/2026).
 *  La recherche de profils d'un besoin (lot 19) lit aussi, pour les
 *  candidats EN PROCESS et les consultants EN INTERCONTRAT, le texte de leur
 *  CV et leurs commentaires : notes de la fiche, comptes rendus d'entretien,
 *  sujet et compte rendu de leurs échanges.
 *
 *  Deux usages, deux exigences :
 *    - LES RÈGLES (`motsTrouves`) ne font que COMPTER des mots : rien n'en
 *      sort, la raison dit seulement « dont N lues dans le CV ou les
 *      commentaires ».
 *    - CLAUDE (`commentairesPourIa`, `cvPourIa`) reçoit du texte : il part
 *      sans nom, sans coordonnées et sans montant. Dans les commentaires, les
 *      noms de personnes et d'entreprises que le CRM CONNAÎT (candidats,
 *      contacts, collaborateurs, comptes) sont remplacés, ainsi que tout nom
 *      précédé d'une civilité. Un nom que le CRM ne connaît pas, écrit sans
 *      civilité, peut passer : c'est la limite, et elle est dite dans
 *      `docs/EXPLOITATION.md` § 4.9.
 *
 *  Ni IA, ni réseau, ni base : ce fichier se teste seul.
 * =============================================================================
 */

import { normaliser } from "@/lib/utils";
import { pseudonymiserCv, sansCoordonnees } from "@/lib/dossier-competences";

/** Ce que le CRM lit d'un profil, au-delà de ses compétences et de son poste. */
export type TextesLus = {
  /** Le texte du dernier CV lu, ou `null`. */
  cv: string | null;
  /** Les commentaires, du plus récent au plus ancien. */
  commentaires: string[];
};

/**
 * Combien de mots du besoin se trouvent sur la FICHE (compétences, poste), et
 * combien SEULEMENT dans le CV ou les commentaires. Un mot compte une fois :
 * sur la fiche s'il y est, sinon dans les textes lus.
 */
export function motsTrouves(
  mots: readonly string[],
  fiche: string,
  lus: TextesLus | null,
): { surLaFiche: number; dansLesTextes: number } {
  const texteFiche = normaliser(fiche);
  const texteLu = lus
    ? normaliser([lus.cv ?? "", ...lus.commentaires].join(" "))
    : "";
  let surLaFiche = 0;
  let dansLesTextes = 0;
  for (const mot of mots) {
    if (texteFiche.includes(mot)) surLaFiche += 1;
    else if (texteLu && contientLeMot(texteLu, mot)) dansLesTextes += 1;
  }
  return { surLaFiche, dansLesTextes };
}

/**
 * Dans un long texte, un mot court ne doit pas se trouver au milieu d'un
 * autre : « go » n'est pas dans « google ». Sur la fiche, on garde la
 * comparaison d'avant (lot 19), écrite par une personne pour ça.
 */
function contientLeMot(texte: string, mot: string): boolean {
  const motif = mot.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${motif}(?![\\p{L}\\p{N}])`, "u").test(
    texte,
  );
}

// -----------------------------------------------------------------------------
//  Ce qui part vers Claude
// -----------------------------------------------------------------------------

/** Ce qu'un profil envoie au plus : de quoi juger, pas un dossier complet. */
export const CV_POUR_IA_MAX = 6_000;
export const COMMENTAIRES_POUR_IA_MAX = 1_500;

/**
 * Un montant : « 55 k€ », « 52 000 € », « 600 euros », « 45K », et ce qui suit
 * un mot de rémunération (« TJM 550 », « salaire : 48 000 »). Une
 * rémunération ne part jamais, même glissée dans un commentaire.
 */
const MONTANT =
  /\d[\d\s.,]*\s*(?:k\s*€|k\s*eur(?:os?)?\b|keur\b|€|eur(?:os?)?\b|k\b)/giu;
const APRES_REMUNERATION =
  /\b(tjm|taux journalier|salaire|r[ée]mun[ée]ration|pr[ée]tentions?|package|fixe|variable|brut|net)(\s*(?:de|:|à|a|=|actuel|souhait[ée]e?s?)?\s*)\d[\d\s.,]*/giu;

export function sansMontants(texte: string): string {
  return texte
    .replace(APRES_REMUNERATION, "$1$2[montant]")
    .replace(MONTANT, "[montant]");
}

/** « M. Durand », « Mme Le Gall », « Madame Martin » : une personne, connue ou non. */
const CIVILITE =
  /\b(M\.|Mr\.?|Mme|Mlle|Monsieur|Madame|Mademoiselle)\s+\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)?/gu;

/**
 * Les noms que le CRM connaît, prêts à être cherchés : des suites de mots
 * normalisés. Un nom d'UN mot n'est remplacé que s'il est écrit avec une
 * majuscule (« Martin », pas « un petit projet » face à M. Petit) ; un nom
 * de plusieurs mots l'est toujours.
 */
export type NomsConnus = {
  personnes: ReadonlySet<string>;
  entreprises: ReadonlySet<string>;
};

/** Construit les ensembles de noms : prénom et nom séparément, et ensemble. */
export function nomsConnus(
  personnes: readonly { prenom: string | null; nom: string | null }[],
  entreprises: readonly string[],
): NomsConnus {
  const p = new Set<string>();
  for (const { prenom, nom } of personnes) {
    const pr = prenom ? cle(prenom) : "";
    const n = nom ? cle(nom) : "";
    if (pr.length >= 3) p.add(pr);
    if (n.length >= 3) p.add(n);
    if (pr && n) {
      p.add(`${pr} ${n}`);
      p.add(`${n} ${pr}`);
    }
  }
  const e = new Set<string>();
  for (const nom of entreprises) {
    const c = cle(nom);
    if (c.length >= 2) e.add(c);
  }
  return { personnes: p, entreprises: e };
}

/** Une clé de nom : sans accents, sans casse, la ponctuation en espaces. */
function cle(valeur: string): string {
  return normaliser(valeur.replace(/[^\p{L}\p{N}]+/gu, " "));
}

/** Plus long nom cherché, en mots : « Banque Populaire Grand Ouest ». */
const MOTS_MAX = 4;

/**
 * Remplace, dans un texte, chaque nom connu par « [personne] » ou
 * « [entreprise] », le plus long d'abord. Le texte est découpé en mots ; une
 * suite de mots séparés par des blancs ou des traits d'union est comparée
 * aux noms connus.
 */
export function remplacerNomsConnus(texte: string, noms: NomsConnus): string {
  const mots = [...texte.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)].map(
    (m) => ({
      debut: m.index!,
      fin: m.index! + m[0].length,
      brut: m[0],
    }),
  );
  const remplacements: { debut: number; fin: number; par: string }[] = [];
  let i = 0;
  while (i < mots.length) {
    let trouve: { n: number; par: string } | null = null;
    for (let n = Math.min(MOTS_MAX, mots.length - i); n >= 1 && !trouve; n--) {
      // Les mots doivent se suivre : seuls des blancs ou des tirets entre eux.
      let contigu = true;
      for (let k = i + 1; k < i + n; k++) {
        if (!/^[\s-]+$/u.test(texte.slice(mots[k - 1].fin, mots[k].debut)))
          contigu = false;
      }
      if (!contigu) continue;
      const suite = cle(
        mots
          .slice(i, i + n)
          .map((m) => m.brut)
          .join(" "),
      );
      // Un seul mot : il faut une majuscule pour en faire un nom propre.
      if (n === 1 && !/^\p{Lu}/u.test(mots[i].brut)) continue;
      if (noms.personnes.has(suite)) trouve = { n, par: "[personne]" };
      else if (noms.entreprises.has(suite)) trouve = { n, par: "[entreprise]" };
    }
    if (trouve) {
      remplacements.push({
        debut: mots[i].debut,
        fin: mots[i + trouve.n - 1].fin,
        par: trouve.par,
      });
      i += trouve.n;
    } else {
      i += 1;
    }
  }
  let resultat = texte;
  for (const r of remplacements.reverse())
    resultat = resultat.slice(0, r.debut) + r.par + resultat.slice(r.fin);
  // « [personne] [personne] » quand prénom et nom étaient connus séparément.
  return resultat.replace(/\[personne\](?:[\s-]+\[personne\])+/g, "[personne]");
}

/**
 * Les commentaires d'un profil, prêts à partir : coordonnées retirées,
 * montants retirés, le candidat remplacé par son code, les noms connus et
 * les civilités remplacés. Tronqués à `COMMENTAIRES_POUR_IA_MAX`, les plus
 * récents d'abord.
 */
export function commentairesPourIa(
  commentaires: readonly string[],
  identite: { prenom: string; nom: string },
  code: string,
  noms: NomsConnus,
): string | null {
  const nettoyes: string[] = [];
  let longueur = 0;
  for (const brut of commentaires) {
    const propre = nettoyer(brut, identite, code, noms);
    if (!propre) continue;
    const reste = COMMENTAIRES_POUR_IA_MAX - longueur;
    if (reste <= 0) break;
    const morceau =
      propre.length > reste ? `${propre.slice(0, reste)}…` : propre;
    nettoyes.push(`- ${morceau}`);
    longueur += morceau.length;
  }
  return nettoyes.length > 0 ? nettoyes.join("\n") : null;
}

/** Le CV d'un profil, prêt à partir : celui du lot 20, sans montant, tronqué. */
export function cvPourIa(
  texte: string | null,
  identite: { prenom: string; nom: string },
  code: string,
): string | null {
  if (!texte?.trim()) return null;
  const propre = sansMontants(pseudonymiserCv(texte, identite, code))
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!propre) return null;
  return propre.length > CV_POUR_IA_MAX
    ? `${propre.slice(0, CV_POUR_IA_MAX)}…`
    : propre;
}

function nettoyer(
  texte: string,
  identite: { prenom: string; nom: string },
  code: string,
  noms: NomsConnus,
): string {
  // L'ordre compte : la civilité d'abord (elle emporte le nom qui la suit),
  // puis le candidat lui-même, puis les noms connus.
  const sansCivilite = sansMontants(sansCoordonnees(texte)).replace(
    CIVILITE,
    "[personne]",
  );
  return remplacerNomsConnus(
    pseudonymiserCv(sansCivilite, identite, code),
    noms,
  )
    .replace(/\s+/g, " ")
    .trim();
}
