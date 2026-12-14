/**
 * =============================================================================
 *  Flunter — ce que vaut une issue d'appel Flunter dans le CRM (fonctions pures)
 * =============================================================================
 *  Flunter numérote ses issues (`callOutcome`) ; leur libellé est une clé de
 *  traduction (« outcome.not_interested ») ou une issue personnalisée de
 *  l'organisation. La correspondance se RÈGLE dans Administration › Aide à
 *  l'appel (table `issues_flunter`) ; sans réglage, elle se déduit du libellé
 *  (`issueParDefaut`), prudemment : ce qu'on ne reconnaît pas ne donne AUCUNE
 *  issue plutôt qu'une issue fausse.
 *
 *  SEULES QUATRE ISSUES SE DÉDUISENT : répondeur, ne répond pas, pas
 *  intéressé, rappeler. « RDV pris » crée un rendez-vous dans le CRM — une
 *  issue Flunter ne le fabrique pas : il se saisit dans le Mode appel, avec sa
 *  date (« Besoin détecté » n'est plus proposé depuis le 14/12/2026).
 * =============================================================================
 */

import type { IssueAppel } from "@/lib/referentiels";

/** Les issues du CRM qu'une issue Flunter peut donner. */
export const ISSUES_DEDUCTIBLES = ["REPONDEUR", "NRP", "PAS_INTERESSE", "RAPPELER"] as const satisfies readonly IssueAppel[];
export type IssueDeductible = (typeof ISSUES_DEDUCTIBLES)[number];

/**
 * Ce qu'une issue Flunter peut RÉGLER dans Administration › Aide à l'appel :
 * les quatre issues déduites, plus « RDV pris » (10/12/2026). Celle-ci ne
 * fabrique RIEN à l'import — l'appel reste sans issue — : elle signale le
 * contact dans Ma journée, où son auteur confirme le P+ (`rdv-flunter.ts`).
 */
export const ISSUES_REGLABLES = [...ISSUES_DEDUCTIBLES, "RDV_PRIS"] as const satisfies readonly IssueAppel[];

export function estIssueDeductible(valeur: string | null | undefined): valeur is IssueDeductible {
  return (ISSUES_DEDUCTIBLES as readonly string[]).includes(valeur ?? "");
}

/** Statuts Flunter où personne n'a décroché : 4 sans réponse, 5 occupé, 6 annulé, 8 échec. */
const SANS_REPONSE = new Set([4, 5, 6, 8]);

const sansAccents = (texte: string) => texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Les libellés connus de Flunter, en français. */
const LIBELLES_CONNUS: Record<string, string> = {
  not_interested: "Pas intéressé",
  wrong_contact: "Mauvais contact",
  wrong_number: "Mauvais numéro",
  call_back: "À rappeler",
  callback: "À rappeler",
  voicemail: "Messagerie",
  no_answer: "Pas de réponse",
  invalid_number: "Numéro invalide",
  wrong_phone_number: "Numéro invalide",
  busy: "Occupé",
  not_relevant: "Hors cible",
  meeting: "Rendez-vous",
  meeting_booked: "Rendez-vous pris",
  interested: "Intéressé",
};

/** « outcome.not_interested » → « Pas intéressé » ; un texte libre reste tel quel. */
export function libelleIssueFlunter(cle: string): string {
  // Une clé nue (« no_answer ») se traduit comme « outcome.no_answer ».
  if (/^[a-z0-9_]+$/.test(cle) && LIBELLES_CONNUS[cle]) return LIBELLES_CONNUS[cle];
  const morceaux = cle.split(".");
  if (morceaux[0] !== "outcome" || morceaux.length < 2) return cle;
  const base = LIBELLES_CONNUS[morceaux[1]] ?? morceaux[1].replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const indexPerso = morceaux.indexOf("custom");
  return indexPerso >= 0 ? `${base} (personnalisée${morceaux[indexPerso + 1] ? ` ${morceaux[indexPerso + 1]}` : ""})` : base;
}

