/**
 * =============================================================================
 *  Charge et point hebdo (lot 10a)
 * =============================================================================
 *  Les seuils de la jauge de charge — besoins qui mettent la prospection en
 *  pause, RDV minimum sur trois semaines, appels par jour —, pour tous puis
 *  personne par personne, et le jour du point hebdo. « Ma journée » (lot 10b)
 *  les lira ; c'est ici qu'on les décide.
 *
 *  Réservé à `REGLER_PILOTAGE`. La barrière est dans le service ; le « page
 *  introuvable » n'est qu'une politesse pour le navigateur.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { lireReglagesPilotage } from "@/lib/services/reglages-pilotage";
import { lireReglagesPentecote } from "@/lib/services/calendrier";
import { BoutonLien, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { ReglagePentecote } from "@/app/administration/pilotage/reglage-pentecote";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { FormulairesReglages } from "@/app/administration/pilotage/formulaires-reglages";
import { ReglagesIntelligence } from "@/app/administration/pilotage/reglages-intelligence";
import { lireReglagesIntelligence } from "@/lib/services/intelligence-compte";
import { fonctionActive } from "@/lib/interrupteurs";

export const metadata: Metadata = { title: "Charge et point hebdo" };
export const dynamic = "force-dynamic";

export default async function PageReglagesPilotage() {
  const resultat = await lireReglagesPilotage(await contexteLecture());
  if (!resultat.succes) notFound();
  const pentecote = await lireReglagesPentecote();
  // Lot « Intelligence de compte » : derrière l'interrupteur (règle 40).
  const intelligence = fonctionActive("INTELLIGENCE_COMPTE") ? await lireReglagesIntelligence(await contexteLecture()) : null;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Charge et point hebdo" }]}
        titre="Charge et point hebdo"
        sousTitre="Les seuils qui disent à chacun s'il faut prospecter ou staffer, le jour du point hebdo et la probabilité qu'un besoin aboutisse à chaque étape."
      />
      <div className="space-y-6 p-4 sm:p-8">
        <FormulairesReglages general={resultat.donnees.general} personnes={resultat.donnees.personnes} />
        <ReglagePentecote annees={pentecote} />
        {intelligence?.succes ? <ReglagesIntelligence {...intelligence.donnees} /> : null}
        <Carte>
          <EnTeteCarte
            titre="Objectifs en mois entiers"
            sousTitre="Depuis le lot 16, un objectif est un nombre entier par mois. Les objectifs déjà posés s'arrondissent une fois, mois par mois : l'aperçu montre l'avant et l'après avant d'écrire."
            action={
              <BoutonLien href="/administration/pilotage/arrondi-objectifs" taille="sm">
                Ouvrir l&apos;arrondi
              </BoutonLien>
            }
          />
        </Carte>
        <Carte>
          <EnTeteCarte
            titre="Objectifs du lot 10a"
            sousTitre="Les anciens objectifs, posés période par période, se convertissent une fois en objectifs annuels. L'aperçu montre l'avant, l'après et chaque conflit avant de convertir."
            action={
              <BoutonLien href="/administration/pilotage/conversion-objectifs" taille="sm">
                Ouvrir la conversion
              </BoutonLien>
            }
          />
        </Carte>
      </div>
    </>
  );
}
