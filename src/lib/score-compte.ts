/**
 * =============================================================================
 *  Le score d'un compte (lot « Intelligence de compte », sous-lot IC4)
 * =============================================================================
 *  UN SCORE EXPLICABLE, PAS UNE BOÎTE NOIRE. Six critères, chacun rendu avec
 *  ses points, son maximum et une raison en clair ; le total est la SOMME
 *  des lignes affichées, jamais un calcul à part — un test le vérifie. Les
 *  poids et les paliers ont été validés par Louis le 25/11/2026 ; leur
 *  définition fait foi dans `docs/VISION.md`, section 4 bis.
 *
 *  FONCTION PURE : mêmes données et même heure, même score. Elle ne lit ni la
 *  base ni l'horloge (l'heure est un paramètre) ; le service
 *  (`services/intelligence-compte.ts`) rassemble les données, ici on juge.
 *
 *  LE SCORE EST LE MÊME POUR TOUS LES LECTEURS : il se calcule sur toutes les
 *  données du compte, comme l'occupation d'un consultant (règle 19). Sinon
 *  le classement changerait selon qui regarde. En échange, AUCUNE RAISON NE
 *  NOMME PERSONNE : ni candidat, ni consultant, ni contact — des nombres et
 *  des niveaux, jamais une identité.
 *
 *  AUCUNE PÉNALITÉ : un critère rapporte, il ne retire rien. Un contact
 *  opposé au démarchage n'enlève pas de points ; il est seulement écarté de
 *  « la prochaine personne à approcher ».
 *
 *  LES FILIALES NE S'ADDITIONNENT PAS : un compte n'est noté que sur ses
 *  propres données, sinon un groupe et ses filiales occuperaient tout le
 *  classement.
 * =============================================================================
 */

import { differenceInCalendarDays } from "date-fns";
import { libelle, NIVEAUX_RELATION, type NiveauRelation } from "@/lib/referentiels";
import { rangRelation } from "@/lib/relation";

// -----------------------------------------------------------------------------
//  Les poids
// -----------------------------------------------------------------------------

export type CritereScore = "signaux" | "relation" | "couverture" | "nosGens" | "besoins" | "dsi";

/** Les six maxima, dont la somme fait 100 (réglables : Réglages du pilotage). */
export type PoidsScore = Record<CritereScore, number>;

export const POIDS_PAR_DEFAUT: PoidsScore = {
  signaux: 25,
  relation: 20,
  couverture: 15,
  nosGens: 15,
  besoins: 15,
  dsi: 10,
};

/** L'ordre d'affichage des critères, et leur nom lisible. */
export const CRITERES_SCORE: readonly { cle: CritereScore; libelle: string }[] = [
  { cle: "signaux", libelle: "Signaux reçus" },
  { cle: "relation", libelle: "Relation avec les décideurs" },
  { cle: "couverture", libelle: "Couverture de la carte" },
  { cle: "nosGens", libelle: "Nos gens chez ce client" },
  { cle: "besoins", libelle: "Historique de besoins" },
  { cle: "dsi", libelle: "DSI en place" },
];

/** Le total des poids doit faire 100 : sinon un score « sur 100 » mentirait. */
export const TOTAL_DES_POIDS = 100;

// -----------------------------------------------------------------------------
//  Les données
// -----------------------------------------------------------------------------

/** Ce que le service rassemble pour UN compte. */
export type DonneesScore = {
  /** Les signaux du radar de ce compte : date du fait et type. */
  signaux: readonly { date: Date; type: string }[];
  /** Ses interlocuteurs actifs (non archivés), opposés compris. */
  contacts: readonly {
    roleInfluence: string | null;
    familleDirection: string | null;
    /** Vrai si sa famille (déclarée ou déduite) est la DSI (`estALaDsi`). */
    aLaDsi: boolean;
    niveau: NiveauRelation;
  }[];
  /** Les directions attendues (Réglages du pilotage). */
  directionsAttendues: readonly string[];
  /** Consultants en mission chez ce client aujourd'hui. */
  consultantsEnMission: number;
  /** Missions terminées depuis moins de 3 ans. */
  missionsPasseesRecentes: number;
  /** Personnes du vivier qui y ont travaillé depuis moins de 5 ans (expériences). */
  anciensDuCompte: number;
  /** Références possibles dont le candidat a donné son accord. */
  referencesAvecAccord: number;
  /** Besoins des 24 derniers mois. */
  besoinsRecents: number;
  /** Au moins un R+ ou un D+ sur ces besoins. */
  rPlusOuDPlus: boolean;
};

export type LigneScore = {
  critere: CritereScore;
  libelle: string;
  points: number;
  max: number;
  raison: string;
};

export type ScoreCompte = { total: number; lignes: LigneScore[] };

// -----------------------------------------------------------------------------
//  Les paliers (validés le 25/11/2026)
// -----------------------------------------------------------------------------

