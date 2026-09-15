"use client";

/**
 * Changement rapide du statut depuis la fiche contact.
 *
 * Le statut est l'information que l'on modifie le plus souvent dans un CRM :
 * après chaque appel, chaque email. Imposer un passage par le formulaire
 * complet pour ça serait une friction inutile — d'où ce sélecteur autonome,
 * qui n'écrit qu'un seul champ.
 */

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Selecteur } from "@/components/ui/primitives";
import { STATUTS_CONTACT } from "@/lib/referentiels";
import { changerStatutContact } from "@/app/contacts/actions";

export function SelecteurStatut({
  contactId,
  statutInitial,
}: {
  contactId: string;
  statutInitial: string;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [statut, setStatut] = useState(statutInitial);
  const [erreur, setErreur] = useState<string | null>(null);

  function changer(nouveauStatut: string) {
    const precedent = statut;
    // Mise à jour optimiste : l'interface réagit immédiatement, sans attendre
    // le serveur. En cas d'échec, on revient à la valeur précédente.
    setStatut(nouveauStatut);
    setErreur(null);

    demarrerTransition(async () => {
      const resultat = await changerStatutContact(contactId, nouveauStatut);
      if (!resultat.succes) {
        setStatut(precedent);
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
          aria-label="Statut du contact"
          value={statut}
          disabled={enCours}
          onChange={(evenement) => changer(evenement.target.value)}
          className="w-auto min-w-[180px]"
        >
          {STATUTS_CONTACT.map((entree) => (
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
        <p role="alert" className="text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
