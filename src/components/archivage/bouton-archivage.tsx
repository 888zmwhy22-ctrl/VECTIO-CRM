"use client";

/**
 * =============================================================================
 *  Bouton d'archivage avec confirmation
 * =============================================================================
 *  L'archivage est réversible, mais il retire la fiche de toutes les vues
 *  courantes : on demande donc confirmation, en disant clairement que rien
 *  n'est perdu. Un utilisateur qui craint de « tout casser » n'archive pas, et
 *  la base se remplit de fiches mortes.
 * =============================================================================
 */

import type { ComponentProps } from "react";
import { Archive } from "lucide-react";
import { BoutonConfirmation } from "@/components/ui/bouton-confirmation";

type Proprietes = Omit<
  ComponentProps<typeof BoutonConfirmation>,
  "ton" | "icone" | "libelleBouton" | "libelleConfirmation" | "libelleEnCours"
>;

export function BoutonArchivage(proprietes: Proprietes) {
  return (
    <BoutonConfirmation
      {...proprietes}
      ton="attention"
      icone={<Archive className="size-4" />}
      libelleBouton="Archiver"
      libelleConfirmation="Archiver"
      libelleEnCours="Archivage…"
    />
  );
}
