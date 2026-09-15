/** Création d'une liste de prospection. */

import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { FormulaireListe } from "@/app/listes/formulaire-liste";
import { creerListe } from "@/app/listes/actions";

export const metadata: Metadata = { title: "Nouvelle liste" };

export default function PageNouvelleListe() {
  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Listes", href: "/listes" }, { libelle: "Nouvelle" }]}
        titre="Nouvelle liste"
        sousTitre="Vous pourrez y verser des contacts un par un, ou lors d'un import."
      />
      <div className="max-w-3xl p-8">
        <FormulaireListe action={creerListe} />
      </div>
    </>
  );
}
