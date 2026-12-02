"use client";

/**
 * Les six phrases d'accroche, communes au groupe (décision de Louis du
 * 02/12/2026). Chacune ne sort dans le mode appel que si son appui existe ;
 * ses repères sont remplis par des faits du CRM, jamais par une IA.
 */

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Bouton, ZoneTexte } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { REPERES_ACCROCHE, type ModelesAccroche } from "@/lib/aide-appel";
import { modifierModelesAccroche } from "@/app/administration/aide-appel/actions";
import type { ResultatAction } from "@/lib/validations";

const LIBELLES: Record<keyof ModelesAccroche, { titre: string; quand: string }> = {
  phraseMission: { titre: "Un consultant y est en mission", quand: "Mission en cours chez le compte appelé, visible de qui appelle." },
  phraseRencontre: { titre: "Un collègue rencontré", quand: "Un rendez-vous réalisé ces 90 derniers jours avec un autre contact du groupe." },
  phraseSignal: { titre: "Un signal", quand: "Un signal du radar sur le groupe, ces 90 derniers jours." },
  phraseReference: { titre: "Un client du même secteur", quand: "Nommé s'il est « référence citable », sinon « un acteur de votre secteur »." },
  phraseHistorique: { titre: "Déjà client", quand: "Le compte ou son groupe est client." },
  phraseGenerique: { titre: "Question d'ouverture", quand: "Seulement quand aucune autre phrase n'a d'appui." },
};

export function FormulairePhrases({ modeles }: { modeles: ModelesAccroche }) {
  const [etat, action, enCours] = useActionState<ResultatAction | null, FormData>(modifierModelesAccroche, null);
  const valeur = (champ: keyof ModelesAccroche) => (etat && !etat.succes ? (etat.valeurs?.[champ] ?? modeles[champ]) : modeles[champ]);
  const erreur = (champ: string) => (etat && !etat.succes ? etat.erreurs?.[champ]?.[0] : undefined);

  return (
    <form action={action} className="flex flex-col gap-5 px-5 py-4">
      {(Object.keys(LIBELLES) as (keyof ModelesAccroche)[]).map((champ) => (
        <label key={champ} className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
          <span className="text-sm text-texte">{LIBELLES[champ].titre}</span>
          <span className="font-normal">{LIBELLES[champ].quand}</span>
          <ZoneTexte name={champ} rows={2} defaultValue={valeur(champ)} className="font-sans" />
          <span className="font-normal">Repères : {REPERES_ACCROCHE[champ].join(", ")}</span>
          {erreur(champ) ? <span className="font-normal text-danger">{erreur(champ)}</span> : null}
        </label>
      ))}
      {etat ? (
        <p role={etat.succes ? "status" : "alert"} className={cn("text-sm", etat.succes ? "text-succes" : "text-danger")}>
          {etat.message}
        </p>
      ) : null}
      <div>
        <Bouton type="submit" variante="principal" disabled={enCours}>
          {enCours ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Enregistrer les phrases
        </Bouton>
      </div>
    </form>
  );
}
