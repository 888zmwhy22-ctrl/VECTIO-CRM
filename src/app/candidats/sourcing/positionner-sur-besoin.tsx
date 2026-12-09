"use client";

/**
 * =============================================================================
 *  Sourcing éclair — positionner sur le besoin d'où l'on vient (09/12/2026)
 * =============================================================================
 *  Arrivé depuis un besoin (« + Nouveau candidat » de sa fiche ou de la bulle),
 *  le candidat créé OU retrouvé est proposé au positionnement sur ce besoin.
 *  L'écran ne décide rien : `positionnerCandidat` est le service ordinaire,
 *  qui revérifie le droit, l'état du besoin et ce qui manque. Un manque se
 *  lève sur la fiche du besoin, où « Débloquer en un clic » le propose
 *  (règle 41) : on y renvoie plutôt que de le réécrire ici.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, Plus, Target } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import { positionnerCandidat } from "@/app/positionnements/actions";

export type BesoinDOrigine = { id: string; titre: string };

export function PositionnerSurLeBesoin({ candidatId, besoin }: { candidatId: string; besoin: BesoinDOrigine }) {
  const [enCours, demarrer] = useTransition();
  const [issue, setIssue] = useState<{ ton: "succes" | "erreur"; texte: string } | null>(null);

  function positionner(etape: "SHOOTE" | "RT") {
    setIssue(null);
    demarrer(async () => {
      const resultat = await positionnerCandidat(besoin.id, candidatId, etape);
      setIssue(
        resultat.succes
          ? { ton: "succes", texte: etape === "RT" ? "Présenté en RT sur ce besoin." : "CV envoyé sur ce besoin." }
          : { ton: "erreur", texte: resultat.message },
      );
    });
  }

  return (
    <div
      data-positionner-besoin={besoin.id}
      className="flex flex-wrap items-center gap-2 rounded-lg border border-marque/40 bg-marque-doux px-3 py-2"
    >
      <Target className="size-4 shrink-0 text-marque-texte" aria-hidden />
      <span className="text-sm text-texte">
        Positionner sur <span className="font-semibold">{besoin.titre}</span> ?
      </span>
      {issue?.ton === "succes" ? (
        <span role="status" className="text-sm font-semibold text-succes">
          {issue.texte}
        </span>
      ) : (
        <span className="ml-auto flex gap-1.5">
          <Bouton type="button" taille="sm" variante="secondaire" disabled={enCours} onClick={() => positionner("SHOOTE")}>
            {enCours ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            Envoyer le CV
          </Bouton>
          <Bouton type="button" taille="sm" variante="principal" disabled={enCours} onClick={() => positionner("RT")}>
            <Plus className="size-3.5" aria-hidden />
            RT
          </Bouton>
        </span>
      )}
      {issue?.ton === "erreur" ? (
        <p role="alert" className="w-full text-sm text-danger">
          {issue.texte}{" "}
          <Link href={`/besoins/${besoin.id}#positionner`} className="font-semibold text-marque-texte hover:text-marque-texte-fort">
            Le compléter depuis le besoin
          </Link>
        </p>
      ) : null}
      <Link href={`/besoins/${besoin.id}`} className="w-full text-xs text-marque-texte hover:text-marque-texte-fort">
        Revenir au besoin
      </Link>
    </div>
  );
}
