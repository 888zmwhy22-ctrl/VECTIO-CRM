"use client";

/**
 * =============================================================================
 *  Une coordonnée, cliquable et copiable (lot 9b)
 * =============================================================================
 *  LE TÉLÉPHONE ET L'EMAIL SONT LÀ POUR ÊTRE UTILISÉS, pas lus. Trois gestes
 *  depuis la ligne : appeler (ou écrire), copier, et rien d'autre.
 *
 *  POURQUOI LE BOUTON « COPIER » À CÔTÉ DU LIEN : `tel:` ouvre le logiciel de
 *  téléphonie quand il y en a un, et ne fait RIEN quand il n'y en a pas — ce
 *  qui est le cas d'un poste de bureau sans softphone. Un numéro qu'on ne peut
 *  ni cliquer utilement ni copier sans le sélectionner à la souris est un
 *  numéro qu'on retape, et qu'on retape de travers.
 *
 *  LE PRESSE-PAPIER PEUT REFUSER (navigateur ancien, page non sécurisée, droit
 *  refusé) : on le dit, au lieu d'afficher une confirmation mensongère.
 * =============================================================================
 */

import { useState } from "react";
import { Check, Copy, Mail, Phone, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

type Genre = "telephone" | "mobile" | "email";

const ICONES = {
  telephone: Phone,
  mobile: Smartphone,
  email: Mail,
} as const;

const ACTIONS = {
  telephone: { prefixe: "tel:", verbe: "Appeler" },
  mobile: { prefixe: "tel:", verbe: "Appeler" },
  email: { prefixe: "mailto:", verbe: "Écrire à" },
} as const;

export function Coordonnee({
  valeur,
  genre,
  nom,
}: {
  valeur: string;
  genre: Genre;
  /** Nom de la personne, pour que l'intitulé accessible dise QUI on appelle. */
  nom: string;
}) {
  const [copie, setCopie] = useState<"non" | "fait" | "refuse">("non");
  const Icone = ICONES[genre];
  const { prefixe, verbe } = ACTIONS[genre];

  async function copier() {
    try {
      await navigator.clipboard.writeText(valeur);
      setCopie("fait");
      // Le retour à l'état normal est un simple délai d'affichage, pas une
      // tâche planifiée : il ne déclenche aucun traitement (règle 20).
      setTimeout(() => setCopie("non"), 1500);
    } catch {
      setCopie("refuse");
    }
  }

  return (
    // `min-w-0` à CHAQUE étage : sans lui, un conteneur flex refuse de
    // descendre sous la largeur de son contenu et le `truncate` du nom ne
    // tronque rien — l'email long pousse alors la colonne suivante hors de
    // l'écran au lieu de se couper.
    <span className="group/coord flex min-w-0 items-center gap-1">
      <a
        href={`${prefixe}${valeur}`}
        title={`${verbe} ${nom} — ${valeur}`}
        className="flex min-w-0 items-center gap-1.5 text-texte-doux transition-colors hover:text-marque-texte"
      >
        <Icone className="size-3.5 shrink-0" />
        <span className="truncate">{valeur}</span>
      </a>
      <button
        type="button"
        onClick={copier}
        aria-label={`Copier ${valeur}`}
        title={copie === "refuse" ? "Copie refusée par le navigateur" : "Copier"}
        className={cn(
          "shrink-0 rounded p-1 transition-colors",
          // Visible en permanence au pouce : un survol n'existe pas sur un
          // écran tactile, et le bouton serait introuvable.
          "opacity-0 group-hover/coord:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100",
          copie === "refuse"
            ? "text-danger"
            : "text-texte-faible hover:bg-survol hover:text-texte",
        )}
      >
        {copie === "fait" ? (
          <Check className="size-3.5 text-succes" />
        ) : (
          <Copy className="size-3.5" />
        )}
      </button>
    </span>
  );
}
