/**
 * Sur la fiche d'un consultant SALARIÉ (décision de Louis du 09/12/2026) :
 * générer son entretien annuel et son entretien professionnel, avec le modèle
 * de sa société, signés par son manager ou le délégataire de celui-ci.
 * Absent pour qui n'écrit pas son dossier RH, et quand les documents de
 * mission sont éteints (règle 40) ; le service revérifie tout.
 */

import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { GenererDocument } from "@/components/documents/generer-document";
import { fonctionActive } from "@/lib/interrupteurs";
import type { Contexte } from "@/lib/services/contexte";
import { refusEcritureRhDuConsultant } from "@/lib/services/competences";

export async function SupportsEntretien({ contexte, candidatId, salarie }: { contexte: Contexte; candidatId: string; salarie: boolean }) {
  if (!salarie || !fonctionActive("DOCUMENTS_MISSION")) return null;
  if (await refusEcritureRhDuConsultant(candidatId, contexte)) return null;
  return (
    <Carte>
      <EnTeteCarte
        titre="Supports d'entretien"
        sousTitre="Générés avec le modèle de sa société, signés par son manager (ou son délégataire). La version signée se dépose dans son dossier RH."
      />
      <div className="flex flex-wrap gap-3 p-5" data-supports-entretien>
        <GenererDocument type="ENTRETIEN_ANNUEL" ficheId={candidatId} libelle="L'entretien annuel" />
        <GenererDocument type="ENTRETIEN_PROFESSIONNEL" ficheId={candidatId} libelle="L'entretien professionnel" />
      </div>
    </Carte>
  );
}
