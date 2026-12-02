"use client";

/**
 * « Référence citable » (aide à l'appel). Une case, réservée au porteur du
 * compte et à qui porte `DECLARER_REFERENCE_CITABLE` : les autres la LISENT.
 * Le service revérifie
 * (règle 15) — l'écran ne fait que ne pas offrir ce qu'il refuserait.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { declarerReferenceCitable } from "@/app/comptes/actions";

export function CaseReferenceCitable({
  compteId,
  coche,
  modifiable,
}: {
  compteId: string;
  coche: boolean;
  modifiable: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  if (!modifiable) return <span>{coche ? "Oui" : "Non"}</span>;

  return (
    <span className="flex flex-col gap-1">
      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={coche}
          disabled={enCours}
          onChange={(evenement) => {
            const valeur = evenement.target.checked;
            setErreur(null);
            demarrer(async () => {
              const resultat = await declarerReferenceCitable(compteId, valeur);
              if (!resultat.succes) setErreur(resultat.message);
              router.refresh();
            });
          }}
          className="size-4 cursor-pointer accent-marque"
        />
        <span>{coche ? "Oui" : "Non"}</span>
        {enCours ? <Loader2 className="size-3.5 animate-spin text-marque-texte" /> : null}
      </label>
      {erreur ? <span role="alert" className="text-xs text-danger">{erreur}</span> : null}
    </span>
  );
}
