"use client";

/**
 * 19/12/2026 (retours de Sophie) : les référents de chaque région. Une
 * INFORMATION affichée sur le prospect (« Région X — référent : … »), jamais
 * un accès. Une ligne par région, enregistrée à chaque choix.
 */

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { ListeChoix } from "@/components/ui/liste-choix";
import { fixerReferentsRegion } from "@/app/administration/territoires/actions";
import type { OptionSimple } from "@/lib/options-formulaire";

type Ligne = { region: string; libelle: string; referents: { id: string; nom: string }[] };

export function ReferentsRegions({ lignes, personnes }: { lignes: Ligne[]; personnes: OptionSimple[] }) {
  return (
    <ul className="flex flex-col divide-y divide-bordure px-5 py-2" data-referents-regions="">
      {lignes.map((ligne) => (
        <LigneRegion key={ligne.region} ligne={ligne} personnes={personnes} />
      ))}
    </ul>
  );
}

function LigneRegion({ ligne, personnes }: { ligne: Ligne; personnes: OptionSimple[] }) {
  const [valeur, setValeur] = useState(ligne.referents.map((referent) => referent.id));
  const [message, setMessage] = useState<{ succes: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <li className="grid items-center gap-3 py-2 sm:grid-cols-[14rem_1fr_auto]" data-referents-region={ligne.region}>
      <span className="text-sm font-medium text-texte">{ligne.libelle}</span>
      <ListeChoix
        multiple
        aria-label={`Référents de la région ${ligne.libelle}`}
        options={personnes.map((personne) => ({ valeur: personne.id, libelle: personne.libelle }))}
        valeur={valeur}
        placeholder="Aucun référent"
        surChangement={(ids) => {
          setValeur(ids);
          setMessage(null);
          demarrer(async () => {
            const resultat = await fixerReferentsRegion(ligne.region, ids);
            setMessage({ succes: resultat.succes, texte: resultat.message ?? "" });
          });
        }}
      />
      <span role="status" className={message?.succes === false ? "text-xs text-danger" : "text-xs text-texte-doux"}>
        {enCours ? <Loader2 aria-hidden className="size-3 animate-spin" /> : message?.texte}
      </span>
    </li>
  );
}
