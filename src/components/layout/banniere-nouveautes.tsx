"use client";

/**
 * =============================================================================
 *  La bannière « Nouveautés » (lot 3b)
 * =============================================================================
 *  Les trois lignes écrites par la direction après une mise à jour, montrées
 *  une fois à chacun. Lue par le gabarit au rendu d'une page, jamais poussée :
 *  elle n'interrompt personne en pleine saisie (règles 20 et 30).
 *
 *  LA FERMETURE EST LOCALE PUIS ENREGISTRÉE : la bannière disparaît tout de
 *  suite, et le serveur retient la version fermée. Aucun rafraîchissement de
 *  la page au-dessous — un formulaire à moitié rempli le reste.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { Sparkles, X } from "lucide-react";
import { fermerMesNouveautes } from "@/app/mon-profil/actions";

export function BanniereNouveautes({ version, lignes }: { version: string; lignes: string[] }) {
  const [fermee, setFermee] = useState(false);
  const [, demarrer] = useTransition();

  if (fermee) return null;

  function fermer() {
    setFermee(true);
    demarrer(() => fermerMesNouveautes(version));
  }

  return (
    <section
      aria-label="Nouveautés de cette version"
      className="shrink-0 border-b border-marque/30 bg-marque-doux"
    >
      <div className="flex items-start gap-3 px-4 py-3 sm:px-8">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-marque-texte" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-texte">Nouveautés de cette mise à jour</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-texte-doux">
            {lignes.map((ligne) => (
              <li key={ligne}>{ligne}</li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={fermer}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-bordure px-3 py-1.5 text-xs font-medium text-texte-doux transition-colors hover:bg-survol hover:text-texte"
        >
          <X className="size-3.5" />
          J&apos;ai lu
        </button>
      </div>
    </section>
  );
}
