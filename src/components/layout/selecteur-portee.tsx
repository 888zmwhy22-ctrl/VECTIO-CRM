"use client";

/**
 * =============================================================================
 *  Choix de la portée : l'entité active, l'autre entité, ou le groupe
 * =============================================================================
 *  Par défaut, le tableau de bord et l'écran « À faire » montrent l'entité
 *  active (celle du logo). Ce menu permet d'élargir au groupe — c'est la vue
 *  du dirigeant — sans changer de marque.
 *
 *  La portée vit dans l'URL (`?portee=groupe`), comme les filtres des listes :
 *  la vue se partage par un lien. Revenir à l'entité active RETIRE le
 *  paramètre, pour que la page suive de nouveau le logo.
 * =============================================================================
 */

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Selecteur } from "@/components/ui/primitives";
import { PARAMETRE_PORTEE, PORTEES, type Entite, type Portee } from "@/lib/entite";

export function SelecteurPortee({
  portee,
  entiteActive,
}: {
  portee: Portee;
  entiteActive: Entite;
}) {
  const router = useRouter();
  const chemin = usePathname();
  const parametres = useSearchParams();
  const [enCours, demarrerTransition] = useTransition();

  function changer(valeur: string) {
    const suivants = new URLSearchParams(parametres.toString());
    if (valeur === entiteActive) {
      suivants.delete(PARAMETRE_PORTEE);
    } else {
      suivants.set(PARAMETRE_PORTEE, valeur);
    }
    const requete = suivants.toString();
    demarrerTransition(() => {
      router.replace(requete ? `${chemin}?${requete}` : chemin, { scroll: false });
    });
  }

  return (
    <label className="flex items-center gap-2 text-xs text-texte-doux">
      {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
      <span className="sr-only">Portée</span>
      <Selecteur
        aria-label="Portée"
        value={portee}
        onChange={(evenement) => changer(evenement.target.value)}
        className="w-auto min-w-[200px]"
      >
        {PORTEES.map((option) => (
          <option key={option.valeur} value={option.valeur}>
            {option.libelle}
            {option.valeur === entiteActive ? " (entité active)" : ""}
          </option>
        ))}
      </Selecteur>
    </label>
  );
}
