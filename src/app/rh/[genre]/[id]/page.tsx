/**
 * =============================================================================
 *  Le dossier RH d'une personne : bilans, entretiens, formations (Q3b)
 * =============================================================================
 *  `/rh/collaborateurs/[id]` ou `/rh/consultants/[id]`. Hors de la ligne
 *  hiérarchique et sans `RH_ENTRETIENS` : introuvable (règle 10). Chaque
 *  ouverture par quelqu'un d'autre que la personne est tracée.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { DossierRhVue } from "@/components/rh/dossier-rh";
import { lireDossierRh } from "@/lib/services/competences";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Bilans et entretiens" };
export const dynamic = "force-dynamic";

export default async function PageDossierRh({ params }: { params: Promise<{ genre: string; id: string }> }) {
  const { genre, id } = await params;
  if (genre !== "collaborateurs" && genre !== "consultants") notFound();
  const resultat = await lireDossierRh({ genre: genre === "collaborateurs" ? "UTILISATEUR" : "CANDIDAT", id }, await contexteLecture());
  if (!resultat.succes) notFound();
  const dossier = resultat.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Qualité" }, { libelle: "Bilans et entretiens", href: "/rh" }, { libelle: dossier.nom }]}
        titre={dossier.nom}
        sousTitre="Bilans annuels, entretiens de parcours professionnel et formations. Visible de la personne, de sa ligne hiérarchique et des RH — jamais d'un collègue."
      />
      <div className="max-w-4xl p-4 sm:p-8">
        <DossierRhVue dossier={dossier} />
      </div>
    </>
  );
}
