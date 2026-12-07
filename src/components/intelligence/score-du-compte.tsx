/**
 * =============================================================================
 *  Le score d'un compte et la prochaine personne à approcher (lot
 *  « Intelligence de compte », IC4)
 * =============================================================================
 *  UN SCORE EXPLICABLE : chaque critère montre ses points, son maximum et sa
 *  raison ; le total est la somme des lignes affichées. Le CRM propose une
 *  personne et dit pourquoi ; l'ingénieur d'affaires choisit.
 * =============================================================================
 */

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import type { ScoreCompte } from "@/lib/score-compte";
import type { ProchainePersonne } from "@/lib/prochaine-personne";

export function ScoreDuCompte({
  score,
  prochaine,
  publicSansException,
}: {
  score: ScoreCompte;
  prochaine: ProchainePersonne | null;
  publicSansException: boolean;
}) {
  return (
    <Carte>
      <EnTeteCarte
        titre={`Score du compte : ${score.total} / 100`}
        sousTitre="Chaque point est expliqué ; les poids se règlent dans Administration › Charge et point hebdo."
      />
      <ul className="divide-y divide-bordure">
        {score.lignes.map((ligne) => (
          <li key={ligne.critere} className="flex flex-col gap-0.5 px-5 py-2.5 text-sm sm:flex-row sm:items-baseline sm:gap-3">
            <span className="shrink-0 font-semibold sm:w-52">{ligne.libelle}</span>
            <span className="text-texte-doux">{ligne.raison}</span>
          </li>
        ))}
      </ul>
      <div className="border-t border-bordure bg-surface-basse px-5 py-3 text-sm">
        {publicSansException ? (
          <p className="text-texte-doux">
            Secteur public ou marchés publics : ce compte n&apos;est pas dans le classement des comptes à travailler,
            et aucune personne n&apos;y est proposée — sauf exception cochée dans Informations.
          </p>
        ) : prochaine ? (
          <PhraseProchaine prochaine={prochaine} />
        ) : (
          <p className="text-texte-doux">La carte est couverte : entretenez la relation avec les décideurs.</p>
        )}
      </div>
    </Carte>
  );
}

/** « Prochaine personne à approcher : X — raison ». */
export function PhraseProchaine({ prochaine }: { prochaine: ProchainePersonne }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="text-xs font-semibold tracking-wide text-texte-doux uppercase">Prochaine personne à approcher</span>
      {prochaine.contactId ? (
        <Link href={`/contacts/${prochaine.contactId}`} className="inline-flex items-center gap-1 font-semibold text-marque-texte hover:text-marque-texte-fort">
          {prochaine.nom}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      ) : (
        <span className="font-semibold">Personne à identifier</span>
      )}
      <span className="text-texte-doux">— {prochaine.raison}</span>
      {prochaine.suiviPar ? (
        <Badge ton="neutre" petit>
          {prochaine.suiviPar}
        </Badge>
      ) : null}
    </p>
  );
}
