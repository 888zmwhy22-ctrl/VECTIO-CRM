"use client";

/**
 * Son téléphone professionnel (lot « Documents de mission ») : il s'imprime
 * comme « Responsable de suivi » sur les ordres de mission qu'on porte. Pas
 * d'identifiant dans le formulaire : on ne règle que sa propre fiche.
 */

import { useActionState } from "react";
import { Phone } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { enregistrerTelephone } from "./actions";

export function TelephoneProfil({ telephone }: { telephone: string | null }) {
  const [etat, envoyer, enCours] = useActionState(enregistrerTelephone, null);
  const erreur = etat && !etat.succes ? etat.message : null;
  return (
    <form action={envoyer} className="flex flex-col gap-2 px-5 py-4">
      <label htmlFor="telephone" className="flex items-center gap-1.5 text-sm font-medium text-texte">
        <Phone className="size-3.5 text-texte-faible" />
        Téléphone professionnel
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Champ id="telephone" name="telephone" inputMode="tel" defaultValue={telephone ?? ""} placeholder="06 12 34 56 78" className="max-w-56" />
        <Bouton type="submit" taille="sm" variante="secondaire" disabled={enCours}>
          Enregistrer
        </Bouton>
      </div>
      <p className="text-xs text-texte-doux">Imprimé sur les ordres de mission que vous portez, comme responsable de suivi.</p>
      {erreur ? <p className="text-xs text-danger">{erreur}</p> : null}
      {etat?.succes ? <p className="text-xs text-succes">Enregistré.</p> : null}
    </form>
  );
}
