"use client";

/**
 * =============================================================================
 *  « Présenter à un client », depuis la fiche candidat (22/12/2026)
 * =============================================================================
 *  Choisir un besoin actif, puis « Envoyer le CV » ou « RT » : exactement le
 *  geste du sourcing éclair (`PositionnerSurLeBesoin`), qui appelle le service
 *  ordinaire `positionnerCandidat` — il revérifie le droit, l'état du besoin
 *  et ce qui manque. Aucun second chemin d'écriture (règles 15 et 21).
 * =============================================================================
 */

import { useState } from "react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { PositionnerSurLeBesoin } from "@/app/candidats/sourcing/positionner-sur-besoin";

export type BesoinAPresenter = { id: string; titre: string; compte: string };

export function PresenterAUnClient({ candidatId, besoins }: { candidatId: string; besoins: BesoinAPresenter[] }) {
  const [besoinId, setBesoinId] = useState("");
  const besoin = besoins.find((b) => b.id === besoinId) ?? null;

  return (
    <div className="space-y-3 p-5" data-presenter-candidat={candidatId}>
      <ListeChoix
        id="presenter-besoin"
        aria-label="Besoin sur lequel présenter le candidat"
        options={besoins.map((b) => ({ valeur: b.id, libelle: b.titre, aide: b.compte }))}
        valeur={besoinId}
        surChangement={setBesoinId}
        placeholder="Choisir un besoin actif…"
        messageVide="Aucun besoin actif où le présenter dans votre périmètre."
      />
      {besoin ? (
        // `key` : changer de besoin repart d'un geste neuf.
        <PositionnerSurLeBesoin key={besoin.id} candidatId={candidatId} besoin={{ id: besoin.id, titre: besoin.titre }} />
      ) : null}
    </div>
  );
}
