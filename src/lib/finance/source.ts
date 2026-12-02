/**
 * =============================================================================
 *  Sources financières — l'interface unique
 * =============================================================================
 *  Principe 9 de la vision : on ne code pas ce qui existe déjà bien. Les CRA se
 *  saisissent dans Payfit, les factures se font dans Qonto. Le CRM LIT ces
 *  outils et pilote. Chacun est branché derrière un connecteur
 *  interchangeable : remplacer Qonto par Pennylane doit être un changement de
 *  connecteur, pas de tableau de bord.
 *
 *  MÊME PATRON QUE `src/lib/ia/extraction.ts` ET `src/lib/documents/stockage.ts`
 *  (principe 10, règle 13) : une interface, une fabrique qui lit une variable
 *  d'environnement, un seul fichier qui sait lequel des adaptateurs sert. Le
 *  reste du code appelle `sourcePaie()` ou `sourceFacturation()` et ne connaît
 *  que les types ci-dessous.
 *
 *  LE DÉFAUT EST « AUCUNE », comme pour l'IA, et pour la même raison : on
 *  n'obtient pas une garantie en faisant attention, on l'obtient en rendant
 *  l'inverse impossible. Tant que `FINANCE_PAIE` et `FINANCE_FACTURATION` ne
 *  sont pas renseignés, la fabrique rend un adaptateur qui REFUSE, avec un
 *  message qui dit quoi renseigner.
 *
 *  DEUX INTERFACES ET NON UNE. La paie et la facturation ne sont pas deux
 *  réglages du même outil : Payfit ne connaît aucune facture, Qonto ne connaît
 *  aucun salarié, et aucun des deux ne sera jamais remplacé par l'autre. Une
 *  seule interface à cinq méthodes obligerait chaque connecteur à refuser la
 *  moitié d'entre elles — et un refus qui n'est pas une erreur est exactement
 *  ce qu'on ne sait plus distinguer d'une panne six mois plus tard.
 *
 *  LECTURE SEULE (règle 26). Aucune méthode n'écrit vers l'extérieur, et un
 *  test d'architecture vérifie qu'aucun fichier de ce dossier n'émet de POST,
 *  PATCH ou PUT. Une correction se fait dans l'outil source : deux vérités sur
 *  un même montant, et c'est la comptabilité qui tranche contre nous.
 *
 *  TOUS LES MONTANTS SONT DES CENTIMES, toutes les quantités des centièmes
 *  (règle 27, voir `valeurs.ts`).
 * =============================================================================
 */

import type {
  SourceFinanciere,
  StatutCra,
  StatutFacture,
  UniteTemps,
} from "@/lib/referentiels";
import type { Mois } from "@/lib/finance/valeurs";

// -----------------------------------------------------------------------------
//  Ce qui circule entre un connecteur et le CRM
// -----------------------------------------------------------------------------

/**
 * Commun à toute ligne venue de l'extérieur (règle 25) : de quel outil elle
 * vient, et son identifiant CHEZ cet outil.
 *
 * `sourceExterneId` SERA UNIQUE EN BASE (étape 2). C'est la base qui garantit
 * l'idempotence, pas une promesse du code : une resynchronisation du même mois
 * ne doit rien ajouter, et un « À rapprocher » rempli de doublons ne se
 * répare pas, il se vide.
 */
export type Provenance = {
  source: SourceFinanciere;
  sourceExterneId: string;
};

/**
 * Un compte rendu d'activité : ce qu'une personne a travaillé sur un mois.
 *
 * SANS MISSION, ET CE N'EST PAS UN OUBLI. L'endpoint de Payfit
 * (`GET /companies/{id}/contracts/time`) rend un total par contrat et par
 * mois : `effectiveWorkedTime`, `payedWorkedTime`, `workTimeUnit`. Aucun champ
 * projet, client, mission ou centre de coût. La ventilation par mission est
 * donc un RAPPROCHEMENT, fait dans le CRM (étape 4) — jamais une donnée que
 * l'on prétendrait avoir reçue.
 */
export type LigneCra = Provenance & {
  /** Identifiant du salarié chez l'outil : le `contractId` de Payfit. */
  salarieExterneId: string;
  /** Son nom tel que l'outil l'écrit : c'est par là que le rapprochement commence. */
  salarieExterneNom: string | null;
  mois: Mois;
  /** Quantité travaillée, en CENTIÈMES de l'unité : 20,5 jours → 2050. */
  quantiteCentiemes: number;
  unite: UniteTemps;
  statut: StatutCra;
};

