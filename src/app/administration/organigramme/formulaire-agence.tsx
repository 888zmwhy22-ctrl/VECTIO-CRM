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
import { Bouton, Champ, Selecteur } from "@/components/ui/primitives";
import { ENTITES } from "@/lib/entite";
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
}: {
  agence?: AgenceAffichee;
  responsables: OptionSimple[];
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
      <Selecteur
        name="entite"
        defaultValue={agence?.entite}
        aria-label="Entité"
        className="h-8 w-48 text-xs"
      >
        {ENTITES.map((entite) => (
          <option key={entite.valeur} value={entite.valeur}>
            {entite.libelle}
          </option>
        ))}
      </Selecteur>
      <Selecteur
        name="responsableId"
        defaultValue={agence?.responsableId ?? ""}
        aria-label="Responsable de l'agence"
        className="h-8 w-56 text-xs"
      >
        <option value="">Responsable à nommer</option>
        {responsables.map((responsable) => (
          <option key={responsable.id} value={responsable.id}>
            {responsable.libelle}
          </option>
        ))}
      </Selecteur>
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
