/**
 * =============================================================================
 *  Le plan de classement — fonctions pures (lot 11a, ISO 9001, 7.5)
 * =============================================================================
 *  Processus, types et règles sont des DONNÉES (tables `processus_documentaires`,
 *  `types_documentaires`, `regles_classement`). Ce fichier ne dit que ce qui
 *  ne se règle pas : les JETONS qu'un gabarit peut employer, et comment un
 *  gabarit se lit.
 *
 *  POURQUOI UNE LISTE FERMÉE DE JETONS : le chemin d'un document est lu par
 *  beaucoup de monde dans SharePoint. Un jeton `{nom}` ferait apparaître des
 *  personnes dans l'arborescence, et l'anonymisation devrait renommer des
 *  dossiers (décision D4). Seule la RÉFÉRENCE de la fiche entre au chemin.
 * =============================================================================
 */

export const NATURES_TYPE_DOCUMENTAIRE = [
  { valeur: "PIECE", libelle: "Pièce rangée sur une fiche" },
  { valeur: "MODELE", libelle: "Nature d'un modèle (codification)" },
] as const;
export type NatureTypeDocumentaire = (typeof NATURES_TYPE_DOCUMENTAIRE)[number]["valeur"];

export const DEPARTS_CONSERVATION = [
  { valeur: "CREATION", libelle: "le dépôt du document" },
  { valeur: "SIGNATURE", libelle: "la signature" },
  { valeur: "FIN_MISSION", libelle: "la fin de la mission" },
  { valeur: "DEPART_SALARIE", libelle: "le départ du salarié" },
] as const;
export type DepartConservation = (typeof DEPARTS_CONSERVATION)[number]["valeur"];

/** Les jetons d'un chemin de rangement. Aucun ne porte un nom de personne. */
export const JETONS_CHEMIN = [
  { jeton: "societe", libelle: "le code de la société (« MISTRAL »)" },
  { jeton: "processus", libelle: "le code du processus (« GRH »)" },
  { jeton: "type", libelle: "le code du type (« CONTRAT »)" },
  { jeton: "annee", libelle: "l'année du dépôt (« 2026 »)" },
  { jeton: "fiche", libelle: "la référence de la fiche (« C-0142 »), jamais un nom" },
] as const;

/** Les jetons d'une codification de modèle. */
export const JETONS_CODE = [
  { jeton: "type", libelle: "la nature du modèle (« FOR »)" },
  { jeton: "processus", libelle: "le processus (« GRH »)" },
  { jeton: "numero", libelle: "un numéro (« 05 »)" },
] as const;

const JETON = /\{([^{}]*)\}/g;

/** Les jetons d'un gabarit, dans l'ordre. */
export function jetonsDe(gabarit: string): string[] {
  return [...gabarit.matchAll(JETON)].map((m) => m[1]);
}

/**
 * Ce qui ne va pas dans un gabarit, en phrases ; vide = valable. Un jeton
 * inconnu, une accolade orpheline, et pour un chemin, l'absence de `{fiche}` :
 * deux documents de deux fiches finiraient dans le même dossier.
 */
export function problemesGabarit(gabarit: string, usage: "CHEMIN" | "CODE"): string[] {
  const connus: readonly string[] = (usage === "CHEMIN" ? JETONS_CHEMIN : JETONS_CODE).map((j) => j.jeton);
  const problemes: string[] = [];
  const nu = gabarit.trim();
  if (!nu) return ["Le gabarit est vide."];
  const inconnus = jetonsDe(nu).filter((jeton) => !connus.includes(jeton));
  if (inconnus.length > 0) {
    problemes.push(`Jeton${inconnus.length > 1 ? "s" : ""} inconnu${inconnus.length > 1 ? "s" : ""} : ${inconnus.map((j) => `{${j}}`).join(", ")}.`);
  }
  if (/[{}]/.test(nu.replace(JETON, ""))) problemes.push("Une accolade est ouverte ou fermée sans son jeton.");
  if (usage === "CHEMIN") {
    if (!jetonsDe(nu).includes("fiche")) problemes.push("Le chemin doit finir dans le dossier de la fiche : il manque {fiche}.");
    if (nu.startsWith("/") || nu.split("/").some((morceau) => morceau.trim() === "" || morceau.trim() === "..")) {
      problemes.push("Un chemin s'écrit sans « / » au début, sans dossier vide ni « .. ».");
    }
  }
  return problemes;
}

/** Remplace les jetons. Une valeur absente laisse « sans-<jeton> », jamais un trou. */
export function appliquerGabarit(gabarit: string, valeurs: Readonly<Record<string, string | null | undefined>>): string {
  return gabarit.replace(JETON, (_tout, jeton: string) => {
    const valeur = valeurs[jeton]?.trim();
    return valeur ? nettoyerMorceau(valeur) : `sans-${jeton}`;
  });
}

