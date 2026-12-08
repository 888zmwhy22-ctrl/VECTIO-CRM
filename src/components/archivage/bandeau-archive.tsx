"use client";

/**
 * =============================================================================
 *  Bandeau d'une fiche archivée
 * =============================================================================
 *  Affiché en tête de toute fiche archivée, avec le bouton pour la restaurer.
 *  Il dit QUAND et PAR QUI la fiche a été archivée : sans cette information,
 *  une fiche archivée par un collègue ressemble à une donnée disparue.
 * =============================================================================
 */

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Archive, Loader2, RotateCcw } from "lucide-react";
import { Bouton } from "@/components/ui/primitives";
import type { ResultatAction } from "@/lib/validations";
import { cn, formaterDateHeure, nomComplet } from "@/lib/utils";

export function BandeauArchive({
  archiveLe,
  archivePar,
  restaurer,
  suppression,
  className,
}: {
  archiveLe: Date;
  archivePar: { prenom: string; nom: string } | null;
  /** Action serveur de restauration, identifiant déjà attaché (via .bind). */
  restaurer: () => Promise<ResultatAction>;
  /** Lot J : « Supprimer définitivement », pour qui en a le droit. */
  suppression?: ReactNode;
  className?: string;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);

  function lancerRestauration() {
    setErreur(null);
    demarrerTransition(async () => {
      const resultat = await restaurer();
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-start gap-3 rounded-xl border border-attention/30 bg-attention-doux px-5 py-4",
        className,
      )}
    >
      <Archive className="mt-0.5 size-5 shrink-0 text-attention" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-attention">Fiche archivée</p>
        <p className="mt-1 text-xs leading-relaxed text-texte-doux">
          Archivée le {formaterDateHeure(archiveLe)}
          {archivePar ? ` par ${nomComplet(archivePar.prenom, archivePar.nom)}` : ""}.
          Elle n&apos;apparaît plus dans les listes, les compteurs ni les menus, et
          reste en lecture seule tant qu&apos;elle n&apos;est pas restaurée.
        </p>
        {erreur ? (
          <p role="alert" className="mt-2 text-xs text-danger">
            {erreur}
          </p>
        ) : null}
      </div>
      <Bouton
        variante="principal"
        taille="sm"
        onClick={lancerRestauration}
        disabled={enCours}
        type="button"
      >
        {enCours ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <RotateCcw className="size-3.5" />
        )}
        Restaurer
      </Bouton>
      {suppression}
    </div>
  );
}
