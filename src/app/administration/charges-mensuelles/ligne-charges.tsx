"use client";

/**
 * Un mois de charges d'une société : deux champs (décision de Louis). Un mois
 * vide PROPOSE les montants du précédent, marqués « repris » : rien n'est
 * écrit tant qu'on n'a pas enregistré.
 */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { enregistrerChargesAction } from "@/app/administration/charges-mensuelles/actions";

const versSaisie = (centimes: number | null) => (centimes === null ? "" : String(centimes / 100).replace(".", ","));

function Envoyer() {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" taille="sm" disabled={pending}>
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : null}
      Enregistrer
    </Bouton>
  );
}

export function LigneCharges({
  entite,
  mois,
  libelleMois,
  chargesExploitationCentimes,
  amortissementsCentimes,
  reprise,
  premiere,
  lectureSeule,
}: {
  entite: string;
  mois: string;
  libelleMois: string;
  chargesExploitationCentimes: number | null;
  amortissementsCentimes: number | null;
  reprise: boolean;
  premiere: boolean;
  /** Sans `SAISIR_FINANCE`, ou en « voir comme » : les montants se lisent, rien ne s'écrit. */
  lectureSeule: boolean;
}) {
  const [etat, envoyer] = useActionState(enregistrerChargesAction, null);
  if (lectureSeule) {
    const lu = (centimes: number | null) =>
      reprise || centimes === null ? "—" : `${(centimes / 100).toLocaleString("fr-FR")} €`;
    return (
      <div className="grid items-start gap-3 px-5 py-3 text-sm sm:grid-cols-[9rem_1fr_1fr]" data-charges-lecture={mois}>
        <div className="font-medium text-texte">{libelleMois}</div>
        <div className="text-texte-doux">
          Charges d&apos;exploitation : <span className="text-texte tabular-nums">{lu(chargesExploitationCentimes)}</span>
        </div>
        <div className="text-texte-doux">
          Amortissements : <span className="text-texte tabular-nums">{lu(amortissementsCentimes)}</span>
        </div>
      </div>
    );
  }
  const valeur = (nom: string, defaut: number | null) =>
    (etat && !etat.succes ? etat.valeurs?.[nom] : undefined) ?? versSaisie(defaut);
  const aRepris = reprise && !etat?.succes && (chargesExploitationCentimes !== null || amortissementsCentimes !== null);
  return (
    <form action={envoyer} className="grid items-start gap-3 px-5 py-3 sm:grid-cols-[9rem_1fr_1fr_8rem]">
      <input type="hidden" name="entite" value={entite} />
      <input type="hidden" name="mois" value={mois} />
      <div className="pt-2 text-sm font-medium text-texte">
        {libelleMois}
        {aRepris ? <span className="mt-1 block text-xs font-normal text-marque-texte">repris du mois précédent, à confirmer</span> : null}
      </div>
      <label className="block text-xs text-texte-doux">
        Charges d&apos;exploitation (€)
        <Champ name="chargesExploitation" inputMode="decimal" defaultValue={valeur("chargesExploitation", chargesExploitationCentimes)} className="mt-1" />
        {premiere ? (
          <span className="mt-1 block">loyer, salaires des permanents et des associés, outils, honoraires, autres</span>
        ) : null}
      </label>
      <label className="block text-xs text-texte-doux">
        Amortissements (€)
        <Champ name="amortissements" inputMode="decimal" defaultValue={valeur("amortissements", amortissementsCentimes)} className="mt-1" />
      </label>
      <div className="flex flex-col items-start gap-1 pt-5">
        <Envoyer />
        {etat?.succes ? <span className="text-xs text-succes">{etat.message}</span> : null}
        {etat && !etat.succes ? (
          <span role="alert" className="text-xs text-danger">
            {etat.message}
          </span>
        ) : null}
      </div>
    </form>
  );
}
