"use client";

/**
 * L'assistant de compte (lot « Intelligence de compte », IC5). Affiché
 * SEULEMENT quand l'interrupteur `ASSISTANT_COMPTE` est allumé ET qu'un
 * service d'IA est autorisé — c'est-à-dire nulle part aujourd'hui. Le service
 * revérifie les deux et consigne chaque appel (règle 23).
 */

import { useState, useTransition } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { demanderALAssistant } from "@/app/comptes/actions";

export function AssistantCompte({ compteId }: { compteId: string }) {
  const [enCours, demarrer] = useTransition();
  const [question, setQuestion] = useState("");
  const [reponse, setReponse] = useState<{ ok: boolean; texte: string } | null>(null);

  function demander(type: "RESUME" | "QUESTION" | "SUGGESTIONS") {
    setReponse(null);
    demarrer(async () => setReponse(await demanderALAssistant(compteId, type, question)));
  }

  return (
    <Carte>
      <EnTeteCarte
        titre="Assistant"
        sousTitre="Il ne reçoit ni nom de personne ni donnée de candidat : la carte réduite à des rôles, des niveaux et des nombres."
      />
      <div className="space-y-3 p-5 text-sm">
        <div className="flex flex-wrap gap-2">
          <Bouton taille="sm" disabled={enCours} onClick={() => demander("RESUME")}>
            <Sparkles aria-hidden className="size-3.5" />
            Résumer le compte
          </Bouton>
          <Bouton taille="sm" disabled={enCours} onClick={() => demander("SUGGESTIONS")}>
            Suggérer la prochaine action
          </Bouton>
        </div>
        <div className="flex gap-2">
          <Champ
            aria-label="Question sur la carte"
            value={question}
            onChange={(evenement) => setQuestion(evenement.target.value)}
            placeholder="Qui manque-t-il à la direction Achats ?"
          />
          <Bouton taille="sm" disabled={enCours || !question.trim()} onClick={() => demander("QUESTION")}>
            Demander
          </Bouton>
        </div>
        {enCours ? <Loader2 className="size-4 animate-spin text-marque-texte" /> : null}
        {reponse ? (
          <p role="status" className={reponse.ok ? "whitespace-pre-wrap text-texte" : "text-danger"}>
            {reponse.texte}
          </p>
        ) : null}
      </div>
    </Carte>
  );
}
