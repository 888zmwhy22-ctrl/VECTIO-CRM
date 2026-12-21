/**
 * =============================================================================
 *  Les critères de la base de prospection (lot 10c)
 * =============================================================================
 *  UNE SÉLECTION SE DÉCRIT PAR SON ADRESSE. La base de prospection, le mode
 *  appel, « Ma journée » et les filtres enregistrés parlent tous la même
 *  langue : des paramètres d'URL. Lire et écrire ces paramètres n'est donc
 *  écrit qu'ici — si la base écrivait `seniorite=C_LEVEL,DIRECTEUR` et que le
 *  mode appel lisait `seniorite=C_LEVEL&seniorite=DIRECTEUR`, « Appeler cette
 *  sélection » appellerait une autre sélection, sans que rien le dise.
 *
 *  Fonctions pures, sans base ni Next.js : elles servent aux pages, aux
 *  composants client et au service `services/prospection.ts`.
 * =============================================================================
 */

import { DEPARTEMENTS, REGIONS, type CodeRegion } from "@/lib/regions";
import {
  METIERS_PROSPECT,
  ORDRES_COMPTES_PROSPECTION,
  PORTEES_PROSPECTION,
  SENIORITES,
  STATUTS_SELECTION_ANCIENS,
  STATUTS_SELECTION_PROSPECTION,
  type MetierProspect,
  type OrdreComptesProspection,
  type PorteeProspection,
  type StatutSelectionProspection,
} from "@/lib/referentiels";
import { normaliser } from "@/lib/utils";

/** Les critères d'une sélection, tels que le service les applique. */
export type FiltresBase = {
  portee: PorteeProspection;
  recherche: string | null;
  metiers: MetierProspect[];
  secteurs: string[];
  compteId: string | null;
  localisation: string | null;
  seniorites: string[];
  statut: StatutSelectionProspection;
  comptes: OrdreComptesProspection;
  listeId: string | null;
  /** « Suivis par » : un identifiant d'utilisateur. Vide = tout le périmètre. */
  porteurId: string | null;
  /**
   * 11/12/2026 : la SOCIÉTÉ des contacts — un code, `TOUTES_LES_SOCIETES`
   * (« Les deux »), ou `null` : la société active (`societeDuFiltre`). Lue sur
   * la liaison du contact, jamais sur son compte.
   */
  societe: string | null;
  /**
   * 19/12/2026 (retours de Sophie) : une ou plusieurs RÉGIONS, déduites du
   * code postal du compte (`src/lib/regions.ts`). Une information, jamais un
   * accès : sans région choisie, rien n'est filtré.
   */
  regions: CodeRegion[];
  /**
   * 21/12/2026 (lot « Territoires ») : un ou plusieurs DÉPARTEMENTS, ceux du
   * CONTACT — son code postal, sinon le siège de son compte
   * (`departementDuContact`). Région et département coexistent : les deux
   * s'ajoutent.
   */
  departements: string[];
  /**
   * 21/12/2026 (règle 94) : une session de RELANCE TIÈDE — « À recontacter »
   * de Ma journée et son « Appeler ». Les contacts déjà rencontrés y restent ;
   * partout ailleurs (prospection froide), ils sont écartés.
   */
  relance: boolean;
};

export const FILTRES_PAR_DEFAUT: FiltresBase = {
  portee: "PERIMETRE",
  recherche: null,
  metiers: [],
  secteurs: [],
  compteId: null,
  localisation: null,
  seniorites: [],
  // « TOUS » PAR DÉFAUT (décision de Louis du 09/12/2026) : le Mode appel
  // s'ouvre sur tous les prospects appelables, dans l'ordre relances du jour,
  // jamais appelés, puis les autres. Sur « Aujourd'hui », un appel suffisait à
  // vider la session alors qu'il restait des gens à appeler.
  statut: "TOUS",
  comptes: "CLIENTS_DABORD",
  listeId: null,
  porteurId: null,
  societe: null,
  regions: [],
  departements: [],
  relance: false,
};

/** Les noms des paramètres, écrits une fois. */
export const PARAMETRES_FILTRES = {
  portee: "portee",
  recherche: "q",
  metiers: "metier",
  secteurs: "secteur",
  compteId: "compte",
  localisation: "lieu",
  seniorites: "seniorite",
  statut: "statut",
  comptes: "comptes",
  listeId: "liste",
  porteurId: "porteur",
  societe: "societe",
  regions: "region",
  departements: "dep",
  relance: "relance",
} as const satisfies Record<keyof FiltresBase, string>;

type Brut = Record<string, string | string[] | undefined>;

/** Toutes les valeurs d'un paramètre — un paramètre peut arriver plusieurs fois (pièges connus). */
function toutes(brut: Brut, nom: string): string[] {
  const valeur = brut[nom];
  const liste = Array.isArray(valeur) ? valeur : valeur ? [valeur] : [];
  return liste.map((v) => v.trim()).filter(Boolean);
}

