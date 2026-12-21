"use client";

/**
 * =============================================================================
 *  Barre de recherche et de filtres
 * =============================================================================
 *  PARTI PRIS : les filtres sont stockés dans l'URL, pas dans l'état React.
 *
 *  Conséquences très concrètes au quotidien :
 *    - un commercial peut envoyer à un collègue le lien d'une vue filtrée ;
 *    - le bouton « Précédent » du navigateur fonctionne naturellement ;
 *    - la page peut rester un composant serveur, donc le filtrage s'exécute en
 *      SQL sur toute la base — et non en JavaScript sur la page courante.
 * =============================================================================
 */

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Search, X, Loader2 } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import type { EntreeReferentiel } from "@/lib/referentiels";

export type DefinitionFiltre = {
  /** Nom du paramètre dans l'URL, ex. « statut ». */
  parametre: string;
  libelle: string;
  /**
   * Libellé de l'option « sans filtre ». Par défaut « Statut : tous » ; à
   * préciser quand l'absence de filtre n'est PAS « tout » — sans filtre, la
   * vue Archives montre les fiches actives seulement, pas toutes les fiches.
   */
  libelleVide?: string;
  options: readonly EntreeReferentiel<string>[];
  /**
   * Plusieurs valeurs à la fois (21/12/2026, filtre « Département ») : le
   * paramètre se répète dans l'adresse (`dep=31&dep=81`).
   */
  multiple?: boolean;
};

export function BarreFiltres({
  placeholderRecherche = "Rechercher…",
  filtres = [],
}: {
  placeholderRecherche?: string;
  filtres?: DefinitionFiltre[];
}) {
  const router = useRouter();
  const chemin = usePathname();
  const parametres = useSearchParams();
  const [enCours, demarrerTransition] = useTransition();

  // Le champ de recherche est piloté localement pour rester fluide à la frappe,
  // puis synchronisé vers l'URL après une courte pause (voir plus bas).
  const [recherche, setRecherche] = useState(parametres.get("q") ?? "");

  /** Construit la nouvelle URL en modifiant un seul paramètre. */
  function construireUrl(nom: string, valeur: string) {
    const suivants = new URLSearchParams(parametres.toString());
    if (valeur) {
      suivants.set(nom, valeur);
    } else {
      suivants.delete(nom);
    }
    // Tout changement de filtre renvoie en page 1 : sans ça, on pourrait se
    // retrouver sur une page 7 qui n'existe plus après filtrage.
    suivants.delete("page");
    return `${chemin}?${suivants.toString()}`;
  }

  function appliquer(nom: string, valeur: string) {
    demarrerTransition(() => {
      router.replace(construireUrl(nom, valeur), { scroll: false });
    });
  }

  function appliquerPlusieurs(nom: string, valeurs: string[]) {
    const suivants = new URLSearchParams(parametres.toString());
    suivants.delete(nom);
    for (const valeur of valeurs) suivants.append(nom, valeur);
    suivants.delete("page");
    demarrerTransition(() => {
      router.replace(`${chemin}?${suivants.toString()}`, { scroll: false });
    });
  }

  /**
   * Anti-rebond (« debounce ») : on attend 350 ms de silence au clavier avant
   * d'interroger la base. Sans cela, taper « Dubarry » déclencherait sept
   * requêtes SQL au lieu d'une seule.
   */
  useEffect(() => {
    const valeurUrl = parametres.get("q") ?? "";
    if (recherche === valeurUrl) return;

    const minuteur = setTimeout(() => {
      appliquer("q", recherche);
    }, 350);

    return () => clearTimeout(minuteur);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recherche]);

  // Nombre de filtres actifs, hors pagination — sert à afficher « Réinitialiser ».
  const filtresActifs = [...parametres.keys()].filter(
    (cle) => cle !== "page" && parametres.get(cle),
  ).length;

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {/* --- Recherche plein texte --- */}
      <div className="relative min-w-[240px] flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-texte-faible" />
        <input
          type="search"
          value={recherche}
          onChange={(evenement) => setRecherche(evenement.target.value)}
          placeholder={placeholderRecherche}
          aria-label={placeholderRecherche}
          className="h-9 w-full rounded-lg border border-bordure bg-surface-basse pr-9 pl-9 text-sm text-texte transition-colors placeholder:text-texte-faible hover:border-bordure-forte focus:border-marque focus:outline-none"
        />
        {enCours ? (
          <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-marque-texte" />
        ) : null}
      </div>

      {/* --- Les filtres ---
          `libelleVide` porte l'option « sans filtre » : la liste à choix la
          propose en tête, et c'est elle qui efface le paramètre de l'URL. */}
      {filtres.map((filtre) =>
        filtre.multiple ? (
          <ListeChoix
            key={filtre.parametre}
            multiple
            aria-label={filtre.libelle}
            options={filtre.options}
            valeur={parametres.getAll(filtre.parametre)}
            surChangement={(valeurs) =>
              appliquerPlusieurs(filtre.parametre, valeurs)
            }
            placeholder={filtre.libelleVide ?? `${filtre.libelle} : tous`}
            className="w-[13rem]"
          />
        ) : (
          <ListeChoix
            key={filtre.parametre}
            aria-label={filtre.libelle}
            options={filtre.options}
            valeur={parametres.get(filtre.parametre) ?? ""}
            surChangement={(valeur) => appliquer(filtre.parametre, valeur)}
            libelleVide={filtre.libelleVide ?? `${filtre.libelle} : tous`}
            className="w-[13rem]"
          />
        ),
      )}

      {filtresActifs > 0 ? (
        <button
          type="button"
          onClick={() => demarrerTransition(() => router.replace(chemin))}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-transparent px-3 text-xs text-texte-doux transition-colors hover:bg-survol hover:text-texte"
        >
          <X className="size-3.5" />
          Réinitialiser
        </button>
      ) : null}
    </div>
  );
}
