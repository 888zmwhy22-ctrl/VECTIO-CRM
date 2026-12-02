"use client";

/**
 * Le dépôt d'une nouvelle version d'un modèle : un .docx et un commentaire.
 * Le service refuse un champ inconnu et SIGNALE les formulations à risque ;
 * le message de retour le dit, la liste s'affiche sur la version déposée.
 */

import { useActionState } from "react";
import { Upload } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { deposerModele } from "./actions";

const FORMAT_DOCX = { accept: ".docx", libelle: "Word (.docx) · 10 Mo au plus" };

export function DepotModele({ type, entite, libelle }: { type: string; entite: string; libelle: string }) {
  const [etat, envoyer, enCours] = useActionState(deposerModele.bind(null, type, entite), null);
  return (
    <form action={envoyer} className="flex flex-col gap-2">
      <ZoneDepot name="fichier" formats={FORMAT_DOCX} requis compacte aria-label={`Nouveau modèle : ${libelle}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Champ name="commentaire" placeholder="Ce qui change (facultatif)" aria-label="Commentaire de la version" className="min-w-0 flex-1" />
        <Bouton type="submit" taille="sm" variante="secondaire" disabled={enCours}>
          <Upload className="mr-1.5 size-3.5" />
          Déposer
        </Bouton>
      </div>
      {etat ? <p className={etat.succes ? "text-xs text-succes" : "text-xs text-danger"}>{etat.message}</p> : null}
    </form>
  );
}
