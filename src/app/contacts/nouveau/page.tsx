/**
 * Création d'un contact.
 *
 * Page serveur : elle charge les listes déroulantes puis délègue l'affichage au
 * formulaire, qui est un composant client.
 */

import type { Metadata } from "next";
import { perimetreDe } from "@/lib/services/perimetre";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireContact } from "@/app/contacts/formulaire-contact";
import { fonctionActive } from "@/lib/interrupteurs";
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

  // Les menus ne proposent que ce que la personne voit (lot 9d, règle 32).
  const perimetre = await perimetreDe(await contexteLecture());
  const [comptes, managersPossibles, utilisateurs] = await Promise.all([
    listerOptionsComptes(perimetre),
    listerOptionsManagers(perimetre),
    listerOptionsUtilisateurs(),
  ]);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Contacts", href: "/comptes?onglet=contacts" }, { libelle: "Nouveau" }]}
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
          preRemplissage={fonctionActive("PRE_REMPLISSAGE")}
        />
      </div>
    </>
  );
}
