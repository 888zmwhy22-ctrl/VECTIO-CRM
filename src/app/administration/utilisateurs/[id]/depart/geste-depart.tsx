"use client";

/**
 * =============================================================================
 *  Un geste de départ : supprimer, organiser un départ, anonymiser
 * =============================================================================
 *  Un seul composant pour les trois, parce qu'ils se confirment de la même
 *  façon : en retapant le nom. On veut s'assurer que la personne sait QUI elle
 *  touche — un bouton « Êtes-vous sûr ? » se clique sans lire.
 *
 *  Le bouton reste actif tant que le nom ne correspond pas : le refus vient du
 *  SERVICE, qui seul fait autorité (règle 3), et son message dit quoi taper.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import type { OptionSimple } from "@/lib/options-formulaire";
import { ListeManques } from "@/components/manques/liste-manques";
import type { ManqueAffiche } from "@/lib/manques";
import {
  anonymiser,
  organiserLeDepart,
  supprimer,
} from "@/app/administration/utilisateurs/actions";

type Geste = "supprimer" | "depart" | "anonymiser";

const ACTIONS = { supprimer, depart: organiserLeDepart, anonymiser } as const;

const LIBELLES: Record<Geste, string> = {
  supprimer: "Supprimer définitivement",
  depart: "Réattribuer puis désactiver",
  anonymiser: "Anonymiser",
};

export function GesteDepart({
  id,
  geste,
  nomAConfirmer,
  repreneurs = [],
}: {
  id: string;
  geste: Geste;
  nomAConfirmer: string;
  /** Le départ seulement : qui reprend tout ce que la personne porte. */
  repreneurs?: OptionSimple[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [manques, setManques] = useState<ManqueAffiche[]>([]);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setManques([]);
    demarrerTransition(async () => {
      const resultat = await ACTIONS[geste](id, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        setManques(resultat.manques ?? []);
        return;
      }
      // Une fiche supprimée n'a plus d'écran : on revient à la liste. Après un
      // départ ou une anonymisation, la liste des désactivés montre le
      // résultat.
      router.push(
        geste === "supprimer"
          ? "/administration/utilisateurs"
          : "/administration/utilisateurs?etat=desactives",
      );
    });
  }

  return (
    <form action={soumettre} className="space-y-4">
      {geste === "depart" ? (
        <ChampFormulaire
          id={`${geste}-repreneur`}
          libelle="Qui reprend"
          obligatoire
          aide="Une seule personne reprend tout ; elle pourra redistribuer ensuite depuis l'organigramme."
        >
          <ListeChoix
            id={`${geste}-repreneur`}
            name="versId"
            options={optionsDeFiches(repreneurs)}
            valeurInitiale=""
            libelleVide="Choisir…"
            messageVide="Personne d'autre n'est en poste."
          />
        </ChampFormulaire>
      ) : null}

      <ChampFormulaire
        id={`${geste}-confirmation`}
        libelle={`Pour confirmer, tapez « ${nomAConfirmer} »`}
        obligatoire
      >
        <Champ
          id={`${geste}-confirmation`}
          name="confirmation"
          autoComplete="off"
          placeholder={nomAConfirmer}
          required
        />
      </ChampFormulaire>

      <div className="flex flex-wrap items-center gap-3">
        <Bouton type="submit" variante="danger" disabled={enCours}>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
          {LIBELLES[geste]}
        </Bouton>
        {erreur ? (
          <p role="alert" className="text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
      {manques.length > 0 ? (
        <ListeManques titre="D'abord :" manques={manques} cleAction={`depart-${geste}`} surLeve={() => undefined} />
      ) : null}
    </form>
  );
}
