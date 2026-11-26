"use client";

/**
 * =============================================================================
 *  La rémunération d'un consultant
 * =============================================================================
 *  Ce composant n'est RENDU que pour qui a le droit de voir le salaire — mais
 *  ce n'est pas lui qui protège la donnée. Le service la masque à la lecture
 *  et refuse l'écriture (`peutVoirCouts`) : cacher un formulaire n'interdit
 *  rien, une action serveur étant une simple requête POST (règle 15).
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Libelle } from "@/components/ui/primitives";
import { ChampSalaire } from "@/components/ui/champ-salaire";
import { enregistrerSalaire } from "@/app/consultants/actions";

export function FormulaireSalaire({
  consultantId,
  salaireAnnuelCentimes,
}: {
  consultantId: string;
  /** En centimes bruts annuels (corrections terrain V1). */
  salaireAnnuelCentimes: number | null;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setEnregistre(false);

    demarrerTransition(async () => {
      const resultat = await enregistrerSalaire(consultantId, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  return (
    <form action={soumettre} className="space-y-3">
      <Libelle htmlFor="salaireAnnuel">Rémunération brute</Libelle>
      <ChampSalaire id="salaireAnnuel" name="salaireAnnuelCentimes" valeurInitialeCentimes={salaireAnnuelCentimes} />
      <Bouton type="submit" disabled={enCours} className="h-9 w-full">
        {enCours ? (
          <Loader2 className="mr-1.5 size-3.5 animate-spin" />
        ) : enregistre ? (
          <Check className="mr-1.5 size-3.5" />
        ) : null}
        Enregistrer
      </Bouton>
      <p className="text-xs leading-relaxed text-texte-faible">
        Le changement est journalisé. Les montants restent masqués dans
        l&apos;historique pour qui n&apos;a pas accès à cette donnée.
      </p>
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </form>
  );
}
