/**
 * =============================================================================
 *  Suivi de mission et satisfaction — les sections des fiches (Q2)
 * =============================================================================
 *  Chacune lit par le service, qui décide de ce que l'on voit, et disparaît
 *  quand la fonction est éteinte (`QUALITE_ISO`, règle 40).
 * =============================================================================
 */

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { FormulaireEnquete, FormulairePointSuivi } from "@/components/qualite/formulaires-suivi";
import {
  AVEC_QUI_POINT_SUIVI,
  MOTIFS_ENQUETE,
  MOYENS_RECUEIL_ENQUETE,
  SIGNAUX_POINT_SUIVI,
  lireReferentiel,
} from "@/lib/referentiels";
import type { Contexte } from "@/lib/services/contexte";
import { lireSatisfactionCompte, lireSuiviConsultant, lireSuiviMission } from "@/lib/services/suivi-mission";
import type { Echeance } from "@/lib/suivi";
import { formaterDate } from "@/lib/utils";

function LigneEcheance({ libelle, echeance }: { libelle: string; echeance: Echeance | null }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
      <span className="text-sm text-texte-doux">{libelle}</span>
      {echeance ? (
        <Badge ton={echeance.enRetard ? "danger" : "neutre"} petit>
          {echeance.enRetard ? `En retard — dû le ${formaterDate(echeance.dueLe)}` : `Le ${formaterDate(echeance.dueLe)}`}
        </Badge>
      ) : (
        <span className="text-xs text-texte-faible">Rien d&apos;attendu</span>
      )}
    </div>
  );
}

function Signal({ valeur }: { valeur: string }) {
  const signal = lireReferentiel(SIGNAUX_POINT_SUIVI, valeur);
  return (
    <Badge ton={signal.ton} petit>
      {signal.libelle}
    </Badge>
  );
}

