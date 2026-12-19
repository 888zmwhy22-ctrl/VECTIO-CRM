"use client";

/**
 * LE FORMULAIRE SIMPLE D'UN P+ À CONFIRMER (19/12/2026) : la date du
 * rendez-vous, obligatoire, et une note facultative — rien d'autre. Partagé
 * par le RDV pris via Flunter et le RDV de l'agenda Outlook : ces rendez-vous
 * sont souvent PLANIFIÉS, on ne peut pas en écrire la suite. Ce n'est pas un
 * formulaire de conclusion (« prochaine action », compte rendu exigé) : la
 * conclusion vient après le rendez-vous, depuis la fiche ou Ma journée.
 *
 * `dateInitiale` pré-remplit le champ (la date lue dans l'agenda Outlook),
 * modifiable ; vide, on la saisit (Flunter ne la connaît pas).
 */

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";

export function FormulairePPlus({
  nom,
  dateInitiale = "",
  enCours,
  erreur,
  onEnregistrer,
  onAnnuler,
  ...attributs
}: {
  nom: string;
  dateInitiale?: string;
  enCours: boolean;
  erreur: string | null;
  onEnregistrer: (saisie: { date: string; note: string }) => void;
  onAnnuler: () => void;
} & { [donnee: `data-${string}`]: string }) {
  const [date, setDate] = useState(dateInitiale);
  const [note, setNote] = useState("");

  return (
    <div className="flex w-full flex-wrap items-end gap-3 pt-2" {...attributs}>
      <label className="flex flex-col gap-1 text-xs text-texte-doux">
        Date du rendez-vous (obligatoire)
        <Champ
          type="datetime-local"
          required
          value={date}
          onChange={(evenement) => setDate(evenement.target.value)}
          aria-label={`Date du rendez-vous avec ${nom}`}
          className="w-56"
        />
      </label>
      <label className="flex min-w-60 flex-1 flex-col gap-1 text-xs text-texte-doux">
        Note (facultatif)
        <Champ value={note} onChange={(evenement) => setNote(evenement.target.value)} placeholder="Ce qui a été convenu" />
      </label>
      <div className="flex gap-2">
        <Bouton variante="principal" taille="sm" onClick={() => onEnregistrer({ date, note })} disabled={enCours || !date}>
          {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          Enregistrer
        </Bouton>
        <Bouton taille="sm" onClick={onAnnuler} disabled={enCours}>
          Annuler
        </Bouton>
      </div>
      {erreur ? (
        <p role="alert" className="w-full text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
