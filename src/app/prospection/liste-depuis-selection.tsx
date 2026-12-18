"use client";

/**
 * « Nouvelle liste depuis cette sélection » (décision de Louis du 11/12/2026).
 * Les critères en cours deviennent une liste, figée à l'instant de la
 * création : on donne son nom et l'on coche ce qu'elle écarte (18/12/2026 :
 * le CRM ne refuse rien tout seul, seule l'opposition est toujours exclue).
 * Le compte rendu NOMME chaque écarté, avec sa raison, et « Ajouter quand
 * même » fait entrer d'un clic ceux qu'une case a écartés.
 */

import { useState, useTransition } from "react";
import { ListPlus, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { FILTRES_COMPOSITION_PAR_DEFAUT } from "@/lib/filtres-composition";
import { creerListeDepuisSelection } from "./actions";
import { BilanComposition, CasesComposition } from "./composition-liste";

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
  const [filtres, setFiltres] = useState(FILTRES_COMPOSITION_PAR_DEFAUT);
  const [enCours, demarrer] = useTransition();
  const [resultat, setResultat] = useState<Resultat | null>(null);

  const creer = () =>
    demarrer(async () => {
      const reponse = await creerListeDepuisSelection(nom, requete, depuis, filtres);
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
          <div className="basis-full">
            <CasesComposition filtres={filtres} changer={setFiltres} desactive={enCours} />
          </div>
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
          <BilanComposition
            key={resultat.bilan.liste.id}
            liste={resultat.bilan.liste}
            ajoutes={resultat.bilan.ajoutes}
            ecartes={resultat.bilan.ecartes}
            entete="Liste créée"
          />
        ) : (
          <p role="alert" className="text-sm text-danger">
            {resultat.message}
          </p>
        )
      ) : null}
    </div>
  );
}
