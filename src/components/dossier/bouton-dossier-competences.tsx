/**
 * LE BOUTON « DOSSIER DE COMPÉTENCES », TOUJOURS VISIBLE (lot E, décision de
 * Louis du 08/12/2026) : sur la fiche candidat, la fiche consultant et depuis
 * un besoin. Tant que le dossier n'est pas ouvert (interrupteur
 * `DOSSIER_COMPETENCES` éteint et Claude non activé pour le dossier,
 * règle 48), il mène à la même page, qui dit alors comment l'ouvrir —
 * « Activez Claude dans Administration › IA » — au lieu d'un bouton absent
 * dont personne ne saurait qu'il existe.
 */

import { FileText } from "lucide-react";
import { BoutonLien } from "@/components/ui/primitives";

export function BoutonDossierCompetences({
  candidatId,
  besoinId,
  ouvert,
  taille = "sm",
}: {
  candidatId: string;
  besoinId?: string;
  /** Le dossier se génère-t-il aujourd'hui (`dossierCompetencesOuvert`) ? */
  ouvert: boolean;
  taille?: "sm" | "md";
}) {
  const adresse = `/candidats/${candidatId}/dossier-competences${besoinId ? `?besoin=${encodeURIComponent(besoinId)}` : ""}`;
  return (
    <BoutonLien
      href={adresse}
      variante="secondaire"
      taille={taille}
      title={ouvert ? undefined : "Activez Claude dans Administration › IA pour générer le dossier."}
      data-dossier-competences={ouvert ? "ouvert" : "a-activer"}
    >
      <FileText className="size-4" />
      Dossier de compétences
    </BoutonLien>
  );
}
