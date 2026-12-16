"use client";

/**
 * Lot « Listes par BM » 3 : le bouton « Relire les appels de l'équipe » et les
 * appels dont l'auteur est à confirmer.
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { confirmerAuteur, ignorerAppel, relireAppelsDeLEquipe } from "@/app/administration/appels-equipe/actions";
import type { AppelAConfirmer, BilanEquipe } from "@/lib/services/flunter-equipe";

const dateHeure = (date: Date) =>
  new Date(date).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Paris" });

export function RelectureEquipe() {
  const [enCours, demarrer] = useTransition();
  const [bilan, setBilan] = useState<BilanEquipe | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  function relire() {
    setErreur(null);
    demarrer(async () => {
      const resultat = await relireAppelsDeLEquipe(2);
      if (resultat.succes) setBilan(resultat.donnees);
      else setErreur(resultat.message);
    });
  }
  return (
    <div className="flex flex-col gap-3 px-5 py-4" data-relecture-equipe="">
      <div>
        <Bouton onClick={relire} disabled={enCours}>
          {enCours ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          Relire les appels de l&apos;équipe
        </Bouton>
      </div>
      <p className="text-xs text-texte-faible">
        Les appels des deux derniers jours, de toute l&apos;équipe. Un appel déjà importé ne l&apos;est jamais deux fois.
      </p>
      {erreur ? <p role="alert" className="text-sm text-danger">{erreur}</p> : null}
      {bilan ? (
        <div role="status" className="text-sm text-texte" data-bilan-equipe="">
          <p>
            {bilan.consignes} appel(s) consigné(s) à leur auteur, {bilan.dejaConnus} déjà connu(s), {bilan.sansAuteur} à auteur à
            confirmer, {bilan.inconnus} vers un contact inconnu (gardés pour leur auteur).
            {bilan.oppositionsPosees > 0 ? ` ${bilan.oppositionsPosees} opposition(s) au démarchage posée(s).` : ""}
          </p>
          {bilan.ecartes.length > 0 ? (
            <ul className="mt-1 list-disc pl-5 text-texte-doux">
              {bilan.ecartes.map((e, i) => (
                <li key={i}>
                  {e.repere} : {e.motif}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function AppelsAConfirmer({ appels, choix }: { appels: AppelAConfirmer[]; choix: { id: string; libelle: string }[] }) {
  if (appels.length === 0) return <p className="px-5 py-4 text-sm text-texte-doux">Aucun appel n&apos;attend son auteur.</p>;
  return (
    <ul className="divide-y divide-bordure" data-appels-a-confirmer={appels.length}>
      {appels.map((appel) => (
        <LigneAppel key={appel.id} appel={appel} choix={choix} />
      ))}
    </ul>
  );
}

function LigneAppel({ appel, choix }: { appel: AppelAConfirmer; choix: { id: string; libelle: string }[] }) {
  const [enCours, demarrer] = useTransition();
  const [auteur, setAuteur] = useState("");
  const [memoriser, setMemoriser] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  function confirmer() {
    demarrer(async () => {
      const resultat = await confirmerAuteur(appel.id, auteur, memoriser);
      setMessage(resultat.succes ? null : resultat.message);
    });
  }
  function ignorer() {
    demarrer(async () => {
      const resultat = await ignorerAppel(appel.id);
      setMessage(resultat.succes ? null : resultat.message);
    });
  }
  return (
    <li className="flex flex-col gap-2 px-5 py-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{dateHeure(appel.le)}</span>
        <span className="text-texte-doux">par {appel.appelant} (Flunter)</span>
        <span>→</span>
        {appel.contact ? (
          <Link className="text-marque-texte underline-offset-2 hover:underline" href={`/contacts/${appel.contact.id}`}>
            {appel.contact.nom}
            {appel.contact.compte ? ` — ${appel.contact.compte}` : ""}
          </Link>
        ) : (
          <span className="text-texte-doux">numéro partagé par plusieurs contacts</span>
        )}
        {appel.resultat ? <Badge ton="neutre" petit>{appel.resultat}</Badge> : null}
        {appel.oppositionPosee ? <Badge ton="danger" petit>opposition posée</Badge> : null}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-64">
          <ListeChoix
            options={choix.map((c) => ({ valeur: c.id, libelle: c.libelle }))}
            valeur={auteur}
            surChangement={setAuteur}
            libelleVide="Qui a passé cet appel ?"
            desactive={enCours}
            aria-label="Auteur de l'appel"
          />
        </div>
        <label className="flex items-center gap-2 text-sm text-texte-doux">
          <input type="checkbox" checked={memoriser} onChange={(e) => setMemoriser(e.target.checked)} />
          Retenir pour ses prochains appels
        </label>
        <Bouton onClick={confirmer} disabled={enCours || !auteur}>
          Confirmer l&apos;auteur
        </Bouton>
        <Bouton variante="secondaire" onClick={ignorer} disabled={enCours}>
          Écarter
        </Bouton>
        {message ? <span role="alert" className="text-sm text-danger">{message}</span> : null}
      </div>
    </li>
  );
}