/**
 * Le coût employeur d'une personne sur un mois.
 *
 * DONNÉE RÉSERVÉE (règle 19) : elle rejoindra `CHAMPS_SENSIBLES` à l'étape 5,
 * masquée dans le service ET dans le journal. Elle ne circule déjà ici que
 * parce qu'un connecteur n'affiche rien.
 *
 * Chez Payfit, elle ne se lit pas telle quelle : `accounting-v2` rend des
 * écritures comptables (`accountId`, `debit`, `credit`, `employeeFullName`,
 * `analyticCodes`) qu'il faut agréger par mapping de comptes. C'est le
 * connecteur qui fait ce travail, une fois, et pas le reste du CRM.
 */
export type LigneCout = Provenance & {
  salarieExterneId: string;
  salarieExterneNom: string | null;
  mois: Mois;
  /** Coût employeur du mois, en CENTIMES. */
  coutCentimes: number;
};

/** Un client tel que l'outil de facturation le connaît. */
export type TiersExterne = Provenance & {
  /** Identifiant du client chez l'outil. */
  tiersExterneId: string;
  nom: string;
  email: string | null;
  /**
   * Numéro de TVA tel que l'outil le donne. Pour la France, il contient le
   * SIREN — la seule clé de rapprochement fiable (voir `sirenDuNumeroTva`).
   */
  numeroTva: string | null;
  /** Identifiant fiscal : chez Qonto, c'est parfois le SIREN lui-même. */
  identifiantFiscal: string | null;
  ville: string | null;
  codePays: string | null;
};

/**
 * Une ligne de facture.
 *
 * `quantiteCentiemes` × `prixUnitaireCentimes`, C'EST « JOURS × TJM ». C'est
 * la seule endroit des trois API où la ventilation par mission est à portée :
 * une ligne de facture désigne une prestation, donc une mission, là où le CRA
 * de Payfit ne désigne qu'une personne.
 */
export type PosteFacture = {
  intitule: string;
  description: string | null;
  /** Quantité en CENTIÈMES : 20,5 jours → 2050. */
  quantiteCentiemes: number;
  /** « jour », « unité »… tel que l'outil l'écrit. */
  unite: string | null;
  prixUnitaireCentimes: number;
  montantHtCentimes: number;
  /** Taux de TVA en centièmes de point : 20 % → 2000. */
  tauxTvaCentiemes: number | null;
};

/**
 * Une facture client.
 *
 * LE MONTANT HORS TAXES EST CALCULÉ, PAS REÇU. Qonto ne donne aucun total HT
 * au niveau de la facture : seulement `total_amount`, `vat_amount`, et un
 * `subtotal` par ligne. Le connecteur fait donc la somme des lignes, et c'est
 * ce total-là qui est stocké — une seule fois, pour que personne ne le
 * recalcule ailleurs (règle 21).
 */
export type LigneFacture = Provenance & {
  factureExterneId: string;
  /** Numéro affiché. Vide sur un brouillon, que Qonto n'a pas encore numéroté. */
  numero: string | null;
  tiersExterneId: string | null;
  tiersExterneNom: string | null;
  /**
   * L'identité du client, telle que la facture la porte.
   *
   * ELLE VIENT AVEC LA FACTURE, SANS APPEL DE PLUS : Qonto rend l'objet
   * `client` dans la réponse de chaque facture. Sans ces trois champs, le
   * rapprochement d'un client ne pourrait se proposer que sur son nom
   * commercial — la clé que `Compte.siren` qualifie déjà de « bien moins
   * sûre ». Le numéro de TVA français contient le SIREN.
   */
  tiersNumeroTva: string | null;
  tiersIdentifiantFiscal: string | null;
  tiersEmail: string | null;
  emiseLe: Date;
  echeanceLe: Date | null;
  /** Période de prestation, quand l'outil la donne : elle rattache au bon mois. */
  prestationDu: Date | null;
  prestationAu: Date | null;
  montantHtCentimes: number;
  montantTvaCentimes: number;
  montantTtcCentimes: number;
  /** Code ISO, « EUR ». Gardé parce qu'un total de devises mélangées n'a aucun sens. */
  devise: string;
  statut: StatutFacture;
  payeeLe: Date | null;
  montantPayeCentimes: number;
  /**
   * Référence libre portée par la facture — le `purchase_order` de Qonto.
   * C'est là qu'une référence de mission a une chance de se trouver.
   */
  reference: string | null;
  postes: PosteFacture[];
};

