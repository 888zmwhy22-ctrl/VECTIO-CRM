/**
 * Les missions du groupe hors de ce qu'on peut ouvrir (décision de Louis du
 * 18/12/2026) : le nombre par société, puis une LIGNE RÉSUMÉE par mission —
 * société · client · consultant · intitulé. Aucune ligne n'est un lien : la
 * fiche reste cloisonnée, et le service ne rend d'ailleurs aucun identifiant.
 * Ni chiffre ni date : le service ne les lit pas.
 */

import { Building2 } from "lucide-react";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { formaterNombre } from "@/lib/utils";
import type { MissionsDuGroupe } from "@/lib/services/missions-groupe";

export function MissionsDuGroupeCarte({ groupe }: { groupe: MissionsDuGroupe }) {
  // Vide seulement sans identité (le service ne rend rien à personne) : chaque
  // société y figure, même à zéro, depuis le correctif du 19/12/2026.
  if (groupe.parSociete.length === 0) return null;
  const aucune = groupe.parSociete.every((ligne) => ligne.missions === 0);
  return (
    <Carte className="overflow-hidden" data-missions-du-groupe="">
      <EnTeteCarte
        titre="Dans tout le groupe"
        sousTitre="Les missions en cours de chaque société. Celles que vous ne suivez pas se lisent en résumé : ni chiffre, ni date, ni fiche."
      />
      <ul className="flex flex-wrap gap-3 px-6 pb-4">
        {groupe.parSociete.map((ligne) => (
          <li
            key={ligne.societe}
            className="flex items-center gap-2 rounded-lg border border-bordure bg-surface-basse px-3 py-2 text-sm text-texte"
            data-comptage-societe={ligne.societe}
            data-comptage-valeur={`${ligne.missions}·${ligne.consultants}`}
          >
            <Building2 className="size-4 text-texte-doux" aria-hidden />
            <span>
              <strong className="tabular-nums">{formaterNombre(ligne.missions)}</strong> mission
              {ligne.missions > 1 ? "s" : ""} chez {ligne.societeNom}
            </span>
            <span className="text-xs text-texte-doux">
              · {formaterNombre(ligne.consultants)} consultant{ligne.consultants > 1 ? "s" : ""} en mission
            </span>
          </li>
        ))}
      </ul>
      {aucune ? (
        <p className="px-6 pb-4 text-sm text-texte-doux">Aucune mission en cours dans le groupe pour l&apos;instant.</p>
      ) : null}
      {groupe.ailleurs.length === 0 ? null : (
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
