"use client";

/**
 * =============================================================================
 *  Dernières actualités du compte
 * =============================================================================
 *  LE SEUL ENDROIT DE CETTE FICHE QUI FAIT SORTIR QUELQUE CHOSE DU CRM, et il
 *  le dit avant de le faire : le bouton annonce ce qui part (le nom de
 *  l'entreprise, son site, son secteur) et vers quoi. Rien ne se déclenche à
 *  l'ouverture de la page.
 *
 *  LES SOURCES SONT AFFICHÉES, toujours. Ce texte sera lu juste avant
 *  d'entrer chez le client : une information qu'on ne peut pas vérifier d'un
 *  clic n'a rien à faire dans une fiche de préparation.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { ExternalLink, Globe2 } from "lucide-react";
import { AlerteFormulaire } from "@/components/ui/champ-formulaire";
import { Bouton, Carte, EnTeteCarte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import {
  chercherLesActualites,
  type ResultatActualitesAction,
} from "@/app/comptes/[id]/preparation/actions";

export function Actualites({
  compteId,
  autorisee,
}: {
  compteId: string;
  autorisee: boolean;
}) {
  const [resultat, setResultat] = useState<ResultatActualitesAction | null>(null);
  const [enCours, demarrerTransition] = useTransition();

  function chercher() {
    demarrerTransition(async () => setResultat(await chercherLesActualites(compteId)));
  }

  return (
    <Carte>
      <EnTeteCarte
        titre="Dernières actualités"
        sousTitre="Ce qui s'est dit publiquement sur cette entreprise, cherché à la demande."
        action={
          autorisee ? (
            <Bouton type="button" taille="sm" onClick={chercher} disabled={enCours}>
              {enCours ? "Recherche…" : "Chercher"}
            </Bouton>
          ) : (
            <Badge ton="neutre" petit title="IA_FOURNISSEUR n'est pas renseigné">
              IA non autorisée
            </Badge>
          )
        }
      />

      <div className="space-y-4 p-5 text-sm leading-relaxed text-texte-doux">
        {!autorisee ? (
          <p>
            Aucun service d&apos;IA n&apos;est autorisé sur cette installation : la recherche
            refusera, et <strong className="text-texte">aucune donnée ne quitte le CRM</strong>.
            C&apos;est le réglage par défaut.
          </p>
        ) : resultat === null ? (
          <p>
            La recherche enverra le <strong className="text-texte">nom de l&apos;entreprise</strong>,
            son site et son secteur au service d&apos;IA autorisé — rien d&apos;autre : ni besoin,
            ni contact, ni chiffre. L&apos;appel sera consigné dans le journal des appels.
          </p>
        ) : resultat.succes ? (
          <>
            <p className="whitespace-pre-wrap text-texte">{resultat.texte}</p>
            {resultat.sources.length > 0 ? (
              <div>
                <p className="label-vectio mb-2 flex items-center gap-2">
                  <Globe2 className="size-3.5" />
                  Sources
                </p>
                <ul className="space-y-1.5">
                  {resultat.sources.map((source) => (
                    <li key={source.url}>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start gap-1.5 text-xs text-marque-texte transition-colors hover:text-marque-texte-fort"
                      >
                        <ExternalLink className="mt-0.5 size-3 shrink-0" />
                        <span className="min-w-0 break-words">{source.titre}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-texte-faible">
                Aucune source citée : rien de ce qui précède n&apos;est vérifiable d&apos;ici.
                Traitez-le comme une piste, pas comme un fait.
              </p>
            )}
            <p className="text-xs text-texte-faible">
              Rendu par un modèle de langage à partir de pages publiques. Vérifiez avant de le
              répéter à votre interlocuteur : rien de tout cela n&apos;est enregistré dans le CRM.
            </p>
          </>
        ) : (
          <AlerteFormulaire message={resultat.message} />
        )}
      </div>
    </Carte>
  );
}
