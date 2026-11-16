/**
 * =============================================================================
 *  Conversion des objectifs du lot 10a
 * =============================================================================
 *  L'aperçu d'abord — avant, après, conflits et valeurs écartées —, puis un
 *  bouton. Le plan montré est EXACTEMENT celui qui sera écrit
 *  (`planifierConversion`). Réservé à `REGLER_PILOTAGE` ; la barrière est
 *  dans le service.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { lireApercuConversion } from "@/lib/services/conversion-objectifs";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { ApercuConversion } from "@/app/administration/pilotage/conversion-objectifs/apercu-conversion";

export const metadata: Metadata = { title: "Conversion des objectifs" };
export const dynamic = "force-dynamic";

export default async function PageConversionObjectifs() {
  const resultat = await lireApercuConversion(await contexteLecture());
  if (!resultat.succes) notFound();

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Administration" },
          { libelle: "Charge et point hebdo", href: "/administration/pilotage" },
          { libelle: "Conversion des objectifs" },
        ]}
        titre="Conversion des objectifs"
        sousTitre="Les objectifs posés période par période deviennent des objectifs annuels, répartis au prorata des jours ouvrés. Le passé est repris à l'identique ; l'ancienne table reste intacte."
      />
      <div className="space-y-6 p-4 sm:p-8">
        <ApercuConversion apercu={resultat.donnees} />
      </div>
    </>
  );
}
