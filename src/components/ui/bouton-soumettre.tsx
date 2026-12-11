"use client";

/**
 * =============================================================================
 *  Le bouton d'envoi d'un formulaire POSÉ DANS UNE PAGE SERVEUR (11/12/2026)
 * =============================================================================
 *  Une page serveur ne peut pas suivre l'envoi de son formulaire ; ce bouton,
 *  si (`useFormStatus`) : dès le clic, il se désactive et montre un
 *  indicateur discret — plus de second clic « pour voir ». La page reste un
 *  composant serveur, seul le bouton est client. Même apparence que `Bouton`.
 * =============================================================================
 */

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";

export function BoutonSoumettre({ children, disabled, ...reste }: ComponentProps<typeof Bouton>) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" disabled={pending || disabled} aria-busy={pending || undefined} data-envoi={pending ? "en-cours" : undefined} {...reste}>
      {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
      {children}
    </Bouton>
  );
}
