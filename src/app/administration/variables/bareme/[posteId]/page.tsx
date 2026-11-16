/**
 * =============================================================================
 *  Une version du barème d'un poste (lot « Variable »)
 * =============================================================================
 *  « Nouvelle version » part de la version en vigueur ; « Corriger » rouvre
 *  une version existante à sa date d'effet. Dans les deux cas, enregistrer à
 *  une date déjà saisie CORRIGE cette version, une autre date en crée une.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { listerBaremes } from "@/lib/services/baremes";
import { baremeEnVigueur } from "@/lib/baremes";
import { cleJour } from "@/lib/periodes";
import { FormulaireBareme } from "@/app/administration/variables/bareme/[posteId]/formulaire-bareme";

export const metadata: Metadata = { title: "Barème du variable" };
export const dynamic = "force-dynamic";

export default async function PageBareme({
  params,
  searchParams,
}: {
  params: Promise<{ posteId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { posteId } = await params;
  const recherche = await searchParams;
  const versionDemandee = typeof recherche.version === "string" ? recherche.version : null;

  const baremes = await listerBaremes(await contexteLecture());
  if (!baremes.succes) notFound();
  const poste = baremes.donnees.find((ligne) => ligne.id === posteId);
  if (!poste || poste.archive) notFound();

  const aujourdhui = cleJour(new Date());
  const corrigee = versionDemandee ? poste.versions.find((version) => version.dateEffet === versionDemandee) : null;
  const depart = corrigee ?? baremeEnVigueur(poste.versions, aujourdhui) ?? poste.versions.at(-1) ?? null;

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Administration" },
          { libelle: "Postes et variables", href: "/administration/variables" },
          { libelle: poste.libelle },
        ]}
        titre={corrigee ? `Corriger le barème · ${poste.libelle}` : `Nouvelle version · ${poste.libelle}`}
        sousTitre="Seules les composantes cochées paient. Montants en euros, pourcentages en %. Une version ne change jamais un mois déjà validé."
      />
      <div className="p-4 sm:p-8">
        <FormulaireBareme
          posteId={poste.id}
          depart={depart}
          dateEffet={corrigee?.dateEffet ?? aujourdhui}
          dateFigee={Boolean(corrigee)}
        />
      </div>
    </>
  );
}
