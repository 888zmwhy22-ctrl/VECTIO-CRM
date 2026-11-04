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

import { useMemo, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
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

  // Le suffixe « (entité active) » dit laquelle des deux entités le logo
  // désigne en ce moment : sans lui, « VECTIO MISTRAL » et « Le groupe »
  // n'indiquent pas d'où l'on part.
  const options = useMemo(
    () =>
      PORTEES.map((option) => ({
        valeur: option.valeur,
        libelle:
          option.valeur === entiteActive
            ? `${option.libelle} (entité active)`
            : option.libelle,
      })),
    [entiteActive],
  );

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
    <div className="flex items-center gap-2 text-xs text-texte-doux">
      {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
      <ListeChoix
        aria-label="Portée"
        options={options}
        valeur={portee}
        surChangement={changer}
        className="w-[15rem]"
      />
    </div>
  );
}
