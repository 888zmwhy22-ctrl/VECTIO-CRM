"use client";

/**
 * =============================================================================
 *  Alerte « ce candidat existe peut-être déjà »
 * =============================================================================
 *  Affichée pendant la saisie, dès qu'un email, un téléphone, un profil
 *  LinkedIn ou un prénom + nom ressemblent à une fiche existante. Elle dit qui,
 *  pourquoi, et surtout QUAND et PAR QUI la personne a été contactée : c'est
 *  ce qui évite le second appel au même candidat par deux personnes du groupe.
 *
 *  Le ton suit la règle du service : rouge quand l'enregistrement sera refusé
 *  (email, téléphone, LinkedIn), orangé pour un simple homonyme.
 * =============================================================================
 */

import Link from "next/link";
import { AlertTriangle, ExternalLink, ShieldOff } from "lucide-react";
import {
  LIBELLES_MOTIFS,
  phraseDernierContact,
  phraseFicheMasquee,
  type CorrespondanceCandidat,
} from "@/lib/dedoublonnage";
import { cn, nomComplet } from "@/lib/utils";

export function AlerteDoublons({ correspondances }: { correspondances: CorrespondanceCandidat[] }) {
  if (correspondances.length === 0) return null;

  const bloquant = correspondances.some((correspondance) => correspondance.bloquant);

  return (
    <div
      role="alert"
      className={cn(
        "mx-6 mt-5 rounded-lg border p-4",
        bloquant ? "border-danger/30 bg-danger/[0.06]" : "border-attention/30 bg-attention/[0.06]",
      )}
    >
      <p
        className={cn(
          "flex items-center gap-2 text-sm font-medium",
          bloquant ? "text-danger" : "text-attention",
        )}
      >
        <AlertTriangle className="size-4 shrink-0" />
        {bloquant
          ? "Ce candidat existe déjà : l'enregistrement sera refusé."
          : "Un candidat porte déjà ce nom. Vérifiez qu'il ne s'agit pas de la même personne."}
      </p>

      <ul className="mt-3 space-y-2">
        {correspondances.map((correspondance, index) =>
          correspondance.visible ? (
            <li key={correspondance.id} className="text-xs leading-relaxed text-texte-doux">
              <Link
                href={`/candidats/${correspondance.id}`}
                target="_blank"
                className="inline-flex items-center gap-1 font-medium text-texte transition-colors hover:text-marque-texte"
              >
                {nomComplet(correspondance.prenom, correspondance.nom)}
                <ExternalLink className="size-3" />
              </Link>{" "}
              — {correspondance.motifs.map((motif) => LIBELLES_MOTIFS[motif]).join(", ")} ·{" "}
              {phraseDernierContact(correspondance)}
              {correspondance.archive ? (
                <span className="text-attention"> · fiche archivée, à restaurer plutôt que recréer</span>
              ) : null}
              {correspondance.optOut ? (
                <span className="inline-flex items-center gap-1 text-danger">
                  {" "}
                  · <ShieldOff className="size-3" /> opposé au démarchage
                </span>
              ) : null}
            </li>
          ) : (
            // Une fiche qu'on ne voit pas : qu'elle existe, et qui la suit —
            // ni nom, ni lien, ni date (audit I3).
            <li key={`masquee-${index}`} className="text-xs leading-relaxed text-texte-doux">
              <span className="font-medium text-texte">Une fiche existe déjà</span> —{" "}
              {correspondance.motifs.map((motif) => LIBELLES_MOTIFS[motif]).join(", ")} ·{" "}
              {phraseFicheMasquee(correspondance)}
            </li>
          ),
        )}
      </ul>
    </div>
  );
}
