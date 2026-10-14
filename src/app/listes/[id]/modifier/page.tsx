/** Modification et suppression d'une liste de prospection. */

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireListe } from "@/app/listes/formulaire-liste";
import { modifierListe, supprimerListe } from "@/app/listes/actions";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BoutonSuppression } from "@/components/ui/bouton-suppression";
import { formaterNombre } from "@/lib/utils";
import { ACTIF } from "@/lib/archivage";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const liste = await db.liste.findUnique({ where: { id }, select: { nom: true } });
  return { title: liste ? `Modifier ${liste.nom}` : "Liste introuvable" };
}

export default async function PageModifierListe({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const liste = await db.liste.findUnique({
    where: { id },
    include: { _count: { select: { membres: { where: { contact: { is: ACTIF } } } } } },
  });

  if (!liste) notFound();

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Listes", href: "/listes" },
          { libelle: liste.nom, href: `/listes/${id}` },
          { libelle: "Modifier" },
        ]}
        titre={`Modifier ${liste.nom}`}
      />
      <div className="max-w-3xl space-y-6 p-8">
        <FormulaireListe action={modifierListe.bind(null, id)} liste={liste} />

        <Carte className="border-danger/25">
          <EnTeteCarte
            titre="Supprimer cette liste"
            sousTitre="Action irréversible."
            className="border-danger/20"
            action={
              <BoutonSuppression
                action={supprimerListe.bind(null, id)}
                titre={`Supprimer la liste « ${liste.nom} » ?`}
                description="Seul le regroupement disparaît."
                consequences={[
                  `Les ${formaterNombre(liste._count.membres)} contact(s) de la liste sont CONSERVÉS : seul leur rattachement à cette liste est supprimé.`,
                  "Aucune autre liste n'est affectée.",
                ]}
                redirectionApres="/listes"
              />
            }
          />
        </Carte>
      </div>
    </>
  );
}
