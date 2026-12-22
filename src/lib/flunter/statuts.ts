/**
 * =============================================================================
 *  Flunter — ce que vaut un statut de lead Flunter dans le CRM (pur)
 * =============================================================================
 *  Flunter range ses leads par statuts (`contactStatuses`) : « new »,
 *  « in_progress », et ceux que l'organisation ajoute (« Warm lead »…). La
 *  correspondance vers `STATUTS_CONTACT` se RÈGLE dans Administration › Aide
 *  à l'appel (table `statuts_flunter`) ; sans réglage, elle se déduit du
 *  libellé, prudemment : ce qu'on ne reconnaît pas ne change RIEN.
 *
 *  CE QUI NE SE DÉDUIT JAMAIS : l'opposition au démarchage (règle 4) — un
 *  « do not call » chez Flunter ne fait pas un contact opposé dans le CRM, il
 *  se déclare sur la fiche. Et « À contacter » : revenir en arrière effacerait
 *  le travail fait, la valeur reste « ne rien changer ».
 * =============================================================================
 */

import { STATUTS_CONTACT_PROPOSES, type StatutContactPropose } from "@/lib/referentiels";

/** Les statuts du CRM qu'un statut Flunter peut poser. */
/**
 * 22/12/2026 (décision de Louis) : « Intéressé » ne se pose plus — ni à la
 * main, ni par Flunter. Il n'est plus proposé au réglage ; un réglage ancien
 * qui le visait se LIT « Contacté » (`ramenerInteresse`), sans réécrire la
 * table : la ligne reste, son effet change.
 */
export const STATUTS_DEDUCTIBLES = STATUTS_CONTACT_PROPOSES.map((s) => s.valeur).filter(
  (v) => v !== "A_CONTACTER" && v !== "RENCONTRE" && v !== "INTERESSE",
) as Exclude<StatutContactPropose, "A_CONTACTER" | "RENCONTRE" | "INTERESSE">[];
export type StatutDeductible = (typeof STATUTS_DEDUCTIBLES)[number];

export function estStatutDeductible(valeur: string | null | undefined): valeur is StatutDeductible {
  return (STATUTS_DEDUCTIBLES as readonly string[]).includes(valeur ?? "");
}

/** Un réglage enregistré avant le 22/12/2026 sur « Intéressé » vaut « Contacté ». */
export function ramenerInteresse(valeur: string | null | undefined): string | null {
  return valeur === "INTERESSE" ? "CONTACTE" : (valeur ?? null);
}

const INTERET = /\bwon\b|\bgagne\b|\bqualified\b|\bqualifie|\bhot\b|\bwarm\b|\bchaud\b|\btiede\b|\binterested\b|\binteresse\b/;
const REFUS = /\bnot interested\b|\bpas interesse|\bnon interesse|\blost\b|\bperdu\b|\brefus/;

const sansAccents = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[._-]/g, " ");

/** Les clés de base de Flunter, en français. */
const LIBELLES_CONNUS: Record<string, string> = {
  new: "Nouveau",
  in_progress: "En cours",
  warm_lead: "Lead tiède",
  hot_lead: "Lead chaud",
  cold_lead: "Lead froid",
  not_interested: "Pas intéressé",
  won: "Gagné",
  lost: "Perdu",
};

