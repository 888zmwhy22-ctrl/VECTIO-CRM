"use client";

/**
 * Le formulaire « Signaler un problème » : un message, et la page d'où l'on
 * vient, déjà renseignée. Une fois envoyé, il le DIT et propose de revenir à
 * la page — on ne renvoie pas quelqu'un ailleurs sans qu'il l'ait demandé.
 */

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2 } from "lucide-react";
import { Bouton, ZoneTexte } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { LONGUEUR_MAX_SIGNALEMENT } from "@/lib/validations";
import { envoyerSignalement } from "@/app/signaler/actions";

export function FormulaireSignalement({ depuis }: { depuis: string }) {
  const [resultat, agir] = useActionState(envoyerSignalement, null);

  if (resultat?.succes) {
    return (
      <div className="space-y-4 px-6 py-5">
        <p className="flex items-center gap-2 text-sm text-succes">
          <Check className="size-4" />
          Merci : votre signalement est arrivé à la direction.
        </p>
        <Link href={depuis} className="text-sm text-marque-texte hover:text-marque-texte-fort">
          Revenir à la page
        </Link>
      </div>
    );
  }

  return (
    <form action={agir} className="space-y-5 px-6 py-5">
      <input type="hidden" name="chemin" value={depuis} />
      <ChampFormulaire
        id="message"
        libelle="Ce qui ne va pas"
        aide="Ce que vous faisiez, ce que vous attendiez, ce qui s'est passé. N'y écrivez pas de données sur un candidat ou un contact : la page concernée suffit."
        erreurs={resultat?.succes === false ? resultat.erreurs?.message : undefined}
      >
        <ZoneTexte id="message" name="message" rows={6} maxLength={LONGUEUR_MAX_SIGNALEMENT} required />
      </ChampFormulaire>

      <p className="text-xs text-texte-faible">
        Page concernée : <span className="text-texte-doux">{depuis}</span>. Votre nom, la date et la
        version du CRM sont ajoutés automatiquement.
      </p>

      {resultat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {resultat.message}
        </p>
      ) : null}

      <BoutonEnvoyer />
    </form>
  );
}

function BoutonEnvoyer() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {pending ? "Envoi…" : "Envoyer le signalement"}
    </Bouton>
  );
}
