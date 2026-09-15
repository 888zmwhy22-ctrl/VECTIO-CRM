/**
 * Création d'un contact.
 *
 * Page serveur : elle charge les listes déroulantes puis délègue l'affichage au
 * formulaire, qui est un composant client.
 */

import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireContact } from "@/app/contacts/formulaire-contact";
import { creerContact } from "@/app/contacts/actions";
import {
  listerOptionsComptes,
  listerOptionsManagers,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";

export const metadata: Metadata = { title: "Nouveau contact" };
export const dynamic = "force-dynamic";

export default async function PageNouveauContact({
  searchParams,
}: {
  searchParams: Promise<{ compte?: string }>;
}) {
  const parametres = await searchParams;

  const [comptes, managersPossibles, utilisateurs] = await Promise.all([
    listerOptionsComptes(),
    listerOptionsManagers(),
    listerOptionsUtilisateurs(),
  ]);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Contacts", href: "/contacts" }, { libelle: "Nouveau" }]}
        titre="Nouveau contact"
        sousTitre="Ajoutez une personne à votre base de prospection."
      />
      <div className="max-w-4xl p-8">
        <FormulaireContact
          action={creerContact}
          comptes={comptes}
          managersPossibles={managersPossibles}
          utilisateurs={utilisateurs}
          compteParDefaut={parametres.compte}
        />
      </div>
    </>
  );
}
