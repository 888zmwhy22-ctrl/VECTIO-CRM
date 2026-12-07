"use client";

/**
 * =============================================================================
 *  Une prime payée devenue non due : reprendre, ou non (lot « Variable »)
 * =============================================================================
 *  Rien n'est déduit d'office. Le motif est facultatif (décision de Louis du
 *  07/12/2026) ; donné, il est recopié au journal — et, pour une reprise,
 *  dans le fichier de paie. Le montant n'est
 *  pas saisi : le service le recalcule.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton, ZoneTexte } from "@/components/ui/primitives";
import { deciderPrimeNonDue } from "@/app/administration/variables/actions";

export function DecisionPrimeNonDue({ utilisateurId, cle }: { utilisateurId: string; cle: string }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  function decider(decision: "REPRENDRE" | "NE_PAS_REPRENDRE") {
    setErreur(null);
    demarrer(async () => {
      const resultat = await deciderPrimeNonDue({ utilisateurId, cle, decision, motif });
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-2">
      <ZoneTexte
        value={motif}
        onChange={(evenement) => setMotif(evenement.target.value)}
        rows={2}
        placeholder="Motif (facultatif)"
        aria-label="Motif de la décision"
        className="text-xs"
      />
      <div className="flex flex-wrap gap-2">
        <Bouton type="button" taille="sm" disabled={enCours} onClick={() => decider("REPRENDRE")}>
          Reprendre
        </Bouton>
        <Bouton
          type="button"
          taille="sm"
          variante="fantome"
          disabled={enCours}
          onClick={() => decider("NE_PAS_REPRENDRE")}
        >
          Ne pas reprendre
        </Bouton>
      </div>
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
