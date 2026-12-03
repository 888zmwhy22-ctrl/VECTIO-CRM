"use client";

/**
 * Le dépôt d'une nouvelle version d'un modèle.
 *
 * LE FICHIER PART DÈS QU'IL EST CHOISI (correctif du 03/12/2026). Avant, la
 * zone affichait le nom du fichier choisi et attendait un clic sur
 * « Déposer », un bouton à part : avec huit zones sur la page, un fichier
 * glissé avait l'air déposé, on quittait l'écran, et rien n'était parti — la
 * recette n'en gardait ni ligne ni journal. Le commentaire se remplit donc
 * AVANT de choisir le fichier, et l'écran dit ce qui se passe
 * pendant l'envoi.
 *
 * Le service refuse un champ inconnu et SIGNALE les formulations à risque ;
 * le message de retour le dit, la liste s'affiche sur la version déposée.
 */

import { useActionState, useRef } from "react";
import { Loader2 } from "lucide-react";
import { Champ } from "@/components/ui/primitives";
import { ZoneDepot } from "@/components/ui/zone-depot";
import { deposerModele } from "./actions";

const FORMAT_DOCX = { accept: ".docx", libelle: "Word (.docx) · 10 Mo au plus · déposé dès qu'il est choisi" };

export function DepotModele({ type, entite, libelle }: { type: string; entite: string; libelle: string }) {
  const [etat, envoyer, enCours] = useActionState(deposerModele.bind(null, type, entite), null);
  const formulaire = useRef<HTMLFormElement>(null);
  return (
    <form ref={formulaire} action={envoyer} className="flex flex-col gap-2" data-depot-immediat>
      <div className="flex flex-wrap items-center gap-2">
        {/* Lot 11a : l'indice de révision ISO, saisi avant le fichier, comme le commentaire. */}
        <Champ name="indiceIso" placeholder="Indice (V3)" aria-label="Indice de révision ISO" className="w-28" disabled={enCours} />
        <Champ name="commentaire" placeholder="Ce qui change (facultatif)" aria-label="Commentaire de la version" className="min-w-0 flex-1" disabled={enCours} />
      </div>
      <ZoneDepot
        name="fichier"
        formats={FORMAT_DOCX}
        requis
        compacte
        desactive={enCours}
        texte="Glisse le nouveau modèle ici ou clique pour le choisir : il est déposé aussitôt"
        aria-label={`Nouveau modèle : ${libelle}`}
        // Un fichier choisi part tout de suite : il n'y a plus de second geste à oublier.
        surChoix={(fichier) => {
          if (fichier) formulaire.current?.requestSubmit();
        }}
      />
      {enCours ? (
        <p role="status" className="flex items-center gap-1.5 text-xs text-texte-doux">
          <Loader2 className="size-3.5 animate-spin" />
          Dépôt en cours…
        </p>
      ) : etat ? (
        <p role={etat.succes ? "status" : "alert"} className={etat.succes ? "text-xs text-succes" : "text-xs text-danger"}>
          {etat.message}
        </p>
      ) : null}
    </form>
  );
}
