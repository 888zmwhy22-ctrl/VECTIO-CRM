"use client";

/**
 * Le modèle de l'email d'information RGPD (lot 10e), tel que le COSMIC
 * FOUNDER le reformule. Le service refuse un texte sans {{source}} ni
 * {{contact}} : ce sont les deux mentions que l'article 14 ne laisse pas
 * omettre, et les deux qu'on oublierait en réécrivant.
 */

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Bouton, Champ, ZoneTexte } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { modifierModeleInformation } from "@/app/administration/rgpd/actions";
import type { ResultatAction } from "@/lib/validations";

export function ModeleInformation({
  objet,
  corps,
  contactRgpd,
}: {
  objet: string;
  corps: string;
  contactRgpd: string | null;
}) {
  const [etat, action, enCours] = useActionState<ResultatAction | null, FormData>(modifierModeleInformation, null);
  const valeur = (champ: string, defaut: string) => (etat && !etat.succes ? (etat.valeurs?.[champ] ?? defaut) : defaut);
  const erreur = (champ: string) => (etat && !etat.succes ? etat.erreurs?.[champ]?.[0] : undefined);

  return (
    <form action={action} className="flex flex-col gap-4 px-5 py-4">
      <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
        Adresse où exercer ses droits
        <Champ name="contactRgpd" type="email" defaultValue={valeur("contactRgpd", contactRgpd ?? "")} placeholder="rgpd@…" />
        {erreur("contactRgpd") ? <span className="font-normal text-danger">{erreur("contactRgpd")}</span> : null}
        {!contactRgpd ? (
          <span className="font-normal text-attention">Tant qu&apos;elle est vide, aucun email d&apos;information ne peut partir.</span>
        ) : null}
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
        Objet
        <Champ name="objet" defaultValue={valeur("objet", objet)} />
        {erreur("objet") ? <span className="font-normal text-danger">{erreur("objet")}</span> : null}
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold text-texte-doux">
        Texte
        <ZoneTexte name="corps" rows={16} defaultValue={valeur("corps", corps)} className="font-sans" />
        {erreur("corps") ? <span className="font-normal text-danger">{erreur("corps")}</span> : null}
        <span className="font-normal">
          Repères remplacés à l&apos;envoi : {"{{prenom}}"}, {"{{nom}}"}, {"{{source}}"}, {"{{duree}}"}, {"{{contact}}"},{" "}
          {"{{expediteur}}"}.
        </span>
      </label>
      {etat ? (
        <p role={etat.succes ? "status" : "alert"} className={cn("text-sm", etat.succes ? "text-succes" : "text-danger")}>
          {etat.message}
        </p>
      ) : null}
      <div>
        <Bouton type="submit" variante="principal" disabled={enCours}>
          {enCours ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Enregistrer le modèle
        </Bouton>
      </div>
    </form>
  );
}
