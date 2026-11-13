/**
 * =============================================================================
 *  Charge et point hebdo (lot 10a)
 * =============================================================================
 *  Les seuils de la jauge de charge — besoins qui mettent la prospection en
 *  pause, RDV minimum sur trois semaines, appels par jour —, pour tous puis
 *  personne par personne, et le jour du point hebdo. « Ma journée » (lot 10b)
 *  les lira ; c'est ici qu'on les décide.
 *
 *  Réservé à `REGLER_PILOTAGE`. La barrière est dans le service ; le « page
 *  introuvable » n'est qu'une politesse pour le navigateur.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { lireReglagesPilotage } from "@/lib/services/reglages-pilotage";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { FormulairesReglages } from "@/app/administration/pilotage/formulaires-reglages";

export const metadata: Metadata = { title: "Charge et point hebdo" };
export const dynamic = "force-dynamic";

export default async function PageReglagesPilotage() {
  const resultat = await lireReglagesPilotage(await contexteLecture());
  if (!resultat.succes) notFound();

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Charge et point hebdo" }]}
        titre="Charge et point hebdo"
        sousTitre="Les seuils qui disent à chacun s'il faut prospecter ou staffer, le jour du point hebdo et la probabilité qu'un besoin aboutisse à chaque étape."
      />
      <div className="space-y-6 p-4 sm:p-8">
        <FormulairesReglages general={resultat.donnees.general} personnes={resultat.donnees.personnes} />
      </div>
    </>
  );
}
