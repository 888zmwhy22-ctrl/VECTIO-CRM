/**
 * =============================================================================
 *  Objectifs en mois entiers (lot 16)
 * =============================================================================
 *  L'aperçu d'abord — chaque mois, l'avant exact et l'après entier —, puis un
 *  bouton. Le plan montré est EXACTEMENT celui qui sera écrit, et c'est déjà
 *  ce que les écrans affichent. Réservé à `REGLER_PILOTAGE` ; la barrière est
 *  dans le service.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { lireApercuArrondi } from "@/lib/services/arrondi-objectifs";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { ApercuArrondi } from "@/app/administration/pilotage/arrondi-objectifs/apercu-arrondi";

export const metadata: Metadata = { title: "Objectifs en mois entiers" };
export const dynamic = "force-dynamic";

export default async function PageArrondiObjectifs() {
  const resultat = await lireApercuArrondi(await contexteLecture());
  if (!resultat.succes) notFound();

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Administration" },
          { libelle: "Charge et point hebdo", href: "/administration/pilotage" },
          { libelle: "Objectifs en mois entiers" },
        ]}
        titre="Objectifs en mois entiers"
        sousTitre="Un objectif est désormais un nombre entier par mois ; le trimestre et l'année en sont la somme. Les objectifs posés en rythme s'arrondissent ici, mois par mois, à l'entier le plus proche. L'ancien rythme reste intact."
      />
      <div className="space-y-6 p-4 sm:p-8">
        <ApercuArrondi apercu={resultat.donnees} />
      </div>
    </>
  );
}
