"use client";

/**
 * =============================================================================
 *  Clore ou rouvrir un besoin (lot 10a)
 * =============================================================================
 *  Le statut d'un besoin se CALCULE (CV envoyés, RT, R+, D+). Trois gestes
 *  seulement se décident, et ils vivent ici :
 *    - le PERDRE, avec un motif de la liste « perdu » ;
 *    - l'ABANDONNER, avec un motif de la liste « abandonné » ;
 *    - le ROUVRIR, s'il était clos : il reprend l'étape que ses
 *      positionnements lui donnent.
 *  Après le D+, plus rien : l'affaire est faite. Le service le refuse de toute
 *  façon ; l'écran ne fait que ne pas le proposer.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, Champ } from "@/components/ui/primitives";
import { ListeChoix } from "@/components/ui/liste-choix";
import { MOTIFS_ABANDON_BESOIN, MOTIFS_PERTE_BESOIN } from "@/lib/referentiels";
import { changerStatutBesoin } from "@/app/besoins/actions";

type Geste = "PERDU" | "ANNULE" | null;

export function ClotureBesoin({ besoinId, statut }: { besoinId: string; statut: string }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [geste, setGeste] = useState<Geste>(null);
  const [motif, setMotif] = useState("");
  const [commentaire, setCommentaire] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);

  const clos = statut === "PERDU" || statut === "ANNULE";
  if (statut === "D_PLUS") return null;

  function enregistrer(nouveau: string, details?: { motifCloture?: string; commentaireCloture?: string }) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await changerStatutBesoin(besoinId, nouveau, details);
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      setGeste(null);
      setMotif("");
      setCommentaire("");
      router.refresh();
    });
  }

  if (clos) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Bouton type="button" taille="sm" disabled={enCours} onClick={() => enregistrer("OUVERT")}>
          Rouvrir le besoin
        </Bouton>
        {enCours ? <Loader2 className="size-4 animate-spin text-marque-texte" /> : null}
        {erreur ? <p role="alert" className="text-xs text-danger">{erreur}</p> : null}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Bouton type="button" taille="sm" onClick={() => { setGeste("PERDU"); setMotif(""); }}>
          Perdu…
        </Bouton>
        <Bouton type="button" taille="sm" onClick={() => { setGeste("ANNULE"); setMotif(""); }}>
          Abandonné…
        </Bouton>
      </div>

      {geste ? (
        <div className="space-y-2 rounded-lg border border-danger/25 bg-danger/[0.05] p-3">
          <ListeChoix
            aria-label={geste === "PERDU" ? "Motif de la perte" : "Motif de l'abandon"}
            options={geste === "PERDU" ? MOTIFS_PERTE_BESOIN : MOTIFS_ABANDON_BESOIN}
            valeur={motif}
            surChangement={setMotif}
            placeholder={geste === "PERDU" ? "Pourquoi est-il perdu ?" : "Pourquoi est-il abandonné ?"}
          />
          <Champ
            aria-label="Commentaire"
            value={commentaire}
            onChange={(evenement) => setCommentaire(evenement.target.value)}
            placeholder="Précision (facultatif)"
            className="h-8 text-sm"
          />
          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={() => setGeste(null)} className="text-xs text-texte-doux hover:text-texte">
              Annuler
            </button>
            <Bouton
              type="button"
              taille="sm"
              variante="principal"
              disabled={!motif || enCours}
              onClick={() => enregistrer(geste, { motifCloture: motif, commentaireCloture: commentaire || undefined })}
            >
              {geste === "PERDU" ? "Marquer perdu" : "Marquer abandonné"}
            </Bouton>
          </div>
        </div>
      ) : null}

      {erreur ? <p role="alert" className="text-xs text-danger">{erreur}</p> : null}
    </div>
  );
}
