/**
 * Le bouton « Supprimer définitivement » d'une fiche archivée (lot J), lu
 * côté serveur : rien pour qui n'a pas la permission (ni en « voir comme »),
 * sinon l'aperçu que la fenêtre de confirmation affichera.
 */

import { BoutonSupprimerDefinitivement } from "@/components/suppression/bouton-supprimer-definitivement";
import { apercuSuppression, peutSupprimerDefinitivement, type ObjetSupprimable } from "@/lib/services/suppression";
import { contexteLecture } from "@/lib/utilisateur-courant";

export async function SuppressionDeLaFiche({
  objet,
  id,
  redirectionApres,
}: {
  objet: ObjetSupprimable;
  id: string;
  redirectionApres?: string;
}) {
  const contexte = await contexteLecture();
  if (!peutSupprimerDefinitivement(contexte)) return null;
  const apercu = await apercuSuppression(objet, id, contexte);
  if (!apercu.succes || apercu.donnees.nonArchivee) return null;
  return <BoutonSupprimerDefinitivement apercu={apercu.donnees} redirectionApres={redirectionApres} />;
}
