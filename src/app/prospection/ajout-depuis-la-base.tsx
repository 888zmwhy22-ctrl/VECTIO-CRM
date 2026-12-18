"use client";

/**
 * « Ajouter ces N contacts à la liste » (décision de Louis du 11/12/2026) :
 * depuis la page d'une liste, « Ajouter depuis la base » ouvre l'onglet
 * Contacts de Comptes & contacts avec ses filtres ; ce bouton remplit la
 * liste avec tout ce que la vue montre, moins ce que les cases écartent
 * (18/12/2026 : seule l'opposition est toujours exclue). C'est le service qui
 * décide qui entre ; chaque écarté est nommé, déjà présents comptés à part.
 */

import { useState, useTransition } from "react";
import { ListPlus, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { FILTRES_COMPOSITION_PAR_DEFAUT } from "@/lib/filtres-composition";
import { ajouterALaListeDepuisContacts } from "./actions";
import { BilanComposition, CasesComposition } from "./composition-liste";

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
  const [filtres, setFiltres] = useState(FILTRES_COMPOSITION_PAR_DEFAUT);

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
            setResultat(await ajouterALaListeDepuisContacts(liste.id, requete, filtres));
          })
        }
      >
        {enCours ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <ListPlus aria-hidden className="size-4" />}
        {enCours ? "Ajout…" : `Ajouter ces ${nombre.toLocaleString("fr-FR")} contacts à la liste`}
      </Bouton>
      <CasesComposition filtres={filtres} changer={setFiltres} desactive={enCours} />

      {resultat ? (
        resultat.succes ? (
          <div data-bilan-ajout-base={resultat.bilan.ajoutes} data-deja-presents={resultat.bilan.dejaPresents}>
            <BilanComposition
              key={`${resultat.bilan.ajoutes}-${resultat.bilan.ecartes.length}-${resultat.bilan.dejaPresents}`}
              liste={resultat.bilan.liste}
              ajoutes={resultat.bilan.ajoutes}
              ecartes={resultat.bilan.ecartes}
              entete="Ajout terminé"
              dejaPresents={resultat.bilan.dejaPresents}
            />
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
