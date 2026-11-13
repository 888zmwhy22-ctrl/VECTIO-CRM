"use client";

/**
 * =============================================================================
 *  Bascule entre VECTIO MISTRAL et VECTIO CONSULTING
 * =============================================================================
 *  Le logo lui-même est le bouton : un clic change d'entité, un nouveau clic
 *  revient en arrière.
 *
 *  LA BASCULE SE FAIT EN DEUX TEMPS, ET C'EST VOLONTAIRE :
 *    1. On modifie `data-societe` sur <html> immédiatement, en JavaScript.
 *       Le changement de couleur est instantané, sans aucun aller-retour
 *       réseau, parce que toute la charte passe par des variables CSS.
 *    2. On écrit le cookie, pour que le SERVEUR rende déjà la bonne entité au
 *       prochain chargement — sinon la page repartirait en bleu puis
 *       basculerait au vert, avec un clignotement visible.
 *    3. On redemande la page au serveur : les besoins, les tâches et le
 *       tableau de bord sont filtrés sur l'entité active, et les chiffres
 *       affichés doivent suivre la couleur.
 * =============================================================================
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogoVectio } from "@/components/marque/logo-vectio";
import { cn } from "@/lib/utils";
import {
  COOKIE_ENTITE,
  DUREE_COOKIE_SECONDES,
  entiteSuivante,
  infosEntite,
  type Entite,
} from "@/lib/entite";

export function BasculeEntite({ entiteInitiale }: { entiteInitiale: Entite }) {
  const router = useRouter();
  const [entite, setEntite] = useState<Entite>(entiteInitiale);

  const suivante = entiteSuivante(entite);
  const infosSuivante = infosEntite(suivante);

  function basculer() {
    setEntite(suivante);

    // 1. Effet visuel immédiat.
    document.documentElement.dataset.societe = suivante;

    // 2. Mémorisation côté serveur pour les prochains rendus.
    //    `SameSite=Lax` suffit : ce cookie ne porte aucune donnée sensible et
    //    n'a pas à voyager sur des requêtes venues d'autres sites.
    document.cookie = `${COOKIE_ENTITE}=${suivante}; path=/; max-age=${DUREE_COOKIE_SECONDES}; SameSite=Lax`;

    // 3. Données de la nouvelle entité.
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={basculer}
      title={`Basculer sur ${infosSuivante.nom} ${infosSuivante.baseline}`}
      aria-label={`Entité active : ${infosEntite(entite).baseline}. Basculer sur ${infosSuivante.baseline}.`}
      className="group relative flex w-full items-center rounded-lg px-1 py-1 transition-opacity hover:opacity-90"
    >
      <LogoVectio entite={entite} />

      {/* Pastille de l'autre entité : elle annonce la couleur vers laquelle on
          va, ce qui rend la fonction du bouton devinable sans l'avoir essayé. */}
      <span
        aria-hidden="true"
        className={cn(
          "ml-auto size-2.5 shrink-0 rounded-full opacity-40 ring-2 ring-fond transition-opacity group-hover:opacity-100",
          suivante === "consulting" ? "bg-logo-consulting" : "bg-logo-mistral",
        )}
      />
    </button>
  );
}