/** Les signaux comptent sur 90 jours ; plus ils sont frais, plus ils pèsent. */
export const FENETRE_SIGNAUX_JOURS = 90;
function valeurSignal(ageJours: number): number {
  if (ageJours < 30) return 10;
  if (ageJours < 60) return 6;
  return 3;
}
/**
 * ×1,5 seulement pour une demande de PRESTATION explicite. Une offre d'emploi
 * compte ×1 : c'est un signal d'activité, pas la preuve que l'entreprise
 * achète de la prestation (décision du 25/11/2026).
 */
const SIGNAUX_PRESTATION = new Set(["APPEL_OFFRES", "BESOIN_PRESTATION"]);

const POINTS_DECIDEUR: Record<NiveauRelation, number> = {
  INCONNU: 0,
  IDENTIFIE: 4,
  CONTACTE: 8,
  RENCONTRE: 12,
  EN_CONFIANCE: 16,
};

// -----------------------------------------------------------------------------
//  Le calcul
// -----------------------------------------------------------------------------

/**
 * Ramène des points bruts sur le poids réglé. L'arrondi se fait PAR LIGNE, et
 * le total additionne les lignes arrondies : la somme affichée tombe juste.
 */
function ramener(brut: number, maxBrut: number, poids: number): number {
  if (maxBrut <= 0 || poids <= 0) return 0;
  return Math.round((Math.min(brut, maxBrut) / maxBrut) * poids);
}

function pluriel(nombre: number, singulier: string, plurielForme = `${singulier}s`): string {
  return `${nombre} ${nombre > 1 ? plurielForme : singulier}`;
}

function scoreSignaux(donnees: DonneesScore, maintenant: Date) {
  let brut = 0;
  let retenus = 0;
  let prestation = 0;
  for (const signal of donnees.signaux) {
    const age = differenceInCalendarDays(maintenant, signal.date);
    if (age < 0 || age >= FENETRE_SIGNAUX_JOURS) continue;
    retenus++;
    const multiplicateur = SIGNAUX_PRESTATION.has(signal.type) ? 1.5 : 1;
    if (multiplicateur > 1) prestation++;
    brut += valeurSignal(age) * multiplicateur;
  }
  const raison =
    retenus === 0
      ? "Aucun signal en 90 jours"
      : `${pluriel(retenus, "signal", "signaux")} en 90 jours${prestation > 0 ? `, dont ${pluriel(prestation, "demande")} de prestation` : ""}`;
  return { brut, maxBrut: 25, raison };
}

function scoreRelation(donnees: DonneesScore) {
  const decideurs = donnees.contacts.filter((c) => c.roleInfluence === "DECIDEUR");
  let meilleur: NiveauRelation | null = null;
  for (const decideur of decideurs) {
    if (!meilleur || rangRelation(decideur.niveau) > rangRelation(meilleur)) meilleur = decideur.niveau;
  }
  const sponsor = donnees.contacts.some(
    (c) => c.roleInfluence === "SPONSOR" && rangRelation(c.niveau) >= rangRelation("RENCONTRE"),
  );
  const brut = (meilleur ? POINTS_DECIDEUR[meilleur] : 0) + (sponsor ? 4 : 0);
  const partDecideur = meilleur
    ? `Meilleure relation avec un décideur : ${libelle(NIVEAUX_RELATION, meilleur).toLowerCase()}`
    : "Aucun décideur identifié";
  const partSponsor = sponsor ? "un sponsor rencontré" : "aucun sponsor rencontré";
  return { brut, maxBrut: 20, raison: `${partDecideur} ; ${partSponsor}` };
}

function scoreCouverture(donnees: DonneesScore, libelleFamille: (famille: string) => string) {
  const attendues = donnees.directionsAttendues;
  if (attendues.length === 0) {
    return { brut: 0, maxBrut: 1, raison: "Aucune direction attendue n'est réglée" };
  }
  let connues = 0;
  let avecDecideur = 0;
  const manquantes: string[] = [];
  for (const famille of attendues) {
    const presents = donnees.contacts.filter((c) => c.familleDirection === famille);
    if (presents.length === 0) {
      manquantes.push(libelleFamille(famille));
      continue;
    }
    connues++;
    if (presents.some((c) => c.roleInfluence === "DECIDEUR")) avecDecideur++;
  }
  const raison =
    `${connues} direction${connues > 1 ? "s" : ""} sur ${attendues.length} connue${connues > 1 ? "s" : ""}, ` +
    `${pluriel(avecDecideur, "décideur")} identifié${avecDecideur > 1 ? "s" : ""}`;
  const suite = manquantes.length > 0 ? `manque${manquantes.length > 1 ? "nt" : ""} ${manquantes.join(", ")}` : undefined;
  return { brut: connues + avecDecideur, maxBrut: 2 * attendues.length, raison, suite };
}

