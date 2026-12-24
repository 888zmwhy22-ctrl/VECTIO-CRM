/**
 * Créer un besoin : LE point d'entrée unique (décision de Louis du 24/12/2026,
 * `src/lib/choix-type-besoin.ts`). Deux grandes cartes décrites, aucune
 * pré-cochée : il faut choisir Prestation ou Recrutement, et chacune ouvre son
 * formulaire en emportant le compte ou le candidat d'où l'on vient.
 */

import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { CarteTypeBesoin } from "@/components/besoins/type-de-besoin";
import { adresseDuFormulaire, type ContexteDeCreation } from "@/lib/choix-type-besoin";

export const metadata: Metadata = { title: "Créer un besoin" };

export default async function PageChoixTypeBesoin({
  searchParams,
}: {
  searchParams: Promise<{ compte?: string; candidat?: string }>;
}) {
  const parametres = await searchParams;
  const contexte: ContexteDeCreation = {
    compte: typeof parametres.compte === "string" ? parametres.compte : undefined,
    candidat: typeof parametres.candidat === "string" ? parametres.candidat : undefined,
  };
  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Besoins & RT", href: "/besoins" }, { libelle: "Créer" }]}
        titre="Créer un besoin"
        sousTitre="Choisis le type : il ne se change plus ensuite. Une erreur se corrige en archivant puis en recréant."
      />
      <div className="max-w-5xl p-8" data-choix-type-besoin="">
        <div className="grid gap-6 md:grid-cols-2">
          <CarteTypeBesoin type="prestation" href={adresseDuFormulaire("prestation", contexte)} />
          <CarteTypeBesoin type="recrutement" href={adresseDuFormulaire("recrutement", contexte)} />
        </div>
      </div>
    </>
  );
}
