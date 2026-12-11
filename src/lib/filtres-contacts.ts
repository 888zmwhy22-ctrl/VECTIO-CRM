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
};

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
  };
}

/** Une adresse (« q=data&statut=… ») sous la forme que Next donne aux pages. */
export function brutDeLaRequete(requete: string): Brut {
  const brut: Record<string, string[]> = {};
  for (const [nom, valeur] of new URLSearchParams(requete)) (brut[nom] ??= []).push(valeur);
  return brut;
}
