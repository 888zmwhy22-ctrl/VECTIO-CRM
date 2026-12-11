"use client";

/**
 * « Nouvelle liste depuis cette sélection » (décision de Louis du 11/12/2026).
 * Les critères en cours deviennent une liste, figée à l'instant de la
 * création : on ne demande que son nom. Le compte rendu dit combien sont
 * entrés et NOMME chaque contact écarté, avec sa raison (opposé, client,
 * suivi par un collègue…) — c'est le service qui décide, jamais l'écran.
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import { ListPlus, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { creerListeDepuisSelection } from "./actions";

type Resultat = Awaited<ReturnType<typeof creerListeDepuisSelection>>;

export function ListeDepuisSelection({
  requete,
  depuis = "appel",
}: {
  requete: string;
  /** Le Mode appel (sa sélection) ou l'onglet Contacts de Comptes & contacts (ses filtres). */
  depuis?: "appel" | "contacts";
}) {
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<Resultat | null>(null);

  const creer = () =>
    demarrer(async () => {
      const reponse = await creerListeDepuisSelection(nom, requete, depuis);
      setResultat(reponse);
      if (reponse.succes) {
        setOuvert(false);
        setNom("");
      }
    });

  return (
    <div className="flex flex-col gap-2" data-liste-depuis-selection="">
      {ouvert ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(evenement) => {
            evenement.preventDefault();
            if (!enCours) creer();
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
            Nom de la nouvelle liste
            <input
              value={nom}
              onChange={(evenement) => setNom(evenement.target.value)}
              required
              autoFocus
              maxLength={120}
              placeholder="Décideurs Data · IDF"
              className="h-9 w-[16rem] rounded-lg border border-bordure bg-surface-basse px-3 text-sm font-normal text-texte placeholder:text-texte-faible focus:border-marque focus:outline-none"
            />
          </label>
          <Bouton type="submit" variante="principal" taille="sm" className="h-9" disabled={enCours || nom.trim() === ""} aria-busy={enCours}>
            {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {enCours ? "Création…" : "Créer la liste"}
          </Bouton>
          <Bouton type="button" variante="fantome" taille="sm" className="h-9" disabled={enCours} onClick={() => setOuvert(false)}>
            Annuler
          </Bouton>
        </form>
      ) : (
        <Bouton
          type="button"
          variante="secondaire"
          taille="sm"
          onClick={() => {
            setResultat(null);
            setOuvert(true);
          }}
        >
          <ListPlus aria-hidden className="size-4" />
          {depuis === "contacts" ? "Nouvelle liste avec ces filtres" : "Nouvelle liste depuis cette sélection"}
        </Bouton>
      )}

      {resultat ? (
        resultat.succes ? (
          <div role="status" className="space-y-2 text-sm text-texte-doux" data-bilan-liste-selection={resultat.bilan.ajoutes}>
            <p>
              Liste{" "}
              <Link href={`/listes/${resultat.bilan.liste.id}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
                « {resultat.bilan.liste.nom} »
              </Link>{" "}
              créée · <strong className="text-texte">{resultat.bilan.ajoutes}</strong> contact(s) ajouté(s)
              {resultat.bilan.ecartes.length > 0 ? ` · ${resultat.bilan.ecartes.length} écarté(s) :` : "."}
            </p>
            {resultat.bilan.ecartes.length > 0 ? (
              <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-bordure bg-surface-basse px-4 py-3">
                {resultat.bilan.ecartes.slice(0, 50).map((ecarte) => (
                  <li key={ecarte.contactId} className="text-xs leading-relaxed" data-ecarte-liste-selection="">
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
