"use client";

/**
 * « Relancer » en un clic (audit « moins de clics », 10/12/2026) : pose une
 * relance à J+7 ouvrés, 9 h, sans formulaire, et dit la date. Une relance déjà
 * ouverte n'est pas doublée : le bouton dit qu'elle est prévue.
 */

import { useState, useTransition } from "react";
import { BellPlus, Check } from "lucide-react";
import { relancerContactEnUnClic } from "@/app/contacts/actions";
import { cn } from "@/lib/utils";

function jour(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
}

export function BoutonRelancer({ contactId, nom, compact = false }: { contactId: string; nom: string; compact?: boolean }) {
  const [enCours, demarrer] = useTransition();
  const [etat, setEtat] = useState<{ texte: string; erreur: boolean } | null>(null);

  function relancer() {
    demarrer(async () => {
      const resultat = await relancerContactEnUnClic(contactId);
      setEtat(
        resultat.succes
          ? { texte: resultat.dejaPrevue ? `Déjà prévue le ${jour(resultat.echeanceLe)}` : `Relance le ${jour(resultat.echeanceLe)}`, erreur: false }
          : { texte: resultat.message, erreur: true },
      );
    });
  }

  if (etat && !etat.erreur) {
    return (
      <span role="status" className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap text-succes" data-relance-posee="">
        <Check className="size-3.5" aria-hidden />
        {etat.texte}
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <button
        type="button"
        onClick={relancer}
        disabled={enCours}
        data-relancer={contactId}
        title={`Relancer ${nom} dans 7 jours ouvrés, à 9 h`}
        aria-label={`Relancer ${nom} dans 7 jours ouvrés`}
        className={cn(
          "inline-flex items-center gap-1 rounded-lg border border-bordure px-2 py-1 text-xs font-semibold whitespace-nowrap text-texte-doux transition-colors hover:border-bordure-forte hover:text-texte disabled:opacity-60",
          compact ? "" : "h-9 px-3 text-sm",
        )}
      >
        <BellPlus className="size-3.5" aria-hidden />
        {enCours ? "…" : "Relancer"}
      </button>
      {etat?.erreur ? (
        <span role="alert" className="max-w-[14rem] text-xs text-danger">
          {etat.texte}
        </span>
      ) : null}
    </span>
  );
}