/** Le dernier recours, quand ni le cache ni Flunter ne connaissent ce résultat. */
export const RESULTAT_FLUNTER_INCONNU = "Résultat Flunter";

/**
 * Le LIBELLÉ D'UN RÉSULTAT tel que Flunter le montre (décision de Louis du
 * 10/12/2026) : celui des préférences de l'organisation, traduit s'il n'est
 * qu'une clé (« outcome.no_answer » → « Pas de réponse »), tel quel sinon.
 * JAMAIS un numéro : inconnu, c'est « Résultat Flunter ».
 */
export function libelleResultatFlunter(valeur: number | null, libelles: ReadonlyMap<number, string>): string | null {
  if (valeur === null) return null;
  const brut = libelles.get(valeur);
  return brut ? libelleIssueFlunter(brut) : RESULTAT_FLUNTER_INCONNU;
}

/**
 * La correspondance PAR DÉFAUT, d'après le libellé. Ordre voulu : « pas
 * intéressé » se teste avant « intéressé », et rien d'autre ne se devine.
 */
export function issueParDefaut(libelle: string): IssueDeductible | null {
  const t = sansAccents(libelle).replace(/[._-]/g, " ");
  if (/\bnot interested\b|\bpas interesse|\bnon interesse/.test(t)) return "PAS_INTERESSE";
  if (/\bcall ?back\b|\brecall\b|\brappel/.test(t)) return "RAPPELER";
  if (/\bvoice ?mail\b|\brepondeur\b|\bmessagerie\b/.test(t)) return "REPONDEUR";
  if (/\bno answer\b|\bunreachable\b|\bne repond|\bnrp\b|\binjoignable\b|\bpas de reponse\b/.test(t)) return "NRP";
  return null;
}

/**
 * « RENDEZ-VOUS PRIS » se lit-il dans ce libellé Flunter (résultat d'appel ou
 * statut de lead) ? « meeting », « meeting booked », « Rendez-vous pris »,
 * « RDV ». Prudent comme `issueParDefaut` : rien d'autre ne se devine.
 */
export function libelleDitRendezVous(libelle: string): boolean {
  const t = sansAccents(libelleIssueFlunter(libelle)).replace(/[._-]/g, " ");
  return /\bmeeting\b|\brendez ?vous\b|\brdv\b/.test(t);
}

/**
 * Ce résultat d'appel Flunter vaut-il « RDV pris » ? La correspondance RÉGLÉE
 * d'abord (`issues_flunter`), sinon le libellé.
 */
export function resultatDitRendezVous(
  valeur: number | null,
  reglees: ReadonlyMap<number, string | null>,
  libelles: ReadonlyMap<number, string>,
): boolean {
  if (valeur === null) return false;
  if (reglees.has(valeur)) return reglees.get(valeur) === "RDV_PRIS";
  const libelle = libelles.get(valeur);
  return libelle ? libelleDitRendezVous(libelle) : false;
}

/**
 * L'issue que le CRM peut affirmer pour un appel. Les faits de l'appel
 * passent d'abord — messagerie, personne n'a décroché —, puis l'issue choisie
 * par l'appelant dans Flunter : réglée, sinon déduite de son libellé.
 */
export function issueDeLAppel(
  appel: { messagerie?: boolean; statut: number; issue: number | null },
  reglees: ReadonlyMap<number, string | null>,
  libelles: ReadonlyMap<number, string>,
): IssueDeductible | null {
  // `messagerie` n'est plus lue chez Flunter (règle 25, 10/12/2026) : seul un
  // appelant qui le sait d'ailleurs la passe ; sinon l'issue « voicemail » le dit.
  if (appel.messagerie) return "REPONDEUR";
  if (SANS_REPONSE.has(appel.statut)) return "NRP";
  if (appel.issue === null) return null;
  if (reglees.has(appel.issue)) {
    const reglee = reglees.get(appel.issue) ?? null;
    return estIssueDeductible(reglee) ? reglee : null;
  }
  const libelle = libelles.get(appel.issue);
  return libelle ? issueParDefaut(libelle) : null;
}
