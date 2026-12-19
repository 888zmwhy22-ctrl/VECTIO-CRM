"use client";

/**
 * LES RENDEZ-VOUS DÉJÀ BOOKÉS D'UN CONTACT, sous une ligne à confirmer de Ma
 * journée (19/12/2026) — cartes Outlook ET Flunter, un seul composant. La
 * liste vient de la détection partagée (`services/rdv-deja-bookes.ts`) : rien
 * n'est recalculé ici, le service a déjà dit lesquels sont « proches ».
 *
 * `ConfirmationDoublon` : quand le service refuse un P+ parce qu'un
 * rendez-vous proche existe (`rdvExistant`), la question « consigner quand
 * même ? » — deux vrais rendez-vous le même jour restent possibles.
 */

import { AlertTriangle, CalendarClock, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const DATE_HEURE = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

type Booke = { id: string; le: Date | string; sujet: string; par: string | null; proche: boolean };

export function RdvDejaBookes({ bookes, autres, marque }: { bookes: Booke[]; autres: number; marque: string }) {
  if (bookes.length === 0) return null;
  return (
    <ul className="mt-1 flex flex-col gap-0.5" data-rdv-deja-bookes={marque} aria-label="Rendez-vous déjà bookés avec ce contact">
      {bookes.map((rdv) => (
        <li
          key={rdv.id}
          className={cn(
            "flex items-center gap-1.5 text-xs",
            rdv.proche ? "rounded border border-attention bg-attention-doux px-1.5 py-0.5 font-semibold text-texte" : "text-texte-doux",
          )}
          data-rdv-booke={rdv.id}
          data-proche={rdv.proche ? "oui" : "non"}
        >
          {rdv.proche ? (
            <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
          ) : (
            <CalendarClock aria-hidden className="size-3.5 shrink-0" />
          )}
          <span>
            {rdv.proche ? "Déjà booké : " : "RDV "}
            {DATE_HEURE.format(new Date(rdv.le))}
            {rdv.par ? ` · suivi par ${rdv.par}` : ""}
            <span className="font-normal text-texte-doux"> · {rdv.sujet}</span>
          </span>
        </li>
      ))}
      {autres > 0 ? <li className="text-xs text-texte-doux">+ {autres} autre{autres > 1 ? "s" : ""} dans la fiche</li> : null}
    </ul>
  );
}

export function ConfirmationDoublon({
  message,
  enCours,
  onConfirmer,
  onAnnuler,
  marque,
}: {
  message: string;
  enCours: boolean;
  onConfirmer: () => void;
  onAnnuler: () => void;
  marque: string;
}) {
  return (
    <div
      role="alertdialog"
      aria-label="Rendez-vous déjà booké"
      className="flex w-full flex-wrap items-center gap-2 rounded-md border border-attention bg-attention-doux px-3 py-2 text-sm text-texte"
      data-confirmation-doublon={marque}
    >
      <AlertTriangle aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{message}</span>
      <Bouton taille="sm" variante="principal" onClick={onConfirmer} disabled={enCours} data-consigner-quand-meme={marque}>
        {enCours ? <Loader2 aria-hidden className="mr-1 size-3.5 animate-spin" /> : null}
        Consigner quand même
      </Bouton>
      <Bouton taille="sm" onClick={onAnnuler} disabled={enCours}>
        Annuler
      </Bouton>
    </div>
  );
}
