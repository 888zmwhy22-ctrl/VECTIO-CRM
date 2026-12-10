/**
 * =============================================================================
 *  « Les 10 comptes à travailler cette semaine » (lot « Intelligence de
 *  compte », IC4) — Base de prospection et Ma journée
 * =============================================================================
 *  Le classement vient de `lireComptesATravailler`, qui a déjà tout décidé :
 *  cet écran affiche le score, sa raison principale et la prochaine personne.
 *  RIEN N'EST DÉCIDÉ ICI : le CRM propose, l'ingénieur d'affaires choisit.
 * =============================================================================
 */

import Link from "next/link";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { lireReferentiel, STATUTS_COMPTE } from "@/lib/referentiels";
import { formaterNombre } from "@/lib/utils";
import type { ComptesATravailler as Donnees } from "@/lib/services/intelligence-compte";
import { PhraseProchaine } from "@/components/intelligence/score-du-compte";

export function ComptesATravailler({
  donnees,
  adresseTous,
  adresseProspects,
  limite,
}: {
  donnees: Donnees;
  /** L'adresse de la même page, classement complet ; puis prospects seulement. */
  adresseTous: string;
  adresseProspects: string;
  /**
   * Ma journée refondue (10/12/2026) : les `limite` premiers, avec une barre
   * de score ; les suivants derrière « Voir les N », replié — jamais retirés.
   */
  limite?: number;
}) {
  const ligneDeCompte = (ligne: Donnees["comptes"][number], index: number) => {
    const statut = lireReferentiel(STATUTS_COMPTE, ligne.compte.statut);
    // La raison la plus forte : le critère qui rapporte le plus de points.
    const meilleure = [...ligne.score.lignes].sort((a, b) => b.points - a.points)[0];
    return (
      <li key={ligne.compte.id} className="space-y-1 px-5 py-3 text-sm">
        <p className="flex flex-wrap items-center gap-2">
          <span className="w-6 text-texte-faible">{index + 1}.</span>
          <Link
            href={`/comptes/${ligne.compte.id}?onglet=cartographie`}
            className="font-semibold text-marque-texte hover:text-marque-texte-fort"
          >
            {ligne.compte.nom}
          </Link>
          <Badge ton={statut.ton} petit>{statut.libelle}</Badge>
          <span className="ml-auto font-semibold">{ligne.score.total} / 100</span>
        </p>
        {limite !== undefined ? (
          <div role="presentation" className="ml-8 h-1.5 overflow-hidden rounded-full bg-piste">
            <div className="h-full rounded-full bg-marque" style={{ width: `${Math.max(0, Math.min(100, ligne.score.total))}%` }} />
          </div>
        ) : null}
        {meilleure && meilleure.points > 0 ? (
          <p className="pl-8 text-xs text-texte-doux">{meilleure.libelle} : {meilleure.raison}</p>
        ) : null}
        {ligne.prochaine ? (
          <div className="pl-8 text-xs">
            <PhraseProchaine prochaine={ligne.prochaine} />
          </div>
        ) : null}
      </li>
    );
  };
  const premiers = limite === undefined ? donnees.comptes : donnees.comptes.slice(0, limite);
  const suivants = limite === undefined ? [] : donnees.comptes.slice(limite);
  return (
    <Carte aria-label="Les comptes à travailler cette semaine">
      <EnTeteCarte
        titre={`Les ${donnees.comptes.length > 0 ? donnees.comptes.length : 10} comptes à travailler cette semaine`}
        sousTitre={`Classés par score sur ${formaterNombre(donnees.comptesConsideres)} compte(s) de votre portefeuille${
          donnees.ecartesMarchesPublics > 0 ? ` · ${formaterNombre(donnees.ecartesMarchesPublics)} écarté(s) : marchés publics` : ""
        }`}
        action={
          <div role="group" aria-label="Filtre du classement" className="flex gap-1 text-xs">
            <Link
              href={adresseTous}
              aria-current={!donnees.prospectsSeulement ? "true" : undefined}
              className={donnees.prospectsSeulement ? "text-texte-doux hover:text-texte" : "font-semibold text-marque-texte"}
            >
              Tous
            </Link>
            <span className="text-texte-faible">·</span>
            <Link
              href={adresseProspects}
              aria-current={donnees.prospectsSeulement ? "true" : undefined}
              className={donnees.prospectsSeulement ? "font-semibold text-marque-texte" : "text-texte-doux hover:text-texte"}
            >
              Prospects seulement
            </Link>
          </div>
        }
      />
      {donnees.comptes.length === 0 ? (
        <p className="p-5 text-sm text-texte-doux">Aucun compte à classer dans votre portefeuille.</p>
      ) : (
        <>
          <ol className="divide-y divide-bordure">{premiers.map(ligneDeCompte)}</ol>
          {suivants.length > 0 ? (
            <details className="group border-t border-bordure">
              <summary className="cursor-pointer list-none px-5 py-2.5 text-xs font-semibold text-marque-texte hover:text-marque-texte-fort">
                <span className="group-open:hidden">Voir les {donnees.comptes.length}</span>
                <span className="hidden group-open:inline">Replier</span>
              </summary>
              <ol start={premiers.length + 1} className="divide-y divide-bordure">
                {suivants.map((ligne, index) => ligneDeCompte(ligne, premiers.length + index))}
              </ol>
            </details>
          ) : null}
        </>
      )}
    </Carte>
  );
}
