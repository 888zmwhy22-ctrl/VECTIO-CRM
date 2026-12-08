"use client";

/**
 * =============================================================================
 *  Le dossier de compétences, rédigé par Claude ou lu par les règles (lot 20)
 * =============================================================================
 *  L'écran s'ouvre sur la lecture par les règles, qui ne coûte rien. Un clic
 *  demande à Claude de rédiger selon le guide de Louis ; son brouillon
 *  REMPLACE alors celui de l'éditeur, que le BM relit et corrige avant de
 *  générer (règle 24).
 *
 *  CLAUDE N'EST APPELÉ QU'UNE FOIS (lot I, décision de Louis du 08/12/2026) :
 *  sa rédaction est GARDÉE pour ce CV et ce besoin, et l'écran s'ouvre
 *  directement dessus — plus de bouton. Il ne revient qu'avec un nouveau CV
 *  déposé, ou pour un autre besoin.
 *
 *  UN ÉCHEC GARDE LES RÈGLES : le brouillon affiché ne bouge pas, et l'écran
 *  dit pourquoi Claude n'a pas répondu (plafond, délai, refus).
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Bouton, Carte } from "@/components/ui/primitives";
import { formaterDate } from "@/lib/utils";
import type { PreparationDossier } from "@/lib/services/dossier-competences";
import { EditeurDossier } from "./editeur-dossier";
import { redigerAvecClaude } from "./actions";

export function DossierAvecClaude({
  candidatId,
  preparation,
  claude,
}: {
  candidatId: string;
  preparation: PreparationDossier;
  /** `null` : la fonction est éteinte, rien ne s'affiche. Sinon, configuré ou non. */
  claude: { configure: boolean } | null;
}) {
  const garde = preparation.redigeParClaude;
  const [version, setVersion] = useState(
    garde
      ? { preparation: { ...preparation, dossier: garde.dossier, pitch: garde.pitch, intitule: garde.intitule, aVerifier: garde.aVerifier }, cle: 0, parClaude: true }
      : { preparation, cle: 0, parClaude: false },
  );
  const [redigeLe, setRedigeLe] = useState<Date | null>(garde?.creeLe ?? null);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function rediger() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await redigerAvecClaude({ candidatId, besoinId: preparation.besoinId ?? undefined });
      if (!resultat.succes) {
        setMessage(`${resultat.message} Le brouillon lu par les règles reste affiché.`);
        return;
      }
      setVersion((avant) => ({
        cle: avant.cle + 1,
        parClaude: true,
        preparation: { ...preparation, ...resultat.donnees },
      }));
      setRedigeLe(new Date());
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {claude ? (
        <Carte className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center" data-rediger-claude>
          <div className="flex-1">
            <p className="text-sm font-semibold text-texte">
              {version.parClaude ? "Rédigé par Claude : relisez avant de générer" : "Faire rédiger le dossier par Claude"}
            </p>
            <p className="mt-0.5 text-xs text-texte-doux" data-redige-le={redigeLe ? "oui" : undefined}>
              {version.parClaude && redigeLe
                ? `Rédigé le ${formaterDate(redigeLe)} pour ce CV${preparation.besoinId ? " et ce besoin" : ""}, et gardé : le Word se régénère depuis ce texte, sans rappeler Claude. Claude ne relira que si un nouveau CV est déposé. Vos corrections ne sont pas gardées.`
                : claude.configure
                  ? "Selon le guide d'extraction : tout le CV, reformulé, orienté vers le besoin choisi, avec le texte de présentation. Le CV part sans nom ni coordonnées. Une seule fois par CV et par besoin : la rédaction est gardée. Jusqu'à deux minutes."
                  : "Claude n'est pas configuré sur cette installation : le brouillon est lu par les règles."}
            </p>
            {message ? (
              <p role="alert" className="mt-1.5 text-xs text-danger">
                {message}
              </p>
            ) : null}
          </div>
          {version.parClaude ? null : (
            <Bouton type="button" variante="principal" onClick={rediger} disabled={enCours || !claude.configure} data-bouton-rediger-claude>
              {enCours ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <Sparkles className="mr-1.5 size-4" />}
              {enCours ? "Claude rédige…" : "Rédiger avec Claude"}
            </Bouton>
          )}
        </Carte>
      ) : null}
      <EditeurDossier key={version.cle} candidatId={candidatId} preparation={version.preparation} parClaude={version.parClaude} />
    </div>
  );
}