/**
 * Un encaissement.
 *
 * `factureExterneId` EST FACULTATIF, et c'est une limite du fournisseur, pas
 * une négligence : la documentation de Qonto ne donne AUCUN champ reliant une
 * transaction à une facture. Le règlement se lit donc d'abord sur la facture
 * (`statut`, `payeeLe`, `montantPayeCentimes`), et un encaissement sans
 * facture connue reste visible en « non affecté » plutôt que d'être jeté.
 */
export type LignePaiement = Provenance & {
  factureExterneId: string | null;
  recuLe: Date;
  montantCentimes: number;
  /** Libellé de l'encaissement : souvent le seul indice du payeur. */
  libelle: string | null;
};

// -----------------------------------------------------------------------------
//  Les clés d'idempotence — ÉCRITES ICI, ET NULLE PART AILLEURS
// -----------------------------------------------------------------------------

/**
 * `sourceExterneId` de chaque sorte de ligne.
 *
 * C'EST LE CŒUR DE L'INTERCHANGEABILITÉ DES CONNECTEURS, et la raison pour
 * laquelle ces cinq fonctions sont ici plutôt que dans chaque connecteur. Le
 * CRA de septembre de Nathan doit porter la MÊME clé qu'on l'ait lu par l'API
 * Payfit ou dans un export déposé : c'est à cette condition que brancher l'API
 * plus tard met à jour les lignes existantes au lieu d'en créer une seconde
 * série, et que le test « remplacer un connecteur ne change aucun chiffre »
 * veut dire quelque chose.
 *
 * La clé contient l'outil, parce que la même facture lue chez Qonto et chez
 * Pennylane est bien la même information mais pas la même source de vérité :
 * on doit pouvoir les comparer avant de basculer.
 */
export function cleCra(source: SourceFinanciere, salarieExterneId: string, mois: Mois): string {
  return `${source}:cra:${salarieExterneId}:${mois}`;
}

export function cleCout(source: SourceFinanciere, salarieExterneId: string, mois: Mois): string {
  return `${source}:cout:${salarieExterneId}:${mois}`;
}

export function cleTiers(source: SourceFinanciere, tiersExterneId: string): string {
  return `${source}:tiers:${tiersExterneId}`;
}

export function cleFacture(source: SourceFinanciere, factureExterneId: string): string {
  return `${source}:facture:${factureExterneId}`;
}

/**
 * Un encaissement n'a pas toujours d'identifiant chez l'outil : un export de
 * relevé bancaire n'en porte aucun. La clé se replie alors sur ce qui
 * l'identifie vraiment — la date et le montant —, ce qui rend le réimport du
 * même relevé idempotent sans inventer d'identifiant.
 */
export function clePaiement(
  source: SourceFinanciere,
  identifiant: string | null,
  recuLe: Date,
  montantCentimes: number,
): string {
  if (identifiant) return `${source}:paiement:${identifiant}`;
  return `${source}:paiement:${recuLe.toISOString().slice(0, 10)}:${montantCentimes}`;
}

// -----------------------------------------------------------------------------
//  Le résultat d'une lecture
// -----------------------------------------------------------------------------

/** Une ligne que le connecteur n'a pas su lire, et pourquoi. */
export type LigneEcartee = {
  /** De quoi la retrouver : « ligne 12 », un numéro de facture, un contrat. */
  repere: string;
  motif: string;
};

/**
 * Ce qu'une lecture rend.
 *
 * LES LIGNES ÉCARTÉES SONT NOMMÉES, jamais comptées en silence — même esprit
 * que le bilan d'un import ou que `missionsSansCout` dans le pilotage. Un
 * connecteur qui rend « 47 lignes » sans dire qu'il en a jeté trois fait
 * croire à un chiffre complet, et c'est le pire des deux mondes.
 */
export type ResultatLecture<T> =
  | { succes: true; lignes: T[]; ecartees: LigneEcartee[] }
  | { succes: false; message: string };

