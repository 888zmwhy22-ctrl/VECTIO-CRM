/**
 * Modification et archivage d'un contact.
 *
 * L'identifiant est « attaché » à l'action serveur via `.bind()`. C'est la
 * méthode recommandée par React : elle transmet l'identifiant sans le faire
 * transiter par un champ caché du formulaire, donc sans possibilité de le
 * falsifier depuis le navigateur.
 */

import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { perimetreDe } from "@/lib/services/perimetre";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireContact } from "@/app/contacts/formulaire-contact";
import { archiverContact, modifierContact } from "@/app/contacts/actions";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { BoutonArchivage } from "@/components/archivage/bouton-archivage";
import {
  listerOptionsComptes,
  listerOptionsManagers,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";
import { nomComplet } from "@/lib/utils";
import { lireContactAModifier } from "@/lib/services/contacts";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { peutReattribuer } from "@/lib/services/droits";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const lu = await lireContactAModifier(id, await contexteLecture());
  return {
    title: lu.succes
      ? `Modifier ${nomComplet(lu.donnees.prenom, lu.donnees.nom)}`
      : "Contact introuvable",
  };
}

export default async function PageModifierContact({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const lu = await lireContactAModifier(id, await contexteLecture());
  if (!lu.succes) notFound();
  const contact = lu.donnees;

  // Une fiche archivée est en lecture seule : sa fiche propose de la restaurer.
  if (contact.archiveLe) redirect(`/contacts/${id}`);

  // Les menus ne proposent que ce que la personne voit (lot 9d, règle 32).
  const perimetre = await perimetreDe(await contexteLecture());
  const [comptes, managersPossibles, utilisateurs] = await Promise.all([
    listerOptionsComptes(perimetre, [contact.compteId]),
    listerOptionsManagers(perimetre, id, [contact.managerId]),
    listerOptionsUtilisateurs(),
  ]);

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Contacts", href: "/comptes?onglet=contacts" },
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
          utilisateurs={peutReattribuer(await contexteLecture()) ? utilisateurs : null}
        />

        {/* Zone d'archivage, volontairement séparée du formulaire pour
            qu'aucun archivage ne puisse résulter d'un clic mal placé. */}
        <Carte className="border-attention/25">
          <EnTeteCarte
            titre="Archiver ce contact"
            sousTitre="Retire la personne des vues courantes et du démarchage. Réversible à tout moment."
            className="border-attention/20"
            action={
              <BoutonArchivage
                action={archiverContact.bind(null, id)}
                titre={`Archiver ${nomComplet(contact.prenom, contact.nom)} ?`}
                description="La fiche disparaît des listes, des compteurs et des menus. Rien n'est effacé : elle reste consultable via le filtre « Archives » et peut être restaurée, avec tout son historique."
                consequences={[
                  "Le contact est retiré de toutes les campagnes ; ses appartenances aux listes reviendront s'il est restauré.",
                  "L'entreprise rattachée et les autres contacts ne sont pas touchés.",
                  contact.optOut
                    ? "Son opposition au démarchage est conservée, avec sa date : un futur import ne pourra pas le réactiver."
                    : "S'il figure dans un fichier que vous réimporterez, il sera restauré automatiquement.",
                ]}
                redirectionApres="/comptes?onglet=contacts"
              />
            }
          />
        </Carte>
      </div>
    </>
  );
}
