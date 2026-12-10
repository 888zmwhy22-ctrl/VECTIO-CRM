/**
 * =============================================================================
 *  Flunter — les préférences de l'organisation (10/12/2026)
 * =============================================================================
 *  `GET /v1/organization/preferences` rend, dans `data`, trois tables CLÉ →
 *  élément (spécification publique `api.flunter.com/v1/doc.json`, relue le
 *  10/12/2026) :
 *    · `contactFields`   : { label, enabled, visible, required, custom } ;
 *    · `outcomes`        : { label, value, enabled, editable, custom } — les
 *      issues d'appel, la clé ET `value` sont l'identifiant (`callOutcome`) ;
 *    · `contactStatuses` : { label, enabled, custom } — les statuts de lead.
 *
 *  `PUT` est partiel AU PREMIER NIVEAU, mais `contactFields` y REMPLACE toute
 *  la configuration : on renvoie donc chaque champ tel que lu, plus les
 *  nôtres. Un nouveau champ est obligatoirement `custom: true, required:
 *  false`. On ne touche JAMAIS aux champs existants, aux issues ni aux
 *  statuts : le CRM n'ajoute que SES champs, et seulement s'ils manquent.
 *
 *  Si la lecture ne rend pas la table des champs, on n'écrit RIEN : un `PUT`
 *  construit sur une lecture incomplète effacerait la configuration de Louis.
 * =============================================================================
 */

import { ADRESSE_FLUNTER, type EchecFlunter, type LecteurFlunter } from "@/lib/flunter/appels";

type Brut = Record<string, unknown>;
const objet = (v: unknown): Brut | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Brut) : null);
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const entier = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

/**
 * LES CHAMPS QUE LE CRM REMPLIT CHEZ FLUNTER, et rien d'autre. La clé est
 * notre identifiant chez Flunter : elle ne change jamais (règle 14), seul le
 * libellé peut se renommer dans Flunter. Rien de sensible n'y entre : ni
 * rémunération, ni compte rendu, ni donnée d'un tiers (`contexte.ts`).
 */
export const CHAMPS_CRM = [
  { cle: "crmContexte", libelle: "Contexte CRM" },
  { cle: "crmDernierEchange", libelle: "Dernier échange (CRM)" },
  { cle: "crmTentatives", libelle: "Tentatives (CRM)" },
  { cle: "crmAccroche", libelle: "Accroche (CRM)" },
  // 10/12/2026 : le profil LinkedIn, pour l'ouvrir depuis la fiche d'appel.
  { cle: "crmLinkedin", libelle: "LinkedIn (CRM)" },
] as const;
export type CleChampCrm = (typeof CHAMPS_CRM)[number]["cle"];

export type PreferencesFlunter = {
  /** Tels que lus : à renvoyer tels quels avec nos ajouts. */
  champs: Record<string, Brut>;
  issues: { valeur: number; libelle: string; active: boolean }[];
  statuts: { cle: string; libelle: string; active: boolean }[];
};

type Lu<T> = { succes: true; donnees: T } | EchecFlunter;

function messageStatut(statut: number): string {
  if (statut === 401) return "Flunter refuse la clé d'API (expirée ou révoquée : à renouveler au coffre).";
  if (statut === 403) return "La clé d'API Flunter n'est pas celle d'un administrateur : elle ne peut pas lire ni régler les préférences.";
  if (statut === 422) return "Flunter refuse le réglage des champs personnalisés (422).";
  if (statut === 429) return "Flunter limite les appels : réessayez dans une minute.";
  return `Flunter a répondu ${statut}.`;
}

async function appeler(lire: LecteurFlunter, cle: string, method: "GET" | "PUT", corps?: Brut): Promise<Lu<Brut>> {
  let reponse: Awaited<ReturnType<LecteurFlunter>>;
  try {
    reponse = await lire(`${ADRESSE_FLUNTER}/organization/preferences`, {
      method,
      headers: { "x-api-key": cle, Accept: "application/json", ...(corps ? { "Content-Type": "application/json" } : {}) },
      ...(corps ? { body: JSON.stringify(corps) } : {}),
    });
  } catch {
    return { succes: false, statut: null, message: "Flunter ne répond pas." };
  }
  if (!reponse.ok) return { succes: false, statut: reponse.status, message: messageStatut(reponse.status) };
  let json: unknown = null;
  try {
    json = await reponse.json();
  } catch {
    json = null;
  }
  return { succes: true, donnees: objet(objet(json)?.data) ?? {} };
}

