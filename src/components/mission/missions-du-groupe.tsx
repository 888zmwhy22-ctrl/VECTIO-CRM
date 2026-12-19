/**
 * Les missions du groupe hors de ce qu'on peut ouvrir (décision de Louis du
 * 18/12/2026) : une LIGNE RÉSUMÉE par mission — société · client · consultant
 * · intitulé. Aucune ligne n'est un lien : la fiche reste cloisonnée, et le
 * service ne rend d'ailleurs aucun identifiant. Ni chiffre ni date : le
 * service ne les lit pas.
 *
 * LE COMPTAGE PAR SOCIÉTÉ A QUITTÉ CETTE CARTE (19/12/2026) : il est en tête
 * de la page Missions, en tuiles, où on le voit sans faire défiler. Ici ne
 * reste que le détail résumé, vers lequel ces tuiles mènent (`#missions-du-groupe`).
 */

import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import type { MissionsDuGroupe } from "@/lib/services/missions-groupe";

export function MissionsDuGroupeCarte({ groupe }: { groupe: MissionsDuGroupe }) {
  // Vide seulement sans identité : le service ne rend alors rien.
  if (groupe.parSociete.length === 0) return null;
  return (
    <Carte id="missions-du-groupe" className="scroll-mt-6 overflow-hidden" data-missions-du-groupe="">
      <EnTeteCarte
        titre="Dans tout le groupe"
        sousTitre="Les missions en cours que vous ne suivez pas, en résumé : ni chiffre, ni date, ni fiche."
      />
      {groupe.ailleurs.length === 0 ? (
        <p className="px-6 pb-5 text-sm text-texte-doux">
          {groupe.groupe.missions === 0
            ? "Aucune mission en cours dans le groupe pour l'instant."
            : "Toutes les missions en cours du groupe sont dans votre suivi."}
        </p>
      ) : (
        <Tableau enCartes>
          <EnTeteTableau>
            <LigneTableau>
              <Th>Société</Th>
              <Th>Client</Th>
              <Th>Consultant</Th>
              <Th>Mission</Th>
            </LigneTableau>
          </EnTeteTableau>
          <CorpsTableau>
            {groupe.ailleurs.map((mission, rang) => (
              <LigneTableau key={rang} data-mission-ailleurs={mission.societe}>
                <Td className="text-texte-doux">{mission.societeNom}</Td>
                <Td libelle="Client" className="text-texte">{mission.client}</Td>
                <Td libelle="Consultant" className="text-texte">{mission.consultant}</Td>
                <Td libelle="Mission" className="text-texte-doux">{mission.intitule}</Td>
              </LigneTableau>
            ))}
          </CorpsTableau>
        </Tableau>
      )}
    </Carte>
  );
}
