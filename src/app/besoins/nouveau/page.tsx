/** Création d'un besoin client. */

import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireBesoin } from "@/app/besoins/formulaire-besoin";
import { creerBesoin } from "@/app/besoins/actions";
import {
  listerOptionsComptes,
  listerOptionsContacts,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";
import { entiteActive } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Nouveau besoin" };
export const dynamic = "force-dynamic";

export default async function PageNouveauBesoin({
  searchParams,
}: {
  searchParams: Promise<{ compte?: string }>;
}) {
  const parametres = await searchParams;

  const [comptes, contacts, utilisateurs, entite] = await Promise.all([
    listerOptionsComptes(),
    listerOptionsContacts(),
    listerOptionsUtilisateurs(),
    entiteActive(),
  ]);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Besoins", href: "/besoins" }, { libelle: "Nouveau" }]}
        titre="Nouveau besoin"
        sousTitre="Enregistrez une recherche de profil exprimée par un client."
      />
      <div className="max-w-4xl p-8">
        <FormulaireBesoin
          action={creerBesoin}
          comptes={comptes}
          contacts={contacts}
          utilisateurs={utilisateurs}
          compteParDefaut={parametres.compte}
          entiteActive={entite}
        />
      </div>
    </>
  );
}
