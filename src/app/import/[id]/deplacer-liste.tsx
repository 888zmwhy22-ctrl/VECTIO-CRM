"use client";

/**
 * « Déplacer les contacts de cet import vers une autre liste » (correctif du
 * 26/11/2026) : un panel versé dans la mauvaise liste se répare ici, en une
 * fois, au lieu de décocher fiche par fiche. Le service décide de tout (droit,
 * opposition, clients, ESN) et journalise ; l'écran ne fait que demander.
 */

import { useState, useTransition } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { Bouton, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import { deplacerContactsDeLImport, type ResultatDeplacement } from "@/app/import/actions";
import type { OptionSimple } from "@/lib/options-formulaire";
import { formaterNombre } from "@/lib/utils";

export function DeplacerListe({ batchId, listes }: { batchId: string; listes: OptionSimple[] }) {
  const [depuis, setDepuis] = useState("");
  const [vers, setVers] = useState("");
  const [resultat, setResultat] = useState<ResultatDeplacement | null>(null);
  const [enCours, demarrer] = useTransition();
  const options = optionsDeFiches(listes);

  function deplacer() {
    demarrer(async () => setResultat(await deplacerContactsDeLImport(batchId, depuis, vers)));
  }

  return (
    <Carte>
      <EnTeteCarte
        titre="Listes de cet import"
        sousTitre="Déplacer les contacts CRÉÉS par cet import d'une liste vers une autre"
      />
      <div className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
          <div>
            <label htmlFor="depuis" className="mb-1.5 block text-xs font-medium text-texte-doux">
              Retirer de
            </label>
            <ListeChoix id="depuis" options={options} valeur={depuis} surChangement={setDepuis} libelleVide="— Liste —" />
          </div>
          <ArrowRight className="mb-2.5 hidden size-4 text-texte-faible sm:block" />
          <div>
            <label htmlFor="vers" className="mb-1.5 block text-xs font-medium text-texte-doux">
              Ajouter à
            </label>
            <ListeChoix id="vers" options={options} valeur={vers} surChangement={setVers} libelleVide="— Liste —" />
          </div>
        </div>
        <p className="text-xs leading-relaxed text-texte-faible">
          Seuls les contacts que cet import a créés bougent : un contact qu&apos;il a seulement
          complété existait avant lui et reste où il est. Un contact opposé au démarchage, archivé,
          chez un client ou chez une ESN est retiré sans être ajouté. Chaque changement est noté au
          journal de la fiche.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {resultat?.succes ? (
            <p className="flex items-center gap-1.5 text-sm text-succes">
              <CheckCircle2 className="size-4" />
              {formaterNombre(resultat.retires)} retiré(s), {formaterNombre(resultat.ajoutes)} ajouté(s)
              {resultat.nonAjoutes > 0 ? `, ${formaterNombre(resultat.nonAjoutes)} non ajouté(s)` : ""}.
            </p>
          ) : resultat ? (
            <p role="alert" className="flex items-center gap-1.5 text-sm text-danger">
              <AlertCircle className="size-4" />
              {resultat.message}
            </p>
          ) : (
            <span />
          )}
          <Bouton variante="principal" onClick={deplacer} disabled={!depuis || !vers || depuis === vers || enCours}>
            {enCours ? <Loader2 className="size-4 animate-spin" /> : null}
            Déplacer
          </Bouton>
        </div>
      </div>
    </Carte>
  );
}
