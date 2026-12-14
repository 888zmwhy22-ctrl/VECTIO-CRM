/**
 * =============================================================================
 *  Noyau commun des imports
 * =============================================================================
 *  Ce que les imports de contacts et de candidats font de la même façon :
 *  lire une valeur de colonne, nettoyer un email, une date ou un nombre, ne
 *  garder que les champs renseignés, rattacher un responsable par son nom.
 *
 *  Les règles propres à chaque objet (avec quoi l'on rapproche une ligne
 *  d'une fiche existante, ce qu'on crée à côté) restent dans leur moteur :
 *  `moteur-import.ts` pour les contacts, `moteur-import-candidats.ts` pour les
 *  candidats. Mettre ces outils en commun garantit qu'une règle de nettoyage
 *  corrigée ici l'est pour les deux.
 * =============================================================================
 */

import { db } from "@/lib/db";
import type { Contexte } from "@/lib/services/contexte";
import { choisirSocietePorteuse } from "@/lib/services/societes";
import { normaliser } from "@/lib/utils";
import { lireMontantCentimes } from "@/lib/finance/valeurs";
import { cleTelephone } from "@/lib/dedoublonnage";

/** Numéro de colonne du fichier → champ du CRM. */
export type Correspondance = Record<number, string>;

/** Une ligne écartée et sa raison, montrée dans le bilan de l'import. */
export type LigneEnErreur = { ligne: number; motif: string };

/** Valeur d'une colonne pour une ligne donnée, ou null si vide. */
export function valeurChamp(
  ligne: string[],
  correspondance: Correspondance,
  cleChamp: string,
): string | null {
  for (const [indexColonne, cle] of Object.entries(correspondance)) {
    if (cle === cleChamp) {
      const valeur = ligne[Number(indexColonne)]?.trim();
      return valeur ? valeur : null;
    }
  }
  return null;
}

/**
 * Un numéro tel qu'un tableur l'a laissé. Excel range « 06 11 22 33 44 »
 * écrit sans espaces dans une cellule NOMBRE, et le zéro initial disparaît :
 * « 611223344 ». Neuf chiffres nus commençant comme un numéro français
 * (1 à 7, ou 9) ne sont rien d'autre — on rend le zéro, sinon l'appel, le
 * dédoublonnage et le rapprochement avec l'outil d'appels échouent. Tout
 * autre texte passe tel quel : on n'invente pas un numéro.
 */
export function numeroImporte(valeur: string | null): string | null {
  if (!valeur) return null;
  const texte = valeur.trim();
  if (!texte) return null;
  return /^[1-79]\d{8}$/.test(texte) ? `0${texte}` : texte;
}

/** Un mobile français (06, 07, ou +33 6 / +33 7). */
export function estMobileFrancais(valeur: string | null): boolean {
  const cle = cleTelephone(valeur);
  return cle !== null && /^\+33[67]\d{8}$/.test(cle);
}

/**
 * Les trois numéros d'un contact importé. Une colonne « Phone » se range par
 * défaut en téléphone FIXE ; quand elle porte en réalité un 06 ou un 07 et
 * que le mobile est vide, le numéro va au mobile — c'est lui que le mode
 * appel compose en premier. Rien n'est perdu : un fixe reste un fixe.
 */
export function rangerNumerosImportes(numeros: {
  telephone: string | null;
  mobile: string | null;
  mobilePerso: string | null;
}): { telephone: string | null; mobile: string | null; mobilePerso: string | null } {
  const telephone = numeroImporte(numeros.telephone);
  const mobile = numeroImporte(numeros.mobile);
  const mobilePerso = numeroImporte(numeros.mobilePerso);
  if (telephone && !mobile && estMobileFrancais(telephone)) return { telephone: null, mobile: telephone, mobilePerso };
  return { telephone, mobile, mobilePerso };
}

/** Ajoute « https:// » si le protocole manque. */
export function normaliserUrl(valeur: string | null): string | null {
  if (!valeur) return null;
  return /^https?:\/\//i.test(valeur) ? valeur : `https://${valeur}`;
}

/** Vérification d'email volontairement permissive : on écarte l'aberrant, pas le rare. */
export function emailPlausible(valeur: string | null): string | null {
  if (!valeur) return null;
  const nettoye = valeur.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nettoye) ? nettoye : null;
}

/**
 * Ne conserve que les champs réellement renseignés.
 * Sans ce filtre, une mise à jour écraserait des données existantes avec des
 * `null` venus de colonnes vides du fichier — le pire scénario d'un import.
 */
