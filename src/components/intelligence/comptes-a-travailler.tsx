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
}: {
  donnees: Donnees;
  /** L'adresse de la même page, classement complet ; puis prospects seulement. */
  adresseTous: string;
  adresseProspects: string;
}) {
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
        <ol className="divide-y divide-bordure">
          {donnees.comptes.map((ligne, index) => {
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
          })}
        </ol>
      )}
    </Carte>
  );
}
