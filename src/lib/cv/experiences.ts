/**
 * =============================================================================
 *  Les expériences d'un CV CLASSIQUE (lot « Pré-remplissage »)
 * =============================================================================
 *  Un CV n'a pas de forme fixe : chacun écrit son parcours à sa façon. On ne
 *  prétend donc pas le lire comme un export LinkedIn. On part des PÉRIODES
 *  (« 03/2021 - 12/2023 », « avril 2019 – aujourd'hui », « 2017 - 2019 »),
 *  qui sont les seuls repères sûrs, et l'on cherche autour d'elles un
 *  intitulé de poste et un nom d'entreprise.
 *
 *  TOUT CE QUI SORT D'ICI EST « À VÉRIFIER » (décision de Louis du
 *  02/12/2026) : proposé coché, mais marqué, et modifiable avant
 *  l'enregistrement. Une expérience sans entreprise reconnaissable n'est pas
 *  proposée du tout — elle se saisit à la main, comme avant.
 *
 *  FONCTION PURE, sans IA ni réseau (règle 23).
 * =============================================================================
 */

import { normaliser } from "@/lib/utils";
import { lirePeriode, versTexteMois } from "@/lib/cv/periodes-cv";
import type { ExperienceLue } from "@/lib/cv/linkedin";

/** Au-delà, ce n'est plus un parcours mais une liste qu'on lit mal. */
const EXPERIENCES_MAX = 15;

/** Les titres qui ouvrent la partie « parcours » d'un CV. */
const TITRE_PARCOURS =
  /^(?:experiences?(?: professionnelles?)?|parcours(?: professionnel)?|professional experience|work experience|experience|emplois?|missions?(?: realisees)?|references? professionnelles?)\s*:?$/;

/** Les titres qui la ferment. */
const TITRE_APRES =
  /^(?:formations?|education|diplomes?|etudes|competences(?: techniques)?|skills|langues|languages|certifications?|centres? d'interets?|interets|loisirs|hobbies|projets personnels)\s*:?$/;

/** Une ligne de formation, pas d'emploi. */
const FORMATION =
  /\b(?:master|licence|bachelor|baccalaureat|\bbac\b|diplome|ecole|universite|university|iut|bts|dut|mba|doctorat|these|classe preparatoire|prepa|lycee|cursus|mastere)\b/;

/** Ce qui fait d'un morceau un INTITULÉ de poste plutôt qu'une entreprise. */
const MOTS_DE_POSTE =
  /ingenieur|developpeur|developer|engineer|consultant|chef de projet|project manager|architecte|analyste|analyst|administrateur|devops|scrum|product owner|technicien|tech lead|lead|responsable|directeur|director|manager|testeur|tester|qa\b|expert|fullstack|full stack|backend|frontend|stagiaire|stage|intern|alternant|alternance|apprenti|pmo|business analyst|data scientist|charge|assistant|commercial|sales|cto|cio|dsi|head of/;

/** Morceaux qui ne sont ni un poste ni une entreprise. */
const LIEU_OU_BRUIT = /^(?:cdi|cdd|freelance|independant|remote|teletravail|full remote|paris|lyon|france|ile-de-france)$/;

function decouper(texte: string): string[] {
  return texte
    .split(/\s+[-–—|·•]\s+|\s*\|\s*|\s+chez\s+|\s+at\s+|\s+@\s*|,\s+|\s*:\s+/i)
    .map((morceau) => morceau.replace(/^[-–—•·▪►*→:\s]+|[-–—•·▪►*→:,\s]+$/g, "").trim())
    .filter((morceau) => morceau.length >= 2 && morceau.length <= 80);
}

function estPoste(morceau: string): boolean {
  return MOTS_DE_POSTE.test(normaliser(morceau));
}

function estUtilisable(morceau: string): boolean {
  const n = normaliser(morceau);
  if (LIEU_OU_BRUIT.test(n)) return false;
  // Une phrase de description n'est pas un nom d'entreprise.
  if (morceau.split(" ").length > 8 || /[.;!?]$/.test(morceau)) return false;
  return /\p{L}/u.test(morceau);
}

/** Une ligne qui peut porter un poste ou une entreprise, au-dessus d'une période. */
function ligneDeContexte(ligne: string | undefined): boolean {
  if (!ligne) return false;
  if (ligne.length > 90 || /^[•·▪►*→-]/.test(ligne)) return false;
  return !lirePeriode(ligne) && !TITRE_PARCOURS.test(normaliser(ligne)) && !TITRE_APRES.test(normaliser(ligne));
}

/** La partie « parcours » du CV si elle est titrée, sinon tout le texte. */
function partieParcours(lignes: string[]): string[] {
  const debut = lignes.findIndex((ligne) => TITRE_PARCOURS.test(normaliser(ligne)));
  if (debut < 0) return lignes;
  const fin = lignes.slice(debut + 1).findIndex((ligne) => TITRE_APRES.test(normaliser(ligne)));
  return lignes.slice(debut + 1, fin < 0 ? lignes.length : debut + 1 + fin);
}

export function experiencesDuCv(texte: string): ExperienceLue[] {
  const lignes = partieParcours(
    texte
      .split(/\r?\n/)
      .map((ligne) => ligne.replace(/\s+/g, " ").trim())
      .filter(Boolean),
  );

  const experiences: ExperienceLue[] = [];
  for (const [index, ligne] of lignes.entries()) {
    const periode = lirePeriode(ligne);
    if (!periode?.debut) continue;

    // Ce qui reste de la ligne une fois la période retirée, puis jusqu'à deux
    // lignes au-dessus — c'est là que les CV écrivent le poste et l'entreprise.
    const reste = normaliser(ligne).replace(periode.ecrit, " ");
    const debutReste = normaliser(ligne).indexOf(periode.ecrit);
    const original = (ligne.slice(0, debutReste) + " " + ligne.slice(debutReste + periode.ecrit.length)).trim();
    const contexte = [
      ...(reste.trim() ? [original] : []),
      ...[lignes[index - 1], lignes[index - 2]].filter((l, i, tous) => ligneDeContexte(l) && (i === 0 || ligneDeContexte(tous[0]))),
    ] as string[];

    const morceaux = contexte.flatMap(decouper).filter(estUtilisable);
    if (morceaux.some((morceau) => FORMATION.test(normaliser(morceau)))) continue;

    const role = morceaux.find(estPoste) ?? null;
    const entreprise = morceaux.find((morceau) => morceau !== role && !estPoste(morceau)) ?? null;
    if (!entreprise) continue;

    experiences.push({
      entreprise,
      role,
      debut: versTexteMois(periode.debut),
      fin: periode.fin ? versTexteMois(periode.fin) : null,
      enCours: periode.enCours,
      aVerifier: true,
    });
    if (experiences.length >= EXPERIENCES_MAX) break;
  }
  return experiences;
}
