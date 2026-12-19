/**
 * LE PLACEMENT ÉCLAIR (19/12/2026) : `/missions/placement`.
 *
 * - `?candidat=<id>` (« Mettre en mission », fiche candidat) ou
 *   `?besoin=<id>` (« Placer un candidat directement », fiche besoin) : le
 *   formulaire unique — client, poste, TJM, contrat, dates, pièces.
 * - `?mission=<id>` : la mission est créée ; les documents se génèrent d'un
 *   clic (PTF, ordre de mission, contrat), en BROUILLON, jamais bloquants.
 *
 * Aucune entrée de menu (règle 34) : la page s'ouvre depuis les deux fiches.
 */

import Link from "next/link";
import type { Metadata } from "next";
import { CheckCircle2 } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { GenererDocument } from "@/components/documents/generer-document";
import { ContratsDeLaFiche } from "@/components/contrats/contrats-de-la-fiche";
import { BoutonLien, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { cleJour } from "@/lib/periodes";
import { lireDocumentsDuPlacement, lirePreparationPlacement } from "@/lib/services/placement-eclair";
import { contexteLecture, entiteActive } from "@/lib/utilisateur-courant";
import { FormulairePlacement } from "./formulaire-placement";

export const metadata: Metadata = { title: "Placement éclair" };

type Parametres = { candidat?: string; besoin?: string; mission?: string; rappels?: string };

export default async function PagePlacement({ searchParams }: { searchParams: Promise<Parametres> }) {
  const parametres = await searchParams;
  const contexte = await contexteLecture();

  if (parametres.mission) {
    const lus = await lireDocumentsDuPlacement(parametres.mission, contexte);
    if (!lus.succes) {
      return (
        <>
          <EnTetePage titre="Placement éclair" />
          <EtatVide titre="Mission introuvable" description={lus.message} rienAFaire />
        </>
      );
    }
    const placement = lus.donnees;
    const rappels = (parametres.rappels ?? "").split("|").filter(Boolean);
    return (
      <>
        <EnTetePage
          filAriane={[{ libelle: "Missions", href: "/missions" }, { libelle: "Placement éclair" }]}
          titre={`${placement.nomConsultant} chez ${placement.client}`}
          sousTitre={placement.statut === "EN_COURS" ? "Mission créée et démarrée." : "Mission créée, à démarrer."}
          actions={<BoutonLien href={`/missions/${placement.missionId}`}>Ouvrir la mission</BoutonLien>}
        />
        <div className="max-w-4xl space-y-6 p-8" data-placement-termine={placement.missionId}>
          <Carte>
            <div className="flex items-start gap-3 p-5 text-sm">
              <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-succes" />
              <div>
                <p className="font-medium text-texte">Besoin, R+, RH+{placement.statut === "EN_COURS" ? " et D+" : ""} enregistrés en un geste.</p>
                {rappels.length > 0 ? (
                  <div className="mt-2" data-placement-rappels="">
                    <p className="text-texte-doux">À compléter plus tard (rien ne bloque) :</p>
                    <ul className="mt-1 list-disc pl-5 text-texte">
                      {rappels.map((rappel) => (
                        <li key={rappel}>{rappel}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>
          </Carte>

          <Carte>
            <EnTeteCarte titre="Documents à générer" />
            <p className="px-5 pt-4 text-xs text-texte-doux">
              Pré-remplis depuis le besoin et la mission. Ce sont des brouillons : seule la pièce signée, déposée, compte au D+.
            </p>
            <ul className="space-y-3 p-5">
              {placement.documents.map((document) => (
                <li key={document.type} data-document-propose={document.type}>
                  {document.modeleDepose ? (
                    <GenererDocument
                      type={document.type}
                      ficheId={document.ficheId}
                      libelle={document.libelle}
                      candidats={document.candidatId ? [{ id: document.candidatId, libelle: placement.nomConsultant }] : undefined}
                    />
                  ) : (
                    <p className="text-sm text-texte">
                      <span className="font-medium">{document.libelle}</span> — <span className="text-texte-doux">{document.message}</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {placement.contrats ? <ContratsDeLaFiche source="MISSION" ficheId={placement.missionId} donnees={placement.contrats} /> : null}
          </Carte>

          <p className="text-sm">
            <Link className="text-marque-texte underline" href={`/candidats/${placement.candidatId}`}>
              Retour au candidat
            </Link>
          </p>
        </div>
      </>
    );
  }

  const preparation = await lirePreparationPlacement({ candidatId: parametres.candidat, besoinId: parametres.besoin }, contexte);
  if (!preparation.succes) {
    return (
      <>
        <EnTetePage titre="Placement éclair" />
        <EtatVide titre="Placement indisponible" description={preparation.message} rienAFaire />
      </>
    );
  }
  const { candidat, besoin, comptes, candidats, societes } = preparation.donnees;
  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Missions", href: "/missions" }, { libelle: "Placement éclair" }]}
        titre="Placement éclair"
        sousTitre="Créer la mission de bout en bout : client, besoin, R+, RH+ et D+ en un seul geste."
      />
      <div className="max-w-4xl p-8">
        <FormulairePlacement
          aujourdhui={cleJour(new Date())}
          candidat={candidat}
          besoin={besoin}
          comptes={comptes}
          candidats={candidats}
          societes={societes}
          societeParDefaut={await entiteActive()}
        />
      </div>
    </>
  );
}
