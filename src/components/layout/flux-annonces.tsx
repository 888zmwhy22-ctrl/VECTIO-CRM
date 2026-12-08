"use client";

/**
 * Le flux en direct des annonces (lot K) : UNE connexion par écran, pour
 * l'ouverture de compte ET le R+. Ce composant ne montre rien : il relaie
 * chaque annonce reçue en événement de fenêtre, celui-là même que l'AUTEUR
 * déclenche depuis la réponse de son geste — chaque annonce n'a donc qu'une
 * porte d'entrée dans son composant, et ne s'affiche qu'une fois.
 *
 * Les garanties du flux sont celles de la route (`/api/annonces`, règle 30) :
 * aucun minuteur, `EventSource` se reconnecte seul et renvoie `Last-Event-ID`.
 */

import { useEffect } from "react";
import { EVENEMENT_ANNONCE_LOCALE } from "@/lib/annonce-ouverture";
import { EVENEMENT_ANNONCE_RPLUS } from "@/lib/annonce-rplus";

export function FluxAnnonces({ actif }: { actif: boolean }) {
  useEffect(() => {
    // PAS DE FLUX POUR QUI N'EST PAS CONNECTÉ : la route refuserait, et
    // `EventSource` retenterait indéfiniment sur un 401.
    if (!actif) return;
    const source = new EventSource("/api/annonces");
    const relayer = (nom: string) => (evenement: Event) => {
      try {
        window.dispatchEvent(new CustomEvent(nom, { detail: JSON.parse((evenement as MessageEvent<string>).data) }));
      } catch {
        // Une ligne illisible ne s'affiche pas.
      }
    };
    source.addEventListener("ouverture", relayer(EVENEMENT_ANNONCE_LOCALE));
    source.addEventListener("rplus", relayer(EVENEMENT_ANNONCE_RPLUS));
    // AUCUNE GESTION D'ERREUR ICI, ET C'EST VOULU : `EventSource` se
    // reconnecte de lui-même, en renvoyant `Last-Event-ID`.
    return () => source.close();
  }, [actif]);
  return null;
}
