/** Modification d'une entreprise. */

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireCompte } from "@/app/comptes/formulaire-compte";
import { modifierCompte } from "@/app/comptes/actions";
import {
  listerOptionsComptesParents,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const compte = await db.compte.findUnique({ where: { id }, select: { nom: true } });
  return { title: compte ? `Modifier ${compte.nom}` : "Compte introuvable" };
}

export default async function PageModifierCompte({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [compte, comptesParents, utilisateurs] = await Promise.all([
    db.compte.findUnique({ where: { id } }),
    // On exclut le compte lui-même de la liste des maisons-mères possibles :
    // une entreprise ne peut pas être sa propre filiale.
    listerOptionsComptesParents(id),
    listerOptionsUtilisateurs(),
  ]);

  if (!compte) notFound();

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Comptes", href: "/comptes" },
          { libelle: compte.nom, href: `/comptes/${id}` },
          { libelle: "Modifier" },
        ]}
        titre={`Modifier ${compte.nom}`}
      />
      <div className="max-w-4xl p-8">
        <FormulaireCompte
          action={modifierCompte.bind(null, id)}
          compte={compte}
          comptesParents={comptesParents}
          utilisateurs={utilisateurs}
        />
      </div>
    </>
  );
}
