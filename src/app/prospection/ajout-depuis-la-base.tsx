"use client";

/**
 * « Ajouter ces N contacts à la liste » (décision de Louis du 11/12/2026) :
 * depuis la page d'une liste, « Ajouter depuis la base » ouvre l'onglet
 * Contacts de Comptes & contacts avec ses filtres ; ce bouton remplit la
 * liste avec tout ce que la vue montre. C'est le service qui décide qui entre
 * (opposés et archivés écartés, nommés ; déjà présents comptés à part).
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import { ListPlus, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ajouterALaListeDepuisContacts } from "./actions";

type Resultat = Awaited<ReturnType<typeof ajouterALaListeDepuisContacts>>;

export function AjoutDepuisLaBase({
  liste,
  requete,
  nombre,
}: {
  liste: { id: string; nom: string };
  requete: string;
  /** Ce que la vue montre : le service relit la même sélection. */
  nombre: number;
}) {
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<Resultat | null>(null);

  return (
    <div className="flex flex-col gap-2" data-ajout-depuis-la-base={liste.id}>
      <Bouton
        type="button"
        variante="principal"
        taille="sm"
        disabled={enCours || nombre === 0}
        aria-busy={enCours}
        onClick={() =>
          demarrer(async () => {
            setResultat(await ajouterALaListeDepuisContacts(liste.id, requete));
          })
        }
      >
        {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <ListPlus aria-hidden className="size-4" />}
        {enCours ? "Ajout…" : `Ajouter ces ${nombre.toLocaleString("fr-FR")} contacts à la liste`}
      </Bouton>

      {resultat ? (
        resultat.succes ? (
          <div
            role="status"
            className="space-y-2 text-sm text-texte-doux"
            data-bilan-ajout-base={resultat.bilan.ajoutes}
            data-deja-presents={resultat.bilan.dejaPresents}
          >
            <p>
              <strong className="text-texte">{resultat.bilan.ajoutes}</strong> ajouté(s) à{" "}
              <Link href={`/listes/${resultat.bilan.liste.id}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                « {resultat.bilan.liste.nom} »
              </Link>
              {` · ${resultat.bilan.dejaPresents} déjà présent(s)`}
              {resultat.bilan.ecartes.length > 0 ? ` · ${resultat.bilan.ecartes.length} écarté(s) :` : "."}
            </p>
            {resultat.bilan.ecartes.length > 0 ? (
              <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-bordure bg-surface-basse px-4 py-3">
                {resultat.bilan.ecartes.slice(0, 50).map((ecarte) => (
                  <li key={ecarte.contactId} className="text-xs leading-relaxed" data-ecarte-ajout-base="">
                    <span className="font-semibold text-texte">{ecarte.nom}</span> — {ecarte.raison}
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
