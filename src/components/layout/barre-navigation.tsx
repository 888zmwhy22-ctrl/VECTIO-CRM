"use client";

/**
 * =============================================================================
 *  La barre de navigation : un clic sur un lien réagit TOUT DE SUITE (11/12/2026)
 * =============================================================================
 *  Une page du CRM se calcule sur le serveur : entre le clic et l'écran
 *  suivant, il pouvait ne RIEN se passer pendant une seconde, et l'on
 *  recliquait. Une barre fine, en haut de la fenêtre, s'allume au clic sur un
 *  lien interne (`estNavigationInterne`, pur) et s'éteint dès que l'adresse a
 *  changé — l'état suit l'adresse PENDANT le rendu, jamais par un effet qui
 *  la recalerait après coup.
 *
 *  Une navigation lancée au clavier ou par le code (mode appel) l'allume par
 *  `signalerNavigation()`. Une navigation annulée ne la laisse pas allumée :
 *  son animation CSS s'efface d'elle-même au bout de quelques secondes, sans
 *  aucun minuteur (règle 20). « Réduire les animations » (système ou Mon
 *  profil) la rend FIXE, sans mouvement (`globals.css`, règles 30 et 69).
 *
 *  Montée UNE fois dans `layout.tsx`, posée sur la fenêtre : elle ne remonte
 *  pas en changeant de page et ne provoque aucun rendu du contenu.
 * =============================================================================
 */

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { estNavigationInterne } from "@/lib/navigation-instantanee";

/** L'événement de fenêtre qui allume la barre pour une navigation lancée par le code. */
const EVENEMENT = "vectio:navigation";

/** À appeler juste avant un `router.push` lancé au clavier ou par le code. */
export function signalerNavigation() {
  window.dispatchEvent(new Event(EVENEMENT));
}

export function BarreNavigation() {
  const chemin = usePathname();
  const parametres = useSearchParams();
  const adresse = `${chemin}?${parametres.toString()}`;

  const [enCours, setEnCours] = useState(false);
  // L'adresse a changé : la navigation est arrivée, la barre s'éteint —
  // ajusté pendant le rendu (motif de React), pas dans un effet.
  const [adresseVue, setAdresseVue] = useState(adresse);
  if (adresse !== adresseVue) {
    setAdresseVue(adresse);
    setEnCours(false);
  }

  useEffect(() => {
    function surClic(evenement: MouseEvent) {
      const lien = evenement.target instanceof Element ? evenement.target.closest("a[href]") : null;
      if (!(lien instanceof HTMLAnchorElement)) return;
      if (
        estNavigationInterne({
          href: lien.href,
          adresseCourante: window.location.href,
          bouton: evenement.button,
          modificateur: evenement.metaKey || evenement.ctrlKey || evenement.shiftKey || evenement.altKey,
          cible: lien.getAttribute("target"),
          telechargement: lien.hasAttribute("download"),
        })
      ) {
        setEnCours(true);
      }
    }
    function surSignal() {
      setEnCours(true);
    }
    // Un formulaire de filtres en GET navigue aussi. Écouté APRÈS React (phase
    // de bouillonnement) : un envoi qu'un composant annule n'allume rien.
    function surEnvoi(evenement: SubmitEvent) {
      const formulaire = evenement.target;
      if (evenement.defaultPrevented || !(formulaire instanceof HTMLFormElement)) return;
      if ((formulaire.getAttribute("method") ?? "").toLowerCase() === "get") setEnCours(true);
    }
    // En capture : un composant qui arrête la propagation n'empêche pas le retour visuel.
    document.addEventListener("click", surClic, true);
    window.addEventListener(EVENEMENT, surSignal);
    document.addEventListener("submit", surEnvoi);
    return () => {
      document.removeEventListener("submit", surEnvoi);
      document.removeEventListener("click", surClic, true);
      window.removeEventListener(EVENEMENT, surSignal);
    };
  }, []);

  return (
    <div
      aria-hidden
      data-barre-navigation={enCours ? "en-cours" : "repos"}
      // La clé relance l'animation à chaque nouvelle navigation.
      key={enCours ? `en-cours-${adresseVue}` : "repos"}
      className="barre-navigation"
    />
  );
}
