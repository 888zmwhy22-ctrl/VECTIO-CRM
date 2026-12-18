/**
 * LE BOUTON « DOSSIER DE COMPÉTENCES », TOUJOURS VISIBLE (lot E, décision de
 * Louis du 08/12/2026) : sur la fiche candidat, la fiche consultant et depuis
 * un besoin. Le générateur par règles est permanent depuis le 18/12/2026 :
 * le bouton mène toujours à la page qui prépare le dossier.
 */

import { FileText } from "lucide-react";
import { BoutonLien } from "@/components/ui/primitives";

export function BoutonDossierCompetences({
  candidatId,
  besoinId,
  taille = "sm",
}: {
  candidatId: string;
  besoinId?: string;
  taille?: "sm" | "md";
}) {
  const adresse = `/candidats/${candidatId}/dossier-competences${besoinId ? `?besoin=${encodeURIComponent(besoinId)}` : ""}`;
  return (
    <BoutonLien
      href={adresse}
      variante="secondaire"
      taille={taille}
      data-dossier-competences="ouvert"
    >
      <FileText className="size-4" />
      Dossier de compétences
    </BoutonLien>
  );
}