export function champsNonVides<T extends Record<string, unknown>>(objet: T): Partial<T> {
  const resultat: Record<string, unknown> = {};
  for (const [cle, valeur] of Object.entries(objet)) {
    if (valeur !== null && valeur !== undefined && valeur !== "") {
      resultat[cle] = valeur;
    }
  }
  return resultat as Partial<T>;
}

/** Les champs qui portent un numéro de téléphone, sur un contact comme sur un candidat. */
export const CHAMPS_NUMERO: ReadonlySet<string> = new Set(["telephone", "mobile", "mobilePerso"]);

/**
 * UN NUMÉRO ILLISIBLE N'EST PAS UNE SAISIE À PROTÉGER (correctif du
 * 14/12/2026). Un ancien import a posé « x » ou un numéro tronqué dans des
 * fiches : la règle 5 le protégeait comme une saisie, le réimport du bon
 * fichier ne le corrigeait jamais, et l'envoi à Flunter l'écartait. Pour un
 * champ de numéro, « à remplir » veut donc dire VIDE OU ILLISIBLE — ce que
 * `cleTelephone` rejette. Un numéro VALIDE, lui, reste intouchable.
 */
export function numeroIllisible(cle: string, valeur: unknown): boolean {
  return CHAMPS_NUMERO.has(cle) && typeof valeur === "string" && valeur.trim() !== "" && cleTelephone(valeur) === null;
}

/**
 * Ce qu'une mise à jour par import a le droit d'écrire : uniquement les
 * champs VIDES aujourd'hui sur la fiche (règle 5 d'AGENTS.md). Une saisie
 * manuelle n'est jamais écrasée par un fichier. SEULE EXCEPTION : un numéro
 * stocké ILLISIBLE (`numeroIllisible`) se remplace — et seulement par un
 * numéro lisible, jamais un illisible par un autre.
 */
export function champsACompleter(
  actuel: Record<string, unknown>,
  depuisFichier: Record<string, unknown>,
): Record<string, unknown> {
  const aCompleter: Record<string, unknown> = {};
  for (const [cle, valeur] of Object.entries(champsNonVides(depuisFichier))) {
    const vide = actuel[cle] === null || actuel[cle] === undefined || actuel[cle] === "";
    const aCorriger = numeroIllisible(cle, actuel[cle]) && cleTelephone(String(valeur)) !== null;
    if (vide || aCorriger) aCompleter[cle] = valeur;
  }
  return aCompleter;
}

/** Les numéros illisibles qu'une mise à jour remplace : le bilan les compte. */
export function numerosCorriges(actuel: Record<string, unknown>, aCompleter: Record<string, unknown>): number {
  return Object.keys(aCompleter).filter((cle) => numeroIllisible(cle, actuel[cle])).length;
}

/** Date Excel : nombre de jours écoulés depuis le 30/12/1899. */
const ORIGINE_EXCEL = Date.UTC(1899, 11, 30);

/**
 * Lit une date telle qu'on la trouve dans un fichier de suivi : « 2026-03-15 »
 * (cellule date d'Excel, déjà convertie par le lecteur), « 15/03/2026 »,
 * « 15-03-26 », « 15.03.2026 », ou le numéro de série qu'Excel affiche quand
 * la cellule a perdu son format.
 *
 * Toujours lue au format français jour/mois : « 03/04/2026 » est le 3 avril.
 * Une valeur illisible renvoie null — la colonne reste vide plutôt que de
 * recevoir une date inventée.
 */