/** Un morceau de chemin ne porte ni « / », ni caractère que SharePoint refuse. */
function nettoyerMorceau(valeur: string): string {
  return valeur.replace(/[\\/:*?"<>|#%]/g, "-").replace(/\s+/g, " ").trim();
}

/**
 * Un code de modèle suit-il la codification ? Le gabarit devient une
 * expression : `{type}` et `{processus}` attendent des lettres, `{numero}` des
 * chiffres. Un code qui ne suit pas est SIGNALÉ, jamais refusé — la
 * codification d'un système qualité évolue, et un modèle hérité garde la sienne.
 */
export function codeSuitLaCodification(code: string, gabarit: string): boolean {
  const morceaux = gabarit.split(JETON);
  // `split` avec un groupe capturant alterne texte fixe et nom de jeton.
  const motif = morceaux
    .map((morceau, i) => {
      if (i % 2 === 0) return morceau.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return morceau === "numero" ? "\\d+" : "[A-Z][A-Z0-9]*";
    })
    .join("");
  return new RegExp(`^${motif}$`).test(code.trim());
}

/** La version de règle en vigueur à une date « AAAA-MM-JJ » : la plus récente qui ne la dépasse pas. */
export function regleEnVigueur<R extends { dateEffet: string }>(versions: readonly R[], jour: string): R | null {
  return [...versions].filter((v) => v.dateEffet <= jour).sort((a, b) => b.dateEffet.localeCompare(a.dateEffet))[0] ?? null;
}

/** Un code de processus ou de type : majuscules, chiffres et « _ », figé une fois posé (règle 14). */
export const MOTIF_CODE_CLASSEMENT = /^[A-Z][A-Z0-9_]{1,29}$/;

// -----------------------------------------------------------------------------
//  Le classement d'un document
// -----------------------------------------------------------------------------

/** La référence d'un candidat (« C-0142 ») : elle nomme son dossier, jamais son nom (D4). */
export function referenceCandidat(numero: number): string {
  return referenceDeFiche("C", numero);
}

/**
 * Les références qui nomment un dossier (D4, lot 11b) : C candidat, M mission,
 * B besoin, E entreprise (compte), U utilisateur (collaborateur). Le préfixe
 * n'est écrit qu'ici ; le numéro, lui, est en base et ne change jamais.
 */
export const PREFIXES_REFERENCE = { candidat: "C", mission: "M", besoin: "B", compte: "E", collaborateur: "U" } as const;

export function referenceDeFiche(prefixe: string, numero: number): string {
  return `${prefixe}-${String(numero).padStart(4, "0")}`;
}

export function referenceMission(numero: number): string {
  return referenceDeFiche(PREFIXES_REFERENCE.mission, numero);
}

export type Classement = { entite: string | null; processusCode: string | null; chemin: string | null };

/**
 * Où se range un document, d'après la règle EN VIGUEUR ce jour-là. Le type
 * donne le processus ; la règle, le chemin. Sans règle, pas de chemin : le
 * fichier se range comme avant ce lot, dans le dossier de sa fiche. Le
 * résultat est ÉCRIT sur le document et ne se recalcule jamais : changer la
 * règle ne déplace rien.
 */
export function classerDocument(entree: {
  type: string;
  entite: string | null;
  fiche: string;
  jour: string;
  types: readonly { code: string; processusCode: string }[];
  regle: { gabaritChemin: string } | null;
}): Classement {
  const processusCode = entree.types.find((type) => type.code === entree.type)?.processusCode ?? null;
  const chemin = entree.regle
    ? appliquerGabarit(entree.regle.gabaritChemin, {
        societe: entree.entite,
        processus: processusCode,
        type: entree.type,
        annee: entree.jour.slice(0, 4),
        fiche: entree.fiche,
      })
    : null;
  return { entite: entree.entite, processusCode, chemin };
}

/**
 * L'échéance de conservation d'un document, CALCULÉE À L'AFFICHAGE (règle 16 :
 * elle se signale, rien ne s'efface tout seul). Sans durée réglée sur son
 * type, elle est « à fixer » (décision D5) — jamais une durée inventée.
 */
export type EcheanceConservation =
  | { etat: "A_FIXER" }
  /** Le point de départ n'est pas encore atteint (pas signé, mission en cours…). */
  | { etat: "EN_ATTENTE"; depart: DepartConservation }
  | { etat: "DATEE"; le: string; depassee: boolean };

export function echeanceConservation(
  regle: { dureeConservationMois: number | null; departConservation: string | null } | null,
  dates: { depose: string; signe: string | null; finMission: string | null; departSalarie: string | null },
  aujourdhui: string,
): EcheanceConservation {
  if (!regle?.dureeConservationMois || !regle.departConservation) return { etat: "A_FIXER" };
  const depart = regle.departConservation as DepartConservation;
  const debut =
    depart === "CREATION"
      ? dates.depose
      : depart === "SIGNATURE"
        ? dates.signe
        : depart === "FIN_MISSION"
          ? dates.finMission
          : dates.departSalarie;
  if (!debut) return { etat: "EN_ATTENTE", depart };
  const le = ajouterMois(debut, regle.dureeConservationMois);
  return { etat: "DATEE", le, depassee: le <= aujourdhui };
}

/** « AAAA-MM-JJ » + N mois, en jours civils ; un 31 qui n'existe pas devient le dernier jour du mois. */
function ajouterMois(jour: string, mois: number): string {
  const [annee, moisDepart, quantieme] = jour.split("-").map(Number);
  const total = annee * 12 + (moisDepart - 1) + mois;
  const anneeFin = Math.floor(total / 12);
  const moisFin = (total % 12) + 1;
  const dernier = new Date(Date.UTC(anneeFin, moisFin, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${anneeFin}-${pad(moisFin)}-${pad(Math.min(quantieme, dernier))}`;
}
