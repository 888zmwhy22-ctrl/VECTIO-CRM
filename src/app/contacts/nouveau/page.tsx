/**
 * Création d'un contact.
 *
 * Page serveur : elle charge les listes déroulantes puis délègue l'affichage au
 * formulaire, qui est un composant client.
 */

import type { Metadata } from "next";
import { perimetreDe } from "@/lib/services/perimetre";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { peutReattribuer } from "@/lib/services/droits";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireContact } from "@/app/contacts/formulaire-contact";
import { fonctionActive } from "@/lib/interrupteurs";
import { creerContact, creerContactDepuisAppelFlunter } from "@/app/contacts/actions";
import { lireAppelInconnuPourContact } from "@/lib/services/flunter-inconnus";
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
  searchParams: Promise<{ compte?: string; appelFlunter?: string }>;
}) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();

  // Lot « Flunter » : partir d'un appel vers un inconnu. L'adresse ne porte
  // que l'identifiant de l'appel, jamais une donnée de la personne ; un appel
  // qui n'est plus à traiter (ou pas à soi) laisse le formulaire vide.
  const appel = parametres.appelFlunter ? await lireAppelInconnuPourContact(parametres.appelFlunter, contexte) : null;
  const depuisAppel = appel?.succes ? appel.donnees : undefined;

  // Les menus ne proposent que ce que la personne voit (lot 9d, règle 32).
  const perimetre = await perimetreDe(contexte);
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
          action={depuisAppel && parametres.appelFlunter ? creerContactDepuisAppelFlunter.bind(null, parametres.appelFlunter) : creerContact}
          depuisAppel={depuisAppel}
          comptes={comptes}
          managersPossibles={managersPossibles}
          utilisateurs={peutReattribuer(contexte) ? utilisateurs : null}
          compteParDefaut={parametres.compte}
          preRemplissage={fonctionActive("PRE_REMPLISSAGE")}
        />
      </div>
    </>
  );
}
