"use client";

/** Le bouton qui fige un mois de variable — avec une confirmation, puisqu'il ne se défait pas. */

import { CheckCircle2 } from "lucide-react";
import { BoutonConfirmation } from "@/components/ui/bouton-confirmation";
import { validerMois } from "@/app/administration/variables/actions";

export function BoutonValider({ mois, libelle, total }: { mois: string; libelle: string; total: string }) {
  return (
    <BoutonConfirmation
      action={() => validerMois(mois)}
      titre={`Valider le variable de ${libelle} ?`}
      description={`${total} seront figés pour la paie.`}
      consequences={[
        "Le mois ne se rouvre jamais : une erreur se corrigera le mois suivant, par une régularisation.",
        "Aucun poste ni aucune version de barème ne pourra plus prendre effet dans ce mois.",
        "Le fichier de paie devient téléchargeable, et chaque téléchargement est consigné.",
      ]}
      redirectionApres={`/administration/variables/validation?mois=${mois}`}
      ton="attention"
      icone={<CheckCircle2 className="size-4" />}
      libelleBouton={`Valider ${libelle}`}
      libelleConfirmation="Valider et figer"
      libelleEnCours="Validation…"
    />
  );
}