export function lecture<T>(lignes: T[], ecartees: LigneEcartee[] = []): ResultatLecture<T> {
  return { succes: true, lignes, ecartees };
}

export function refus<T>(message: string): ResultatLecture<T> {
  return { succes: false, message };
}

// -----------------------------------------------------------------------------
//  Les deux interfaces
// -----------------------------------------------------------------------------

/** Une période de lecture, bornes incluses. */
export type Periode = { du: Date; au: Date };

export interface SourcePaie {
  /** L'outil dont les données proviennent, inscrit sur chaque ligne produite. */
  readonly outil: SourceFinanciere | null;
  lireCra(mois: Mois): Promise<ResultatLecture<LigneCra>>;
  lireCouts(mois: Mois): Promise<ResultatLecture<LigneCout>>;
}

export interface SourceFacturation {
  readonly outil: SourceFinanciere | null;
  lireTiers(): Promise<ResultatLecture<TiersExterne>>;
  lireFactures(periode: Periode): Promise<ResultatLecture<LigneFacture>>;
  lirePaiements(periode: Periode): Promise<ResultatLecture<LignePaiement>>;
}

// -----------------------------------------------------------------------------
//  Les fabriques — LE SEUL ENDROIT QUI SAIT QUEL CONNECTEUR SERT
// -----------------------------------------------------------------------------

/**
 * Connecteurs possibles.
 *
 * `fichier` n'est pas un pis-aller : pour les jours travaillés, c'est le
 * chemin réel. Le connecteur `payfit` (02/12/2026) ne lit que le JOURNAL
 * COMPTABLE, avec une clé de l'entreprise — pas l'API partenaire, fermée
 * aux nouvelles intégrations.
 */
export type TypeConnecteur = "aucun" | "fichier" | "payfit" | "qonto" | "pennylane";

const CONNECTEURS_PAIE: readonly TypeConnecteur[] = ["fichier", "payfit"];
const CONNECTEURS_FACTURATION: readonly TypeConnecteur[] = ["fichier", "qonto", "pennylane"];

/**
 * Lit une variable d'environnement, et retombe sur « aucun » pour toute valeur
 * inconnue.
 *
 * UNE FAUTE DE FRAPPE NE VAUT PAS UNE AUTORISATION — même règle que
 * `typeIa()`. Écrire `FINANCE_FACTURATION=quonto` ne doit pas ouvrir un
 * connecteur au hasard, et ne doit pas non plus passer inaperçu : on retombe
 * sur l'adaptateur qui refuse, dont le message nomme les valeurs acceptées.
 */
function lireConnecteur(
  brut: string | undefined,
  autorises: readonly TypeConnecteur[],
): TypeConnecteur {
  const valeur = brut?.trim().toLowerCase();
  return autorises.includes(valeur as TypeConnecteur) ? (valeur as TypeConnecteur) : "aucun";
}

export function typeConnecteurPaie(): TypeConnecteur {
  // Payfit (journal comptable) : sa clé au coffre suffit à le désigner quand
  // rien d'autre n'est écrit, comme Qonto. « fichier » l'emporte.
  if (!process.env.FINANCE_PAIE?.trim() && identifiantsPayfit()) return "payfit";
  return lireConnecteur(process.env.FINANCE_PAIE, CONNECTEURS_PAIE);
}

export function typeConnecteurFacturation(): TypeConnecteur {
  // Lot « Connexions API » : des clés Qonto posées au coffre suffisent à
  // désigner Qonto quand rien d'autre n'est écrit — un réglage de moins à
  // oublier. Une valeur explicite (« fichier », « pennylane ») l'emporte.
  if (!process.env.FINANCE_FACTURATION?.trim() && identifiantsQonto()) return "qonto";
  return lireConnecteur(process.env.FINANCE_FACTURATION, CONNECTEURS_FACTURATION);
}

/**
 * Un secret lu dans l'environnement. Une référence de coffre NON RÉSOLUE
 * (« @Microsoft.KeyVault(… ») est ce qu'App Service laisse quand le secret
 * n'existe pas encore : elle vaut ABSENCE, jamais une clé.
 */
export function secretDeLEnvironnement(nom: string): string | null {
  const valeur = process.env[nom]?.trim();
  if (!valeur || valeur.startsWith("@Microsoft.KeyVault(")) return null;
  return valeur;
}

