"use client";

/**
 * =============================================================================
 *  Une agence, créée ou corrigée sur place
 * =============================================================================
 *  Le même formulaire sert à créer et à modifier : sans `agence`, il crée.
 *  Deux composants pour deux cas presque identiques finiraient par diverger.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import type { OptionSimple } from "@/lib/options-formulaire";
import { enregistrerAgence } from "@/app/administration/organigramme/actions";

export type AgenceAffichee = {
  id: string;
  nom: string;
  entite: string;
  responsableId: string | null;
  actif: boolean;
};

export function FormulaireAgence({
  agence,
  responsables,
  societes,
}: {
  agence?: AgenceAffichee;
  responsables: OptionSimple[];
  /** Les sociétés du groupe, lues en base (lot 9d) : plus une liste en dur. */
  societes: { valeur: string; libelle: string }[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enregistre, setEnregistre] = useState(false);

  function soumettre(donnees: FormData) {
    setErreur(null);
    setEnregistre(false);

    demarrerTransition(async () => {
      const resultat = await enregistrerAgence(agence?.id ?? null, donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnregistre(true);
      router.refresh();
    });
  }

  return (
    <form action={soumettre} className="flex flex-wrap items-center gap-2">
      <Champ
        name="nom"
        defaultValue={agence?.nom}
        aria-label="Nom de l'agence"
        placeholder="Lyon"
        className="h-8 w-36 text-xs"
        required
      />
      <ListeChoix
        name="entite"
        options={societes}
        // La première société et non « rien » : un `<select>` sans option vide
        // retenait sa première ligne tout seul, et une agence se crée
        // forcément dans une société.
        valeurInitiale={agence?.entite ?? societes[0]?.valeur ?? ""}
        aria-label="Société"
        className="w-48"
      />
      <ListeChoix
        name="responsableId"
        options={optionsDeFiches(responsables)}
        valeurInitiale={agence?.responsableId ?? ""}
        libelleVide="Responsable à nommer"
        messageVide="Aucun collaborateur actif à nommer."
        aria-label="Responsable de l'agence"
        className="w-56"
      />
      <label className="flex items-center gap-1.5 text-xs text-texte-doux">
        <input
          type="checkbox"
          name="actif"
          defaultChecked={agence?.actif ?? true}
          className="size-3.5 accent-marque"
        />
        Ouverte
      </label>
      <Bouton type="submit" disabled={enCours} className="h-8 px-3 text-xs">
        {enCours ? (
          <Loader2 className="size-3 animate-spin" />
        ) : enregistre ? (
          <Check className="size-3" />
        ) : null}
        {agence ? "Enregistrer" : "Ajouter"}
      </Bouton>
      {erreur ? (
        <p role="alert" className="w-full text-[11px] text-danger">
          {erreur}
        </p>
      ) : null}
    </form>
  );
}
