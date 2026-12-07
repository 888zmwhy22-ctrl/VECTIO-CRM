/**
 * =============================================================================
 *  Administration — Le mode « voir comme »
 * =============================================================================
 *  LA PORTE, ET RIEN D'AUTRE. On y emprunte les yeux de quelqu'un, en lecture
 *  seule.
 *
 *  UN CLIC SUR UNE PERSONNE, ET C'EST OUVERT (décision de Louis du
 *  07/12/2026) : ni motif, ni confirmation, ni ligne au journal.
 *
 *  Comme les autres écrans d'administration, la page ne décide rien : le
 *  service refuse, et le `notFound()` n'est qu'une politesse — l'existence de
 *  cet écran n'intéresse que ceux qui y ont droit.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Eye } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { listerObservables } from "@/lib/services/voir-comme";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { FormulaireVoirComme } from "@/app/administration/voir-comme/formulaire-voir-comme";

export const metadata: Metadata = { title: "Voir comme" };
export const dynamic = "force-dynamic";

export default async function PageVoirComme() {
  const contexte = await contexteLecture();
  const observables = await listerObservables(contexte);
  if (!observables.succes) notFound();

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <Eye className="size-5 text-texte-doux" />
            Voir comme
          </span>
        }
        sousTitre="Regarder le CRM avec les yeux de quelqu'un d'autre, en lecture seule. Un clic sur une personne, et c'est ouvert."
      />

      <div className="space-y-6 px-8 py-6">
        <Carte>
          <EnTeteCarte
            titre="Emprunter les yeux de quelqu'un"
            sousTitre="Rien ne peut être écrit pendant ce temps-là, et un bandeau le rappelle sur chaque écran."
          />
          <div className="border-t border-bordure">
            <FormulaireVoirComme observables={observables.donnees} />
          </div>
        </Carte>
      </div>
    </>
  );
}
