/**
 * =============================================================================
 *  Administration › Origines des besoins (09/12/2026)
 * =============================================================================
 *  D'où viennent les besoins (plateforme de référencement, appel d'offres
 *  public, prospection…) et quelles plateformes : réglés par les Founders
 *  (`GERER_ORIGINES_BESOIN`) sans livraison. La barrière est dans le
 *  service ; le « page introuvable » n'est qu'une politesse.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { lireAdministrationOrigines } from "@/lib/services/origines-besoin";
import { GestionListeBesoin } from "@/app/administration/origines-besoin/gestion-liste";
import { formaterNombre } from "@/lib/utils";

export const metadata: Metadata = { title: "Origines des besoins" };
export const dynamic = "force-dynamic";

export default async function PageOriginesBesoin() {
  const resultat = await lireAdministrationOrigines(await contexteLecture());
  if (!resultat.succes) notFound();
  const { origines, plateformes, nonRenseignes } = resultat.donnees;
  return (
    <>
      <EnTetePage
        titre="Origines des besoins"
        sousTitre="D'où viennent les besoins : choisi d'un clic à la création. Une valeur archivée n'est plus proposée, mais les besoins qui la portent la gardent."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte>
          <EnTeteCarte
            titre="Les origines"
            sousTitre={`Dans l'ordre où la création d'un besoin les propose. « Plateforme de référencement » et « Appel d'offres public » cochent « Appel d'offres ». ${formaterNombre(nonRenseignes)} besoin(s) « Non renseigné » (d'avant, importés ou créés automatiquement).`}
          />
          <GestionListeBesoin liste="ORIGINE" sources={origines} exemple="Nouvelle origine (ex. Salon)" />
        </Carte>
        <Carte>
          <EnTeteCarte titre="Les plateformes de référencement" sousTitre="Proposées quand l'origine est « Plateforme de référencement »." />
          <GestionListeBesoin liste="PLATEFORME" sources={plateformes} exemple="Nouvelle plateforme (ex. Pro Unity)" />
        </Carte>
      </div>
    </>
  );
}
