/** Modification et archivage d'une entreprise. */

import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireCompte } from "@/app/comptes/formulaire-compte";
import { archiverCompte, modifierCompte } from "@/app/comptes/actions";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BoutonArchivage } from "@/components/archivage/bouton-archivage";
import { ACTIF } from "@/lib/archivage";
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

  const compte = await db.compte.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          contacts: { where: ACTIF },
          filiales: { where: ACTIF },
          besoins: { where: ACTIF },
        },
      },
    },
  });

  if (!compte) notFound();

  // Une fiche archivée est en lecture seule : sa fiche propose de la restaurer.
  if (compte.archiveLe) redirect(`/comptes/${id}`);

  const [comptesParents, utilisateurs] = await Promise.all([
    // On exclut le compte lui-même de la liste des maisons-mères possibles :
    // une entreprise ne peut pas être sa propre filiale.
    listerOptionsComptesParents(id, [compte.compteParentId]),
    listerOptionsUtilisateurs(),
  ]);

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

        {/* Zone d'archivage, volontairement séparée du formulaire. */}
        <Carte className="border-attention/25">
          <EnTeteCarte
            titre="Archiver ce compte"
            sousTitre="Retire l'entreprise des vues courantes. Réversible à tout moment."
            className="border-attention/20"
            action={
              <BoutonArchivage
                action={archiverCompte.bind(null, id)}
                titre={`Archiver ${compte.nom} ?`}
                description="L'entreprise disparaît des listes, des compteurs et des menus. Rien n'est effacé : la fiche reste consultable via le filtre « Archives » et peut être restaurée."
                consequences={[
                  compte._count.contacts > 0
                    ? `Ses ${formaterNombre(compte._count.contacts)} contact(s) restent actifs et rattachés à elle.`
                    : "Aucun contact actif n'y est rattaché.",
                  compte._count.besoins > 0
                    ? `Ses ${formaterNombre(compte._count.besoins)} besoin(s) restent actifs : archivez-les à part si nécessaire.`
                    : "Aucun besoin actif n'y est rattaché.",
                  compte._count.filiales > 0
                    ? `Ses ${formaterNombre(compte._count.filiales)} filiale(s) restent actives et rattachées.`
                    : "Aucune filiale active n'y est rattachée.",
                  "Un import citant cette entreprise la restaurera automatiquement.",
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
