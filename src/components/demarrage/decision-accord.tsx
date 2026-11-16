"use client";

/**
 * =============================================================================
 *  Demandes d'accord de démarrage — accorder ou refuser (lot 11b)
 * =============================================================================
 *  Affichées dans « Ma journée » (chez la personne qui suit le candidat, puis
 *  chez son n+1 après deux jours ouvrés) et sur la fiche du candidat, où
 *  toute personne de la ligne hiérarchique peut décider. Un refus exige un
 *  motif : le service le refuserait sans, l'écran le demande d'abord.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Loader2, ShieldQuestion, X } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { formaterDate } from "@/lib/utils";
import { deciderAccord } from "@/app/missions/actions";
import type { DemandeAccordAffichee } from "@/lib/services/demarrage";

export function DemandesAccord({ demandes, titre = "Accords de démarrage à donner" }: { demandes: DemandeAccordAffichee[]; titre?: string }) {
  if (demandes.length === 0) return null;
  return (
    <section aria-label={titre} className="overflow-hidden rounded-xl border border-attention bg-surface">
      <div className="flex items-center gap-2 border-b border-bordure bg-attention-doux px-4 py-3">
        <ShieldQuestion aria-hidden className="size-4 text-attention" />
        <h2 className="text-sm font-semibold text-texte">{titre}</h2>
      </div>
      <ul className="divide-y divide-bordure">
        {demandes.map((demande) => (
          <LigneDemande key={demande.id} demande={demande} />
        ))}
      </ul>
    </section>
  );
}

function LigneDemande({ demande }: { demande: DemandeAccordAffichee }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [refus, setRefus] = useState(false);
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  function decider(decision: "ACCORDE" | "REFUSE") {
    setErreur(null);
    demarrer(async () => {
      const resultat = await deciderAccord(demande.id, decision, motif);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-2 px-4 py-3 text-sm">
      <p className="text-texte">
        <strong className="font-semibold">{demande.demandePar ?? "Quelqu'un"}</strong> veut faire démarrer{" "}
        <Link href={`/candidats/${demande.candidatId}`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
          {demande.candidat}
        </Link>{" "}
        chez <strong className="font-semibold">{demande.compte}</strong>
        {demande.porteurMission ? ` (mission portée par ${demande.porteurMission})` : ""}.
      </p>
      <p className="text-xs text-texte-doux">
        Engagé ailleurs : {demande.conflits} · demandé le {formaterDate(demande.demandeLe)}
      </p>
      {refus ? (
        <div className="flex flex-wrap items-center gap-2">
          <Champ
            aria-label="Motif du refus"
            placeholder="Pourquoi refuser ?"
            value={motif}
            onChange={(evenement) => setMotif(evenement.target.value)}
            className="min-w-0 flex-1"
          />
          <Bouton type="button" taille="sm" onClick={() => decider("REFUSE")} disabled={enCours || !motif.trim()}>
            {enCours ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <X aria-hidden className="size-3.5" />}
            Confirmer le refus
          </Bouton>
          <Bouton type="button" taille="sm" onClick={() => setRefus(false)} disabled={enCours}>
            Annuler
          </Bouton>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Bouton type="button" taille="sm" variante="principal" onClick={() => decider("ACCORDE")} disabled={enCours}>
            {enCours ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Check aria-hidden className="size-3.5" />}
            Accorder
          </Bouton>
          <Bouton type="button" taille="sm" onClick={() => setRefus(true)} disabled={enCours}>
            Refuser…
          </Bouton>
        </div>
      )}
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </li>
  );
}
