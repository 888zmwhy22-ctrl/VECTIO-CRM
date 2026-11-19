/**
 * =============================================================================
 *  Les évaluations d'un prestataire, sur sa fiche consultant (Q3a, 8.4)
 * =============================================================================
 *  Lu par le service, qui masque le client d'une mission qu'on ne voit pas.
 *  N'apparaît que pour un freelance ou un porté — ou pour qui a déjà été
 *  évalué : un ancien freelance devenu salarié garde son historique.
 * =============================================================================
 */

import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { FormulaireEvaluation } from "@/components/qualite/formulaire-evaluation";
import { CONCLUSIONS_EVALUATION, MOTIFS_EVALUATION, lireReferentiel } from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { lireEvaluationsPrestataire } from "@/lib/services/evaluations-prestataires";
import { formaterDate } from "@/lib/utils";

export async function EvaluationsDuPrestataire({ contexte, candidatId }: { contexte: Contexte; candidatId: string }) {
  const resultat = await lireEvaluationsPrestataire(candidatId, contexte);
  if (!resultat.succes) return null;
  const donnees = resultat.donnees;
  if (!donnees.estPrestataire && donnees.evaluations.length === 0) return null;

  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre="Évaluations du prestataire"
        sousTitre="À la fin de chaque mission et une fois par an (ISO 9001, 8.4)."
      />
      {donnees.attendues.length > 0 ? (
        <ul className="border-b border-bordure px-5 py-2">
          {donnees.attendues.map((attendue, index) => (
            <li key={`${attendue.motif}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="text-sm text-texte-doux">
                {lireReferentiel(MOTIFS_EVALUATION, attendue.motif).libelle}
                {attendue.mission === "MASQUEE"
                  ? " — mission chez un client hors de votre périmètre"
                  : attendue.mission
                    ? ` — ${attendue.mission}`
                    : ""}
              </span>
              <Badge ton={attendue.enRetard ? "danger" : "neutre"} petit>
                {attendue.enRetard ? `En retard — dû le ${formaterDate(attendue.dueLe)}` : `Le ${formaterDate(attendue.dueLe)}`}
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      {donnees.evaluations.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">Aucune évaluation.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {donnees.evaluations.map((evaluation) => {
            const conclusion = lireReferentiel(CONCLUSIONS_EVALUATION, evaluation.conclusion);
            return (
              <li key={evaluation.id} className="space-y-2 px-5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-texte">{lireReferentiel(MOTIFS_EVALUATION, evaluation.motif).libelle}</span>
                  <span className="text-xs text-texte-doux">
                    {formaterDate(evaluation.evalueeLe)}
                    {evaluation.evaluateur ? ` · ${evaluation.evaluateur}` : ""}
                    {evaluation.mission === "MASQUEE"
                      ? " · mission chez un client hors de votre périmètre"
                      : evaluation.mission
                        ? ` · ${evaluation.mission.libelle}`
                        : ""}
                  </span>
                  {evaluation.moyenne !== null ? (
                    <Badge ton="neutre" petit>
                      {evaluation.moyenne.toLocaleString("fr-FR")} / 5
                    </Badge>
                  ) : null}
                  <Badge ton={conclusion.ton} petit>
                    {conclusion.libelle}
                  </Badge>
                </div>
                <p className="text-xs text-texte-doux">
                  {evaluation.notes.map((note) => `${note.libelle} ${note.note}/5`).join(" · ")}
                </p>
                {evaluation.commentaire ? (
                  <p className="text-sm break-words whitespace-pre-wrap text-texte">{evaluation.commentaire}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {donnees.peutEvaluer && donnees.grille ? (
        <FormulaireEvaluation
          candidatId={candidatId}
          grille={donnees.grille}
          missions={donnees.missionsAEvaluer}
          motifPropose={donnees.attendues.find((a) => a.motif === "FIN_MISSION" && typeof a.mission === "string") ? "FIN_MISSION" : "ANNUELLE"}
        />
      ) : null}
    </Carte>
  );
}
