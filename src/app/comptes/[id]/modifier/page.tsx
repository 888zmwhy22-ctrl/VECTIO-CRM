/** Modification d'une entreprise. */

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireCompte } from "@/app/comptes/formulaire-compte";
import { modifierCompte, supprimerCompte } from "@/app/comptes/actions";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BoutonSuppression } from "@/components/ui/bouton-suppression";
import { formaterNombre } from "@/lib/utils";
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
    db.compte.findUnique({
      where: { id },
      include: { _count: { select: { contacts: true, filiales: true } } },
    }),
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
      <div className="max-w-4xl space-y-6 p-8">
        <FormulaireCompte
          action={modifierCompte.bind(null, id)}
          compte={compte}
          comptesParents={comptesParents}
          utilisateurs={utilisateurs}
        />

        {/* Zone de danger, volontairement séparée du formulaire. */}
        <Carte className="border-danger/25">
          <EnTeteCarte
            titre="Supprimer ce compte"
            sousTitre="Action irréversible."
            className="border-danger/20"
            action={
              <BoutonSuppression
                action={supprimerCompte.bind(null, id)}
                titre={`Supprimer ${compte.nom} ?`}
                description="La fiche entreprise sera définitivement effacée."
                consequences={[
                  compte._count.contacts > 0
                    ? `Les ${formaterNombre(compte._count.contacts)} contact(s) rattaché(s) sont CONSERVÉS, mais deviennent « non rattachés ».`
                    : "Aucun contact n'est rattaché à ce compte.",
                  compte._count.filiales > 0
                    ? `Les ${formaterNombre(compte._count.filiales)} filiale(s) sont conservées et deviennent des entités indépendantes.`
                    : "Aucune filiale n'est rattachée.",
                  "L'historique des imports n'est pas modifié.",
                ]}
                redirectionApres="/comptes"
              />
            }
          />
        </Carte>
      </div>
    </>
  );
}
