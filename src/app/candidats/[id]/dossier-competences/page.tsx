/**
 * =============================================================================
 *  Le dossier de compétences d'un candidat (lot « Dossier de compétences »)
 * =============================================================================
 *  Le brouillon est lu dans le CV de la fiche, sans IA ; le BM le corrige ici,
 *  puis le .docx naît du modèle de la société. Ce que le CRM ne sait pas faire
 *  sans IA est écrit sur la page, pas caché.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte } from "@/components/ui/primitives";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { preparerDossierCompetences } from "@/lib/services/dossier-competences";
import { dossierCompetencesOuvert, etatActivationClaude } from "@/lib/services/activation-claude";
import { DossierAvecClaude } from "./dossier-avec-claude";

export const metadata: Metadata = { title: "Dossier de compétences" };
export const dynamic = "force-dynamic";

export default async function PageDossierCompetences({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Lot 20 : ouvert par son interrupteur, ou par « Activer Claude ».
  if (!(await dossierCompetencesOuvert())) notFound();
  const claude = await etatActivationClaude();
  const { id } = await params;
  const recherche = await searchParams;
  const besoin = typeof recherche.besoin === "string" ? recherche.besoin : undefined;
  const contexte = await contexteLecture();
  const preparation = await preparerDossierCompetences({ candidatId: id, besoinId: besoin }, contexte);

  return (
    <>
      <EnTetePage
        titre="Dossier de compétences"
        sousTitre="Lu dans le CV de la fiche : relisez et corrigez avant de générer."
      />
      <div className="px-8 py-6">
        {preparation.succes ? (
          // Changer de besoin relit le CV : l'éditeur repart du nouveau
          // brouillon (un état React initialisé une fois ne suivrait pas).
          <DossierAvecClaude
            key={preparation.donnees.besoinId ?? "neutre"}
            candidatId={id}
            preparation={preparation.donnees}
            claude={claude.dossier ? { configure: true } : null}
          />
        ) : (
          <Carte className="flex flex-col gap-2 p-5">
            <p className="text-sm text-texte">{preparation.message}</p>
            <Link href={`/candidats/${id}`} className="text-sm text-marque-texte hover:underline">
              Revenir à la fiche
            </Link>
          </Carte>
        )}
      </div>
    </>
  );
}
