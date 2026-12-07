"use client";

/**
 * Lot 14 : « Suivi par X jusqu'au JJ/MM » ou « Client — contact géré par X ».
 * La fiche n'est PAS bloquée : on peut la lire, la modifier, consigner un
 * échange. Le bandeau dit seulement pourquoi ce contact n'est pas dans le
 * mode appel des autres — et, pour qui en a le droit, comment le libérer.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserCheck } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { libererReservationContact } from "@/app/contacts/actions";

export function BandeauReservation({
  contactId,
  libelle,
  client,
  parMoi,
  peutLiberer,
}: {
  contactId: string;
  libelle: string;
  client: boolean;
  parMoi: boolean;
  peutLiberer: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function liberer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await libererReservationContact(contactId);
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  return (
    <div
      role="status"
      data-reservation-contact=""
      className="mb-6 flex flex-wrap items-start gap-3 rounded-xl border border-bordure bg-surface-basse px-5 py-4"
    >
      <UserCheck className="mt-0.5 size-5 shrink-0 text-marque-texte" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-texte">{libelle}</p>
        <p className="mt-1 text-xs leading-relaxed text-texte-doux">
          {client
            ? "Un contact client ne s'appelle pas depuis le mode appel : son porteur le retrouve dans « Ma journée » après trente jours sans nouvelles."
            : parMoi
              ? "Ce contact vous est réservé : il n'apparaît pas dans le mode appel de vos collègues."
              : "Ce contact n'apparaît pas dans votre mode appel. La fiche reste ouverte : vous pouvez la lire et y consigner un échange."}
        </p>
        {erreur ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
      {peutLiberer ? (
        <Bouton type="button" taille="sm" disabled={enCours} onClick={liberer}>
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Libérer
        </Bouton>
      ) : null}
    </div>
  );
}
