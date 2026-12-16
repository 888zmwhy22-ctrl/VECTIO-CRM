/**
 * =============================================================================
 *  Une seule recherche pour « Comptes & contacts » (décision du 16/12/2026)
 * =============================================================================
 *  Louis tape un nom une fois et trouve l'entreprise comme la personne. Rien
 *  n'est recherché ici : ce sont les deux listes de l'écran — `listerComptes`
 *  et `listerContacts` — avec la MÊME saisie (règle 21). Elles appliquent
 *  déjà le périmètre et les sociétés (règles 17, 32, 81) : une troisième
 *  requête finirait par montrer ce que les onglets cachent.
 *
 *  Les contacts se lisent avec les défauts de l'onglet Contacts
 *  (`filtresContactsDeLAdresse` : fiches actives, société active), pour que
 *  « Voir les N contacts » ouvre exactement la même liste.
 *
 *  Une saisie VIDE ne cherche rien : l'écran garde ses onglets. Rien n'est
 *  stocké (règle 20).
 * =============================================================================
 */

import { filtresContactsDeLAdresse } from "@/lib/filtres-contacts";
import { motsDeRecherche } from "@/lib/utils";
import { listerComptes } from "@/lib/services/comptes";
import { listerContacts } from "@/lib/services/contacts";
import type { Contexte } from "@/lib/services/contexte";

/** Lignes montrées par section ; « Voir les N » mène à l'onglet. */
export const RESULTATS_PAR_SECTION = 10;

export async function rechercherComptesEtContacts(saisie: string | null | undefined, contexte: Contexte) {
  if (motsDeRecherche(saisie).length === 0) return null;
  const recherche = saisie!.trim();
  const { vue, ...filtresContacts } = filtresContactsDeLAdresse({ q: recherche });
  const [comptes, contacts, comptesArchives] = await Promise.all([
    listerComptes({ recherche, page: 1, parPage: RESULTATS_PAR_SECTION }, contexte),
    listerContacts({ vue, ...filtresContacts, page: 1, parPage: RESULTATS_PAR_SECTION }, contexte),
    // Les comptes ARCHIVÉS qui répondent, en nombre (« Voir les archivés (n) »,
    // règle 70) : une entreprise archivée qu'on cherche ne doit pas sembler
    // n'avoir jamais existé.
    listerComptes({ vue: "archives", recherche, page: 1, parPage: 1 }, contexte),
  ]);
  return { recherche, comptes, contacts, comptesArchives: comptesArchives.total };
}

export type RechercheComptesEtContacts = NonNullable<Awaited<ReturnType<typeof rechercherComptesEtContacts>>>;
