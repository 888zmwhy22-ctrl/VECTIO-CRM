/**
 * Sur la fiche d'un consultant salarié : le lien vers son dossier « bilans et
 * entretiens », pour qui peut l'ouvrir — sa ligne hiérarchique et les RH.
 * Absent sinon, et absent quand `BILANS_RH` est éteint (règle 40).
 */

import Link from "next/link";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { adresseDossierRh } from "@/lib/entretiens-parcours";
import { fonctionActive } from "@/lib/interrupteurs";
import type { Contexte } from "@/lib/services/contexte";
import { peutVoirLeDossierRh } from "@/lib/services/competences";

export async function LienDossierRh({ contexte, candidatId }: { contexte: Contexte; candidatId: string }) {
  if (!fonctionActive("BILANS_RH")) return null;
  const personne = { genre: "CANDIDAT" as const, id: candidatId };
  if (!(await peutVoirLeDossierRh(personne, contexte))) return null;
  return (
    <Carte>
      <EnTeteCarte
        titre="Bilans et entretiens"
        sousTitre="Bilans annuels, entretiens de parcours professionnel et formations — visibles de sa ligne et des RH."
        action={
          <Link href={adresseDossierRh(personne)} className="text-sm text-marque-texte hover:text-marque-texte-fort">
            Ouvrir le dossier
          </Link>
        }
      />
    </Carte>
  );
}
