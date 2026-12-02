"use client";

/**
 * =============================================================================
 *  Les coûts mensuels saisis à la main (lot « Variable »)
 * =============================================================================
 *  Faute de paie synchronisée, la marge réelle — donc le variable des postes
 *  payés sur la marge — lit ces montants. La paie, quand elle arrive, les
 *  remplace mois par mois. Rendu pour qui voit les coûts ; c'est le service
 *  qui refuse l'écriture à qui ne peut pas en saisir.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Champ, Libelle } from "@/components/ui/primitives";
import { euros } from "@/lib/baremes";
import { enregistrerCoutMensuel } from "@/app/consultants/actions";

export function CoutsSaisis({
  consultantId,
  couts,
}: {
  consultantId: string;
  couts: { mois: string; coutCentimes: number }[];
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  function soumettre(donnees: FormData) {
    setMessage(null);
    demarrer(async () => {
      const resultat = await enregistrerCoutMensuel(consultantId, donnees);
      setMessage(
        resultat.succes
          ? { ton: "succes", texte: resultat.message ?? "Enregistré." }
          : { ton: "danger", texte: resultat.message },
      );
      router.refresh();
    });
  }

  return (
    <div id="couts-saisis" className="scroll-mt-24 space-y-3 border-t border-bordure pt-4">
      <form action={soumettre} className="space-y-2">
        <Libelle htmlFor="cout-mois">Coût employeur d&apos;un mois (saisi faute de paie)</Libelle>
        <div className="flex flex-wrap gap-2">
          <Champ id="cout-mois" name="mois" type="month" aria-label="Mois" className="w-full" required />
          <Champ name="cout" inputMode="decimal" placeholder="Montant €" aria-label="Coût du mois (€)" className="min-w-0 flex-1" required />
          <Bouton type="submit" disabled={enCours} className="h-9">
            Enregistrer
          </Bouton>
        </div>
      </form>
      {couts.length > 0 ? (
        <ul className="space-y-0.5 text-xs text-texte-doux">
          {couts.slice(0, 6).map((cout) => (
            <li key={cout.mois}>
              {new Date(`${cout.mois}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })} :{" "}
              <span className="text-texte">{euros(cout.coutCentimes)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-xs leading-relaxed text-texte-faible">
        La paie, quand elle est synchronisée, fait foi et remplace ces montants. Chaque saisie est journalisée.
      </p>
      {message ? (
        <p role={message.ton === "danger" ? "alert" : "status"} className={message.ton === "danger" ? "text-xs text-danger" : "text-xs text-succes"}>
          {message.texte}
        </p>
      ) : null}
    </div>
  );
}
