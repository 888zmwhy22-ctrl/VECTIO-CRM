"use client";

/**
 * « Terminer plusieurs listes » (décision de Louis du 16/12/2026), Founders
 * seulement : on coche, l'APERÇU dit combien de contacts seront libérés —
 * dans aucune autre liste active —, puis on confirme. Le service revérifie
 * tout ; une liste du CRM ou déjà terminée est nommée et ignorée.
 */

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { terminerListesEnMasse } from "@/app/listes/actions";
import type { BilanTerminaison } from "@/lib/services/listes-par-bm";

export function TerminerEnMasse({ listes }: { listes: { id: string; nom: string; bm: string }[] }) {
  const [cochees, setCochees] = useState<string[]>([]);
  const [apercu, setApercu] = useState<BilanTerminaison | null>(null);
  const [fait, setFait] = useState<BilanTerminaison | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function basculer(id: string) {
    setCochees((avant) => (avant.includes(id) ? avant.filter((x) => x !== id) : [...avant, id]));
    setApercu(null);
    setFait(null);
  }
  function agir(ecrire: boolean) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await terminerListesEnMasse(cochees, ecrire);
      if (!resultat.succes) return setErreur(resultat.message);
      if (ecrire) {
        setFait(resultat.donnees);
        setApercu(null);
        setCochees([]);
      } else setApercu(resultat.donnees);
    });
  }

  return (
    <details className="rounded-xl border border-bordure bg-surface p-4" data-terminer-en-masse>
      <summary className="cursor-pointer text-sm font-semibold">Terminer plusieurs listes</summary>
      <p className="mt-2 text-xs text-texte-faible">
        Une liste terminée n&apos;est plus active : ses contacts redeviennent libres pour une autre liste. Rien n&apos;est supprimé.
      </p>
      <ul className="mt-3 grid max-h-72 gap-1 overflow-auto sm:grid-cols-2">
        {listes.map((liste) => (
          <li key={liste.id}>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={cochees.includes(liste.id)} onChange={() => basculer(liste.id)} />
              <span>
                {liste.nom} <span className="text-texte-doux">— {liste.bm}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <Bouton onClick={() => agir(false)} disabled={enCours || cochees.length === 0} data-apercu-terminer>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
          Voir l&apos;aperçu ({cochees.length})
        </Bouton>
        {apercu && apercu.listes.length > 0 ? (
          <Bouton variante="danger" onClick={() => agir(true)} disabled={enCours} data-confirmer-terminer>
            Terminer {apercu.listes.length} liste(s)
          </Bouton>
        ) : null}
      </div>
      {apercu ? <Resume bilan={apercu} /> : null}
      {fait ? <Resume bilan={fait} /> : null}
      {erreur ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {erreur}
        </p>
      ) : null}
    </details>
  );
}

function Resume({ bilan }: { bilan: BilanTerminaison }) {
  const contacts = bilan.listes.reduce((somme, l) => somme + l.contacts, 0);
  return (
    <div className="mt-3 space-y-1 rounded-lg border border-bordure bg-fond p-3 text-sm" data-resume-terminaison>
      <p>
        {bilan.ecrit ? "Terminé : " : "Aperçu : "}
        {bilan.listes.length} liste(s), {contacts} appartenance(s) ;{" "}
        <strong data-contacts-liberes>{bilan.liberes}</strong> contact(s) {bilan.ecrit ? "libérés" : "seront libérés"} (dans aucune autre liste active).
      </p>
      {bilan.ignorees.length > 0 ? (
        <ul className="list-disc pl-5 text-texte-doux">
          {bilan.ignorees.map((l) => (
            <li key={l.id}>
              {l.nom} — ignorée : {l.raison}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
