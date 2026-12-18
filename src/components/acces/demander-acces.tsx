"use client";

/**
 * =============================================================================
 *  « Demander l'accès » à un compte d'une autre société (lot 9d, règle 32)
 * =============================================================================
 *  Le bouton qui remplace l'ouverture d'une seconde fiche. Il apparaît partout
 *  où l'on découvre qu'un compte existe ailleurs : la recherche de comptes, la
 *  création d'un compte, et la fiche qu'on n'a pas le droit d'ouvrir. On n'y
 *  voit que la phrase — chez qui, suivi par qui, quel Founder référent — et
 *  jamais le moindre détail du compte.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound, Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { NIVEAUX_ACCES } from "@/lib/referentiels";
import { demander } from "@/app/acces/actions";

export function DemanderAcces({
  compteId,
  phrase,
  compact = false,
}: {
  compteId: string;
  /** « Compte déjà ouvert chez VECTIO CONSULTING, suivi par X — Founder référent : Y. » */
  phrase: string;
  /**
   * Dans une ligne de liste (18/12/2026) : le bouton seul, sans le cadre ni la
   * phrase — la ligne dit déjà qui suit la fiche.
   */
  compact?: boolean;
}) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoyee, setEnvoyee] = useState(false);

  function soumettre(donnees: FormData) {
    setErreur(null);
    demarrerTransition(async () => {
      const resultat = await demander(donnees);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setEnvoyee(true);
      router.refresh();
    });
  }

  return (
    <div className={compact ? "text-sm" : "rounded-xl border border-attention/30 bg-attention/5 px-4 py-3 text-sm"} data-demander-acces={compteId}>
      {compact ? null : <p className="leading-relaxed text-texte-doux">{phrase}</p>}

      {envoyee ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-succes">
          <Check className="size-3.5" />
          Demande envoyée : elle apparaît dans « Demandes d&apos;accès », et le Founder
          référent la voit dans la sienne.
        </p>
      ) : !ouvert ? (
        <Bouton type="button" className={compact ? "h-8 px-3 text-xs" : "mt-2 h-8 px-3 text-xs"} onClick={() => setOuvert(true)}>
          <KeyRound className="size-3.5" />
          Demander l&apos;accès
        </Bouton>
      ) : (
        <form action={soumettre} className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="compteId" value={compteId} />
          <ListeChoix
            name="niveau"
            aria-label="Niveau d'accès"
            options={NIVEAUX_ACCES.map((niveau) => ({
              valeur: niveau.valeur,
              libelle: niveau.libelle,
              aide: niveau.aide,
            }))}
            valeurInitiale="LECTURE"
            className="w-52"
          />
          <Champ
            name="motif"
            placeholder="Pourquoi (facultatif)"
            aria-label="Motif de la demande"
            className="h-9 min-w-[14rem] flex-1 text-xs"
          />
          <Bouton type="submit" variante="principal" disabled={enCours} className="h-9 text-xs">
            {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <KeyRound className="size-3.5" />}
            Envoyer la demande
          </Bouton>
        </form>
      )}

      {erreur ? (
        <p role="alert" className="mt-2 text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
