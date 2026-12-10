"use client";

/**
 * Un rendez-vous pris via Flunter, confirmé en P+ depuis Ma journée
 * (10/12/2026). Le contact, son compte et l'étape P+ sont déjà connus : il ne
 * reste que la DATE, obligatoire, et un compte rendu facultatif (Business
 * first, règle 63). Le service revérifie tout et passe par la création
 * ordinaire d'un échange.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, Loader2 } from "lucide-react";
import { confirmerRdvFlunter } from "@/app/journee/actions";
import { Bouton, Champ } from "@/components/ui/primitives";

export function ConfirmerRdvFlunter({ contactId, nom }: { contactId: string; nom: string }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [date, setDate] = useState("");
  const [compteRendu, setCompteRendu] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function enregistrer() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await confirmerRdvFlunter({ contactId, dateRendezVous: date, compteRendu });
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setOuvert(false);
      router.refresh();
    });
  }

  if (!ouvert) {
    return (
      <Bouton taille="sm" variante="secondaire" onClick={() => setOuvert(true)} data-confirmer-rdv-flunter={contactId}>
        <CalendarCheck aria-hidden className="mr-1 size-3.5" />
        Consigner le P+
      </Bouton>
    );
  }

  return (
    <div className="flex w-full flex-wrap items-end gap-3 pt-2" data-formulaire-rdv-flunter={contactId}>
      <label className="flex flex-col gap-1 text-xs text-texte-doux">
        Date du rendez-vous (obligatoire)
        <Champ
          type="datetime-local"
          required
          value={date}
          onChange={(evenement) => setDate(evenement.target.value)}
          aria-label={`Date du rendez-vous avec ${nom}`}
          className="w-56"
        />
      </label>
      <label className="flex min-w-60 flex-1 flex-col gap-1 text-xs text-texte-doux">
        Compte rendu (facultatif)
        <Champ value={compteRendu} onChange={(evenement) => setCompteRendu(evenement.target.value)} placeholder="Ce qui a été convenu" />
      </label>
      <div className="flex gap-2">
        <Bouton variante="principal" taille="sm" onClick={enregistrer} disabled={enCours || !date}>
          {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          Enregistrer
        </Bouton>
        <Bouton taille="sm" onClick={() => setOuvert(false)} disabled={enCours}>
          Annuler
        </Bouton>
      </div>
      {erreur ? (
        <p role="alert" className="w-full text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
