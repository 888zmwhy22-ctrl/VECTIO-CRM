"use client";

/** « Imprimer ou enregistrer en PDF » : le navigateur fait le reste. */

import { Printer } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";

export function BoutonImprimer() {
  return (
    <Bouton type="button" variante="principal" onClick={() => window.print()} data-impression-masquer>
      <Printer className="size-4" />
      Imprimer ou enregistrer en PDF
    </Bouton>
  );
}
