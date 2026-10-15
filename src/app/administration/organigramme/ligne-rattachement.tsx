"use client";

/**
 * =============================================================================
 *  La place d'un collaborateur dans la pyramide
 * =============================================================================
 *  Une ligne, un formulaire : on déplace une personne et on enregistre, sans
 *  toucher aux autres. Le message d'erreur reste sur la ligne concernée —
 *  c'est là que se lit un refus de boucle (« X est déjà sous Y »).
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Selecteur } from "@/components/ui/primitives";
import type { OptionSimple } from "@/lib/options-formulaire";
import { enregistrerRattachement } from "@/app/administration/organigramme/actions";

export function LigneRattachement({
  collaborateur,
  responsables,
  agences,
}: {
  collaborateur: { id: string; responsableId: string | null; agenceId: string | null };
  responsables: OptionSimple[];
  agences: OptionSimple[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setEnregistre(false);

    demarrerTransition(async () => {
      const resultat = await enregistrerRattachement(collaborateur.id, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  return (
    <form action={soumettre} className="flex flex-wrap items-center gap-2">
      <Selecteur
        name="responsableId"
        defaultValue={collaborateur.responsableId ?? ""}
        aria-label="Responsable"
        className="h-8 w-56 text-xs"
      >
        {/* Le vide est une valeur légitime : c'est l'état de la direction. */}
        <option value="">Aucun responsable (direction)</option>
        {responsables.map((responsable) => (
          <option key={responsable.id} value={responsable.id}>
            {responsable.libelle}
          </option>
        ))}
      </Selecteur>
      <Selecteur
        name="agenceId"
        defaultValue={collaborateur.agenceId ?? ""}
        aria-label="Agence"
        className="h-8 w-48 text-xs"
      >
        <option value="">Aucune agence</option>
        {agences.map((agence) => (
          <option key={agence.id} value={agence.id}>
            {agence.libelle}
          </option>
        ))}
      </Selecteur>
      <Bouton type="submit" disabled={enCours} className="h-8 px-3 text-xs">
        {enCours ? (
          <Loader2 className="size-3 animate-spin" />
        ) : enregistre ? (
          <Check className="size-3" />
        ) : null}
        Enregistrer
      </Bouton>
      {erreur ? (
        <p role="alert" className="w-full text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}
    </form>
  );
}
