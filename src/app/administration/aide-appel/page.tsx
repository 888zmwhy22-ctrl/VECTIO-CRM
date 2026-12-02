/**
 * =============================================================================
 *  Administration › Aide à l'appel — les phrases d'accroche
 * =============================================================================
 *  Communes au groupe (décision de Louis du 02/12/2026), réservées à
 *  `GERER_MODELES_ACCROCHE`. La barrière est dans le service ; le « page
 *  introuvable » n'est qu'une politesse pour le navigateur.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireReglageAccroche } from "@/lib/services/aide-appel";
import { FormulairePhrases } from "@/app/administration/aide-appel/formulaire-phrases";

export const metadata: Metadata = { title: "Aide à l'appel" };
export const dynamic = "force-dynamic";

export default async function PageAideAppel() {
  const resultat = await lireReglageAccroche(await contexteLecture());
  if (!resultat.succes) notFound();
  return (
    <>
      <EnTetePage
        titre="Aide à l'appel"
        sousTitre="Les phrases proposées dans le panneau « Pour accrocher » du mode appel. Elles ne se remplissent que de faits du CRM."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte>
          <EnTeteCarte titre="Phrases d'accroche" sousTitre="Une phrase n'est proposée que si son appui existe ; trois au plus, de la plus forte à la plus faible." />
          <FormulairePhrases modeles={resultat.donnees} />
        </Carte>
      </div>
    </>
  );
}
