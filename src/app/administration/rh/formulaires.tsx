"use client";

/** Les deux formulaires des réglages RH : délais légaux et modèle de bilan. */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Loader2 } from "lucide-react";
import { ChampFormulaire } from "@/components/ui/champ-formulaire";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import type { DelaisEntretien } from "@/lib/entretiens-parcours";
import type { ResultatAction } from "@/lib/validations";
import { modifierDelais, publierModele } from "@/app/rh/actions";

const CHAMPS: { cle: keyof DelaisEntretien; libelle: string; aide: string; min: number; max: number }[] = [
  { cle: "delaiPremierEntretienMois", libelle: "Premier entretien", aide: "En mois après la date d'entrée (R3).", min: 1, max: 48 },
  { cle: "periodiciteEntretienMois", libelle: "Entretiens suivants", aide: "Tous les … mois après le dernier tenu (R4).", min: 6, max: 96 },
  { cle: "periodiciteEtatDesLieuxMois", libelle: "État des lieux récapitulatif", aide: "Tous les … mois d'ancienneté (R5).", min: 24, max: 180 },
  { cle: "alerteEntretienAvantMois", libelle: "Alerte au responsable", aide: "… mois avant l'échéance, dans Ma journée (R9).", min: 0, max: 12 },
];

function Etat({ resultat, ok }: { resultat: ResultatAction | null; ok: string }) {
  if (!resultat) return null;
  return resultat.succes ? (
    <p className="flex items-center gap-2 text-sm text-succes">
      <Check className="size-4" />
      {ok}
    </p>
  ) : (
    <p role="alert" className="text-sm text-danger">
      {resultat.message}
    </p>
  );
}

function Envoi({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <Bouton type="submit" variante="principal" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {libelle}
    </Bouton>
  );
}

export function FormulaireDelais({ delais, modifiable }: { delais: DelaisEntretien; modifiable: boolean }) {
  const [resultat, agir] = useActionState(modifierDelais, null);
  const echec = resultat && !resultat.succes ? resultat : null;
  return (
    <form action={agir} className="space-y-5 px-5 py-5">
      <div className="grid gap-5 sm:grid-cols-2">
        {CHAMPS.map((champ) => (
          <ChampFormulaire key={champ.cle} id={champ.cle} libelle={champ.libelle} aide={champ.aide} obligatoire erreurs={echec?.erreurs?.[champ.cle]}>
            <Champ id={champ.cle} name={champ.cle} type="number" min={champ.min} max={champ.max} defaultValue={echec?.valeurs?.[champ.cle] ?? String(delais[champ.cle])} disabled={!modifiable} required />
          </ChampFormulaire>
        ))}
      </div>
      <Etat resultat={resultat} ok="Délais enregistrés." />
      {modifiable ? <Envoi libelle="Enregistrer" /> : null}
    </form>
  );
}

export function FormulaireModele({ initial }: { initial: string }) {
  const [resultat, agir] = useActionState(publierModele, null);
  const echec = resultat && !resultat.succes ? resultat : null;
  return (
    <form action={agir} className="space-y-4 border-t border-bordure px-5 py-5">
      <ChampFormulaire
        id="rubriques"
        libelle="Nouvelle version"
        aide="Une rubrique par ligne : « [R] » écrite par le responsable, « [C] » par le collaborateur ; une étoile la rend facultative (« [C*] ») ; une aide après « : »."
        erreurs={echec?.erreurs?.rubriques}
      >
        <ZoneTexte id="rubriques" name="rubriques" rows={7} defaultValue={echec?.valeurs?.rubriques ?? initial} required />
      </ChampFormulaire>
      <Etat resultat={resultat} ok="Nouvelle version publiée." />
      <Envoi libelle="Publier la nouvelle version" />
    </form>
  );
}
