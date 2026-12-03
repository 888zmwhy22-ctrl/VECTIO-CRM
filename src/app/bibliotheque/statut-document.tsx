"use client";

/**
 * Brouillon ↔ envoyé, d'un clic, pour un document GÉNÉRÉ. La pièce signée ne
 * s'obtient pas ici : elle se dépose (règle 47). Le service vérifie le droit
 * sur la fiche ; le bouton ne fait que le lui demander.
 */

import { useState, useTransition } from "react";
import { Bouton } from "@/components/ui/primitives";
import { changerStatutDocumentAction } from "./actions";

export function BoutonStatut({ documentId, statut }: { documentId: string; statut: "BROUILLON" | "ENVOYE" }) {
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const cible = statut === "BROUILLON" ? "ENVOYE" : "BROUILLON";
  return (
    <>
      <Bouton
        type="button"
        taille="sm"
        variante="fantome"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const resultat = await changerStatutDocumentAction(documentId, cible);
            setErreur(resultat.succes ? null : resultat.message);
          })
        }
      >
        {cible === "ENVOYE" ? "Marquer envoyé" : "Revenir au brouillon"}
      </Bouton>
      {erreur ? (
        <span role="alert" className="text-xs text-danger">
          {erreur}
        </span>
      ) : null}
    </>
  );
}
