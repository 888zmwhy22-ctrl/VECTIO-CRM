"use client";

/**
 * =============================================================================
 *  Bouton de suppression avec confirmation
 * =============================================================================
 *  ⚠️ Réservé aux objets SANS valeur d'historique (une liste de prospection,
 *  par exemple). Comptes, contacts, besoins, activités et tâches ne se
 *  suppriment jamais : ils s'archivent, voir `BoutonArchivage`.
 * =============================================================================
 */

import type { ComponentProps } from "react";
import { Trash2 } from "lucide-react";
import { BoutonConfirmation } from "@/components/ui/bouton-confirmation";

type Proprietes = Omit<
  ComponentProps<typeof BoutonConfirmation>,
  "ton" | "icone" | "libelleBouton" | "libelleConfirmation" | "libelleEnCours"
> & { libelleBouton?: string };

export function BoutonSuppression({ libelleBouton = "Supprimer", ...reste }: Proprietes) {
  return (
    <BoutonConfirmation
      {...reste}
      ton="danger"
      icone={<Trash2 className="size-4" />}
      libelleBouton={libelleBouton}
      libelleConfirmation="Supprimer définitivement"
      libelleEnCours="Suppression…"
    />
  );
}
