/**
 * =============================================================================
 *  Bandeau public d'un challenge (lot 10g)
 * =============================================================================
 *  COMPOSANT AUTONOME : il lit son propre contexte (`contexteLecture`) et ne
 *  reçoit rien de son appelant — pour pouvoir le déplacer sans changement au
 *  lot 10h (règle 34 : il n'a pas d'entrée de menu, on y accède depuis lui).
 *
 *  DISCRET ET SILENCIEUX QUAND IL N'A RIEN À DIRE : aucun challenge public en
 *  cours visible pour cette personne → il ne rend rien (`null`), pas un
 *  encart vide.
 *
 *  Tout ce qu'il affiche est DÉJÀ MASQUÉ par le service (valeurs financières
 *  hors droit ou hors périmètre) : ce composant ne décide jamais lui-même de
 *  ce qu'il a le droit de montrer.
 * =============================================================================
 */

import Link from "next/link";
import { Trophy } from "lucide-react";
import { formaterNombre } from "@/lib/utils";
import * as serviceChallenges from "@/lib/services/challenges";
import { contexteLecture } from "@/lib/utilisateur-courant";

function euros(centimes: number): number {
  return Math.round(centimes / 100);
}

export async function BandeauChallenge() {
  const contexte = await contexteLecture();
  const aMettreEnAvant = await serviceChallenges.lireChallengeAMettreEnAvant(contexte);
  if (!aMettreEnAvant) return null;

  const resultat = await serviceChallenges.lireClassementChallenge(aMettreEnAvant.id, contexte);
  if (!resultat.succes) return null;
  const { challenge, financier, classement } = resultat.donnees;
  const premier = classement[0];
  const soi = contexte.utilisateurId ? classement.find((l) => l.cibleId === contexte.utilisateurId) : undefined;

  return (
    <Link
      href={`/challenges/${challenge.id}`}
      // Repère pour `test:ecrans` (contrôle 12) : le nom de qui mène un
      // challenge PUBLIC est partagé entre ses participants par décision du
      // lot 10g ; ce n'est pas une fuite de la cascade du tableau de bord.
      data-bandeau-challenge=""
      className="flex flex-wrap items-center gap-3 rounded-lg border border-attention/30 bg-attention-doux px-4 py-2.5 text-sm text-texte transition-colors hover:border-attention/50"
    >
      <Trophy className="h-4 w-4 shrink-0 text-attention" aria-hidden />
      <span className="font-semibold">{challenge.nom}</span>
      {premier ? (
        <span className="text-texte-doux">
          · en tête : <span className="font-semibold text-texte">{premier.cibleNom}</span>
          {premier.valeur !== null ? (
            <> ({financier ? `${formaterNombre(euros(premier.valeur))} €` : formaterNombre(premier.valeur)})</>
          ) : null}
        </span>
      ) : null}
      <span className="ml-auto flex shrink-0 items-center gap-3">
        {soi ? <span className="text-xs font-semibold text-attention">Ta place : {soi.rang}</span> : null}
        <span className="text-xs text-marque-texte underline">Voir le classement</span>
      </span>
    </Link>
  );
}
