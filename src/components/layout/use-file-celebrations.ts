"use client";

/**
 * La file d'une célébration, branchée sur l'horloge du navigateur (lot K).
 * La règle — échéance absolue, jamais repoussée — est dans
 * `src/lib/file-celebrations.ts`, pure et testée ; ce crochet ne fait que
 * programmer UN délai sur le temps restant, et revérifier l'échéance au
 * retour sur l'onglet (un délai suspendu par la mise en veille se rattrape).
 */

import { useCallback, useEffect, useState } from "react";
import { echeance, fermer, fileVide, recevoir, type FileCelebrations } from "@/lib/file-celebrations";

export function useFileCelebrations<T>(options: { echapFerme?: (contenu: T) => boolean } = {}) {
  const [etat, setEtat] = useState<FileCelebrations<T>>(fileVide<T>);
  const tete = etat.file[0] ?? null;

  const recevoirUne = useCallback((id: string, contenu: T, dureeMs: number) => {
    setEtat((actuel) => recevoir(actuel, id, contenu, dureeMs, Date.now()));
  }, []);
  const fermerTete = useCallback(() => setEtat((actuel) => fermer(actuel, Date.now())), []);

  // L'échéance de la tête : un délai sur le TEMPS RESTANT, recalculé depuis
  // l'heure de fin — jamais une durée pleine reposée par un nouveau rendu.
  const idTete = tete?.id ?? null;
  const finTete = tete?.finLe ?? null;
  useEffect(() => {
    if (idTete === null || finTete === null) return;
    const verifier = () => setEtat((actuel) => echeance(actuel, Date.now()));
    const delai = setTimeout(verifier, Math.max(0, finTete - Date.now()));
    const auRetour = () => {
      if (document.visibilityState === "visible") verifier();
    };
    document.addEventListener("visibilitychange", auRetour);
    window.addEventListener("focus", verifier);
    return () => {
      clearTimeout(delai);
      document.removeEventListener("visibilitychange", auRetour);
      window.removeEventListener("focus", verifier);
    };
  }, [idTete, finTete]);

  const echapFerme = options.echapFerme;
  useEffect(() => {
    if (!tete) return;
    if (echapFerme && !echapFerme(tete.contenu)) return;
    const surTouche = (evenement: KeyboardEvent) => {
      if (evenement.key === "Escape") fermerTete();
    };
    document.addEventListener("keydown", surTouche);
    return () => document.removeEventListener("keydown", surTouche);
  }, [tete, echapFerme, fermerTete]);

  return { tete, recevoir: recevoirUne, fermer: fermerTete };
}
