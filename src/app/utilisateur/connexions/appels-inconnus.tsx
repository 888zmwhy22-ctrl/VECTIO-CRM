"use client";

/**
 * Lot « Flunter » : les appels passés à quelqu'un que le CRM ne connaît pas.
 * « Créer le contact » ouvre le formulaire ordinaire, pré-rempli ; « Ignorer »
 * retire l'appel. Dans les deux cas, ce que Flunter avait dit de la personne
 * est effacé du CRM.
 */

import { useState, useTransition } from "react";
import { UserPlus } from "lucide-react";
import { Bouton, BoutonLien } from "@/components/ui/primitives";
import { formaterDateHeure } from "@/lib/utils";
import { ignorerAppelFlunter } from "@/app/utilisateur/connexions/actions";
import type { AppelInconnu } from "@/lib/services/flunter-inconnus";

export function AppelsInconnus({ lignes, total }: { lignes: AppelInconnu[]; total: number }) {
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  if (total === 0) {
    return <p className="text-sm text-texte-doux">Aucun appel vers un contact inconnu : tous vos appels sont rattachés.</p>;
  }
  return (
    <div className="space-y-3" data-appels-inconnus="">
      <p className="text-sm text-texte-doux">
        {total} appel(s) vers des personnes que le CRM ne connaît pas{total > lignes.length ? ` (les ${lignes.length} plus récents)` : ""}.
      </p>
      <ul className="divide-y divide-bordure rounded-lg border border-bordure">
        {lignes.map((ligne) => (
          <li key={ligne.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-semibold text-texte">
                {ligne.nom}
                {ligne.entreprise ? <span className="font-normal text-texte-doux"> · {ligne.entreprise}</span> : null}
              </p>
              <p className="text-xs text-texte-doux">
                {formaterDateHeure(ligne.le)}
                {ligne.telephone ? ` · ${ligne.telephone}` : ""}
                {ligne.issue ? ` · ${ligne.issue}` : ""}
              </p>
            </div>
            <BoutonLien href={`/contacts/nouveau?appelFlunter=${encodeURIComponent(ligne.id)}`} variante="principal" taille="sm">
              <UserPlus aria-hidden className="size-3.5" />
              Créer le contact
            </BoutonLien>
            <Bouton
              type="button"
              taille="sm"
              disabled={enCours}
              onClick={() =>
                demarrer(async () => {
                  const resultat = await ignorerAppelFlunter(ligne.id);
                  setMessage(resultat.succes ? null : resultat.message);
                })
              }
            >
              Ignorer
            </Bouton>
          </li>
        ))}
      </ul>
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