/** La section de la fiche mission : échéances, points, enquêtes. */
export async function SuiviDeLaMission({ contexte, missionId }: { contexte: Contexte; missionId: string }) {
  const resultat = await lireSuiviMission(missionId, contexte);
  if (!resultat.succes) return null;
  const suivi = resultat.donnees;
  const enquete = suivi.echeances.enquete;

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Carte className="overflow-hidden">
        <EnTeteCarte
          titre="Suivi de la mission"
          sousTitre={`Points avec le consultant et avec le client (ISO 9001, 8.5.1) — premier à ${suivi.reglages.premierPointSuiviJours} jours du D+.`}
        />
        <div className="border-b border-bordure px-5 py-2">
          <LigneEcheance libelle="Prochain point avec le consultant" echeance={suivi.echeances.consultant} />
          <LigneEcheance libelle="Prochain point avec le client" echeance={suivi.echeances.client} />
        </div>
        {suivi.points.length === 0 ? (
          <p className="px-5 py-4 text-sm text-texte-doux">Aucun point de suivi pour l&apos;instant.</p>
        ) : (
          <ul className="divide-y divide-bordure">
            {suivi.points.map((point) => (
              <li key={point.id} className="space-y-1 px-5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-texte">{lireReferentiel(AVEC_QUI_POINT_SUIVI, point.avecQui).libelle}</span>
                  <span className="text-xs text-texte-doux">
                    {formaterDate(point.faitLe)}
                    {point.menePar ? ` · ${point.menePar}` : ""}
                    {point.contact ? ` · avec ${point.contact}` : ""}
                  </span>
                  <Signal valeur={point.signal} />
                </div>
                {point.compteRenduMission ? (
                  <p className="text-sm break-words whitespace-pre-wrap text-texte">{point.compteRenduMission}</p>
                ) : null}
                {point.compteRenduPersonne ? (
                  <p className="text-sm break-words whitespace-pre-wrap text-texte-doux">
                    <span className="text-xs text-texte-faible">Le consultant : </span>
                    {point.compteRenduPersonne}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {suivi.peutSaisir ? <FormulairePointSuivi candidatId={suivi.candidatId} missionId={suivi.missionId} contacts={suivi.contacts} /> : null}
      </Carte>

      <Carte className="overflow-hidden">
        <EnTeteCarte
          titre="Satisfaction du client"
          sousTitre={
            suivi.moyenne === null
              ? "Note sur 5 recueillie auprès du client (ISO 9001, 9.1.2)."
              : `Moyenne ${suivi.moyenne.toLocaleString("fr-FR")} / 5 sur ${suivi.enquetes.length} réponse(s).`
          }
        />
        <div className="border-b border-bordure px-5 py-2">
          <LigneEcheance
            libelle={enquete ? lireReferentiel(MOTIFS_ENQUETE, enquete.motif).libelle : "Prochaine enquête"}
            echeance={enquete}
          />
        </div>
        {suivi.enquetes.length === 0 ? (
          <p className="px-5 py-4 text-sm text-texte-doux">Aucune réponse recueillie.</p>
        ) : (
          <ul className="divide-y divide-bordure">
            {suivi.enquetes.map((reponse) => (
              <li key={reponse.id} className="space-y-1 px-5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge ton={reponse.note <= suivi.reglages.seuilNoteReclamation ? "danger" : reponse.note >= 4 ? "succes" : "attention"} petit>
                    {reponse.note} / 5
                  </Badge>
                  <span className="text-xs text-texte-doux">
                    {lireReferentiel(MOTIFS_ENQUETE, reponse.motif).libelle} · {formaterDate(reponse.reponduLe)} ·{" "}
                    {lireReferentiel(MOYENS_RECUEIL_ENQUETE, reponse.moyen).libelle}
                    {reponse.contact ? ` · ${reponse.contact}` : ""}
                  </span>
                </div>
                {reponse.commentaire ? (
                  <p className="text-sm break-words whitespace-pre-wrap text-texte">« {reponse.commentaire} »</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {suivi.peutSaisir ? (
          <FormulaireEnquete missionId={suivi.missionId} contacts={suivi.contacts} motifPropose={enquete?.motif ?? "PERIODIQUE"} />
        ) : null}
      </Carte>
    </div>
  );
}

/** L'historique « Suivi » d'un consultant, de mission en mission, intercontrat compris. */
export async function SuiviDuConsultant({ contexte, candidatId }: { contexte: Contexte; candidatId: string }) {
  const resultat = await lireSuiviConsultant(candidatId, contexte);
  if (!resultat.succes) return null;
  const { points, peutSaisirHorsMission } = resultat.donnees;

  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre="Suivi"
        sousTitre="Les points de suivi de cette personne, de mission en mission et pendant l'intercontrat."
      />
      {points.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">Aucun point de suivi.</p>
      ) : (
        <ul className="divide-y divide-bordure">
          {points.map((point) => (
            <li key={point.id} className="space-y-1 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-texte">{lireReferentiel(AVEC_QUI_POINT_SUIVI, point.avecQui).libelle}</span>
                <span className="text-xs text-texte-doux">
                  {formaterDate(point.faitLe)}
                  {point.menePar ? ` · ${point.menePar}` : ""}
                  {" · "}
                  {point.mission === null ? (
                    "hors mission"
                  ) : point.mission === "MASQUEE" ? (
                    "mission chez un client hors de votre périmètre"
                  ) : (
                    <Link href={`/missions/${point.mission.id}`} className="hover:text-marque-texte">
                      {point.mission.libelle}
                    </Link>
                  )}
                </span>
                <Signal valeur={point.signal} />
              </div>
              {point.compteRenduPersonne ? (
                <p className="text-sm break-words whitespace-pre-wrap text-texte">{point.compteRenduPersonne}</p>
              ) : null}
              {point.compteRenduMission ? (
                <p className="text-sm break-words whitespace-pre-wrap text-texte-doux">
                  <span className="text-xs text-texte-faible">Côté mission : </span>
                  {point.compteRenduMission}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {peutSaisirHorsMission ? <FormulairePointSuivi candidatId={candidatId} missionId={null} contacts={[]} /> : null}
    </Carte>
  );
}

/** La satisfaction d'un compte, sur les missions que l'on voit. */
export async function SatisfactionDuCompte({ contexte, compteId }: { contexte: Contexte; compteId: string }) {
  const resultat = await lireSatisfactionCompte(compteId, contexte);
  if (!resultat.succes) return null;
  const { moyenne, nombre, dernieres } = resultat.donnees;
  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte
        titre="Satisfaction du client"
        sousTitre={moyenne === null ? "Aucune réponse recueillie sur les missions que vous voyez." : `Moyenne ${moyenne.toLocaleString("fr-FR")} / 5 sur ${nombre} réponse(s).`}
      />
      {dernieres.length > 0 ? (
        <ul className="divide-y divide-bordure">
          {dernieres.map((reponse, index) => (
            <li key={`${reponse.missionId}-${index}`} className="flex flex-wrap items-start gap-3 px-5 py-3">
              <Badge ton={reponse.note >= 4 ? "succes" : reponse.note <= 2 ? "danger" : "attention"} petit>
                {reponse.note} / 5
              </Badge>
              <div className="min-w-0 flex-1">
                <Link href={`/missions/${reponse.missionId}`} className="text-xs text-texte-doux hover:text-marque-texte">
                  {formaterDate(reponse.reponduLe)}
                </Link>
                {reponse.commentaire ? <p className="text-sm break-words text-texte">« {reponse.commentaire} »</p> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </Carte>
  );
}
