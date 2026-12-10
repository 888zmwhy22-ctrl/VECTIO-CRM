/**
 * =============================================================================
 *  Flunter — le contexte que le CRM écrit sur un contact envoyé (pur)
 * =============================================================================
 *  Décision de Louis du 10/12/2026 : quand une liste part en campagne, le BM
 *  doit avoir le contexte du CRM SOUS LES YEUX dans Flunter. Quatre champs
 *  personnalisés (`CHAMPS_CRM`, `preferences.ts`) : la synthèse, le dernier
 *  échange, les tentatives, l'accroche.
 *
 *  CE QUI N'Y ENTRE JAMAIS (règle 25, et « rien de sensible ») : un compte
 *  rendu ou une note (texte libre, qui nomme n'importe qui), une
 *  rémunération, un TJM, le prénom d'un consultant (une donnée de tiers), un
 *  candidat. Seulement des DATES, des RÉSULTATS et des PRÉNOMS de collègues
 *  du CRM — ce que l'écran « Avant d'appeler » montre déjà à qui appelle.
 *  Le texte des champs est construit ici, et nulle part ailleurs : un test
 *  confronte ce qui sort à ce qu'on a mis dans la base.
 * =============================================================================
 */

import type { CleChampCrm } from "@/lib/flunter/preferences";

/** Flunter range des chaînes ; au-delà, on coupe proprement. */
export const LONGUEUR_CHAMP_MAX = 500;

export type FaitsContexteFlunter = {
  tentatives: { nombre: number; derniereLe: Date | null };
  dernier: { le: Date; resultat: string; qui: string | null } | null;
  /** Le dernier échange avec un AUTRE contact de la même société. */
  societe: {
    le: Date;
    resultat: string;
    rendezVous: boolean;
    /** `null` si sa fiche n'est pas lisible par qui envoie : « un autre interlocuteur ». */
    interlocuteur: string | null;
    par: string | null;
  } | null;
  /** La première phrase d'accroche retenue, déjà filtrée (`accrocheSure`). */
  accroche: string | null;
  /** L'adresse du profil LinkedIn de la fiche, telle que saisie ; `null` sinon. */
  linkedin?: string | null;
};

const jour = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;

const couper = (t: string, max = LONGUEUR_CHAMP_MAX) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);

/**
 * Les appuis d'accroche qui ne partent PAS chez Flunter : la mission en cours
 * cite le prénom d'un consultant (un tiers), la note est un texte libre.
 */
const APPUIS_EXCLUS = ["La mission en cours chez eux", "Ce que vous aviez noté"];

/** La première phrase d'accroche qu'on peut envoyer, ou `null`. */
export function accrocheSure(phrases: readonly { texte: string; appui: string }[]): string | null {
  return phrases.find((phrase) => !APPUIS_EXCLUS.includes(phrase.appui))?.texte ?? null;
}

export function texteTentatives(t: FaitsContexteFlunter["tentatives"]): string {
  if (t.nombre === 0 || !t.derniereLe) return "Aucune tentative";
  return `${t.nombre} tentative${t.nombre > 1 ? "s" : ""}, dernière le ${jour(t.derniereLe)}`;
}

export function texteDernierEchange(d: FaitsContexteFlunter["dernier"]): string {
  if (!d) return "Aucun échange consigné";
  return `${jour(d.le)} · ${d.resultat}${d.qui ? ` · par ${d.qui}` : ""}`;
}

/** « RDV pris avec Marie Durand le 02/12/2026 par Paul » — même société, autre contact. */
export function texteSociete(s: FaitsContexteFlunter["societe"]): string | null {
  if (!s) return null;
  const avec = s.interlocuteur ?? "un autre interlocuteur";
  const par = s.par ? ` par ${s.par}` : "";
  return s.rendezVous
    ? `${s.resultat} avec ${avec} le ${jour(s.le)}${par}`
    : `Échange avec ${avec} le ${jour(s.le)}${par} (${s.resultat.toLowerCase()})`;
}

/** Les valeurs des champs personnalisés, limitées aux champs disponibles chez Flunter. */
export function champsContexte(faits: FaitsContexteFlunter, disponibles: ReadonlySet<CleChampCrm>): Record<string, string> {
  const societe = texteSociete(faits.societe);
  const valeurs: Record<CleChampCrm, string> = {
    crmContexte: [
      `Dernier échange : ${texteDernierEchange(faits.dernier)}`,
      societe ? `Même société : ${societe}` : null,
      texteTentatives(faits.tentatives),
      faits.accroche ? `Accroche : ${faits.accroche}` : null,
    ]
      .filter(Boolean)
      .join(" — "),
    crmDernierEchange: texteDernierEchange(faits.dernier),
    crmTentatives: texteTentatives(faits.tentatives),
    crmAccroche: faits.accroche ?? "",
    crmLinkedin: "",
  };
  const rendus: Record<string, string> = {};
  for (const [cle, valeur] of Object.entries(valeurs) as [CleChampCrm, string][]) {
    if (disponibles.has(cle)) rendus[cle] = couper(valeur);
  }
  // UNE ADRESSE NE SE COUPE PAS : tronquée, elle mènerait ailleurs. Trop
  // longue ou qui n'est pas une adresse web, le champ part VIDE.
  if (disponibles.has("crmLinkedin")) rendus.crmLinkedin = linkedinEnvoyable(faits.linkedin);
  return rendus;
}

/** Le profil LinkedIn tel qu'il part chez Flunter : une adresse http(s) entière, sinon vide. */
export function linkedinEnvoyable(adresse: string | null | undefined): string {
  const nette = (adresse ?? "").trim();
  if (!/^https?:\/\/\S+$/i.test(nette) || nette.length > LONGUEUR_CHAMP_MAX) return "";
  return nette;
}
