"use client";

/**
 * Les trois lignes « Nouveautés » de la version en ligne. Une ligne au moins ;
 * les lignes vides sont tassées vers le haut par le service.
 */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { LONGUEUR_MAX_LIGNE_NOUVEAUTE } from "@/lib/validations";
import { enregistrerNouveautes } from "@/app/administration/nouveautes/actions";

export function FormulaireNouveautes({
  version,
  lignes,
}: {
  version: string;
  /** Les lignes déjà écrites pour cette version, pour les corriger. */
  lignes: string[];
}) {
  const [resultat, agir] = useActionState(enregistrerNouveautes, null);
  const erreurs = resultat?.succes === false ? resultat.erreurs : undefined;

  return (
    <form action={agir} className="space-y-5 px-6 py-5">
      <input type="hidden" name="version" value={version} />
      {[1, 2, 3].map((rang) => (
        <ChampFormulaire
          key={rang}
          id={`ligne${rang}`}
          libelle={`Ligne ${rang}`}
          aide={rang === 1 ? `Une phrase courte : ${LONGUEUR_MAX_LIGNE_NOUVEAUTE} caractères au plus.` : undefined}
          erreurs={erreurs?.[`ligne${rang}`]}
        >
          <Champ
            id={`ligne${rang}`}
            name={`ligne${rang}`}
            defaultValue={lignes[rang - 1] ?? ""}
            maxLength={LONGUEUR_MAX_LIGNE_NOUVEAUTE}
          />
        </ChampFormulaire>
      ))}

      {resultat?.succes === false ? (
        <p role="alert" className="text-xs text-danger">
          {resultat.message}
        </p>
      ) : null}
      {resultat?.succes ? (
        <p className="flex items-center gap-1.5 text-xs text-succes">
          <Check className="size-3.5" />
          Enregistré : chacun verra la bannière à sa prochaine page.
        </p>
      ) : null}

      <BoutonEnregistrer />
    </form>
  );
}

function BoutonEnregistrer() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {pending ? "Enregistrement…" : "Enregistrer les nouveautés"}
    </Bouton>
  );
}
