/**
 * Modification d'un contact.
 *
 * L'identifiant est « attaché » à l'action serveur via `.bind()`. C'est la
 * méthode recommandée par React : elle transmet l'identifiant sans le faire
 * transiter par un champ caché du formulaire, donc sans possibilité de le
 * falsifier depuis le navigateur.
 */

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireContact } from "@/app/contacts/formulaire-contact";
import { modifierContact } from "@/app/contacts/actions";
import {
  listerOptionsComptes,
  listerOptionsManagers,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";
import { nomComplet } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const contact = await db.contact.findUnique({
    where: { id },
    select: { prenom: true, nom: true },
  });
  return {
    title: contact ? `Modifier ${nomComplet(contact.prenom, contact.nom)}` : "Contact introuvable",
  };
}

export default async function PageModifierContact({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [contact, comptes, managersPossibles, utilisateurs] = await Promise.all([
    db.contact.findUnique({ where: { id } }),
    listerOptionsComptes(),
    listerOptionsManagers(id),
    listerOptionsUtilisateurs(),
  ]);

  if (!contact) notFound();

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Contacts", href: "/contacts" },
          { libelle: nomComplet(contact.prenom, contact.nom), href: `/contacts/${id}` },
          { libelle: "Modifier" },
        ]}
        titre={`Modifier ${nomComplet(contact.prenom, contact.nom)}`}
      />
      <div className="max-w-4xl p-8">
        <FormulaireContact
          action={modifierContact.bind(null, id)}
          contact={contact}
          comptes={comptes}
          managersPossibles={managersPossibles}
          utilisateurs={utilisateurs}
        />
      </div>
    </>
  );
}
