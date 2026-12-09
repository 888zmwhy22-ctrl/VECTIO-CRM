/** Création d'un besoin client. */

import type { Metadata } from "next";
import { perimetreDe } from "@/lib/services/perimetre";
import { societesPorteusesDe } from "@/lib/services/societes";
import { lireListesBesoin, optionsDeValeurs } from "@/lib/services/origines-besoin";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireBesoin } from "@/app/besoins/formulaire-besoin";
import { creerBesoin } from "@/app/besoins/actions";
import {
  listerOptionsComptes,
  listerOptionsContacts,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";
import { contexteLecture, entiteActive } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Nouveau besoin" };
export const dynamic = "force-dynamic";

export default async function PageNouveauBesoin({
  searchParams,
}: {
  searchParams: Promise<{ compte?: string }>;
}) {
  const parametres = await searchParams;

  // Les menus ne proposent que ce que la personne voit (lot 9d, règle 32).
  const contexte = await contexteLecture();
  const perimetre = await perimetreDe(contexte);
  // Les sociétés où l'on peut faire naître un besoin : les siennes (règle 32).
  const societes = (await societesPorteusesDe(contexte)).map((societe) => ({
    valeur: societe.code,
    libelle: societe.nom,
  }));
  const [comptes, contacts, utilisateurs, entite, listes] = await Promise.all([
    listerOptionsComptes(perimetre),
    listerOptionsContacts(perimetre),
    listerOptionsUtilisateurs(),
    entiteActive(),
    lireListesBesoin(),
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
          societes={societes}
          origines={optionsDeValeurs(listes.origines)}
          plateformes={optionsDeValeurs(listes.plateformes)}
        />
      </div>
    </>
  );
}
