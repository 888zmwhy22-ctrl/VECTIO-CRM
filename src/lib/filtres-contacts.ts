/**
 * =============================================================================
 *  Les filtres de l'onglet « Contacts » de Comptes & contacts, lus d'UNE façon
 * =============================================================================
 *  La page, l'export Excel et « Nouvelle liste avec ces filtres » (11/12/2026)
 *  lisent les mêmes paramètres d'adresse. Écrite trois fois, la lecture aurait
 *  fini par diverger : la liste créée n'aurait plus contenu ce que l'écran
 *  montrait (règle 21, « un filtre ne s'écrit qu'une fois »).
 * =============================================================================
 */

import { lireVueArchives } from "@/lib/archivage";
import { DEPARTEMENTS, REGIONS, type CodeRegion } from "@/lib/regions";
import type { VueArchives } from "@/lib/referentiels";

type Brut = Record<string, string | string[] | undefined>;

function un(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

export type FiltresContactsAdresse = {
  vue: VueArchives;
  recherche: string | undefined;
  statut: string | undefined;
  seniorite: string | undefined;
  source: string | undefined;
  compteId: string | undefined;
  optOutSeulement: boolean;
  sansTelephone: boolean;
  /**
   * 11/12/2026 : la SOCIÉTÉ du contact (`?societe=`) — un code, ou
   * `TOUTES_LES_SOCIETES` (« Les deux »). Absente : la société active
   * (`societeDuFiltre`), comme toute liste du CRM (règle 11).
   */
  societe: string | undefined;
  /**
   * 21/12/2026 : la RÉGION du compte du contact (`?region=`), lue par la même
   * règle que le Mode appel (`clauseRegions`). Une valeur inconnue est ignorée.
   */
  region: CodeRegion | undefined;
  /**
   * 21/12/2026 (lot « Territoires ») : un ou plusieurs DÉPARTEMENTS du contact
   * (`?dep=`, `departementDuContact` : son code postal, sinon le siège de son
   * compte). Une valeur inconnue est ignorée.
   */
  departements: string[];
};

function regionConnue(valeur: string | undefined): CodeRegion | undefined {
  return REGIONS.find((region) => region.valeur === valeur)?.valeur;
}

function departementsConnus(valeur: string | string[] | undefined): string[] {
  const liste = Array.isArray(valeur) ? valeur : valeur ? [valeur] : [];
  return [...new Set(liste)].filter((code) => DEPARTEMENTS.some((departement) => departement.valeur === code)).sort();
}

/** « Les deux » : le filtre Société ne restreint rien (dans le périmètre). */
export const TOUTES_LES_SOCIETES = "toutes";

/**
 * La société que filtre une liste de contacts : celle demandée, aucune pour
 * « Les deux », la société ACTIVE à défaut (décision de Louis du 11/12/2026).
 * Elle s'applique à la LIAISON `contacts_societes`, jamais au compte.
 */
export function societeDuFiltre(demandee: string | null | undefined, societeActive: string): string | null {
  if (demandee === TOUTES_LES_SOCIETES) return null;
  return demandee || societeActive;
}

export function filtresContactsDeLAdresse(brut: Brut): FiltresContactsAdresse {
  return {
    vue: lireVueArchives(un(brut.archives)),
    recherche: un(brut.q),
    statut: un(brut.statut),
    seniorite: un(brut.seniorite),
    source: un(brut.source),
    compteId: un(brut.compte),
    optOutSeulement: un(brut.optOut) === "1",
    sansTelephone: un(brut.telephone) === "sans",
    societe: un(brut.societe),
    region: regionConnue(un(brut.region)),
    departements: departementsConnus(brut.dep),
  };
}

/** Une adresse (« q=data&statut=… ») sous la forme que Next donne aux pages. */
export function brutDeLaRequete(requete: string): Brut {
  const brut: Record<string, string[]> = {};
  for (const [nom, valeur] of new URLSearchParams(requete)) (brut[nom] ??= []).push(valeur);
  return brut;
}

/**
 * LES CRITÈRES D'UNE VUE PARTAGÉE (14/12/2026), réécrits dans un ordre fixe :
 * recherche, statut, séniorité, source, société, région, départements. Une vue partage des
 * critères, jamais des contacts : ni archives, ni compte, ni « sans
 * téléphone » — et une valeur inventée dans un appel d'API ne s'y range pas
 * telle quelle, deux vues identiques ont le même texte.
 */
export function parametresDeVue(filtres: FiltresContactsAdresse): string {
  const requete = new URLSearchParams();
  const champs: [string, string | undefined][] = [
    ["q", filtres.recherche?.trim() || undefined],
    ["statut", filtres.statut],
    ["seniorite", filtres.seniorite],
    ["source", filtres.source],
    ["societe", filtres.societe],
    ["region", filtres.region],
  ];
  for (const [nom, valeur] of champs) if (valeur) requete.set(nom, valeur);
  for (const departement of filtres.departements) requete.append("dep", departement);
  return requete.toString();
}
