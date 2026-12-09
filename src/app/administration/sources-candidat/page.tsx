/**
 * =============================================================================
 *  Administration › Sources des candidats (09/12/2026)
 * =============================================================================
 *  Les outils d'où viennent les candidats — LinkedIn, Malt, Indeed… —,
 *  réglés par les Founders (`GERER_SOURCING`) sans livraison. La barrière est
 *  dans le service ; le « page introuvable » n'est qu'une politesse.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireAdministrationSources } from "@/lib/services/sources-candidat";
import { GestionSources } from "@/app/administration/sources-candidat/gestion-sources";

export const metadata: Metadata = { title: "Sources des candidats" };
export const dynamic = "force-dynamic";

export default async function PageSourcesCandidat() {
  const resultat = await lireAdministrationSources(await contexteLecture());
  if (!resultat.succes) notFound();
  return (
    <>
      <EnTetePage
        titre="Sources des candidats"
        sousTitre="D'où viennent les candidats : l'outil, pas « job board ». Une source archivée n'est plus proposée, mais les fiches qui la portent la gardent."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte>
          <EnTeteCarte
            titre="Les sources"
            sousTitre="Dans l'ordre où le sourcing éclair les propose. Renommer change le libellé partout, jamais le code enregistré sur les fiches."
          />
          <GestionSources sources={resultat.donnees} />
        </Carte>
      </div>
    </>
  );
}
