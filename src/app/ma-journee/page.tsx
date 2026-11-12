/**
 * Ma journée (lot 10b), à l'adresse que le menu ouvre — sans redirection,
 * quel que soit l'accueil de la personne. Voir `src/components/journee/ma-journee.tsx`.
 */

import type { Metadata } from "next";
import { MaJournee } from "@/components/journee/ma-journee";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Ma journée" };

export default function MaJourneePage() {
  return <MaJournee />;
}
