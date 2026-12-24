/**
 * Création d'un besoin de PRESTATION. On n'y entre que par le choix
 * (`/besoins/creer`, 24/12/2026) : ouverte sans `?type=prestation`, la page
 * renvoie au choix — un lien écrit à côté ne crée jamais un type « par défaut ».
 */

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BandeauTypeBesoin } from "@/components/besoins/type-de-besoin";
import { adresseDuChoix, formulaireOuvertParLeChoix } from "@/lib/choix-type-besoin";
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

export const metadata: Metadata = { title: "Nouveau besoin de prestation" };
export const dynamic = "force-dynamic";

export default async function PageNouveauBesoin({
  searchParams,
}: {
  searchParams: Promise<{ compte?: string; type?: string }>;
}) {
  const parametres = await searchParams;
  if (!formulaireOuvertParLeChoix("prestation", parametres.type)) redirect(adresseDuChoix({ compte: parametres.compte }));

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
        filAriane={[{ libelle: "Besoins & RT", href: "/besoins" }, { libelle: "Créer", href: adresseDuChoix({ compte: parametres.compte }) }, { libelle: "Prestation" }]}
        titre="Nouveau besoin de prestation"
        sousTitre="Enregistrez une recherche de profil exprimée par un client."
      />
      <div className="max-w-4xl space-y-6 p-8">
        <BandeauTypeBesoin type="prestation" />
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