function une(brut: Brut, nom: string): string | null {
  return toutes(brut, nom)[0] ?? null;
}

function parmi<T extends string>(
  valeur: string | null,
  referentiel: readonly { valeur: T }[],
  defaut: T,
): T {
  return referentiel.some((entree) => entree.valeur === valeur) ? (valeur as T) : defaut;
}

/** Ne garde que les valeurs connues : une valeur inventée dans l'adresse n'est pas un critère. */
function connues<T extends string>(valeurs: string[], referentiel: readonly { valeur: T }[]): T[] {
  return [...new Set(valeurs)].filter((v): v is T => referentiel.some((entree) => entree.valeur === v));
}

/**
 * « À appeler » : une valeur d'aujourd'hui, ou une ancienne traduite — un
 * filtre enregistré avant le 09/12/2026 s'ouvre sur le bouton qui lui
 * correspond, et ce que l'écran montre est ce qui s'applique.
 */
function lireStatut(valeur: string | null): StatutSelectionProspection {
  const ancienne = valeur ? STATUTS_SELECTION_ANCIENS[valeur] : undefined;
  return ancienne ?? parmi(valeur, STATUTS_SELECTION_PROSPECTION, FILTRES_PAR_DEFAUT.statut);
}

/** Convertit `URLSearchParams` (côté client) en la forme que Next donne aux pages. */
export function brutDe(parametres: URLSearchParams): Brut {
  const brut: Record<string, string[]> = {};
  for (const [nom, valeur] of parametres) (brut[nom] ??= []).push(valeur);
  return brut;
}

/** Lit les critères d'une adresse. Ce qui manque prend sa valeur par défaut. */
export function lireFiltresBase(brut: Brut): FiltresBase {
  const p = PARAMETRES_FILTRES;
  return {
    portee: parmi(une(brut, p.portee), PORTEES_PROSPECTION, FILTRES_PAR_DEFAUT.portee),
    recherche: une(brut, p.recherche),
    metiers: connues(toutes(brut, p.metiers), METIERS_PROSPECT),
    // Le secteur est un texte libre de la fiche compte : pas de référentiel
    // contre lequel le vérifier. Le service le compare tel quel.
    secteurs: [...new Set(toutes(brut, p.secteurs))],
    compteId: une(brut, p.compteId),
    localisation: une(brut, p.localisation),
    seniorites: connues(toutes(brut, p.seniorites), SENIORITES),
    statut: lireStatut(une(brut, p.statut)),
    comptes: parmi(une(brut, p.comptes), ORDRES_COMPTES_PROSPECTION, FILTRES_PAR_DEFAUT.comptes),
    listeId: une(brut, p.listeId),
    porteurId: une(brut, p.porteurId),
    societe: une(brut, p.societe),
    regions: connues(toutes(brut, p.regions), REGIONS),
    departements: connues(toutes(brut, p.departements), DEPARTEMENTS),
    relance: une(brut, p.relance) === "1",
  };
}

/**
 * Écrit les critères en paramètres d'URL, dans un ordre fixe et SANS les
 * valeurs par défaut : deux sélections identiques ont la même adresse, et un
 * filtre enregistré ne fige pas un défaut qui pourrait changer.
 */
export function versParametres(filtres: FiltresBase): URLSearchParams {
  const p = PARAMETRES_FILTRES;
  const sortie = new URLSearchParams();
  const d = FILTRES_PAR_DEFAUT;
  if (filtres.portee !== d.portee) sortie.set(p.portee, filtres.portee);
  if (filtres.recherche) sortie.set(p.recherche, filtres.recherche);
  for (const v of filtres.metiers) sortie.append(p.metiers, v);
  for (const v of filtres.secteurs) sortie.append(p.secteurs, v);
  if (filtres.compteId) sortie.set(p.compteId, filtres.compteId);
  if (filtres.localisation) sortie.set(p.localisation, filtres.localisation);
  for (const v of filtres.seniorites) sortie.append(p.seniorites, v);
  if (filtres.statut !== d.statut) sortie.set(p.statut, filtres.statut);
  if (filtres.comptes !== d.comptes) sortie.set(p.comptes, filtres.comptes);
  if (filtres.listeId) sortie.set(p.listeId, filtres.listeId);
  if (filtres.porteurId) sortie.set(p.porteurId, filtres.porteurId);
  if (filtres.societe) sortie.set(p.societe, filtres.societe);
  for (const v of filtres.regions) sortie.append(p.regions, v);
  for (const v of filtres.departements) sortie.append(p.departements, v);
  if (filtres.relance) sortie.set(p.relance, "1");
  return sortie;
}