/** « in_progress » → « En cours » ; un libellé personnalisé reste tel quel. */
export function libelleStatutFlunter(cle: string, libelle: string | null = null): string {
  const base = cle.replace(/^status\./, "").replace(/^contact_status\./, "");
  // Le libellé de Flunter, tel quel, quand c'en est un (10/12/2026) ; une
  // simple clé de traduction se traduit.
  // « in_progress », « status.new » sont des CLÉS (minuscules, chiffres, « _ »
  // et « . » seulement) ; « Warm lead », « Relance J+7 » sont des libellés.
  if (libelle && !/^[a-z0-9_.]+$/.test(libelle)) return libelle;
  return LIBELLES_CONNUS[base] ?? base.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/**
 * La correspondance PAR DÉFAUT, d'après la clé et le libellé. Ordre voulu :
 * « pas intéressé » avant « intéressé », « injoignable » avant le reste.
 */
export function statutParDefaut(cle: string, libelle: string | null = null): StatutDeductible | null {
  const t = sansAccents(`${cle} ${libelle ?? ""}`);
  if (REFUS.test(t)) return "PAS_INTERESSE";
  if (/\bwrong (number|contact)\b|\binvalide?\b|\binjoignable\b|\bmauvais (numero|contact)\b|\bleft company\b/.test(t)) return "INJOIGNABLE";
  if (/\bno answer\b|\bunreachable\b|\bne repond|\bnrp\b/.test(t)) return "NRP";
  // « Rencontré » (RENCONTRE) ne se déduit JAMAIS de Flunter : seul un RDV
  // RÉALISÉ, confirmé dans le CRM, le pose (16/12 puis 18/12/2026). « RDV
  // pris », « meeting » font « Contacté ». Depuis le 22/12/2026, un succès
  // (gagné, qualifié) aussi : « Intéressé » ne se pose plus. Réglable dans
  // Administration › Aide à l'appel ; c'est ici le défaut.
  if (/\bwon\b|\bgagne\b|\bqualified\b|\bqualifie/.test(t)) return "CONTACTE";
  if (/\bmeeting\b|\brdv\b|\brendez vous\b/.test(t)) return "CONTACTE";
  // 22/12/2026 (décision de Louis) : un lead chaud, tiède ou « intéressé »
  // fait « Contacté » — « Intéressé » faisait doublon et ne se pose plus. Un
  // rappel, une relance, une discussion : « Contacté » aussi.
  if (/\bhot\b|\bwarm\b|\bchaud\b|\btiede\b|\binterested\b|\binteresse\b/.test(t)) return "CONTACTE";
  if (/\bcall ?back\b|\bfollow ?up\b|\brappel|\brelance|\bnegociation\b|\bdiscussion\b/.test(t)) return "CONTACTE";
  if (/\bin progress\b|\ben cours\b|\bcontacted\b|\bcontacte\b|\bcold\b|\bfroid\b/.test(t)) return "CONTACTE";
  // « new », « do not call » et l'inconnu : on ne change rien.
  return null;
}

/**
 * UN LEAD QUI DIT DE L'INTÉRÊT GARDE LA MAIN (22/12/2026). Jusqu'au 22/12,
 * « Warm lead », « Hot lead », « Gagné », « Qualifié » faisaient « Intéressé »
 * et, n'étant pas un simple « on a appelé », PRIMAIENT sur le résultat du
 * dernier appel (`flunter-retour.ts`). Ils font désormais « Contacté » : sans
 * ce drapeau, un « Pas de réponse » ou un « Pas intéressé » les écraserait —
 * le classement du BM dans Flunter perdrait face à l'issue d'un appel. Un
 * réglage ancien sur « Intéressé » garde la même priorité.
 */
export function leadDitDeLInteret(
  cleFlunter: string | null,
  reglees: ReadonlyMap<string, string | null>,
  libelles: ReadonlyMap<string, string> = new Map(),
): boolean {
  if (!cleFlunter) return false;
  if (reglees.has(cleFlunter)) return reglees.get(cleFlunter) === "INTERESSE";
  return INTERET.test(sansAccents(`${cleFlunter} ${libelles.get(cleFlunter) ?? ""}`)) && !REFUS.test(sansAccents(`${cleFlunter} ${libelles.get(cleFlunter) ?? ""}`));
}

/** Le statut du CRM que pose un statut Flunter : réglé, sinon déduit. `null` = ne rien changer. */
export function statutDuLead(
  cleFlunter: string | null,
  reglees: ReadonlyMap<string, string | null>,
  libelles: ReadonlyMap<string, string> = new Map(),
): StatutDeductible | null {
  if (!cleFlunter) return null;
  if (reglees.has(cleFlunter)) {
    const reglee = ramenerInteresse(reglees.get(cleFlunter));
    return estStatutDeductible(reglee) ? reglee : null;
  }
  return statutParDefaut(cleFlunter, libelles.get(cleFlunter) ?? null);
}
