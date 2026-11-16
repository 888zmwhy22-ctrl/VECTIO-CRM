"use client";

/**
 * =============================================================================
 *  Le lundi de Pentecôte, année par année (lot « Objectifs : cohérence »)
 * =============================================================================
 *  Férié par défaut ; travaillé là où l'entreprise en fait sa journée de
 *  solidarité. Il change les jours ouvrés de mai, donc la répartition des
 *  objectifs : une année dont la Pentecôte est passée est verrouillée — le
 *  service le refuserait de toute façon.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bouton, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { reglerPentecote } from "@/app/administration/pilotage/actions";

type AnneePentecote = { annee: number; lundi: string; ferie: boolean; verrouille: boolean };

export function ReglagePentecote({ annees }: { annees: AnneePentecote[] }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  function basculer(ligne: AnneePentecote) {
    setMessage(null);
    demarrer(async () => {
      const resultat = await reglerPentecote(ligne.annee, !ligne.ferie);
      setMessage(
        resultat.succes
          ? { ton: "succes", texte: resultat.message ?? "Enregistré." }
          : { ton: "danger", texte: resultat.message },
      );
      router.refresh();
    });
  }

  return (
    <Carte>
      <EnTeteCarte
        titre="Calendrier des jours ouvrés"
        sousTitre="Les objectifs se répartissent au prorata des jours ouvrés, fériés français retirés. Seul le lundi de Pentecôte se règle. Les objectifs annuels déjà saisis gardent le rythme calculé à leur saisie : changer ce réglage décale leur total d'un jour au plus — ressaisissez-les pour retomber juste."
      />
      <ul className="divide-y divide-bordure">
        {annees.map((ligne) => (
          <li key={ligne.annee} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
            <span>
              <span className="font-medium text-texte">Lundi de Pentecôte {ligne.annee}</span>
              <span className="block text-xs text-texte-faible">
                {new Date(`${ligne.lundi}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} ·{" "}
                {ligne.ferie ? "férié" : "travaillé (journée de solidarité)"}
                {ligne.verrouille ? " · passé, verrouillé" : ""}
              </span>
            </span>
            <Bouton type="button" taille="sm" disabled={enCours || ligne.verrouille} onClick={() => basculer(ligne)}>
              {ligne.ferie ? "Le compter travaillé" : "Le compter férié"}
            </Bouton>
          </li>
        ))}
      </ul>
      {message ? (
        <p
          role={message.ton === "danger" ? "alert" : "status"}
          className={cn("border-t border-bordure px-5 py-2.5 text-xs", message.ton === "danger" ? "text-danger" : "text-succes")}
        >
          {message.texte}
        </p>
      ) : null}
    </Carte>
  );
}
