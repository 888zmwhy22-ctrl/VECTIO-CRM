/**
 * =============================================================================
 *  Signaler un problème (lot 3b)
 * =============================================================================
 *  Ouverte depuis « Mon profil » et la bulle d'actions, avec la page d'où
 *  l'on vient dans `?depuis=`. Ce chemin est relu ici et coupé de sa requête
 *  par le service : il ne sert qu'à dire OÙ, jamais à emmener ailleurs.
 * =============================================================================
 */

import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { FormulaireSignalement } from "@/app/signaler/formulaire-signalement";
import { cheminSansRequete } from "@/lib/erreurs-serveur";

export const metadata: Metadata = { title: "Signaler un problème" };

/** Un retour vers une page du CRM, jamais vers une autre adresse (`//exemple.com`). */
function pageDOrigine(brut: string | string[] | undefined): string {
  const valeur = (Array.isArray(brut) ? brut[0] : brut) ?? "/";
  const chemin = cheminSansRequete(valeur);
  return chemin.startsWith("/") && !chemin.startsWith("//") ? chemin : "/";
}

export default async function PageSignaler({
  searchParams,
}: {
  searchParams: Promise<{ depuis?: string | string[] }>;
}) {
  const depuis = pageDOrigine((await searchParams).depuis);

  return (
    <>
      <EnTetePage
        titre="Signaler un problème"
        sousTitre="Un écran qui se trompe, un bouton qui ne répond pas, une lenteur : dites-le, la direction le lit."
      />
      <div className="max-w-2xl p-8">
        <Carte>
          <EnTeteCarte titre="Votre message" />
          <FormulaireSignalement depuis={depuis} />
        </Carte>
      </div>
    </>
  );
}
