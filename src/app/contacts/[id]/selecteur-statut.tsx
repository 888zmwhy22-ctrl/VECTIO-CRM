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
import { ListeChoix } from "@/components/ui/liste-choix";
import { statutsContactSaisissables } from "@/lib/referentiels";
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

  // 22/12/2026 : « Intéressé » n'est plus proposé, sauf pour garder la valeur
  // d'un contact qui la porte. Les choix sont écrits sur la page pour que
  // `npm run test:ecrans` (contrôle 130) les lise sans ouvrir la liste.
  const options = statutsContactSaisissables(statutInitial);
  return (
    <div className="flex flex-col items-end gap-1" data-statuts-proposes={options.map((o) => o.valeur).join(" ")}>
      <div className="relative">
        <ListeChoix
          aria-label="Statut du contact"
          options={options}
          valeur={statut}
          desactive={enCours}
          surChangement={changer}
          className="w-[14rem]"
        />
        {enCours ? (
          <Loader2 className="absolute top-1/2 -left-6 size-4 -translate-y-1/2 animate-spin text-marque-texte" />
        ) : null}
      </div>
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