/** Une table CLÉ → élément de Flunter ; `null` si absente ou illisible. */
function table(v: unknown): Record<string, Brut> | null {
  const brut = objet(v);
  if (!brut) return null;
  const rangee: Record<string, Brut> = {};
  for (const [cle, element] of Object.entries(brut)) {
    const lu = objet(element);
    if (lu) rangee[cle] = lu;
  }
  return rangee;
}

/** Lit les préférences. Une table absente rend une liste vide — sauf les champs, rendus `{}` et marqués. */
export async function lirePreferencesFlunter(lire: LecteurFlunter, cle: string): Promise<Lu<PreferencesFlunter & { champsLus: boolean }>> {
  const lu = await appeler(lire, cle, "GET");
  if (!lu.succes) return lu;
  const champs = table(lu.donnees.contactFields);
  const issues = Object.entries(table(lu.donnees.outcomes) ?? {})
    .map(([cleIssue, issue]) => ({
      valeur: entier(issue.value) ?? (/^\d+$/.test(cleIssue) ? Number(cleIssue) : null),
      libelle: texte(issue.label),
      active: issue.enabled !== false,
    }))
    .filter((issue): issue is { valeur: number; libelle: string; active: boolean } => issue.valeur !== null && issue.libelle !== null)
    .sort((a, b) => a.valeur - b.valeur);
  const statuts = Object.entries(table(lu.donnees.contactStatuses) ?? {})
    .map(([cleStatut, statut]) => ({ cle: cleStatut, libelle: texte(statut.label) ?? cleStatut, active: statut.enabled !== false }))
    .sort((a, b) => a.cle.localeCompare(b.cle));
  return { succes: true, donnees: { champs: champs ?? {}, champsLus: champs !== null, issues, statuts } };
}

export type ChampsAssures = {
  /** Les champs du CRM présents chez Flunter (créés ou déjà là). */
  disponibles: Set<CleChampCrm>;
  /** Ceux que cet appel vient de créer, par libellé. */
  crees: string[];
  /** Pourquoi le contexte ne part pas, le cas échéant. */
  message: string | null;
};

/**
 * S'assure que les champs du CRM existent chez Flunter : les crée s'ils
 * manquent, réutilise sinon. Un champ désactivé par Louis dans Flunter n'est
 * PAS réactivé — c'est son choix ; il n'est simplement pas rempli.
 */
export async function assurerChampsCrm(lire: LecteurFlunter, cle: string): Promise<ChampsAssures> {
  const aucun = (message: string): ChampsAssures => ({ disponibles: new Set(), crees: [], message });
  const lu = await lirePreferencesFlunter(lire, cle);
  if (!lu.succes) return aucun(`Contexte non envoyé : ${lu.message}`);
  if (!lu.donnees.champsLus) return aucun("Contexte non envoyé : Flunter n'a pas rendu ses champs de contact.");

  const champs = lu.donnees.champs;
  const manquants = CHAMPS_CRM.filter((champ) => !champs[champ.cle]);
  const disponibles = new Set<CleChampCrm>(CHAMPS_CRM.filter((champ) => champs[champ.cle] && champs[champ.cle].enabled !== false).map((c) => c.cle));
  if (manquants.length === 0) return { disponibles, crees: [], message: null };

  const complets: Record<string, Brut> = { ...champs };
  for (const champ of manquants) {
    complets[champ.cle] = { label: champ.libelle, enabled: true, visible: true, required: false, custom: true };
  }
  const ecrit = await appeler(lire, cle, "PUT", { contactFields: complets });
  if (!ecrit.succes) return { disponibles, crees: [], message: `Champs « Contexte CRM » non créés : ${ecrit.message}` };
  for (const champ of manquants) disponibles.add(champ.cle);
  return { disponibles, crees: manquants.map((champ) => champ.libelle), message: null };
}