/** Les deux clés de Qonto, ou `null` tant que l'une manque (« non configuré »). */
export function identifiantsQonto(): { identifiant: string; cleSecrete: string } | null {
  const identifiant = secretDeLEnvironnement("QONTO_IDENTIFIANT");
  const cleSecrete = secretDeLEnvironnement("QONTO_CLE_SECRETE");
  return identifiant && cleSecrete ? { identifiant, cleSecrete } : null;
}

/** La clé Payfit et l'identifiant de l'entreprise, ou `null` tant que l'un manque. */
export function identifiantsPayfit(): { entreprise: string; cle: string } | null {
  const cle = secretDeLEnvironnement("PAYFIT_CLE_API");
  const entreprise = secretDeLEnvironnement("PAYFIT_ID_ENTREPRISE");
  return cle && entreprise ? { entreprise, cle } : null;
}

/**
 * Un export déposé : l'outil dont c'est l'export, et où le fichier se trouve.
 *
 * L'OUTIL EST DÉCLARÉ PAR CELUI QUI DÉPOSE, et non deviné d'après les
 * colonnes. Un export de factures Qonto et un export Pennylane peuvent se
 * ressembler assez pour être confondus, et une facture rangée sous la mauvaise
 * source apparaîtrait deux fois le jour où l'autre outil est branché.
 */
export type ExportDepose = {
  outil: SourceFinanciere;
  /** Chemin sur le disque, tel que `lecteur-fichier.ts` le fabrique. */
  chemin: string;
};

/**
 * La source de paie en service.
 *
 * UN EXPORT DÉPOSÉ L'EMPORTE sur la variable d'environnement : quelqu'un qui
 * vient de déposer un journal de paie veut que CE fichier soit lu, pas que le
 * CRM aille interroger une API. C'est aussi ce qui permet de tout exercer en
 * local sans aucun compte Payfit (principe 10).
 *
 * L'import des adaptateurs est PARESSEUX, comme celui du SDK Anthropic : tant
 * que rien n'est configuré, ni ExcelJS ni aucun client d'API n'est chargé.
 */
export async function sourcePaie(fichier?: ExportDepose): Promise<SourcePaie> {
  if (fichier) {
    const { sourcePaieFichier } = await import("@/lib/finance/fichier-paie");
    return sourcePaieFichier(fichier);
  }

  // Décision du 02/12/2026 : le JOURNAL COMPTABLE de Payfit, en lecture
  // seule, dès que sa clé et l'identifiant de l'entreprise sont au coffre.
  // L'interrupteur `CONNEXION_PAYFIT` est vérifié par le service de
  // synchronisation, avant d'arriver ici.
  const payfit = typeConnecteurPaie() === "payfit" ? identifiantsPayfit() : null;
  if (payfit) {
    const { sourcePaiePayfit } = await import("@/lib/finance/payfit");
    return sourcePaiePayfit(payfit);
  }

  // Sinon, l'adaptateur qui refuse reçoit le connecteur configuré, pour que
  // son message distingue « rien n'est configuré » de « ce connecteur attend
  // un fichier » ou « sa clé manque ».
  const { sourcePaieAucune } = await import("@/lib/finance/aucune");
  return sourcePaieAucune(typeConnecteurPaie());
}

/** La source de facturation en service. Mêmes règles que `sourcePaie`. */
export async function sourceFacturation(fichier?: ExportDepose): Promise<SourceFacturation> {
  if (fichier) {
    const { sourceFacturationFichier } = await import("@/lib/finance/fichier-facturation");
    return sourceFacturationFichier(fichier);
  }

  // Lot « Connexions API » : l'API Qonto, en lecture seule, dès que ses deux
  // clés sont au coffre. L'interrupteur `CONNEXION_QONTO` est vérifié par le
  // service de synchronisation, avant d'arriver ici.
  const connecteur = typeConnecteurFacturation();
  const identifiants = identifiantsQonto();
  if (connecteur === "qonto" && identifiants) {
    const { sourceFacturationQonto } = await import("@/lib/finance/qonto");
    return sourceFacturationQonto(identifiants);
  }

  const { sourceFacturationAucune } = await import("@/lib/finance/aucune");
  return sourceFacturationAucune(connecteur);
}
