/**
 * =============================================================================
 *  L'écran cible d'un « aller à » sait ramener l'utilisateur
 * =============================================================================
 *  Composant SERVEUR, posé en tête de chaque écran qu'un manque peut viser
 *  (`tests/architecture.test.ts` le vérifie pour chaque route du catalogue).
 *  Il lit l'adresse — retour, manque, fiche —, refuse un retour qui ne serait
 *  pas un chemin interne, demande au service si le manque est levé, et passe
 *  la réponse au bandeau. Rien ne s'affiche sans demande de reprise.
 * =============================================================================
 */

import { definitionDuManque, CATALOGUE_MANQUES, type CodeManque } from "@/lib/manques";
import { lireRepriseDemandee } from "@/lib/reprise";
import { manqueLeve } from "@/lib/services/manques";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { BandeauReprise } from "@/components/manques/bandeau-reprise";

export async function RepriseEnCours({
  parametres,
}: {
  parametres: Record<string, string | string[] | undefined>;
}) {
  const demande = lireRepriseDemandee(parametres);
  if (!demande || !(demande.code in CATALOGUE_MANQUES)) return null;
  const definition = definitionDuManque(demande.code as CodeManque);
  if (definition.nature !== "MANQUE" || definition.resolution !== "ALLER_A") return null;

  const resultat = await manqueLeve(demande.code, demande.ficheId, await contexteLecture());
  return (
    <BandeauReprise
      retour={demande.retour}
      libelle={definition.libelleBouton.toLowerCase()}
      surligner={demande.surligner}
      leve={resultat.succes && resultat.donnees}
    />
  );
}
