"use client";

/**
 * =============================================================================
 *  La mise à jour en direct d'un écran de chiffres (lot 10b)
 * =============================================================================
 *  L'écran s'abonne au flux `/api/activite`. Chaque message est VIDE — « une
 *  activité a bougé » — et l'écran relance alors son rendu serveur
 *  (`router.refresh()`), qui recalcule tout avec le périmètre de qui regarde.
 *  Rien ne transite d'autre : le flux n'apprend rien à personne.
 *
 *  POURQUOI CE COMPOSANT PEUT RAFRAÎCHIR, alors que l'annonce d'ouverture
 *  (règle 30) s'en garde : il n'est monté QUE sur un écran de lecture, sans
 *  saisie à perdre. Les filtres vivent dans l'adresse, donc survivent au
 *  rafraîchissement ; une case sélectionnée de la grille aussi (son état est
 *  dans un composant client, que `refresh` ne remonte pas).
 *
 *  UN DÉLAI D'UNE SECONDE regroupe les signaux : un D+ en écrit plusieurs
 *  (mission, besoin, positionnement…), et dix rendus pour un geste seraient
 *  dix requêtes pour rien. C'est un `setTimeout` qui ne se répète pas — pas
 *  un minuteur périodique (règles 16 et 20). La reconnexion après une coupure
 *  est l'affaire d'`EventSource`, qui la fait seul ; on demande alors un
 *  rendu, pour rattraper ce qui a pu bouger pendant la coupure.
 * =============================================================================
 */

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Radio } from "lucide-react";
import { cn } from "@/lib/utils";

const DELAI_REGROUPEMENT_MS = 1000;

export function RafraichissementEnDirect() {
  const router = useRouter();
  const [connecte, setConnecte] = useState(false);
  const enAttente = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const source = new EventSource("/api/activite");
    let dejaOuvert = false;

    const planifier = () => {
      if (enAttente.current) return;
      enAttente.current = setTimeout(() => {
        enAttente.current = null;
        router.refresh();
      }, DELAI_REGROUPEMENT_MS);
    };

    source.addEventListener("open", () => {
      setConnecte(true);
      // Une RECONNEXION (pas la première ouverture) : ce qui a bougé pendant
      // la coupure n'a pas été signalé, on se recalcule une fois.
      if (dejaOuvert) planifier();
      dejaOuvert = true;
    });
    source.addEventListener("error", () => setConnecte(false));
    source.addEventListener("activite", planifier);

    return () => {
      source.close();
      if (enAttente.current) clearTimeout(enAttente.current);
      enAttente.current = null;
    };
  }, [router]);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[0.7rem]",
        connecte ? "text-equilibre" : "text-texte-faible",
      )}
      title={connecte ? "Les chiffres se mettent à jour sans recharger la page." : "Reconnexion en cours…"}
    >
      <Radio aria-hidden className="size-3" />
      {connecte ? "mis à jour en direct" : "hors ligne"}
    </span>
  );
}
