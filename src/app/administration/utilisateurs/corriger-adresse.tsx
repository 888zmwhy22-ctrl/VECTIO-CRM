"use client";

/**
 * =============================================================================
 *  « Corriger l'adresse e-mail » (15/12/2026)
 * =============================================================================
 *  Une faute de frappe à l'invitation empêchait la personne de se connecter et
 *  coupait la remontée de ses appels Flunter, sans autre remède que supprimer
 *  la fiche — fermé dès qu'elle a laissé une trace (règle 31). Un lien sur la
 *  ligne, un champ, un bouton.
 *
 *  Le lien n'est montré qu'à qui gère les utilisateurs, mais c'est le SERVICE
 *  qui décide (règle 15) : compte créateur, Admin CRM, adresse déjà prise —
 *  son refus revient nommé sur le champ (règle 68).
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AtSign, Loader2, X } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { AlerteFormulaire, ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeManques } from "@/components/manques/liste-manques";
import type { ManqueAffiche } from "@/lib/manques";
import { corrigerAdresse } from "@/app/administration/utilisateurs/actions";

export function CorrigerAdresse({ id, email }: { id: string; email: string }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<{
    message: string;
    erreurs?: Record<string, string[]>;
    manques?: ManqueAffiche[];
  } | null>(null);
  const [corrigee, setCorrigee] = useState(false);

  if (!ouvert) {
    return (
      <>
        <button
          type="button"
          onClick={() => {
            setOuvert(true);
            setErreur(null);
            setCorrigee(false);
          }}
          className="inline-flex items-center gap-1 text-marque-texte hover:underline"
          data-corriger-adresse={id}
        >
          <AtSign className="size-3" />
          Corriger l&apos;adresse e-mail
        </button>
        {corrigee ? (
          <span role="status" className="text-xs text-succes" data-adresse-corrigee="">
            Adresse corrigée.
          </span>
        ) : null}
      </>
    );
  }

  function envoyer(donnees: FormData) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await corrigerAdresse(id, donnees);
      if (!resultat.succes) {
        setErreur({ message: resultat.message, erreurs: resultat.erreurs, manques: resultat.manques });
        return;
      }
      setCorrigee(true);
      setOuvert(false);
      router.refresh();
    });
  }

  const idChamp = `corriger-adresse-${id}`;
  return (
    // `onSubmit` et non `action` : React vide un formulaire après une action,
    // et la saisie refusée disparaîtrait avec le message qui l'explique.
    <form
      onSubmit={(evenement) => {
        evenement.preventDefault();
        envoyer(new FormData(evenement.currentTarget));
      }}
      className="mt-2 flex w-full flex-col gap-2 rounded-xl border border-bordure bg-surface-basse p-3"
      data-formulaire-corriger-adresse={id}
    >
      {erreur && !erreur.erreurs?.email ? <AlerteFormulaire message={erreur.message} erreurs={erreur.erreurs} /> : null}
      <ChampFormulaire
        id={idChamp}
        libelle="Nouvelle adresse e-mail"
        obligatoire
        aide={`Actuelle : ${email}. L'historique de la personne ne bouge pas.`}
        erreurs={erreur?.erreurs?.email}
      >
        <Champ id={idChamp} name="email" type="email" defaultValue={email} autoComplete="off" required />
      </ChampFormulaire>
      {erreur?.manques?.length ? (
        <ListeManques titre="D'abord :" manques={erreur.manques} cleAction="corriger-adresse" surLeve={() => undefined} />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Bouton type="submit" variante="principal" taille="sm" disabled={enCours}>
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <AtSign className="size-3.5" />}
          Corriger
        </Bouton>
        <button
          type="button"
          onClick={() => setOuvert(false)}
          aria-label="Annuler"
          className="ml-auto rounded p-1 text-texte-faible hover:text-texte"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </form>
  );
}
