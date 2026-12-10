"use client";

/**
 * « Envoyer à Flunter » (décisions de Louis du 08/12/2026) : la liste devient
 * la campagne d'appel de qui clique. Le compte rendu NOMME chaque contact qui
 * ne part pas, avec sa raison — opposé au démarchage ou sans numéro lisible
 * (règle 26 ; décision du 10/12/2026 : rien d'autre n'est écarté) —, et dit quand une panne a arrêté l'envoi en route.
 */

import { useState, useTransition } from "react";
import { Loader2, PhoneOutgoing } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { envoyerListeVersFlunter } from "@/app/listes/actions";
import { formaterDate } from "@/lib/utils";

type Resultat = Awaited<ReturnType<typeof envoyerListeVersFlunter>>;

export function EnvoiFlunter({ listeId, dernierEnvoiLe }: { listeId: string; dernierEnvoiLe: Date | null }) {
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<Resultat | null>(null);

  return (
    <div className="space-y-2" data-envoi-flunter="">
      <div className="flex flex-wrap items-center gap-2">
        <Bouton type="button" disabled={enCours} onClick={() => demarrer(async () => setResultat(await envoyerListeVersFlunter(listeId)))}>
          {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <PhoneOutgoing aria-hidden className="size-4" />}
          {dernierEnvoiLe ? "Renvoyer à Flunter" : "Envoyer à Flunter"}
        </Bouton>
        {dernierEnvoiLe ? <span className="text-xs text-texte-faible">Dernier envoi le {formaterDate(dernierEnvoiLe)}</span> : null}
      </div>
      {resultat ? (
        resultat.succes ? (
          <div role="status" className="space-y-2 text-sm text-texte-doux">
            <p>
              {resultat.bilan.campagneCreee ? "Campagne créée dans Flunter · " : ""}
              <strong className="text-texte">{resultat.bilan.ajoutes}</strong> contact(s) ajouté(s) · {resultat.bilan.dejaPresents} déjà
              présent(s) · {resultat.bilan.retires} retiré(s)
              {resultat.bilan.ecartes.length > 0 ? ` · ${resultat.bilan.ecartes.length} non envoyé(s) :` : "."}
            </p>
            <p data-flunter-contexte>
              {resultat.bilan.contextesEcrits > 0
                ? `Contexte CRM écrit sur ${resultat.bilan.contextesEcrits} contact(s) dans Flunter.`
                : "Aucun contexte CRM à écrire."}
              {resultat.bilan.champsCrees.length > 0 ? ` Champs créés dans Flunter : ${resultat.bilan.champsCrees.join(", ")}.` : ""}
              {resultat.bilan.messageContexte ? ` ${resultat.bilan.messageContexte}` : ""}
            </p>
            {resultat.bilan.interrompu ? (
              <p role="alert" className="text-sm text-attention">
                Flunter a arrêté l&apos;envoi en route. Ce qui est parti est gardé : renvoyez la liste dans quelques minutes.
              </p>
            ) : null}
            {resultat.bilan.ecartes.length > 0 ? (
              <ul className="space-y-1 rounded-lg border border-bordure bg-surface-basse px-4 py-3">
                {resultat.bilan.ecartes.slice(0, 50).map((ecarte, index) => (
                  <li key={index} className="text-xs leading-relaxed">
                    <span className="font-semibold text-texte">{ecarte.repere}</span> — {ecarte.motif}
                  </li>
                ))}
                {resultat.bilan.ecartes.length > 50 ? (
                  <li className="text-xs text-texte-faible">… et {resultat.bilan.ecartes.length - 50} autre(s).</li>
                ) : null}
              </ul>
            ) : null}
          </div>
        ) : (
          <p role="alert" className="text-sm text-danger">
            {resultat.message}
          </p>
        )
      ) : null}
    </div>
  );
}
