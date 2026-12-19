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
import { Bouton } from "@/components/ui/primitives";
import { FormulairePPlus } from "./formulaire-p-plus";
import { ConfirmationDoublon } from "./rdv-deja-bookes";

/**
 * `dejaBooke` (19/12/2026) : un rendez-vous du contact est déjà planifié —
 * « C'est déjà fait » devient l'action principale, d'un clic.
 */
export function ConfirmerRdvFlunter({ contactId, nom, dejaBooke = false }: { contactId: string; nom: string; dejaBooke?: boolean }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Le service a signalé un rendez-vous proche : la saisie attend « consigner quand même ».
  const [doublon, setDoublon] = useState<{ message: string; date: string; note: string } | null>(null);
  const [enCours, demarrer] = useTransition();

  function enregistrer({ date, note }: { date: string; note: string }, confirmerDoublon = false) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await confirmerRdvFlunter({
        contactId,
        dateRendezVous: date,
        compteRendu: note,
        ...(confirmerDoublon ? { confirmerDoublon: true } : {}),
      });
      if (!resultat.succes) {
        if (resultat.rdvExistant) setDoublon({ message: resultat.message, date, note });
        else setErreur(resultat.message);
        return;
      }
      setDoublon(null);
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
          <Bouton
            taille="sm"
            variante={dejaBooke ? "principal" : undefined}
            onClick={dejaFait}
            disabled={enCours}
            data-deja-fait-rdv-flunter={contactId}
          >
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

  if (doublon) {
    return (
      <ConfirmationDoublon
        message={doublon.message}
        enCours={enCours}
        onConfirmer={() => enregistrer({ date: doublon.date, note: doublon.note }, true)}
        onAnnuler={() => {
          setDoublon(null);
          setOuvert(false);
        }}
        marque={contactId}
      />
    );
  }

  return (
    <FormulairePPlus
      nom={nom}
      enCours={enCours}
      erreur={erreur}
      onEnregistrer={(saisie) => enregistrer(saisie)}
      onAnnuler={() => setOuvert(false)}
      data-formulaire-rdv-flunter={contactId}
    />
  );
}
