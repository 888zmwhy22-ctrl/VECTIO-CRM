"use client";

/**
 * =============================================================================
 *  Les jours d'un consultant pour le variable, un mois (08/12/2026)
 * =============================================================================
 *  Pré-rempli par le calcul — CRA validé, factures, sinon jours théoriques —,
 *  corrigé ici pour une exception avant de valider le mois. Vide : on revient
 *  au calcul. Le service refuse un mois déjà validé.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Champ } from "@/components/ui/primitives";
import { corrigerJoursVariable } from "@/app/administration/variables/actions";

export function CorrectionJours({
  missionId,
  mois,
  valeur,
  corrige,
  libelle,
}: {
  missionId: string;
  mois: string;
  /** Les jours retenus, écrits « 18,5 ». */
  valeur: string;
  corrige: boolean;
  /** Le nom accessible du champ (« Jours de Jeanne Martin »). */
  libelle: string;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [jours, setJours] = useState(valeur);
  const [erreur, setErreur] = useState<string | null>(null);

  function enregistrer(texte: string) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await corrigerJoursVariable({ missionId, mois, jours: texte });
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <form
      className="flex flex-wrap items-center justify-end gap-2"
      onSubmit={(evenement) => {
        evenement.preventDefault();
        enregistrer(jours);
      }}
    >
      <Champ
        value={jours}
        onChange={(evenement) => setJours(evenement.target.value)}
        inputMode="decimal"
        aria-label={libelle}
        className="h-8 w-20 text-right tabular-nums"
      />
      <Bouton type="submit" taille="sm" disabled={enCours || jours === valeur}>
        Enregistrer
      </Bouton>
      {corrige ? (
        <Bouton type="button" taille="sm" variante="fantome" disabled={enCours} onClick={() => enregistrer("")}>
          Revenir au calcul
        </Bouton>
      ) : null}
      {erreur ? (
        <p role="alert" className="w-full text-right text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </form>
  );
}
