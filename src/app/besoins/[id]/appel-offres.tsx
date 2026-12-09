"use client";

/**
 * La suite d'un appel d'offres, sur la fiche du besoin (09/12/2026) :
 * répondu (oui / non, et quand), puis gagné ou perdu. Le service décide
 * (`enregistrerAppelOffres`) ; « gagné / perdu » n'existe qu'après « répondu ».
 */

import { useActionState, useState } from "react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { REPONSES_AO, RESULTATS_AO } from "@/lib/referentiels";
import type { ResultatAction } from "@/lib/validations";

function pourChampDate(date: Date | null): string {
  if (!date) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function AppelOffresBesoin({
  action,
  aoReponse,
  aoReponseLe,
  aoResultat,
}: {
  action: (etat: ResultatAction | null, donnees: FormData) => Promise<ResultatAction>;
  aoReponse: string | null;
  aoReponseLe: Date | null;
  aoResultat: string | null;
}) {
  const [etat, envoyer, enCours] = useActionState(action, null);
  const [reponse, setReponse] = useState(aoReponse ?? "");
  return (
    <form action={envoyer} className="space-y-3 px-5 py-4" data-appel-offres>
      {etat?.succes === false ? <AlerteFormulaire message={etat.message} erreurs={etat.erreurs} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-xs font-medium text-texte-doux">
          Réponse
          <ListeChoix
            id="aoReponse"
            name="aoReponse"
            options={REPONSES_AO}
            valeur={reponse}
            surChangement={setReponse}
            libelleVide="Pas encore"
          />
        </label>
        {reponse === "OUI" ? (
          <>
            <label className="space-y-1 text-xs font-medium text-texte-doux">
              Répondu le
              <Champ name="aoReponseLe" type="date" defaultValue={pourChampDate(aoReponseLe)} />
            </label>
            <label className="space-y-1 text-xs font-medium text-texte-doux">
              Issue
              <ListeChoix id="aoResultat" name="aoResultat" options={RESULTATS_AO} valeurInitiale={aoResultat ?? ""} libelleVide="En attente" />
            </label>
          </>
        ) : null}
      </div>
      <div className="flex justify-end">
        <Bouton type="submit" variante="secondaire" disabled={enCours}>
          {enCours ? "Enregistrement…" : "Enregistrer"}
        </Bouton>
      </div>
    </form>
  );
}
