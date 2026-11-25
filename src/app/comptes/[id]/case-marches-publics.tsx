"use client";

/**
 * « Secteur public ou marchés publics » et son EXCEPTION (lot « Intelligence
 * de compte »). Un compte public sort du classement des comptes à travailler,
 * sauf exception cochée. Le service revérifie le droit et journalise (règle
 * 15) ; l'écran ne fait que ne pas offrir ce qu'il refuserait.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { changerMarchesPublics } from "@/app/comptes/actions";

export function CaseMarchesPublics({
  compteId,
  champ,
  coche,
  modifiable,
}: {
  compteId: string;
  champ: "marchesPublics" | "exceptionMarchesPublics";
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
              const resultat = await changerMarchesPublics(compteId, champ, valeur);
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
