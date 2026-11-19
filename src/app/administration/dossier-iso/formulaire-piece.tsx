"use client";

/** Ajouter une pièce tenue hors du CRM : l'exigence, son nom, où la trouver, sa dernière révision. */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2 } from "lucide-react";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { Bouton, Champ } from "@/components/ui/primitives";
import { enregistrerPiece } from "@/app/administration/dossier-iso/actions";

export function FormulairePiece() {
  const [resultat, agir] = useActionState(enregistrerPiece, null);
  const echec = resultat && !resultat.succes ? resultat : null;
  return (
    <form action={agir} className="grid gap-4 border-t border-bordure px-5 py-5 sm:grid-cols-[8rem_1fr_1fr_10rem_auto] sm:items-end">
      <ChampFormulaire id="exigence" libelle="Exigence" obligatoire erreurs={echec?.erreurs?.exigence}>
        <Champ id="exigence" name="exigence" maxLength={20} placeholder="5.2" required />
      </ChampFormulaire>
      <ChampFormulaire id="libelle-piece" libelle="Pièce" obligatoire erreurs={echec?.erreurs?.libelle}>
        <Champ id="libelle-piece" name="libelle" maxLength={200} placeholder="Politique qualité signée" required />
      </ChampFormulaire>
      <ChampFormulaire id="emplacement" libelle="Où la trouver" obligatoire erreurs={echec?.erreurs?.emplacement}>
        <Champ id="emplacement" name="emplacement" maxLength={500} placeholder="SharePoint › Qualité › Politique" required />
      </ChampFormulaire>
      <ChampFormulaire id="revisionLe" libelle="Révisée le" erreurs={echec?.erreurs?.revisionLe}>
        <Champ id="revisionLe" name="revisionLe" type="date" />
      </ChampFormulaire>
      <Envoi />
      {echec ? (
        <p role="alert" className="text-sm text-danger sm:col-span-5">
          {echec.message}
        </p>
      ) : null}
      {resultat?.succes ? (
        <p className="flex items-center gap-2 text-sm text-succes sm:col-span-5">
          <Check className="size-4" />
          Pièce ajoutée.
        </p>
      ) : null}
    </form>
  );
}

function Envoi() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      Ajouter
    </Bouton>
  );
}
