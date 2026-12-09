"use client";

/**
 * Les bascules « Activer Claude » (lot 20) : le dossier de compétences, la
 * détection des profils et, depuis le 09/12/2026, la PTF et l'ordre de
 * mission — les seules depuis la suppression de l'analyse de
 * réunion et des actualités (08/12/2026). Grisées sans la permission
 * ou sans clé ; le service refuse de toute façon (règle 15).
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { basculerClaudeAction } from "./actions";
import type { UsageClaude } from "@/lib/services/activation-claude";

const USAGES: { usage: UsageClaude; cle: "dossier" | "profils" | "documents"; libelle: string; aide: string }[] = [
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
    aide: "Ajoute « Reclasser avec Claude » sur la carte « N profils correspondent » d'un besoin : le CRM présélectionne dans toute la base (en process, en veille, intercontrat) en lisant le texte complet des CV, puis Claude lit le CV complet des vingt meilleurs et dit pour chacun, en une phrase, ce qui le place et ce qui manque. Intercontrats toujours en tête. Ni nom, ni coordonnées, ni montant, ni commentaire ne partent. Environ 0,20 $ par clic.",
  },
  {
    usage: "DOCUMENTS",
    cle: "documents",
    libelle: "PTF et ordre de mission",
    aide: "Ajoute « Rédiger avec Claude » sur la fiche d'un besoin : Claude rédige UNE FOIS, depuis le besoin sans le nom du client, le contexte et les objectifs de la PTF (méthodologie si besoin) et l'objet de l'ordre de mission — en langage de prestation, jamais de mise à disposition (docs/GUIDE_DOCUMENTS.md). Le texte est gardé, modifiable, et une formulation interdite est refusée. Jamais un contrat, un montant, une date ni un nom.",
  },
];

export function BasculesClaude({
  etat,
  peutBasculer,
  messageSansCle,
}: {
  etat: { dossier: boolean; profils: boolean; documents: boolean };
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
