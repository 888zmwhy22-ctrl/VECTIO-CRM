/**
 * ADMINISTRATION › TERRITOIRES (19/12/2026, audit des retours de Sophie) : le
 * référent de chaque région. La région d'un prospect se déduit du code postal
 * de son compte (`src/lib/regions.ts`) ; son référent s'affiche sur le
 * prospect, pour information — il ne réserve, ne ferme ni n'attribue rien.
 * Les Founders le règlent (`lireReglageReferents`, `GERER_MODELES_ACCROCHE`).
 *
 * 21/12/2026 (lot « Territoires », règle 96) : et les DÉPARTEMENTS RÉSERVÉS
 * à un BM, par société (`lireReglageTerritoires`, `REPARTIR_SES_COMPTES`).
 * Chaque carte ne paraît qu'à qui peut la régler ; la page, à qui en règle une.
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { lireReglageReferents } from "@/lib/services/referents-regions";
import { lireReglageTerritoires } from "@/lib/services/reservations-territoire";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { ReferentsRegions } from "./referents-regions";
import { ReservationsTerritoire } from "./reservations-territoire";

export const metadata: Metadata = { title: "Territoires" };
export const dynamic = "force-dynamic";

export default async function PageTerritoires() {
  const contexte = await contexteLecture();
  const [referents, territoires] = await Promise.all([
    lireReglageReferents(contexte),
    lireReglageTerritoires(contexte),
  ]);
  if (!referents.succes && !territoires.succes) notFound();
  const personnes = await listerOptionsUtilisateurs();
  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Administration", href: "/administration" },
          { libelle: "Territoires" },
        ]}
        titre="Territoires"
        sousTitre="Les zones réservées à un Business Manager, et le référent de chaque région. Un département non réservé est à tous ; un prospect sans code postal n'est jamais capté."
      />
      <div className="flex flex-col gap-6 px-8 py-6">
        {territoires.succes ? (
          <Carte>
            <EnTeteCarte
              titre="Zones réservées"
              sousTitre="Dans une société, un département se réserve à un seul Business Manager : ses prospects sortent de la prospection froide des autres (Mode appel, Flunter, listes), avec un badge. Un compte attribué l'emporte sur la zone."
            />
            <ReservationsTerritoire societes={territoires.donnees.societes} />
          </Carte>
        ) : null}
        {referents.succes ? (
          <Carte>
            <EnTeteCarte
              titre="Référents de région"
              sousTitre="La région d'un prospect se déduit de son code postal, sinon de celui de son compte (ou d'une ville sans ambiguïté). Une information : elle ne réserve rien."
            />
            <ReferentsRegions
              lignes={referents.donnees}
              personnes={personnes}
            />
          </Carte>
        ) : null}
      </div>
    </>
  );
}
