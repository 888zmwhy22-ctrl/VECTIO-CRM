/** Création d'un candidat. */

import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireCandidat } from "@/app/candidats/formulaire-candidat";
import { creerCandidat } from "@/app/candidats/actions";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { fonctionActive } from "@/lib/interrupteurs";

export const metadata: Metadata = { title: "Nouveau candidat" };
export const dynamic = "force-dynamic";

export default async function PageNouveauCandidat() {
  const utilisateurs = await listerOptionsUtilisateurs();

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Candidats", href: "/candidats" }, { libelle: "Nouveau" }]}
        titre="Nouveau candidat"
        sousTitre="Seuls le prénom et le nom sont obligatoires : le reste se complète plus tard."
      />
      <div className="max-w-4xl p-8">
        <FormulaireCandidat action={creerCandidat} utilisateurs={utilisateurs} preRemplissage={fonctionActive("PRE_REMPLISSAGE")} />
      </div>
    </>
  );
}
