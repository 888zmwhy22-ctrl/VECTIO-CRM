"use client";

/**
 * Les deux bascules « Activer Claude » (lot 20). Grisées sans la permission
 * ou sans clé ; le service refuse de toute façon (règle 15).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { basculerClaudeAction } from "./actions";

const USAGES = [
  {
    usage: "DOSSIER" as const,
    libelle: "Dossier de compétences",
    aide: "Ouvre le dossier de compétences sur les fiches candidat, avec « Rédiger avec Claude ». Éteint, le dossier reste fermé.",
  },
  {
    usage: "PROFILS" as const,
    libelle: "Détection des profils d'un besoin",
    aide: "Ajoute « Reclasser avec Claude » sur la carte « N profils correspondent » d'un besoin.",
  },
];

export function BasculesClaude({
  etat,
  peutBasculer,
  messageSansCle,
}: {
  etat: { dossier: boolean; profils: boolean };
  peutBasculer: boolean;
  /** `null` quand la clé est posée ; sinon la phrase qui dit où la poser. */
  messageSansCle: string | null;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const grise = !peutBasculer || messageSansCle !== null;

  function basculer(usage: "DOSSIER" | "PROFILS", actif: boolean) {
    setErreur(null);
    demarrer(async () => {
      const resultat = await basculerClaudeAction(usage, actif);
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4 p-5">
      {messageSansCle ? (
        <p className="text-sm text-attention" data-cle-absente>
          {messageSansCle}
        </p>
      ) : null}
      {USAGES.map(({ usage, libelle, aide }) => {
        const actif = usage === "DOSSIER" ? etat.dossier : etat.profils;
        return (
          <label key={usage} className={`flex items-start gap-3 ${grise ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
            <input
              type="checkbox"
              role="switch"
              aria-checked={actif}
              checked={actif}
              disabled={grise || enCours}
              onChange={(evenement) => basculer(usage, evenement.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-marque"
              data-bascule-claude={usage}
            />
            <span>
              <span className="text-sm font-semibold text-texte">
                Activer Claude · {libelle} {enCours ? <Loader2 className="ml-1 inline size-3.5 animate-spin" /> : null}
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-texte-doux">{aide}</span>
            </span>
          </label>
        );
      })}
      {!peutBasculer ? (
        <p className="text-xs text-texte-doux">Seul le COSMIC FOUNDER allume ou éteint Claude.</p>
      ) : null}
      {erreur ? (
        <p role="alert" className="text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </div>
  );
}
