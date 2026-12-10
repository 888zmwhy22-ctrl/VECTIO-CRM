"use client";

/**
 * Refonte de Ma journée (10/12/2026) : un point hebdo envoyé se valide d'un
 * clic, semaine par semaine, depuis le regroupement par personne. Sans
 * commentaire — celui qui existe est gardé. C'est le service qui décide
 * (ligne hiérarchique, statut « envoyé ») : ce bouton n'est qu'un raccourci.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { validerPointTelQuel } from "@/app/pilotage/point-hebdo/actions";

export function ValiderPointEnUnClic({ personneId, semaine }: { personneId: string; semaine: string }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function valider() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await validerPointTelQuel({ personneId, semaine });
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={valider}
        disabled={enCours}
        data-valider-point={`${personneId}:${semaine}`}
        className="inline-flex items-center gap-1 text-xs font-semibold text-marque-texte hover:underline disabled:opacity-60"
      >
        {enCours ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Check aria-hidden className="size-3.5" />}
        Valider
      </button>
      {erreur ? (
        <span role="alert" className="text-xs text-danger">
          {erreur}
        </span>
      ) : null}
    </>
  );
}
