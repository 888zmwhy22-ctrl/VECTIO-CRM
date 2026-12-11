"use client";

/**
 * Lot S5 (« Simplification ») : le point hebdo part d'un clic depuis Ma
 * journée. Ses chiffres et ses faits marquants sont déjà calculés ; un
 * brouillon écrit avant part avec lui. C'est le service qui décide (semaine
 * ouverte, interrupteur, droits) : ce bouton n'est qu'un raccourci.
 */

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { envoyerMonPointTelQuel } from "@/app/pilotage/point-hebdo/actions";

export function EnvoiPointEnUnClic({ semaine }: { semaine: string }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  // 11/12/2026 : « Envoyé » s'affiche dès le clic ; un refus le retire (fin
  // de la transition) et dit pourquoi.
  const [fait, anticiper] = useOptimistic(false, () => true);

  function envoyer() {
    if (enCours) return;
    setErreur(null);
    demarrer(async () => {
      anticiper(null);
      const resultat = await envoyerMonPointTelQuel(semaine);
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  if (fait) {
    return (
      <span role="status" className="inline-flex items-center gap-1 text-xs font-semibold text-succes" data-anticipe="Envoyé">
        <Loader2 aria-hidden className="size-3.5 animate-spin" />
        Envoyé
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={envoyer}
        disabled={enCours}
        data-envoi-point={semaine}
        className="inline-flex items-center gap-1 text-xs font-semibold text-marque-texte hover:underline disabled:opacity-60"
      >
        {enCours ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Send aria-hidden className="size-3.5" />}
        Envoyer
      </button>
      {erreur ? (
        <span role="alert" className="text-xs text-danger">
          {erreur}
        </span>
      ) : null}
    </>
  );
}
