"use client";

/**
 * « Noter » un échange depuis la liste des candidats (audit « moins de
 * clics », 10/12/2026) : appel ou SMS, une ligne de note, Entrée enregistre.
 * Le même service que le sourcing éclair (`noterEchangeSourcing`) : refus
 * d'un candidat opposé (règle 4), droits et journal de `creerActivite`.
 */

import { useState, useTransition } from "react";
import { Check, MessageSquarePlus, X } from "lucide-react";
import { noterEchangeCandidat } from "@/app/candidats/actions";
import { cn } from "@/lib/utils";

export function NoterEchange({ candidatId, nom }: { candidatId: string; nom: string }) {
  const [ouvert, setOuvert] = useState(false);
  const [type, setType] = useState<"APPEL" | "SMS">("APPEL");
  const [note, setNote] = useState("");
  const [enCours, demarrer] = useTransition();
  const [etat, setEtat] = useState<{ ok: boolean; texte: string } | null>(null);

  function enregistrer() {
    demarrer(async () => {
      const resultat = await noterEchangeCandidat(candidatId, type, note);
      if (!resultat.succes) {
        setEtat({ ok: false, texte: resultat.message });
        return;
      }
      setEtat({ ok: true, texte: type === "SMS" ? "SMS noté" : "Appel noté" });
      setNote("");
      setOuvert(false);
    });
  }

  if (!ouvert) {
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <button
          type="button"
          onClick={() => {
            setEtat(null);
            setOuvert(true);
          }}
          data-noter-echange={candidatId}
          aria-label={`Noter un échange avec ${nom}`}
          className="inline-flex items-center gap-1 rounded-lg border border-bordure px-2 py-1 text-xs font-semibold whitespace-nowrap text-texte-doux hover:border-bordure-forte hover:text-texte"
        >
          <MessageSquarePlus className="size-3.5" aria-hidden />
          Noter
        </button>
        {etat ? (
          <span role={etat.ok ? "status" : "alert"} className={cn("inline-flex items-center gap-1 text-xs", etat.ok ? "text-succes" : "text-danger")}>
            {etat.ok ? <Check className="size-3" aria-hidden /> : null}
            {etat.texte}
          </span>
        ) : null}
      </span>
    );
  }

  return (
    <span className="flex min-w-[16rem] flex-col gap-1.5" data-formulaire-noter="">
      <span className="flex items-center gap-1">
        {(["APPEL", "SMS"] as const).map((valeur) => (
          <button
            key={valeur}
            type="button"
            aria-pressed={type === valeur}
            onClick={() => setType(valeur)}
            className={cn(
              "h-7 rounded-full border px-2.5 text-xs font-bold",
              type === valeur ? "border-transparent bg-marque-doux text-marque-texte-fort" : "border-bordure text-texte-doux",
            )}
          >
            {valeur === "APPEL" ? "Appel" : "SMS"}
          </button>
        ))}
        <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer" className="ml-auto rounded p-1 text-texte-faible hover:text-texte">
          <X className="size-3.5" />
        </button>
      </span>
      <input
        aria-label={`Note sur l'échange avec ${nom}`}
        placeholder="Ce qu'il a dit… (Entrée)"
        value={note}
        autoFocus
        disabled={enCours}
        onChange={(evenement) => setNote(evenement.target.value)}
        onKeyDown={(evenement) => {
          if (evenement.key === "Enter") {
            evenement.preventDefault();
            enregistrer();
          } else if (evenement.key === "Escape") setOuvert(false);
        }}
        className="h-8 rounded-lg border border-bordure bg-surface-basse px-2 text-sm text-texte focus:border-marque focus:outline-none"
      />
      {etat && !etat.ok ? (
        <span role="alert" className="text-xs text-danger">
          {etat.texte}
        </span>
      ) : null}
    </span>
  );
}
