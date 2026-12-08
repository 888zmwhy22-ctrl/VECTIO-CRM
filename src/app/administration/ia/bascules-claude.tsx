"use client";

/**
 * Les bascules « Activer Claude » (lot 20, et 20 bis pour réunions et
 * actualités). Grisées sans la permission
 * ou sans clé ; le service refuse de toute façon (règle 15).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { basculerClaudeAction } from "./actions";
import type { UsageClaude } from "@/lib/services/activation-claude";

const USAGES: { usage: UsageClaude; cle: "dossier" | "profils" | "reunions" | "actualites"; libelle: string; aide: string }[] = [
  {
    usage: "DOSSIER",
    cle: "dossier",
    libelle: "Dossier de compétences",
    aide: "Ouvre le dossier de compétences sur les fiches candidat, avec « Rédiger avec Claude ». Éteint, le dossier reste fermé.",
  },
  {
    usage: "PROFILS",
    cle: "profils",
    libelle: "Détection des profils d'un besoin",
    aide: "Ajoute « Reclasser avec Claude » sur la carte « N profils correspondent » d'un besoin : quarante profils, intercontrats d'abord, CV et commentaires compris. Ni nom, ni coordonnées, ni montant ne partent ; les personnes et entreprises connues des commentaires sont remplacées. Environ 0,20 $ par clic.",
  },
  {
    usage: "REUNIONS",
    cle: "reunions",
    libelle: "Analyse de réunion",
    aide: "Propose un compte rendu, des besoins et des tâches depuis la transcription d'une réunion Teams, avec le consentement enregistré. Ni email ni numéro ne partent.",
  },
  {
    usage: "ACTUALITES",
    cle: "actualites",
    libelle: "Actualités d'une entreprise",
    aide: "Cherche les dernières nouvelles publiques d'un compte dans la préparation de rendez-vous. Seuls le nom, le site et le secteur partent.",
  },
];

export function BasculesClaude({
  etat,
  peutBasculer,
  messageSansCle,
}: {
  etat: { dossier: boolean; profils: boolean; reunions: boolean; actualites: boolean };
  peutBasculer: boolean;
  /** `null` quand la clé est posée ; sinon la phrase qui dit où la poser. */
  messageSansCle: string | null;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const grise = !peutBasculer || messageSansCle !== null;

  function basculer(usage: UsageClaude, actif: boolean) {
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
      {USAGES.map(({ usage, cle, libelle, aide }) => {
        const actif = etat[cle];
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