export function lireDate(valeur: string | null): Date | null {
  if (!valeur) return null;
  const texte = valeur.trim();

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(texte);
  if (iso) return dateValide(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const francaise = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(texte);
  if (francaise) {
    const annee = Number(francaise[3]);
    return dateValide(annee < 100 ? 2000 + annee : annee, Number(francaise[2]), Number(francaise[1]));
  }

  // Numéro de série : on se limite aux années 1955 à 2119, pour ne jamais
  // prendre un TJM ou un code postal égaré pour une date.
  if (/^\d{5}$/.test(texte) && Number(texte) >= 20_000 && Number(texte) <= 80_000) {
    const date = new Date(ORIGINE_EXCEL + Number(texte) * 86_400_000);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  return null;
}

/** Refuse le 31/02 : `Date.UTC` le transformerait silencieusement en 3 mars. */
function dateValide(annee: number, mois: number, jour: number): Date | null {
  const date = new Date(Date.UTC(annee, mois - 1, jour));
  if (date.getUTCFullYear() !== annee || date.getUTCMonth() !== mois - 1 || date.getUTCDate() !== jour) {
    return null;
  }
  return date;
}

/**
 * Lit un nombre écrit à la française ou à l'anglaise : « 650 », « 650 € »,
 * « 1 200,50 », « 55k », « 55 K€ ». Le suffixe « k » multiplie par mille,
 * sauf si `enMilliers` : une prétention salariale se compte en k€, donc
 * « 55k » et « 55 » valent tous deux 55.
 */
export function lireNombre(valeur: string | null, enMilliers = false): number | null {
  if (!valeur) return null;
  const texte = valeur.toLowerCase().replace(/[\s  €$]/g, "");
  const correspondance = /^(-?\d+(?:[.,]\d+)?)(k)?/.exec(texte);
  if (!correspondance) return null;

  let nombre = Number(correspondance[1].replace(",", "."));
  if (Number.isNaN(nombre)) return null;

  if (enMilliers) {
    // « 55000 » dans une colonne en k€ : l'auteur a écrit des euros.
    if (!correspondance[2] && nombre >= 1000) nombre = nombre / 1000;
  } else if (correspondance[2]) {
    nombre = nombre * 1000;
  }
  return Math.round(nombre);
}

/**
 * Une prétention salariale d'un fichier, en CENTIMES bruts annuels
 * (corrections terrain V1, règle 27). Les fichiers de suivi l'écrivent de
 * trois façons, et la convention de l'import — documentée dans l'aide de la
 * colonne — est inchangée : « 55k » et « 55 » valent 55 000 € (un nombre
 * sous mille se lit en k€), « 55 000 » ou « 54 500,50 » se lisent en euros.
 * Le montant en euros passe par le seul lecteur de montants (`lireMontantCentimes`).
 */
export function lireSalaireAnnuelCentimes(valeur: string | null): number | null {
  if (!valeur) return null;
  const texte = valeur.toLowerCase().replace(/[\s  €$]/g, "");
  const enK = /^(\d+(?:[.,]\d+)?)k/.exec(texte);
  if (enK) {
    const milliers = lireMontantCentimes(enK[1]);
    return milliers === null ? null : milliers * 1000;
  }
  const centimes = lireMontantCentimes(texte);
  if (centimes === null || centimes < 0) return null;
  return centimes < 100_000 ? centimes * 1000 : centimes;
}

/**
 * Trouve une valeur de référentiel à partir de ce qu'un humain a tapé :
 * « Freelance », « freelance », « FREELANCE » ou le libellé exact. Les
 * `synonymes` couvrent les écritures courantes d'un fichier de suivi.
 */
export function lireReferentielLibre<V extends string>(
  valeur: string | null,
  referentiel: readonly { valeur: V; libelle: string }[],
  synonymes: Record<string, V> = {},
): V | null {
  if (!valeur) return null;
  const cle = normaliser(valeur);
  for (const entree of referentiel) {
    if (normaliser(entree.valeur) === cle || normaliser(entree.libelle) === cle) return entree.valeur;
  }
  for (const [synonyme, cible] of Object.entries(synonymes)) {
    if (cle.includes(normaliser(synonyme))) return cible;
  }
  return null;
}

/**
 * Rattache la colonne « responsable » d'un fichier à un collaborateur. Trois
 * écritures sont reconnues : « Louis Dubarry », « Dubarry Louis », et
 * l'adresse email.
 *
 * Aucun utilisateur n'est jamais créé à l'import : un nom inconnu laisse la
 * fiche au responsable par défaut, et le bilan le signale. Créer des comptes
 * à partir d'un fichier Excel serait une porte ouverte aux fautes de frappe.
 */
export async function preparerResolutionResponsable(parDefaut: string | null) {
  // ACTIFS SEULEMENT : un fichier qui nomme une personne partie ne doit pas
  // lui rendre des fiches. Son nom n'est plus reconnu, la ligne tombe sur le
  // responsable par défaut, et le bilan le signale — comme une faute de frappe.
  const utilisateurs = await db.utilisateur.findMany({
    where: { actif: true },
    select: { id: true, prenom: true, nom: true, email: true },
  });
  const index = new Map<string, string>();
  for (const u of utilisateurs) {
    index.set(normaliser(`${u.prenom} ${u.nom}`), u.id);
    index.set(normaliser(`${u.nom} ${u.prenom}`), u.id);
    index.set(normaliser(u.email), u.id);
  }

  const inconnus = new Set<string>();

  return {
    inconnus,
    resoudre(valeur: string | null): string | null {
      if (!valeur) return parDefaut;
      const trouve = index.get(normaliser(valeur));
      if (trouve) return trouve;
      inconnus.add(valeur);
      return parDefaut;
    },
  };
}

/**
 * LES SOCIÉTÉS D'UN IMPORT (lot 9d, règle 32), préparées une fois par fichier.
 *
 *   · un COMPTE créé par l'import naît dans la société de qui importe — son
 *     entité active si elle est l'une des siennes, sa première sinon ;
 *   · un CONTACT prend la société de son compte, comme à la saisie. Les
 *     sociétés des comptes sont gardées en mémoire : un fichier de trois
 *     cents lignes chez dix entreprises ne relit pas trois cents fois la base.
 */
export async function preparerSocietes(contexte: Contexte, societeChoisie?: string | null) {
  // Correctif « import des panels » : la société se CHOISIT à l'import des
  // contacts, et le service l'a déjà vérifiée (`choisirSocietePorteuse`, qui
  // refuse le Groupe). Sans choix — import de signaux —, l'entité active.
  const choix = societeChoisie ? null : await choisirSocietePorteuse(null, contexte);
  // Une personne rattachée à aucune société n'a de toute façon pas le droit
  // d'importer ; l'entité active évite seulement d'interrompre un fichier.
  const societeImport = societeChoisie ?? (choix?.succes ? choix.donnees : contexte.entite);
  const parCompte = new Map<string, string>();

  return {
    societeImport,
    async duContact(compteId: string | null | undefined): Promise<string> {
      if (!compteId) return societeImport;
      const connue = parCompte.get(compteId);
      if (connue) return connue;
      const compte = await db.compte.findUnique({ where: { id: compteId }, select: { entite: true } });
      const entite = compte?.entite ?? societeImport;
      parCompte.set(compteId, entite);
      return entite;
    },
  };
}

// -----------------------------------------------------------------------------
//  Correspondances mémorisées de la colonne « Business Manager »
// -----------------------------------------------------------------------------

/** Pourquoi une ligne naît sans porteur : le compte rendu les nomme. */
export type MotifNonAttribue = "CHOISI" | "INDISPONIBLE" | "INCONNU";

/**
 * Rattache la colonne « BM » d'un fichier de CONTACTS à un collaborateur
 * (correctif « import des panels », 25/11/2026). Dans l'ordre :
 *
 *   1. une cellule vide → le propriétaire par défaut (l'option de l'écran,
 *      sinon qui importe) : rien n'a changé ;
 *   2. une CORRESPONDANCE MÉMORISÉE (« LDB » → Louis) → ce collaborateur s'il
 *      est encore actif ; « non attribué » si c'est le choix fait ; et si le
 *      collaborateur n'est pas (ou plus) actif dans CETTE base, la ligne naît
 *      sans porteur plutôt que chez quelqu'un d'autre ;
 *   3. un nom complet ou un email reconnus, comme avant ;
 *   4. sinon : sans porteur. Attribuer « par défaut » une valeur qu'on ne
 *      comprend pas donnait à la personne qui importe des fiches qui n'étaient
 *      pas les siennes, sans que personne le remarque.
 *
 * Une fiche sans porteur n'est visible que de la direction, qui la
 * réattribue (règle 17) : c'est exactement le traitement voulu.
 */
export async function preparerResolutionParCorrespondance(parDefaut: string | null) {
  const [utilisateurs, correspondances] = await Promise.all([
    db.utilisateur.findMany({
      where: { actif: true },
      select: { id: true, prenom: true, nom: true, email: true },
    }),
    db.correspondanceResponsableImport.findMany({
      select: { code: true, utilisateurId: true },
    }),
  ]);
  const actifs = new Set(utilisateurs.map((u) => u.id));
  const index = new Map<string, string>();
  for (const u of utilisateurs) {
    index.set(normaliser(`${u.prenom} ${u.nom}`), u.id);
    index.set(normaliser(`${u.nom} ${u.prenom}`), u.id);
    index.set(normaliser(u.email), u.id);
  }
  const memorisees = new Map(correspondances.map((c) => [c.code, c.utilisateurId]));

  /** Valeur du fichier → motif et nombre de lignes, pour le compte rendu. */
  const nonAttribues = new Map<string, { motif: MotifNonAttribue; lignes: number }>();
  function sansPorteur(valeur: string, motif: MotifNonAttribue): null {
    const deja = nonAttribues.get(valeur);
    nonAttribues.set(valeur, { motif, lignes: (deja?.lignes ?? 0) + 1 });
    return null;
  }

  return {
    nonAttribues,
    resoudre(valeur: string | null): string | null {
      if (!valeur) return parDefaut;
      const code = normaliser(valeur);
      if (memorisees.has(code)) {
        const cible = memorisees.get(code) ?? null;
        if (cible === null) return sansPorteur(valeur, "CHOISI");
        return actifs.has(cible) ? cible : sansPorteur(valeur, "INDISPONIBLE");
      }
      return index.get(code) ?? sansPorteur(valeur, "INCONNU");
    },
  };
}
