"use client";

/**
 * =============================================================================
 *  Le bandeau d'un « aller à » : ce qu'on complète ici, et le retour
 * =============================================================================
 *  Posé par `RepriseEnCours` sur l'écran cible. Il fait trois choses :
 *    - il MET EN ÉVIDENCE le champ qui manque (et ouvre la zone qui le
 *      contient), pour qu'on n'ait pas à le chercher ;
 *    - il RAMÈNE l'utilisateur dès que le manque est levé : le serveur relit
 *      la fiche à chaque rendu (`manqueLeve`), et l'écran se rend de nouveau
 *      après chaque enregistrement — aucun minuteur (règle 20) ;
 *    - il offre de revenir SANS compléter : la fenêtre d'origine se rouvre
 *      avec sa saisie, et l'on choisit d'abandonner là-bas.
 * =============================================================================
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CornerUpLeft } from "lucide-react";

export function BandeauReprise({
  retour,
  libelle,
  surligner,
  leve,
}: {
  /** Adresse interne, déjà vérifiée par le serveur. */
  retour: string;
  libelle: string;
  surligner: string | null;
  leve: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    if (leve) router.replace(retour);
  }, [leve, retour, router]);

  useEffect(() => {
    if (!surligner) return;
    const cible = document.querySelector<HTMLElement>(`[data-champ="${CSS.escape(surligner)}"]`);
    if (!cible) return;
    cible.setAttribute("data-mis-en-evidence", "");
    cible.scrollIntoView({ block: "center" });
    cible.querySelector<HTMLElement>("button, input, textarea, [role='combobox']")?.focus({ preventScroll: true });
    return () => cible.removeAttribute("data-mis-en-evidence");
  }, [surligner]);

  return (
    <div
      role="status"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-focus/30 bg-focus-doux px-8 py-2.5 text-sm text-texte"
    >
      <span>
        {leve ? "C'est complété : retour à l'action interrompue…" : <>Vous complétez ici : {libelle}. Une fois enregistré, vous reviendrez où vous étiez.</>}
      </span>
      <button
        type="button"
        onClick={() => router.push(retour)}
        className="inline-flex items-center gap-1 text-xs font-medium text-marque-texte hover:text-marque-texte-fort"
      >
        <CornerUpLeft className="size-3.5" />
        Revenir sans compléter
      </button>
    </div>
  );
}
