/** Modification et suppression d'un besoin client. */

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireBesoin } from "@/app/besoins/formulaire-besoin";
import { modifierBesoin, supprimerBesoin } from "@/app/besoins/actions";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BoutonSuppression } from "@/components/ui/bouton-suppression";
import {
  listerOptionsComptes,
  listerOptionsContacts,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";
import { formaterNombre } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const besoin = await db.besoin.findUnique({ where: { id }, select: { titre: true } });
  return { title: besoin ? `Modifier ${besoin.titre}` : "Besoin introuvable" };
}

export default async function PageModifierBesoin({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const besoin = await db.besoin.findUnique({
    where: { id },
    include: { _count: { select: { activites: true, taches: true } } },
  });

  if (!besoin) notFound();

  const [comptes, contacts, utilisateurs] = await Promise.all([
    listerOptionsComptes(),
    listerOptionsContacts(),
    listerOptionsUtilisateurs(),
  ]);

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Besoins", href: "/besoins" },
          { libelle: besoin.titre, href: `/besoins/${id}` },
          { libelle: "Modifier" },
        ]}
        titre={`Modifier « ${besoin.titre} »`}
      />
      <div className="max-w-4xl space-y-6 p-8">
        <FormulaireBesoin
          action={modifierBesoin.bind(null, id)}
          besoin={besoin}
          comptes={comptes}
          contacts={contacts}
          utilisateurs={utilisateurs}
        />

        <Carte className="border-danger/25">
          <EnTeteCarte
            titre="Supprimer ce besoin"
            sousTitre="Action irréversible."
            className="border-danger/20"
            action={
              <BoutonSuppression
                action={supprimerBesoin.bind(null, id)}
                titre={`Supprimer « ${besoin.titre} » ?`}
                description="Le besoin et tout son suivi seront définitivement effacés."
                consequences={[
                  besoin._count.activites > 0
                    ? `Les ${formaterNombre(besoin._count.activites)} échange(s) consigné(s) sur ce besoin disparaissent avec lui.`
                    : "Aucun échange n'est rattaché à ce besoin.",
                  besoin._count.taches > 0
                    ? `Les ${formaterNombre(besoin._count.taches)} tâche(s) liée(s) sont supprimées.`
                    : "Aucune tâche n'est rattachée.",
                  "L'entreprise et les contacts ne sont pas touchés.",
                  "Si ce besoin a été perdu, préférez le statut « Perdu » à la suppression : c'est ce qui vous permettra d'analyser vos échecs.",
                ]}
                redirectionApres="/besoins"
              />
            }
          />
        </Carte>
      </div>
    </>
  );
}
