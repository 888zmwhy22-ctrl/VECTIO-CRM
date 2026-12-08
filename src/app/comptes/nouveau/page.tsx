/** Création d'une entreprise. */

import type { Metadata } from "next";
import { perimetreDe } from "@/lib/services/perimetre";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { peutReattribuer } from "@/lib/services/droits";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireCompte } from "@/app/comptes/formulaire-compte";
import { creerCompte } from "@/app/comptes/actions";
import {
  listerOptionsComptesParents,
  listerOptionsUtilisateurs,
} from "@/lib/options-formulaire";

export const metadata: Metadata = { title: "Nouveau compte" };
export const dynamic = "force-dynamic";

export default async function PageNouveauCompte() {
  const [comptesParents, utilisateurs] = await Promise.all([
    listerOptionsComptesParents(await perimetreDe(await contexteLecture())),
    listerOptionsUtilisateurs(),
  ]);

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Comptes", href: "/comptes" }, { libelle: "Nouveau" }]}
        titre="Nouveau compte"
        sousTitre="Créez la fiche d'une entreprise prospect, cliente ou partenaire."
      />
      <div className="max-w-4xl p-8">
        <FormulaireCompte
          action={creerCompte}
          comptesParents={comptesParents}
          utilisateurs={peutReattribuer(await contexteLecture()) ? utilisateurs : null}
        />
      </div>
    </>
  );
}
