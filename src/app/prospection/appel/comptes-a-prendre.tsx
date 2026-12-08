"use client";

/**
 * =============================================================================
 *  Les comptes que personne ne suit (audit « Business first », décision 4)
 * =============================================================================
 *  Un nouveau BM arrivait devant un Mode appel vide : les comptes sans porteur
 *  ne sont visibles que de la direction. Il en prend un d'un clic ; le service
 *  revérifie tout (société, client, contact suivi ou réservé) et journalise.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Bouton, Carte } from "@/components/ui/primitives";
import { prendreCompteLibre } from "../actions";
import type { CompteAPrendre } from "@/lib/services/comptes";

export function ComptesAPrendre({ comptes, total }: { comptes: CompteAPrendre[]; total: number }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [cible, setCible] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  function prendre(compteId: string) {
    setErreur(null);
    setCible(compteId);
    demarrer(async () => {
      const resultat = await prendreCompteLibre(compteId);
      if (!resultat.succes) setErreur(resultat.message);
      router.refresh();
    });
  }

  return (
    <Carte className="mt-4 overflow-hidden" data-comptes-a-prendre>
      <div className="flex flex-col gap-0.5 border-b border-bordure px-4 py-3.5">
        <span className="font-bold text-texte">Comptes que personne ne suit</span>
        <span className="text-xs text-texte-doux">
          {total} dans votre société. Prenez-en un : il passe à votre nom, avec ses contacts libres.
        </span>
      </div>
      <ul>
        {comptes.map((compte) => (
          <li key={compte.id} className="flex items-center gap-2 border-b border-bordure/60 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-texte">{compte.nom}</p>
              <p className="truncate text-xs text-texte-doux">
                {[compte.secteur, `${compte.contacts} contact${compte.contacts > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}
              </p>
            </div>
            <Bouton type="button" variante="secondaire" taille="sm" disabled={enCours} onClick={() => prendre(compte.id)}>
              {enCours && cible === compte.id ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : null}
              Prendre
            </Bouton>
          </li>
        ))}
      </ul>
      {erreur ? (
        <p role="alert" className="px-4 py-2 text-xs text-danger">
          {erreur}
        </p>
      ) : null}
    </Carte>
  );
}
