"use client";

/**
 * =============================================================================
 *  Le brouillon d'une action bloquée (lot « Débloquer en un clic »)
 * =============================================================================
 *  Quand un manque oblige à aller sur un autre écran, ce qu'on avait saisi
 *  dans la fenêtre d'origine ne doit pas se perdre. Il est gardé dans le
 *  stockage DE L'ONGLET (`sessionStorage`), qui meurt avec lui, et effacé dès
 *  que l'action aboutit ou qu'on l'abandonne.
 *
 *  DU TEXTE, ET RIEN D'AUTRE (décision de Louis) : un fichier déposé dans une
 *  fenêtre de blocage part tout de suite sur sa fiche, avec les vérifications
 *  du dépôt ordinaire ; aucun fichier ni pièce d'identité n'est jamais gardé
 *  dans le navigateur. Le type `ValeursBrouillon` n'admet que des chaînes.
 *
 *  Le stockage peut être absent (navigation privée, données bloquées) : chaque
 *  lecture et écriture est protégée, et l'écran fonctionne sans — on perd
 *  seulement le confort de retrouver sa saisie.
 * =============================================================================
 */

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { PARAM_REPRENDRE } from "@/lib/reprise";

export type ValeursBrouillon = Record<string, string>;

const PREFIXE = "vectio:brouillon:";

export function lireBrouillon(cle: string): ValeursBrouillon | null {
  try {
    const brut = window.sessionStorage.getItem(PREFIXE + cle);
    if (!brut) return null;
    const lu: unknown = JSON.parse(brut);
    if (!lu || typeof lu !== "object" || Array.isArray(lu)) return null;
    // Rien d'autre que du texte ne ressort, même si quelqu'un a écrit autre
    // chose sous cette clé.
    return Object.fromEntries(
      Object.entries(lu as Record<string, unknown>).filter(
        (entree): entree is [string, string] => typeof entree[1] === "string",
      ),
    );
  } catch {
    return null;
  }
}

export function ecrireBrouillon(cle: string, valeurs: ValeursBrouillon): void {
  try {
    window.sessionStorage.setItem(PREFIXE + cle, JSON.stringify(valeurs));
  } catch {
    // Stockage indisponible : la saisie reste à l'écran, elle ne survivra
    // simplement pas à un aller-retour.
  }
}

export function effacerBrouillon(cle: string): void {
  try {
    window.sessionStorage.removeItem(PREFIXE + cle);
  } catch {
    // Rien à effacer si le stockage n'existe pas.
  }
}

function lireBrut(cle: string): string | null {
  try {
    return window.sessionStorage.getItem(PREFIXE + cle);
  } catch {
    return null;
  }
}

// Le stockage de l'onglet ne prévient pas quand il change : l'abonnement ne
// sert qu'à satisfaire `useSyncExternalStore`, qui relit à chaque rendu.
const sansAbonnement = () => () => {};

/**
 * La fenêtre d'origine revient-elle d'un « aller à » ? Vrai quand l'adresse
 * porte `reprendre=<cleAction>`. Le paramètre est retiré aussitôt : un simple
 * rechargement de la page ne doit pas rouvrir la fenêtre une seconde fois.
 *
 * Le brouillon est lu par `useSyncExternalStore`, qui rend `null` côté
 * serveur et pendant l'hydratation, puis la valeur du navigateur : la page
 * rendue par le serveur et celle du navigateur ne se contredisent jamais.
 * L'appelant applique le brouillon UNE fois, pendant le rendu.
 */
export function useReprise(cleAction: string): { reprise: boolean; brouillon: ValeursBrouillon | null } {
  const parametres = useSearchParams();
  const chemin = usePathname();
  const router = useRouter();
  const demandee = parametres.get(PARAM_REPRENDRE) === cleAction;
  const brut = useSyncExternalStore(
    sansAbonnement,
    () => (demandee ? lireBrut(cleAction) : null),
    () => null,
  );
  const brouillon = useMemo(() => (brut ? lireBrouillon(cleAction) : null), [brut, cleAction]);

  useEffect(() => {
    if (!demandee) return;
    const restants = new URLSearchParams(parametres.toString());
    restants.delete(PARAM_REPRENDRE);
    const requete = restants.toString();
    router.replace(requete ? `${chemin}?${requete}` : chemin, { scroll: false });
  }, [demandee, parametres, chemin, router]);

  return { reprise: demandee, brouillon };
}

/** Garde la saisie d'une action à mesure qu'elle change ; l'efface sur demande. */
export function useBrouillon(cleAction: string, valeurs: ValeursBrouillon, actif: boolean) {
  const serialise = JSON.stringify(valeurs);
  useEffect(() => {
    if (actif) ecrireBrouillon(cleAction, JSON.parse(serialise) as ValeursBrouillon);
  }, [cleAction, serialise, actif]);
  return useCallback(() => effacerBrouillon(cleAction), [cleAction]);
}

/**
 * Au retour d'un « aller à », l'adresse ne porte pas d'ancre : la page
 * s'ouvrirait en haut, loin de l'action à reprendre (vu à l'écran). L'élément
 * qui la porte se fait donc voir de lui-même, une fois.
 */
export function useDefilerALaReprise<T extends HTMLElement>(actif: boolean) {
  const element = useRef<T>(null);
  useEffect(() => {
    if (actif) element.current?.scrollIntoView({ block: "center" });
  }, [actif]);
  return element;
}
