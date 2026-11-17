"use client";

/**
 * =============================================================================
 *  Écran d'erreur de dernier recours (audit du 16/11/2026, point I13)
 * =============================================================================
 *  Quand c'est le GABARIT lui-même qui tombe — la navigation, le menu —,
 *  `error.tsx` ne peut pas s'afficher dedans : Next rend alors ce fichier À LA
 *  PLACE de tout le document, sans le thème ni la société de la personne.
 *  Il reste sobre, et dit la même chose : l'incident est enregistré, voici
 *  l'identifiant.
 * =============================================================================
 */

import "./globals.css";

export default function ErreurGlobale({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;

  return (
    <html lang="fr">
      <body className="bg-fond text-texte">
        <title>Erreur · VECTIO CRM</title>
        <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
          <h1 className="text-lg font-semibold">Une erreur est survenue</h1>
          <p className="mt-2 max-w-md text-sm text-texte-doux">
            {digest
              ? "L'incident est enregistré. Si le problème revient, transmettez cet identifiant à l'administrateur du CRM :"
              : "Rechargez la page ; si l'erreur revient, décrivez à l'administrateur ce que vous faisiez."}
          </p>
          {digest ? (
            <p className="mt-3 rounded-lg border border-bordure bg-surface px-4 py-2 font-mono text-sm select-all">{digest}</p>
          ) : null}
          <button
            type="button"
            onClick={() => retry()}
            className="mt-6 rounded-lg bg-marque px-4 py-2 text-sm font-semibold text-sur-marque"
          >
            Réessayer
          </button>
        </main>
      </body>
    </html>
  );
}
