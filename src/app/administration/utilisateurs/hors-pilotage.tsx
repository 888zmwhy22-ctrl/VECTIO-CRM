"use client";

/**
 * =============================================================================
 *  Hors pilotage commercial (11/12/2026)
 * =============================================================================
 *  Un profil NON COMMERCIAL — CFO, CTO — n'a pas de ligne dans « Mon équipe »
 *  et ne reçoit aucun objectif commercial. Il reste dans la pyramide et
 *  partout ailleurs. Un formulaire à part : ce réglage ne touche ni au poste ni
 *  à l'habilitation. Le service revérifie le droit (règle 15).
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { enregistrerHorsPilotage } from "@/app/administration/utilisateurs/actions";

export function HorsPilotage({
  id,
  horsPilotageCommercial,
  profilNonCommercial,
}: {
  id: string;
  horsPilotageCommercial: boolean;
  profilNonCommercial: string | null;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);
  const [coche, setCoche] = useState(horsPilotageCommercial);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setEnregistre(false);
    demarrerTransition(async () => {
      const resultat = await enregistrerHorsPilotage(id, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  return (
    // `onSubmit` et non `action` : React vide un formulaire après une action,
    // et la case cochée se serait affichée décochée alors qu'elle est enregistrée.
    <form
      onSubmit={(evenement) => {
        evenement.preventDefault();
        soumettre(new FormData(evenement.currentTarget));
      }}
      className="mt-2 flex flex-wrap items-center gap-1.5"
      data-hors-pilotage={id}
    >
      <label
        className="flex items-center gap-1.5 text-xs text-texte-doux"
        title="Profil non commercial (CFO, CTO…) : pas de ligne dans « Mon équipe », aucun objectif commercial."
      >
        <input
          type="checkbox"
          name="horsPilotageCommercial"
          checked={coche}
          onChange={(evenement) => setCoche(evenement.target.checked)}
          className="size-3.5 accent-marque"
        />
        Hors pilotage commercial
      </label>
      {coche ? (
        <Champ
          name="profilNonCommercial"
          defaultValue={profilNonCommercial ?? ""}
          aria-label="Profil non commercial"
          placeholder="CFO, CTO…"
          maxLength={60}
          className="h-8 w-24 text-xs"
        />
      ) : null}
      <Bouton type="submit" disabled={enCours} className="h-8 px-2 text-xs" aria-label="Enregistrer le pilotage commercial">
        {enCours ? <Loader2 className="size-3 animate-spin" /> : enregistre ? <Check className="size-3" /> : null}
        OK
      </Bouton>
      {erreur ? (
        <p role="alert" className="w-full text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </form>
  );
}
