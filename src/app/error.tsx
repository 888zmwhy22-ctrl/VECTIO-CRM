"use client";

/**
 * =============================================================================
 *  Écran d'erreur (audit du 16/11/2026, point I13)
 * =============================================================================
 *  Ce que voit une personne quand une page tombe : une phrase, l'identifiant
 *  à transmettre, et de quoi repartir. AUCUN DÉTAIL TECHNIQUE : en production,
 *  Next ne transmet d'ailleurs au navigateur qu'un message générique et le
 *  `digest`, et c'est sous ce même identifiant que `onRequestError` a écrit
 *  la ligne d'Administration › Erreurs du serveur.
 *
 *  Une erreur née DANS LE NAVIGATEUR n'a pas de `digest` : le serveur ne l'a
 *  pas vue, il n'y a rien à retrouver. L'écran le dit, plutôt que de montrer
 *  un identifiant qui ne mènerait nulle part.
 *
 *  Il s'affiche DANS le gabarit : la navigation reste là, la personne n'est
 *  pas perdue.
 * =============================================================================
 */

import { AlertTriangle } from "lucide-react";
import { Bouton, BoutonLien } from "@/components/ui/primitives";

export default function EcranErreur({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    typeof error === "object" && error !== null && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-bordure bg-surface-haute text-danger">
        <AlertTriangle className="size-5" aria-hidden />
      </div>
      <h1 className="text-lg font-semibold text-texte">Une erreur est survenue</h1>
      {digest ? (
        <>
          <p className="mt-2 max-w-md text-sm text-texte-doux">
            L&apos;incident est enregistré. Si le problème revient, transmettez cet identifiant à
            l&apos;administrateur du CRM :
          </p>
          <p className="mt-3 rounded-lg border border-bordure bg-surface px-4 py-2 font-mono text-sm text-texte select-all">
            {digest}
          </p>
        </>
      ) : (
        <p className="mt-2 max-w-md text-sm text-texte-doux">
          L&apos;erreur s&apos;est produite dans votre navigateur. Rechargez la page ; si elle revient,
          décrivez à l&apos;administrateur ce que vous faisiez.
        </p>
      )}
      <div className="mt-6 flex gap-3">
        <Bouton type="button" variante="principal" onClick={() => retry()}>
          Réessayer
        </Bouton>
        <BoutonLien href="/">Revenir à l&apos;accueil</BoutonLien>
      </div>
    </div>
  );
}