/** Les critères, en texte d'adresse (« metier=DATA_IA&… »), sans « ? ». */
export function versRequete(filtres: FiltresBase): string {
  return versParametres(filtres).toString();
}

/**
 * Combien de critères de « Plus de filtres » s'écartent du défaut : tout sauf
 * la liste, « À appeler » et la recherche, qui restent visibles. Le bouton le
 * dit, pour qu'un filtre replié ne s'oublie jamais (09/12/2026).
 */
export function filtresCachesActifs(filtres: FiltresBase): number {
  const d = FILTRES_PAR_DEFAUT;
  return [
    filtres.portee !== d.portee,
    filtres.metiers.length > 0,
    filtres.secteurs.length > 0,
    !!filtres.compteId,
    !!filtres.localisation,
    filtres.seniorites.length > 0,
    filtres.comptes !== d.comptes,
    !!filtres.porteurId,
    !!filtres.societe,
    filtres.regions.length > 0,
    filtres.departements.length > 0,
  ].filter(Boolean).length;
}

/** Vrai si aucun critère ne s'écarte du défaut. */
export function filtresParDefaut(filtres: FiltresBase): boolean {
  return versRequete(filtres) === "";
}

/**
 * « Ma prospection du jour » : mes propres contacts à appeler ou à rappeler,
 * clients d'abord. C'est la sélection qu'ouvre « Démarrer mes appels », et
 * celle que « Ma journée » compte — le même objet, donc le même nombre.
 */
export function filtresProspectionDuJour(utilisateurId: string): FiltresBase {
  // « Ma journée » compte ce qui est à faire AUJOURD'HUI, chez soi : elle garde
  // son statut quand le défaut du Mode appel passe à « Tous » (09/12/2026).
  return { ...FILTRES_PAR_DEFAUT, statut: "AUJOURDHUI", porteurId: utilisateurId };
}

/**
 * « À recontacter » de Ma journée (15/12/2026) : mes contacts « À relancer »,
 * exactement le filtre du Mode appel — que « Voir les N » rouvre.
 */
export function filtresARecontacter(utilisateurId: string): FiltresBase {
  // Une relance TIÈDE (21/12/2026) : les déjà rencontrés y restent — ce sont
  // les leads les plus chauds.
  return { ...FILTRES_PAR_DEFAUT, statut: "A_RELANCER", porteurId: utilisateurId, relance: true };
}

/**
 * « Suivis par : non attribués » (08/12/2026) : les contacts LIBRES de tout le
 * groupe — sans porteur, chez un compte libre. Chacun les appelle, personne ne
 * les prend ; seuls les Founders attribuent.
 */
export const PORTEUR_NON_ATTRIBUES = "libres";

/**
 * « Suivis par : moi ». Une adresse partagée (le menu, un lien envoyé) ne
 * connaît pas l'identifiant de qui l'ouvre : `porteur=moi` le désigne, et la
 * page le remplace par le sien. Sans identité, « moi » ne désigne personne,
 * et la sélection est vide plutôt que celle de tout le périmètre.
 */
export function resoudreMoi(filtres: FiltresBase, utilisateurId: string | null): FiltresBase {
  if (filtres.porteurId !== "moi") return filtres;
  return { ...filtres, porteurId: utilisateurId ?? "personne" };
}

// -----------------------------------------------------------------------------
//  Le métier d'un prospect, déduit de son poste
// -----------------------------------------------------------------------------

function echapper(texte: string): string {
  return texte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Les expressions de chaque métier, compilées une fois. Un mot court doit être
 * entier ; un mot long peut commencer un mot (« achat » → « Acheteuse » ne
 * marche pas, d'où « acheteu » dans le référentiel ; « achat » → « Achats »).
 */
const EXPRESSIONS_METIER = METIERS_PROSPECT.map((metier) => ({
  valeur: metier.valeur,
  expressions: metier.motsCles.map((mot) => {
    const normalise = echapper(normaliser(mot));
    const fin = normalise.length <= 3 ? "(?![a-z0-9])" : "";
    return new RegExp(`(?<![a-z0-9])${normalise}${fin}`);
  }),
}));

/**
 * Les métiers qu'un poste évoque — aucun, un ou plusieurs (« DSI adjoint
 * Data » est des deux). Calculé à la lecture, jamais stocké : un mot-clé
 * ajouté au référentiel vaut aussitôt pour toute la base.
 */
export function metiersDuPoste(
  intitulePoste: string | null | undefined,
  departement: string | null | undefined,
): MetierProspect[] {
  const texte = normaliser([intitulePoste, departement].filter(Boolean).join(" · "));
  if (!texte) return [];
  return EXPRESSIONS_METIER.filter((metier) =>
    metier.expressions.some((expression) => expression.test(texte)),
  ).map((metier) => metier.valeur);
}
