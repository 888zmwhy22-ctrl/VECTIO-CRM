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
import { modifierContact, supprimerContact } from "@/app/contacts/actions";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BoutonSuppression } from "@/components/ui/bouton-suppression";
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
      <div className="max-w-4xl space-y-6 p-8">
        <FormulaireContact
          action={modifierContact.bind(null, id)}
          contact={contact}
          comptes={comptes}
          managersPossibles={managersPossibles}
          utilisateurs={utilisateurs}
        />

        {/* Zone de danger, volontairement séparée du formulaire pour qu'aucune
            suppression ne puisse résulter d'un clic mal placé. */}
        <Carte className="border-danger/25">
          <EnTeteCarte
            titre="Supprimer ce contact"
            sousTitre="Action irréversible."
            className="border-danger/20"
            action={
              <BoutonSuppression
                action={supprimerContact.bind(null, id)}
                titre={`Supprimer ${nomComplet(contact.prenom, contact.nom)} ?`}
                description="Cette fiche et tout son historique seront définitivement effacés."
                consequences={[
                  "Le contact disparaît de toutes les listes de prospection.",
                  "L'entreprise rattachée et les autres contacts ne sont pas touchés.",
                  contact.optOut
                    ? "⚠️ Ce contact s'est opposé au démarchage : le supprimer efface la preuve de son opposition, et un futur import pourrait le réintroduire. Mieux vaut le conserver."
                    : "Si ce contact figure dans un fichier que vous réimporterez, il sera recréé.",
                ]}
                redirectionApres="/contacts"
              />
            }
          />
        </Carte>
      </div>
    </>
  );
}
