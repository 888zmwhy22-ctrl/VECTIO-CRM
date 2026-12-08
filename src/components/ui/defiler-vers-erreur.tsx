"use client";

/**
 * =============================================================================
 *  Défiler jusqu'au premier champ en erreur (correctif du 08/12/2026)
 * =============================================================================
 *  « Plus jamais de message sans détail » (Louis) : une erreur nomme son champ,
 *  l'entoure de rouge, et la page DÉFILE jusqu'à lui. Un champ refusé en bas
 *  d'un long formulaire ne se voyait pas : on lisait « Certains champs sont
 *  invalides » en haut, sans savoir où chercher.
 *
 *  Posé par `ChampFormulaire` dans chaque champ en erreur : seul le PREMIER de
 *  la page (dans l'ordre du document) défile et prend le focus — les autres ne
 *  font rien. `cle` change à chaque nouvelle réponse du serveur, pour que la
 *  même erreur, renvoyée deux fois, ramène encore la page à elle.
 * =============================================================================
 */

import { useEffect, useRef } from "react";

export function DefilerVersErreur({ cle }: { cle?: string }) {
  const repere = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const ici = repere.current?.closest("[data-erreur]");
    const premier = document.querySelector("[data-erreur]");
    if (!ici || ici !== premier) return;
    const bloc = ici.parentElement ?? ici;
    const reduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bloc.scrollIntoView({ behavior: reduit ? "auto" : "smooth", block: "center" });
    const champ = ici.querySelector<HTMLElement>("input:not([type=hidden]), textarea, [role=combobox], button");
    champ?.focus({ preventScroll: true });
  }, [cle]);

  return <span ref={repere} hidden />;
}

/**
 * Pour un bandeau d'erreur : il défile jusqu'à LUI seulement si aucun champ de
 * la page n'est marqué en erreur — l'erreur porte alors sur un champ caché ou
 * sur le formulaire entier, et c'est le bandeau qui la nomme.
 */
export function DefilerVersAlerte({ cle }: { cle?: string }) {
  const repere = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (document.querySelector("[data-erreur]")) return;
    const alerte = repere.current?.parentElement;
    if (!alerte) return;
    const reduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    alerte.scrollIntoView({ behavior: reduit ? "auto" : "smooth", block: "center" });
  }, [cle]);

  return <span ref={repere} hidden />;
}
