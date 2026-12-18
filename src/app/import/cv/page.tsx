/**
 * « Importer des CV » (18/12/2026) : le sourcing éclair sur un paquet de
 * fichiers. Écran À PART de l'import Excel, ouvert depuis la page d'import :
 * un petit lot le retire sans rien toucher d'autre. Le service
 * (`src/lib/services/import-cv.ts`) décide de tout, la permission comprise.
 */

import type { Metadata } from "next";
import { FileStack } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EtatVide } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { aLaPermission } from "@/lib/services/droits";
import { societesPorteusesDe } from "@/lib/services/societes";
import { lireSourcesCandidat, optionsDeSources } from "@/lib/services/sources-candidat";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { ImportCv } from "@/app/import/cv/import-cv";

export const metadata: Metadata = { title: "Importer des CV" };
export const dynamic = "force-dynamic";

export default async function PageImportCv() {
  const contexte = await contexteLecture();
  const autorise = aLaPermission(contexte, "RECRUTEMENT_IMPORTER") && !contexte.observateur;

  if (!autorise) {
    return (
      <>
        <EnTetePage titre="Importer des CV" />
        <div className="max-w-5xl p-8">
          <Carte>
            <EtatVide
              rienAFaire
              icone={<FileStack className="size-5" />}
              titre="Réservé à qui importe des candidats"
              description="Il faut la permission « Importer un fichier de candidats », et l'import ne se fait jamais en « voir comme »."
            />
          </Carte>
        </div>
      </>
    );
  }

  const [societes, sources, utilisateurs] = await Promise.all([
    societesPorteusesDe(contexte),
    lireSourcesCandidat(),
    listerOptionsUtilisateurs(),
  ]);

  return (
    <>
      <EnTetePage
        titre="Importer des CV"
        sousTitre="Déposez plusieurs CV d'un coup : chacun crée sa fiche, ou complète celle qui existe déjà."
      />
      <div className="max-w-5xl space-y-6 p-8">
        <ImportCv
          societes={societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom }))}
          societeParDefaut={societes.length === 1 ? societes[0].code : ""}
          sources={optionsDeSources(sources)}
          utilisateurs={utilisateurs.map((utilisateur) => ({ valeur: utilisateur.id, libelle: utilisateur.libelle }))}
          moi={contexte.utilisateurId ?? ""}
          peutChoisirSourcePar={aLaPermission(contexte, "GERER_SOURCING")}
        />
      </div>
    </>
  );
}
