/**
 * =============================================================================
 *  Déclarer une réclamation (lot « Qualité ISO 9001 »)
 * =============================================================================
 *  Ouverte depuis le registre, ou depuis une fiche compte, mission ou
 *  consultant — qui passe alors son identifiant dans l'adresse. Une seule
 *  fiche rattachée : la mission l'emporte sur le compte, le compte sur la
 *  personne, comme dans le service.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { FormulaireDeclaration } from "@/app/qualite/reclamations/nouvelle/formulaire";
import { fonctionActive } from "@/lib/interrupteurs";
import { lireRattachementPropose } from "@/lib/services/reclamations";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Déclarer une réclamation" };
export const dynamic = "force-dynamic";

function premier(valeur: string | string[] | undefined): string | undefined {
  const brut = Array.isArray(valeur) ? valeur[0] : valeur;
  return brut && brut.length <= 64 ? brut : undefined;
}

export default async function PageDeclarer({
  searchParams,
}: {
  searchParams: Promise<{ compte?: string | string[]; mission?: string | string[]; candidat?: string | string[] }>;
}) {
  if (!fonctionActive("QUALITE_ISO")) notFound();
  const parametres = await searchParams;
  const missionId = premier(parametres.mission);
  const compteId = missionId ? undefined : premier(parametres.compte);
  const candidatId = missionId || compteId ? undefined : premier(parametres.candidat);

  const contexte = await contexteLecture();
  const rattachement = await lireRattachementPropose(contexte, { missionId, compteId, candidatId });
  const origineProposee = missionId || compteId ? "CLIENT" : candidatId ? "CONSULTANT" : "INTERNE";

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Qualité" }, { libelle: "Réclamations", href: "/qualite/reclamations" }, { libelle: "Déclarer" }]}
        titre="Déclarer une réclamation"
        sousTitre="Ce qui s'est passé, quand, et sur quoi. La suite — cause, actions, vérification — se fait depuis la fiche."
      />
      <div className="max-w-3xl p-4 sm:p-8">
        <Carte>
          <EnTeteCarte
            titre="La déclaration"
            sousTitre={rattachement ? `Rattachée à : ${rattachement}` : "Sans fiche rattachée : une non-conformité interne, un écart d'audit."}
          />
          <FormulaireDeclaration
            rattachement={
              rattachement ? { compteId: compteId ?? null, missionId: missionId ?? null, candidatId: candidatId ?? null } : null
            }
            origineProposee={origineProposee}
          />
        </Carte>
      </div>
    </>
  );
}
