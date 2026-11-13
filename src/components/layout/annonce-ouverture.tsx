"use client";

/**
 * =============================================================================
 *  « Louis a ouvert le compte : NOVA RETAIL » (lot 9b)
 * =============================================================================
 *  L'annonce se superpose quelques secondes, puis s'en va. C'est le seul
 *  endroit du CRM où quelque chose apparaît sans qu'on l'ait demandé — d'où
 *  les quatre garanties ci-dessous, qui sont le vrai contenu de ce fichier.
 *
 *  1. ELLE NE FAIT PERDRE AUCUNE SAISIE. Elle ne rafraîchit RIEN : pas de
 *     `router.refresh()`, pas de navigation, pas de rendu de la page
 *     au-dessous. Un formulaire à moitié rempli reste à moitié rempli. C'est
 *     pour cela qu'elle vit dans le gabarit racine et nulle part ailleurs —
 *     montée une fois, elle ne remonte jamais.
 *  2. ELLE NE VOLE PAS LE FOCUS. Aucun `autoFocus`, aucun piège de
 *     tabulation : on peut continuer à taper pendant qu'elle est là.
 *     `aria-live="polite"` la fait lire à la FIN de ce que le lecteur d'écran
 *     est en train d'annoncer, pas en travers.
 *  3. ELLE NE BLOQUE RIEN. `pointer-events-none` sur le conteneur : un clic
 *     qui tombe à côté de la carte atteint la page, pas un calque invisible.
 *  4. ELLE RESPECTE QUI NE VEUT PAS D'ANIMATION — la préférence « réduire les
 *     animations » du lot 9a (`data-animations="reduites"` sur <html>) ET
 *     `prefers-reduced-motion`. En version sobre, la carte apparaît sans
 *     glisser et sans la barre qui s'écoule.
 *
 *  LE DÉLAI D'EFFACEMENT EST UN `setTimeout`, pas un `setInterval` : il ne se
 *  répète pas, ne réveille aucun traitement et n'écrit rien (règles 16 et 20).
 *  C'est un délai d'affichage, au même titre que celui du bouton « copié ».
 * =============================================================================
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PartyPopper, X } from "lucide-react";

/** Ce que la route envoie. Revalidé ici : rien n'est cru sur parole. */
type Annonce = {
  id: string;
  compteId: string;
  compteNom: string;
  parQui: string | null;
  ouvertLe: string;
};

/** Combien de temps l'annonce reste à l'écran. */
const DUREE_MS = 8000;

/** Au-delà, les plus anciennes s'effacent : trois cartes suffisent à prévenir. */
const MAXIMUM_AFFICHE = 3;

function estUneAnnonce(valeur: unknown): valeur is Annonce {
  if (typeof valeur !== "object" || valeur === null) return false;
  const candidate = valeur as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.compteId === "string" &&
    typeof candidate.compteNom === "string" &&
    (candidate.parQui === null || typeof candidate.parQui === "string")
  );
}

export function AnnonceOuverture({ actif }: { actif: boolean }) {
  const [annonces, setAnnonces] = useState<Annonce[]>([]);
  // Les délais en cours, pour les annuler si le composant disparaît.
  const delais = useRef<ReturnType<typeof setTimeout>[]>([]);

  const retirer = useCallback((id: string) => {
    setAnnonces((actuelles) => actuelles.filter((annonce) => annonce.id !== id));
  }, []);

  useEffect(() => {
    // PAS DE FLUX POUR QUI N'EST PAS CONNECTÉ : la route refuserait, et
    // `EventSource` retenterait indéfiniment sur un 401.
    if (!actif) return;

    const source = new EventSource("/api/annonces");

    source.addEventListener("ouverture", (evenement) => {
      let recue: unknown;
      try {
        recue = JSON.parse((evenement as MessageEvent<string>).data);
      } catch {
        return;
      }
      if (!estUneAnnonce(recue)) return;
      const annonce = recue;

      setAnnonces((actuelles) =>
        // Le rattrapage d'une reconnexion peut renvoyer une annonce déjà vue :
        // on ne l'affiche pas deux fois.
        actuelles.some((deja) => deja.id === annonce.id)
          ? actuelles
          : [...actuelles, annonce].slice(-MAXIMUM_AFFICHE),
      );

      delais.current.push(setTimeout(() => retirer(annonce.id), DUREE_MS));
    });

    // AUCUNE GESTION D'ERREUR ICI, ET C'EST VOULU : `EventSource` se
    // reconnecte de lui-même, avec son propre délai, en renvoyant
    // `Last-Event-ID`. Fermer le flux sur la première coupure nous priverait
    // justement de ce qui rend le dispositif tenable sans minuteur.

    return () => {
      source.close();
      for (const delai of delais.current) clearTimeout(delai);
      delais.current = [];
    };
  }, [actif, retirer]);

  if (annonces.length === 0) return null;

  return (
    <div
      aria-live="polite"
      // `pointer-events-none` sur le conteneur, rétabli sur chaque carte : un
      // clic à côté atteint la page, pas un calque invisible.
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4"
    >
      {annonces.map((annonce) => (
        <Carte key={annonce.id} annonce={annonce} fermer={() => retirer(annonce.id)} />
      ))}
    </div>
  );
}

function Carte({ annonce, fermer }: { annonce: Annonce; fermer: () => void }) {
  return (
    <div
      role="status"
      className="annonce-ouverture pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl border border-marque/40 bg-surface-haute px-4 py-3 shadow-lg"
    >
      <span className="annonce-ouverture-icone flex size-9 shrink-0 items-center justify-center rounded-full bg-marque-doux text-marque-texte">
        <PartyPopper className="size-4.5" />
      </span>

      <p className="min-w-0 flex-1 text-sm leading-snug text-texte">
        <span className="font-semibold">{annonce.parQui ?? "Quelqu'un"}</span> a ouvert le
        compte :{" "}
        <Link
          href={`/comptes/${annonce.compteId}`}
          className="font-bold text-marque-texte underline-offset-2 hover:underline"
        >
          {annonce.compteNom.toUpperCase()}
        </Link>
      </p>

      <button
        type="button"
        onClick={fermer}
        aria-label="Fermer l'annonce"
        className="shrink-0 rounded p-1 text-texte-faible transition-colors hover:bg-survol hover:text-texte"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
