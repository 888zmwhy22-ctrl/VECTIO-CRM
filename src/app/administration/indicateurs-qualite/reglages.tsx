"use client";

/**
 * Les réglages d'un indicateur MGT-TAB-001 : cible, fréquence, pilote,
 * commentaire / action. Une ligne, un formulaire ; le service
 * (`modifierReglageIndicateur`, `QUALITE_PILOTER`) vérifie et journalise.
 */

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { reglerDelais, reglerIndicateur } from "@/app/qualite/indicateurs/actions";
import { FREQUENCES_INDICATEUR } from "@/lib/indicateurs-mgt";

type Option = { valeur: string; libelle: string };

export function ReglageIndicateur({
  code,
  libelle,
  unite,
  sens,
  cible,
  frequence,
  piloteId,
  commentaire,
  personnes,
}: {
  code: string;
  libelle: string;
  unite: string;
  sens: string;
  cible: string;
  frequence: string;
  piloteId: string | null;
  commentaire: string | null;
  personnes: Option[];
}) {
  const [etat, envoyer, enCours] = useActionState(reglerIndicateur, null);
  const erreur = etat?.succes === false ? (etat.erreurs ? Object.values(etat.erreurs).flat()[0] : null) ?? etat.message : null;
  return (
    <form action={envoyer} className="grid items-start gap-3 px-5 py-3 lg:grid-cols-[minmax(0,2fr)_8rem_12rem_12rem_minmax(0,2fr)_auto]" data-reglage-indicateur={code}>
      <input type="hidden" name="code" value={code} />
      <div className="text-sm">
        <p className="font-medium text-texte">{libelle}</p>
        <p className="text-xs text-texte-doux">
          {code} · {sens === ">=" ? "au moins" : "au plus"} · {unite}
        </p>
        {erreur ? <p className="text-xs text-danger">{erreur}</p> : null}
        {etat?.succes ? <p className="text-xs text-texte-doux">Enregistré.</p> : null}
      </div>
      <Champ name="cible" aria-label={`Cible ${code}`} defaultValue={cible} inputMode="decimal" placeholder="Cible" />
      <ListeChoix id={`frequence-${code}`} name="frequence" aria-label={`Fréquence ${code}`} options={FREQUENCES_INDICATEUR} valeurInitiale={frequence} />
      <ListeChoix id={`pilote-${code}`} name="piloteId" aria-label={`Pilote ${code}`} options={personnes} valeurInitiale={piloteId ?? ""} libelleVide="À désigner" />
      <Champ name="commentaire" aria-label={`Commentaire ${code}`} defaultValue={commentaire ?? ""} placeholder="Commentaire / action" maxLength={2000} />
      <Bouton type="submit" taille="sm" variante="secondaire" disabled={enCours}>
        {enCours ? "…" : "Enregistrer"}
      </Bouton>
    </form>
  );
}

export function ReglageDelais({ saisie, visite }: { saisie: number; visite: number }) {
  const [etat, envoyer, enCours] = useActionState(reglerDelais, null);
  return (
    <form action={envoyer} className="flex flex-wrap items-end gap-4 px-5 py-4" data-reglage-delais>
      <label className="space-y-1 text-sm text-texte">
        Saisie des chiffres du mois, jours après la fin du mois
        <Champ name="delaiSaisieIndicateursJours" type="number" min={0} max={31} defaultValue={saisie} className="w-28" />
      </label>
      <label className="space-y-1 text-sm text-texte">
        Alerte avant une visite médicale, en jours
        <Champ name="alerteVisiteMedicaleJours" type="number" min={0} max={365} defaultValue={visite} className="w-28" />
      </label>
      <Bouton type="submit" taille="sm" disabled={enCours}>
        Enregistrer
      </Bouton>
      {etat?.succes === false ? <p className="text-sm text-danger">{etat.message}</p> : null}
      {etat?.succes ? <p className="text-sm text-texte-doux">Enregistré.</p> : null}
    </form>
  );
}
