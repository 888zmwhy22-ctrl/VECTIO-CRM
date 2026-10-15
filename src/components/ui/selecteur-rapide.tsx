"use client";

/**
 * Sélecteur qui écrit un seul champ, sans ouvrir de formulaire : le statut
 * d'un candidat, qu'on change après chaque échange. Même mécanique que le
 * sélecteur de statut des contacts, rendue réutilisable.
 *
 * Mise à jour optimiste : l'écran réagit tout de suite ; si le serveur refuse
 * (droits, fiche archivée), on revient à la valeur précédente et on dit pourquoi.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Selecteur } from "@/components/ui/primitives";
import type { EntreeReferentiel } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";

export function SelecteurRapide({
  valeurInitiale,
  options,
  libelle,
  enregistrer,
  desactive = false,
}: {
  valeurInitiale: string;
  options: readonly EntreeReferentiel<string>[];
  libelle: string;
  /** Action serveur déjà liée à la fiche (`.bind(null, id)`). */
  enregistrer: (valeur: string) => Promise<ResultatAction>;
  desactive?: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [valeur, setValeur] = useState(valeurInitiale);
  const [erreur, setErreur] = useState<string | null>(null);

  function changer(nouvelle: string) {
    const precedente = valeur;
    setValeur(nouvelle);
    setErreur(null);

    demarrerTransition(async () => {
      const resultat = await enregistrer(nouvelle);
      if (!resultat.succes) {
        setValeur(precedente);
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="relative">
        <Selecteur
          aria-label={libelle}
          value={valeur}
          disabled={enCours || desactive}
          onChange={(evenement) => changer(evenement.target.value)}
          className="w-auto min-w-[180px]"
        >
          {options.map((entree) => (
            <option key={entree.valeur} value={entree.valeur}>
              {entree.libelle}
            </option>
          ))}
        </Selecteur>
        {enCours ? (
          <Loader2 className="absolute top-1/2 -left-6 size-4 -translate-y-1/2 animate-spin text-marque-300" />
        ) : null}
      </div>
      {erreur ? (
        <p role="alert" className="max-w-xs text-right text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
