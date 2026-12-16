"use client";

/**
 * Lot « Listes par BM » 3 (16/12/2026) : à quel utilisateur du CRM répond
 * chaque utilisateur de Flunter. Pré-rempli par l'adresse e-mail, modifiable ;
 * « Personne du CRM » met ses appels de côté (« auteur à confirmer ») au lieu
 * de les attribuer à quelqu'un par défaut.
 */

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { enregistrerCorrespondanceFlunter } from "@/app/administration/aide-appel/actions";
import type { LigneCorrespondance } from "@/lib/services/flunter-equipe";
import type { ResultatAction } from "@/lib/validations";

export function CorrespondancesFlunter({
  lignes,
  choix,
  message,
}: {
  lignes: LigneCorrespondance[];
  choix: { id: string; libelle: string }[];
  message: string | null;
}) {
  const options = [{ valeur: "", libelle: "Personne du CRM (appels à confirmer)" }, ...choix.map((c) => ({ valeur: c.id, libelle: c.libelle }))];
  return (
    <div className="flex flex-col gap-3 px-5 py-4" data-correspondances-flunter="">
      {message ? <p className="text-sm text-attention">{message}</p> : null}
      {lignes.length === 0 && !message ? <p className="text-sm text-texte-doux">Flunter ne liste aucun utilisateur.</p> : null}
      <ul className="flex flex-col gap-3">
        {lignes.map((ligne) => (
          <LigneCorrespondanceFlunter key={ligne.flunterUuid} ligne={ligne} options={options} />
        ))}
      </ul>
    </div>
  );
}

function LigneCorrespondanceFlunter({ ligne, options }: { ligne: LigneCorrespondance; options: { valeur: string; libelle: string }[] }) {
  const [etat, action, enCours] = useActionState<ResultatAction | null, FormData>(enregistrerCorrespondanceFlunter, null);
  return (
    <li>
      <form action={action} className="grid items-center gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <span className="flex flex-wrap items-center gap-2 text-sm text-texte">
          {ligne.nom ?? ligne.email ?? ligne.flunterUuid}
          {ligne.nom && ligne.email ? <span className="text-texte-doux">{ligne.email}</span> : null}
          {ligne.reglee ? null : <Badge ton="info" petit>proposé</Badge>}
        </span>
        <input type="hidden" name="flunterUuid" value={ligne.flunterUuid} />
        <input type="hidden" name="email" value={ligne.email ?? ""} />
        <input type="hidden" name="nom" value={ligne.nom ?? ""} />
        <ListeChoix
          name="utilisateurId"
          aria-label={`Utilisateur du CRM pour ${ligne.nom ?? ligne.email ?? "cet utilisateur Flunter"}`}
          options={options}
          valeurInitiale={ligne.utilisateurId ?? ""}
        />
        <span className="flex items-center gap-2">
          <Bouton type="submit" variante="secondaire" disabled={enCours}>
            {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
            Enregistrer
          </Bouton>
          {etat ? <span role="status" className={etat.succes ? "text-xs text-texte-doux" : "text-xs text-danger"}>{etat.message}</span> : null}
        </span>
      </form>
    </li>
  );
}
