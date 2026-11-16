"use client";

/**
 * La checklist d'un D+ de la semaine (lot 10b) : ordre de mission, RH+ ou
 * contrat freelance, accueil client. Les deux premiers points se LISENT —
 * ce sont les pièces que le service exige au D+, déposées sur la fiche ;
 * le troisième se coche ici. Le service vérifie le droit et journalise
 * (règle 15) : l'écran transmet.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, Circle, Loader2 } from "lucide-react";
import { confirmerAccueilClient } from "@/app/missions/actions";
import { BoutonDemarrage } from "@/components/demarrage/panneau-demarrage";
import { cn } from "@/lib/utils";

function Point({ fait, children }: { fait: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        fait ? "border-atteint/40 bg-atteint-doux text-atteint" : "border-attention/40 bg-attention-doux text-attention",
      )}
    >
      {fait ? <Check aria-hidden className="size-3.5" /> : <Circle aria-hidden className="size-3" />}
      {children}
    </span>
  );
}

export function ChecklistDemarrage({
  missionId,
  ordreDeMission,
  rhPlusOuContrat,
  estFreelance,
  accueilClientConfirme,
  demarre,
}: {
  missionId: string;
  ordreDeMission: boolean;
  rhPlusOuContrat: boolean;
  estFreelance: boolean;
  accueilClientConfirme: boolean;
  demarre: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function basculer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await confirmerAccueilClient(missionId, !accueilClientConfirme);
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap gap-2 sm:justify-end">
        <Link href={`/missions/${missionId}`} className="rounded-full focus-visible:outline-2 focus-visible:outline-marque">
          <Point fait={ordreDeMission}>Ordre de mission</Point>
        </Link>
        <Point fait={rhPlusOuContrat}>{estFreelance ? "Contrat freelance" : "RH+"}</Point>
        <button
          type="button"
          onClick={basculer}
          disabled={enCours}
          aria-pressed={accueilClientConfirme}
          className="rounded-full focus-visible:outline-2 focus-visible:outline-marque disabled:opacity-60"
          title={accueilClientConfirme ? "Retirer la confirmation" : "Marquer l'accueil client comme confirmé"}
        >
          <Point fait={accueilClientConfirme}>
            {accueilClientConfirme ? "Accueil client confirmé" : "Accueil client à confirmer"}
            {enCours ? <Loader2 aria-hidden className="size-3 animate-spin" /> : null}
          </Point>
        </button>
      </div>
      {/* Lot 11b : le démarrage complet (pièces, Propal, RH+, D+) s'ouvre
          d'ici, sans quitter la journée. */}
      {demarre ? null : <BoutonDemarrage missionId={missionId} libelle="Démarrer" taille="sm" />}
      {erreur ? (
        <span role="alert" className="text-xs text-danger">
          {erreur}
        </span>
      ) : null}
    </div>
  );
}
