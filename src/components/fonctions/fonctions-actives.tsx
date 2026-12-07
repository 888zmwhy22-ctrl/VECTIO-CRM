"use client";

/**
 * =============================================================================
 *  Les fonctions allumées ici, pour un composant client (chantier
 *  « Simplification »)
 * =============================================================================
 *  Un composant client ne lit pas `process.env.ENVIRONNEMENT` : le gabarit
 *  lui passe la liste des interrupteurs allumés, une fois, par ce contexte.
 *  Ce n'est qu'une POLITESSE d'affichage : c'est le service qui décide
 *  (règle 40) — un bouton montré à tort mène à un refus, jamais à une
 *  écriture que la règle interdit.
 * =============================================================================
 */

import { createContext, useContext, type ReactNode } from "react";

const Contexte = createContext<ReadonlySet<string>>(new Set());

export function FonctionsActives({ cles, children }: { cles: readonly string[]; children: ReactNode }) {
  return <Contexte.Provider value={new Set(cles)}>{children}</Contexte.Provider>;
}

/** La fonction est-elle allumée ici ? Faux hors du gabarit (par prudence). */
export function useFonctionActive(cle: string): boolean {
  return useContext(Contexte).has(cle);
}
