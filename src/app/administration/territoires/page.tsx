/**
 * ADMINISTRATION › TERRITOIRES (19/12/2026, audit des retours de Sophie) : le
 * référent de chaque région. La région d'un prospect se déduit du code postal
 * de son compte (`src/lib/regions.ts`) ; son référent s'affiche sur le
 * prospect, pour information — il ne réserve, ne ferme ni n'attribue rien.
 * Les Founders le règlent (`lireReglageReferents`, `GERER_MODELES_ACCROCHE`).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { lireReglageReferents } from "@/lib/services/referents-regions";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { ReferentsRegions } from "./referents-regions";

export const metadata: Metadata = { title: "Territoires" };
export const dynamic = "force-dynamic";

export default async function PageTerritoires() {
  const contexte = await contexteLecture();
  const referents = await lireReglageReferents(contexte);
  if (!referents.succes) notFound();
  const personnes = await listerOptionsUtilisateurs();
  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration", href: "/administration" }, { libelle: "Territoires" }]}
        titre="Territoires"
        sousTitre="Le référent de chaque région, affiché sur les prospects pour information. Il ne réserve ni ne ferme rien : un prospect sans code postal reste à tous."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        <Carte>
          <EnTeteCarte
            titre="Référents de région"
            sousTitre="La région d'un prospect se déduit du code postal de son compte (sinon d'une ville sans ambiguïté)."
          />
          <ReferentsRegions lignes={referents.donnees} personnes={personnes} />
        </Carte>
      </div>
    </>
  );
}
