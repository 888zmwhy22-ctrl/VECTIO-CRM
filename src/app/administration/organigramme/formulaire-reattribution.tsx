"use client";

/**
 * =============================================================================
 *  Transférer un portefeuille entier
 * =============================================================================
 *  Une opération qui touche des dizaines de fiches d'un coup mérite une
 *  CONFIRMATION explicite : on affiche ce qui va bouger, on demande, puis on
 *  exécute. Le même parti pris que l'archivage et que la conservation RGPD —
 *  l'outil calcule et montre, l'humain décide.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { ListeChoix, optionsDeFiches } from "@/components/ui/liste-choix";
import type { OptionSimple } from "@/lib/options-formulaire";
import { reattribuer } from "@/app/administration/organigramme/actions";

export function FormulaireReattribution({
  collaborateurs,
  departsExclus = [],
}: {
  collaborateurs: OptionSimple[];
  /** Ceux dont le portefeuille ne part pas d'office : le compte créateur (09/12/2026). */
  departsExclus?: string[];
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [transferees, setTransferees] = useState<number | null>(null);
  const [aConfirmer, setAConfirmer] = useState<FormData | null>(null);

  function demander(donnees: FormData) {
    setErreur(null);
    setTransferees(null);
    setAConfirmer(donnees);
  }

  function confirmer() {
    if (!aConfirmer) return;
    const donnees = aConfirmer;
    setAConfirmer(null);

    demarrerTransition(async () => {
      const resultat = await reattribuer(donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setTransferees(Number(resultat.id ?? 0));
      router.refresh();
    });
  }

  const nomDe = (id: unknown) =>
    collaborateurs.find((collaborateur) => collaborateur.id === id)?.libelle ?? "ce collaborateur";

  return (
    <div className="space-y-3">
      <form action={demander} className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-texte-doux">
          Fiches de
          <ListeChoix
            name="deId"
            aria-label="Collaborateur dont on reprend le portefeuille"
            options={optionsDeFiches(collaborateurs.filter((collaborateur) => !departsExclus.includes(collaborateur.id)))}
            placeholder="Choisir…"
            className="w-64"
          />
        </label>

        <ArrowRight className="mb-2.5 size-4 shrink-0 text-texte-faible" aria-hidden />

        <label className="flex flex-col gap-1 text-xs text-texte-doux">
          Reprises par
          <ListeChoix
            name="versId"
            aria-label="Collaborateur qui reprend le portefeuille"
            options={optionsDeFiches(collaborateurs)}
            placeholder="Choisir…"
            className="w-64"
          />
        </label>

        <Bouton type="submit" disabled={enCours} className="h-9">
          {enCours ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Réattribuer
        </Bouton>
      </form>

      {aConfirmer ? (
        <div
          role="alertdialog"
          aria-label="Confirmer la réattribution"
          className="rounded-lg border border-attention/30 bg-attention/5 p-4"
        >
          <p className="text-sm text-texte">
            Transférer <strong>tout le portefeuille</strong> de {nomDe(aConfirmer.get("deId"))} à{" "}
            {nomDe(aConfirmer.get("versId"))} ?
          </p>
          <p className="mt-1 text-xs text-texte-doux">
            Comptes, contacts, besoins, candidats et positionnements changent de main d&apos;un
            seul coup. Rien n&apos;est effacé, et chaque fiche garde la trace du transfert.
          </p>
          <div className="mt-3 flex gap-2">
            <Bouton type="button" onClick={confirmer} className="h-8 px-3 text-xs">
              Oui, transférer
            </Bouton>
            <Bouton
              type="button"
              variante="fantome"
              onClick={() => setAConfirmer(null)}
              className="h-8 px-3 text-xs"
            >
              Annuler
            </Bouton>
          </div>
        </div>
      ) : null}

      {transferees !== null ? (
        <p className="flex items-center gap-1.5 text-xs text-succes">
          <Check className="size-3.5" />
          {transferees === 0
            ? "Ce collaborateur ne portait aucune fiche : rien à transférer."
            : `${transferees} fiche(s) transférée(s).`}
        </p>
      ) : null}

      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
