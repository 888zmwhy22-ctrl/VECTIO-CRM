/**
 * =============================================================================
 *  « Par origine » et « Par source » : sur la page Indicateurs qualité
 *  (décision de Louis du 10/12/2026)
 * =============================================================================
 *  Les deux tableaux quittent le tableau de bord : ce sont des questions de
 *  pilotage — d'où viennent les affaires, quel outil rapporte vraiment —, pas
 *  d'activité du jour. Ils rejoignent la page des indicateurs ISO 9001, sous
 *  la même société et le même mois, réservés à qui la lit
 *  (`voitLesIndicateursQualite`, les Founders).
 *
 *  RIEN N'EST RECALCULÉ (règle 21) : les faits sont ceux de
 *  `lireEvenementsActivite` et `lireEvenementsRecrutement`, regroupés par les
 *  MÊMES fonctions pures qu'avant (`tableauParOrigine`, `tableauParSource`).
 *  Le périmètre est celui des chiffres, sans accès partagés (règle 32).
 * =============================================================================
 */

import { PORTEE_GROUPE, type Portee } from "@/lib/entite";
import { debutDuMois, moisDe, moisValide } from "@/lib/indicateurs-mgt";
import { reussite, type Contexte, type ResultatService } from "@/lib/services/contexte";
import { lireEvenementsActivite, lireEvenementsRecrutement } from "@/lib/services/indicateurs";
import { lireListesBesoin } from "@/lib/services/origines-besoin";
import { perimetreDe } from "@/lib/services/perimetre";
import { refusLectureIndicateursQualite } from "@/lib/services/registres-qualite";
import { lireSourcesCandidat } from "@/lib/services/sources-candidat";
import {
  tableauParOrigine,
  tableauParSource,
  tableauParTypeAcquisition,
  type LigneParOrigine,
  type LigneParSource,
} from "@/lib/services/tableau-de-bord";

export type OriginesEtSources = {
  parOrigine: LigneParOrigine[];
  parSource: LigneParSource[];
  /** 21/12/2026 : les mêmes faits, par type d'acquisition (Annonce, Sourcing). */
  parTypeAcquisition: LigneParSource[];
};

/**
 * Les deux tableaux, pour une société (ou le Groupe) et un mois « AAAA-MM ».
 * La société a déjà été choisie par `lireIndicateursMgt` : on la reçoit
 * telle quelle, et le périmètre borne de toute façon chaque fait.
 */
export async function lireOriginesEtSources(
  filtres: { societe: string; mois: string },
  contexte: Contexte,
  maintenant = new Date(),
): Promise<ResultatService<OriginesEtSources>> {
  const refus = refusLectureIndicateursQualite(contexte);
  if (refus) return refus;
  const perimetre = await perimetreDe(contexte, { partages: false });
  const mois = moisValide(filtres.mois) ? filtres.mois : moisDe(maintenant);
  const debut = debutDuMois(mois);
  const fin = new Date(debut.getFullYear(), debut.getMonth() + 1, 0, 23, 59, 59, 999);
  const portee = (filtres.societe || PORTEE_GROUPE) as Portee;

  const [activite, recrutement, listes, sources] = await Promise.all([
    lireEvenementsActivite(perimetre, { debut, fin, portee }),
    lireEvenementsRecrutement(perimetre, { debut, fin, portee }),
    lireListesBesoin(),
    lireSourcesCandidat(),
  ]);
  // Tout le monde : le périmètre a déjà borné les faits ; un fait sans
  // personne (fiche sans porteur) reste hors des deux tableaux, comme avant.
  const personnes = (faits: readonly { personneId: string | null }[]) =>
    [...new Set(faits.map((fait) => fait.personneId).filter((id): id is string => id !== null))];

  return reussite({
    parOrigine: tableauParOrigine(activite, personnes(activite), listes.origines),
    parSource: tableauParSource(recrutement, personnes(recrutement), sources),
    parTypeAcquisition: tableauParTypeAcquisition(recrutement, personnes(recrutement)),
  });
}
