/**
 * =============================================================================
 *  Réglages généraux (lot 10a ; « Charge et point hebdo » jusqu'au 23/12/2026)
 * =============================================================================
 *  Cinq blocs, pas un de plus (décision de Louis du 23/12/2026) : le jour du
 *  point hebdo, le « pas de double appel », les appels à Claude, le
 *  calendrier des jours ouvrés et le score des comptes — avec la case
 *  « annoncer les ouvertures au groupe ». La jauge de charge et ses seuils,
 *  les probabilités d'aboutir et les conversions d'objectifs sont retirés.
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
import { ReglagePentecote } from "@/app/administration/pilotage/reglage-pentecote";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { FormulairesReglages } from "@/app/administration/pilotage/formulaires-reglages";
import { ReglagesIntelligence } from "@/app/administration/pilotage/reglages-intelligence";
import { lireReglagesIntelligence } from "@/lib/services/intelligence-compte";

export const metadata: Metadata = { title: "Réglages généraux" };
export const dynamic = "force-dynamic";

export default async function PageReglagesPilotage() {
  const resultat = await lireReglagesPilotage(await contexteLecture());
  if (!resultat.succes) notFound();
  const pentecote = await lireReglagesPentecote();
  // Lot « Intelligence de compte » : derrière l'interrupteur (règle 40).
  const intelligence = await lireReglagesIntelligence(await contexteLecture());

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Administration" }, { libelle: "Réglages généraux" }]}
        titre="Réglages généraux"
        sousTitre="Le jour du point hebdo, le « pas de double appel », les appels à Claude, le calendrier des jours ouvrés et le score des comptes."
      />
      <div className="space-y-6 p-4 sm:p-8">
        <FormulairesReglages general={resultat.donnees.general} />
        <ReglagePentecote annees={pentecote} />
        {intelligence?.succes ? <ReglagesIntelligence {...intelligence.donnees} /> : null}
      </div>
    </>
  );
}