function scoreNosGens(donnees: DonneesScore) {
  let brut = 0;
  const parts: string[] = [];
  if (donnees.consultantsEnMission > 0) {
    brut += 10;
    parts.push(`${pluriel(donnees.consultantsEnMission, "consultant")} en mission`);
  } else if (donnees.missionsPasseesRecentes > 0) {
    brut += 6;
    parts.push(`${pluriel(donnees.missionsPasseesRecentes, "mission terminée", "missions terminées")} depuis moins de 3 ans`);
  }
  if (donnees.anciensDuCompte > 0) {
    brut += Math.min(6, 2 * donnees.anciensDuCompte);
    parts.push(`${pluriel(donnees.anciensDuCompte, "ancien")} du compte dans le vivier`);
  }
  if (donnees.referencesAvecAccord > 0) {
    brut += 3;
    parts.push(`${pluriel(donnees.referencesAvecAccord, "référence possible", "références possibles")}`);
  }
  return { brut, maxBrut: 15, raison: parts.length > 0 ? parts.join(", ") : "Personne de chez nous n'y est passé" };
}

function scoreBesoins(donnees: DonneesScore) {
  const brut = Math.min(12, 4 * donnees.besoinsRecents) + (donnees.rPlusOuDPlus ? 3 : 0);
  const raison =
    donnees.besoinsRecents === 0
      ? "Aucun besoin en 24 mois"
      : `${pluriel(donnees.besoinsRecents, "besoin")} en 24 mois${donnees.rPlusOuDPlus ? ", dont au moins un R+ ou D+" : ""}`;
  return { brut, maxBrut: 15, raison };
}

/**
 * « DSI en place » (remplace « Taille », décision du 25/11/2026 : on cible
 * PME, ETI et grands comptes sans seuil d'effectif). 6 points si quelqu'un est
 * à la DSI (DSI, RSSI, CTO, directeur informatique — famille déclarée ou
 * déduite), 4 de plus si au moins un interlocuteur est nommé sur le compte.
 */
function scoreDsi(donnees: DonneesScore) {
  const dsi = donnees.contacts.filter((c) => c.aLaDsi);
  const nommes = donnees.contacts.length > 0;
  const brut = (dsi.length > 0 ? 6 : 0) + (nommes ? 4 : 0);
  if (dsi.length > 0) {
    const meilleur = dsi.reduce((a, b) => (rangRelation(b.niveau) > rangRelation(a.niveau) ? b : a));
    // « DSI identifié, identifié » ne dirait rien : un DSI seulement connu
    // est un DSI qu'on n'a jamais contacté.
    const relation =
      meilleur.niveau === "IDENTIFIE" ? "jamais contacté" : libelle(NIVEAUX_RELATION, meilleur.niveau).toLowerCase();
    return { brut, maxBrut: 10, raison: `DSI identifié, ${relation}` };
  }
  if (nommes) {
    return { brut, maxBrut: 10, raison: "Interlocuteurs nommés, aucun à la DSI", suite: "DSI à identifier" };
  }
  return { brut, maxBrut: 10, raison: "Aucun interlocuteur IT nommé", suite: "à identifier" };
}

/**
 * Le score d'un compte. `libelleFamille` traduit une famille de direction pour
 * la raison de la couverture (« manquent Achats et Data »).
 */
export function calculerScoreCompte(
  donnees: DonneesScore,
  poids: PoidsScore,
  maintenant: Date,
  libelleFamille: (famille: string) => string,
): ScoreCompte {
  const bruts: Record<CritereScore, { brut: number; maxBrut: number; raison: string; suite?: string }> = {
    signaux: scoreSignaux(donnees, maintenant),
    relation: scoreRelation(donnees),
    couverture: scoreCouverture(donnees, libelleFamille),
    nosGens: scoreNosGens(donnees),
    besoins: scoreBesoins(donnees),
    dsi: scoreDsi(donnees),
  };
  const lignes = CRITERES_SCORE.map(({ cle, libelle: nom }) => {
    const { brut, maxBrut, raison, suite } = bruts[cle];
    const points = ramener(brut, maxBrut, poids[cle]);
    return {
      critere: cle,
      libelle: nom,
      points,
      max: poids[cle],
      // « Aucun interlocuteur IT nommé : 0 / 10 — à identifier » : la
      // raison, les points, puis ce qu'il reste à faire.
      raison: `${raison} : ${points} / ${poids[cle]}${suite ? ` — ${suite}` : ""}`,
    };
  });
  return { total: lignes.reduce((somme, ligne) => somme + ligne.points, 0), lignes };
}

// -----------------------------------------------------------------------------
//  La clé d'un signal du radar
// -----------------------------------------------------------------------------

/**
 * Relit la date et le type d'un signal dans la clé posée par l'import du
 * radar (`RADAR:<entreprise>:<AAAA-MM-JJ>:<TYPE>`, `moteur-import-signaux.ts`).
 * Le nom de l'entreprise peut contenir « : » : on lit donc par la FIN. Une clé
 * illisible ne compte pas — elle n'invente pas un signal.
 */
export function lireCleSignal(cle: string | null): { date: Date; type: string } | null {
  if (!cle?.startsWith("RADAR:")) return null;
  const morceaux = cle.split(":");
  if (morceaux.length < 4) return null;
  const type = morceaux[morceaux.length - 1];
  const jour = morceaux[morceaux.length - 2];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return null;
  // Minuit LOCAL : un jour civil, comme toutes les dates du CRM.
  const date = new Date(`${jour}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : { date, type };
}
