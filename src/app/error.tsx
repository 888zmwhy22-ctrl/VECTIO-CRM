"use client";

/**
 * =============================================================================
 *  Écran d'erreur (audit du 16/11/2026, point I13)
 * =============================================================================
 *  Ce que voit une personne quand une page tombe : une phrase, l'identifiant
 *  à transmettre, et de quoi repartir. AUCUN DÉTAIL TECHNIQUE : en production,
 *  Next ne transmet d'ailleurs au navigateur qu'un message générique et le
 *  `digest`.
 *
 *  L'IDENTIFIANT EXISTE DANS LES DEUX CAS (17/11/2026) : le `digest` d'une
 *  erreur serveur, ou celui que rend `/api/erreurs-navigateur` pour une
 *  erreur née dans le navigateur (`useSignalementErreur`). Les deux mènent à
 *  la même ligne d'Administration › Erreurs du serveur.
 *
 *  Il s'affiche DANS le gabarit : la navigation reste là, la personne n'est
 *  pas perdue.
 * =============================================================================
 */

import { AlertTriangle, Loader2 } from "lucide-react";
import { useSignalementErreur } from "@/components/layout/signalement-erreur";
import { Bouton, BoutonLien } from "@/components/ui/primitives";

export default function EcranErreur({ error, retry }: { error: unknown; retry: () => void }) {
  const signalement = useSignalementErreur(error);

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-xl border border-bordure bg-surface-haute text-danger">
        <AlertTriangle className="size-5" aria-hidden />
      </div>
      <h1 className="text-lg font-semibold text-texte">Une erreur est survenue</h1>
      {signalement.etat === "enregistree" ? (
        <>
          <p className="mt-2 max-w-md text-sm text-texte-doux">
            L&apos;incident est enregistré. Si le problème revient, transmettez cet identifiant à
            l&apos;administrateur du CRM :
          </p>
          <p
            data-identifiant-erreur={signalement.identifiant}
            className="mt-3 rounded-lg border border-bordure bg-surface px-4 py-2 font-mono text-sm text-texte select-all"
          >
            {signalement.identifiant}
          </p>
        </>
      ) : signalement.etat === "envoi" ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-texte-doux" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Enregistrement de l&apos;incident…
        </p>
      ) : (
        <p className="mt-2 max-w-md text-sm text-texte-doux">
          L&apos;incident n&apos;a pas pu être enregistré. Rechargez la page ; si l&apos;erreur revient, décrivez à
          l&apos;administrateur ce que vous faisiez.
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
