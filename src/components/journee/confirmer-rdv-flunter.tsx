"use client";

/**
 * Un rendez-vous pris via Flunter, confirmé en P+ depuis Ma journée
 * (10/12/2026). Le contact, son compte et l'étape P+ sont déjà connus : il ne
 * reste que la DATE, obligatoire, et un compte rendu facultatif (Business
 * first, règle 63). Le service revérifie tout et passe par la création
 * ordinaire d'un échange.
 *
 * Depuis le 15/12/2026, un CHECK MANUEL avant de consigner : « Voir la fiche »
 * mène aux échanges du contact, et « C'est déjà fait » écarte la ligne sans
 * rien créer quand le RDV a déjà été saisi à la main (un clic, ni motif ni
 * confirmation — règle 62). Le service revérifie tout.
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, CheckCheck, ExternalLink, Loader2 } from "lucide-react";
import { confirmerRdvFlunter, marquerRdvFlunterDejaConsigne } from "@/app/journee/actions";
import { AlerteFormulaire } from "@/components/ui/champ-formulaire";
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

  function dejaFait() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await marquerRdvFlunterDejaConsigne(contactId);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  if (!ouvert) {
    return (
      <div className="flex flex-col items-end gap-2">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link
            href={`/contacts/${contactId}#echanges`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-marque-texte hover:underline"
            data-voir-fiche-rdv-flunter={contactId}
          >
            <ExternalLink aria-hidden className="size-3.5" />
            Voir la fiche
          </Link>
          <Bouton taille="sm" onClick={dejaFait} disabled={enCours} data-deja-fait-rdv-flunter={contactId}>
            {enCours ? <Loader2 aria-hidden className="mr-1 size-3.5 animate-spin" /> : <CheckCheck aria-hidden className="mr-1 size-3.5" />}
            C&apos;est déjà fait
          </Bouton>
          <Bouton taille="sm" variante="secondaire" onClick={() => setOuvert(true)} disabled={enCours} data-confirmer-rdv-flunter={contactId}>
            <CalendarCheck aria-hidden className="mr-1 size-3.5" />
            Consigner le P+
          </Bouton>
        </div>
        {erreur ? <AlerteFormulaire message={erreur} /> : null}
      </div>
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
