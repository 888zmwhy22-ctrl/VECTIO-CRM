"use client";

/**
 * =============================================================================
 *  Bandeau du mode « voir comme »
 * =============================================================================
 *  LA CONTREPARTIE VISIBLE DU MODE, et la raison pour laquelle il n'a pas
 *  besoin de minuteur (règle 20) : il est sur CHAQUE écran, il colle en haut
 *  au défilement, et il nomme la personne dont on emprunte les yeux.
 *
 *  POURQUOI IL NE SE REFERME PAS. Un bandeau qu'on peut masquer finit masqué,
 *  et le risque du mode est précisément d'oublier qu'on y est — on croit lire
 *  ses propres chiffres, on s'étonne d'un pipeline vide, et dans le pire des
 *  cas on rapporte à quelqu'un ce qu'on a lu chez lui. La seule façon de le
 *  faire disparaître est de quitter le mode, ce que fait son bouton.
 *
 *  LE TON EST « ATTENTION » et non « danger » : rien n'est cassé, mais rien
 *  n'est normal non plus.
 * =============================================================================
 */

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Loader2, LogOut } from "lucide-react";
import { quitter } from "@/app/administration/voir-comme/actions";

/**
 * « les yeux de Inès » se lit faux : en français, `de` s'élide devant une
 * voyelle et devant un h muet, que portent la plupart des prénoms en h
 * (Hélène, Hugo). Trois lignes ici plutôt qu'un utilitaire partagé : c'est le
 * seul endroit du CRM qui compose une telle phrase autour d'un nom.
 */
function deOuD(nom: string): string {
  return /^[aeiouyàâäéèêëîïôöùûühAEIOUYÀÂÄÉÈÊËÎÏÔÖÙÛÜH]/.test(nom)
    ? `d'${nom}`
    : `de ${nom}`;
}

export function BandeauVoirComme({
  vu,
  observateur,
}: {
  /** La personne regardée : c'est son nom qui doit sauter aux yeux. */
  vu: string;
  /** Qui regarde — utile quand on retrouve un écran laissé ouvert. */
  observateur: string;
}) {
  const router = useRouter();
  const [enCours, demarrerTransition] = useTransition();

  function sortir() {
    demarrerTransition(async () => {
      await quitter();
      // La page courante se recharge avec les bons yeux : on reste là où on
      // était, ce qui est exactement ce qu'on attend en cliquant « Quitter ».
      router.refresh();
    });
  }

  return (
    /* `top-14` AUX DEUX TAILLES : sous `lg`, la barre haute de la navigation
       est fixe sur les 14 premières unités ; au-dessus, c'est la barre du
       profil, collée en haut du conteneur de défilement (voir `layout.tsx`).
       Un bandeau collé à `top-0` passerait sous l'une comme sous l'autre. */
    <div className="sticky top-14 z-20 shrink-0 border-b border-attention/40 bg-attention-doux backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 text-xs sm:px-8">
        <Eye className="size-4 shrink-0 text-attention" />
        <p className="min-w-0 text-texte">
          Vous voyez le CRM avec les yeux{" "}
          <strong className="font-semibold">{deOuD(vu)}</strong>{" "}
          <span className="text-texte-doux">
            — lecture seule, rien ne peut être enregistré. Connecté en tant que {observateur}.
          </span>
        </p>
        <button
          type="button"
          onClick={sortir}
          disabled={enCours}
          className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-attention/40 px-3 py-1.5 font-medium text-attention transition-colors hover:bg-attention-doux disabled:pointer-events-none disabled:opacity-50"
        >
          {enCours ? (
            <Loader2 className="size-3 animate-spin" />
          ) : (
            <LogOut className="size-3" />
          )}
          {enCours ? "Sortie…" : "Quitter"}
        </button>
      </div>
    </div>
  );
}
