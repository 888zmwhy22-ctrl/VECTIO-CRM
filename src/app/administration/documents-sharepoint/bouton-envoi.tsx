"use client";

/**
 * Le bouton d'envoi d'un lot. Il dit ce qui vient de partir : un écran qui se
 * contente de recharger ses compteurs laisserait deviner si le clic a servi.
 */

import { useState, useTransition } from "react";
import { CloudUpload, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { envoyerUnLot } from "@/app/administration/documents-sharepoint/actions";

export function BoutonEnvoi({ restants }: { restants: number }) {
  const [enCours, demarrerTransition] = useTransition();
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);

  function envoyer() {
    setMessage(null);
    demarrerTransition(async () => {
      const resultat = await envoyerUnLot();
      setMessage({
        texte: resultat.succes ? (resultat.message ?? "Envoi terminé.") : resultat.message,
        erreur: !resultat.succes,
      });
    });
  }

  return (
    <div className="space-y-3">
      <Bouton variante="principal" onClick={envoyer} disabled={enCours || restants === 0}>
        {enCours ? <Loader2 className="size-4 animate-spin" /> : <CloudUpload className="size-4" />}
        {enCours ? "Envoi en cours…" : "Envoyer le lot suivant"}
      </Bouton>
      {message ? (
        <p
          role="status"
          className={message.erreur ? "text-sm text-danger" : "text-sm text-texte-doux"}
        >
          {message.texte}
        </p>
      ) : null}
    </div>
  );
}
