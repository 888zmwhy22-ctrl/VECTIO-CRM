/**
 * =============================================================================
 *  Demandes d'accès (lot 9d, règle 32)
 * =============================================================================
 *  Les comptes d'une autre société, demandés, accordés, refusés, révoqués.
 *  Rangé dans la navigation principale et non dans l'Administration : un
 *  Founder accorde les accès sans gérer les utilisateurs, et chacun y suit ses
 *  propres demandes.
 *
 *  La page ne décide rien : le service ne lui donne « à décider » et
 *  « accordés » que si la personne porte la permission d'accorder, et
 *  seulement pour les comptes de ses sociétés.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { listerAccesComptes } from "@/lib/services/acces-comptes";
import { NIVEAUX_ACCES, STATUTS_ACCES, libelle } from "@/lib/referentiels";
import { formaterDate, nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { DecisionDemande, Revoquer } from "@/app/acces/decision-acces";

export const metadata: Metadata = { title: "Demandes d'accès" };
export const dynamic = "force-dynamic";

function ton(valeurs: readonly { valeur: string; ton: string }[], valeur: string) {
  return (valeurs.find((entree) => entree.valeur === valeur)?.ton ?? "neutre") as
    | "neutre"
    | "info"
    | "succes"
    | "attention"
    | "danger"
    | "accent";
}

export default async function PageAcces() {
  const { peutAccorder, aDecider, accordes, miens } = await listerAccesComptes(await contexteLecture());

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <KeyRound className="size-5 text-texte-doux" />
            Demandes d&apos;accès
          </span>
        }
        sousTitre="Les comptes d'une autre société du groupe. Un accès ouvre le compte, ses contacts, échanges, tâches, besoins et missions en cours — jamais leurs chiffres."
      />

      <div className="max-w-5xl space-y-6 px-8 py-6">
        {peutAccorder ? (
          <>
            <Carte>
              <EnTeteCarte
                titre={`À décider (${aDecider.length})`}
                sousTitre="Les demandes sur les comptes de vos sociétés. Le niveau et la date de fin se règlent en accordant."
              />
              {aDecider.length === 0 ? (
                <p className="border-t border-bordure px-5 py-4 text-sm text-texte-faible">
                  Aucune demande en attente.
                </p>
              ) : (
                <ul className="divide-y divide-bordure border-t border-bordure">
                  {aDecider.map((demande) => (
                    <li key={demande.id} className="space-y-2 px-5 py-4">
                      <p className="text-sm">
                        <strong>{nomComplet(demande.utilisateur.prenom, demande.utilisateur.nom)}</strong>{" "}
                        demande «&nbsp;{libelle(NIVEAUX_ACCES, demande.niveau)}&nbsp;» sur{" "}
                        <Link className="text-marque-texte hover:underline" href={`/comptes/${demande.compte.id}`}>
                          {demande.compte.nom}
                        </Link>{" "}
                        <span className="text-texte-faible">
                          ({demande.compte.societe.nom}, le {formaterDate(demande.creeLe)})
                        </span>
                      </p>
                      {demande.motif ? (
                        <p className="text-xs italic text-texte-doux">« {demande.motif} »</p>
                      ) : null}
                      <DecisionDemande
                        id={demande.id}
                        compteId={demande.compte.id}
                        utilisateurId={demande.utilisateur.id}
                        niveau={demande.niveau}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Carte>

            <Carte>
              <EnTeteCarte
                titre={`Accès en cours (${accordes.length})`}
                sousTitre="Ce que vos sociétés ont ouvert à d'autres. Une révocation vaut dès la requête suivante."
              />
              {accordes.length === 0 ? (
                <p className="border-t border-bordure px-5 py-4 text-sm text-texte-faible">
                  Aucun accès en cours.
                </p>
              ) : (
                <ul className="divide-y divide-bordure border-t border-bordure">
                  {accordes.map((acces) => (
                    <li key={acces.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                      <span>
                        <strong>{nomComplet(acces.utilisateur.prenom, acces.utilisateur.nom)}</strong> sur{" "}
                        <Link className="text-marque-texte hover:underline" href={`/comptes/${acces.compte.id}`}>
                          {acces.compte.nom}
                        </Link>{" "}
                        <Badge ton={ton(NIVEAUX_ACCES, acces.niveau)} petit>
                          {libelle(NIVEAUX_ACCES, acces.niveau)}
                        </Badge>
                        <span className="ml-2 text-xs text-texte-faible">
                          {acces.expireLe ? `jusqu'au ${formaterDate(acces.expireLe)}` : "sans date de fin"}
                          {acces.decidePar
                            ? ` · accordé par ${nomComplet(acces.decidePar.prenom, acces.decidePar.nom)}`
                            : " · repris à la mise en place des sociétés"}
                        </span>
                      </span>
                      <Revoquer id={acces.id} />
                    </li>
                  ))}
                </ul>
              )}
            </Carte>
          </>
        ) : null}

        <Carte>
          <EnTeteCarte
            titre="Mes demandes et mes accès"
            sousTitre="Pour en demander un nouveau : cherchez le compte dans « Comptes » — un compte ouvert ailleurs y apparaît avec son bouton."
          />
          {miens.length === 0 ? (
            <p className="border-t border-bordure px-5 py-4 text-sm text-texte-faible">
              Vous n&apos;avez demandé ni reçu aucun accès.
            </p>
          ) : (
            <ul className="divide-y divide-bordure border-t border-bordure">
              {miens.map((acces) => (
                <li key={acces.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span>
                    <Link className="text-marque-texte hover:underline" href={`/comptes/${acces.compte.id}`}>
                      {acces.compte.nom}
                    </Link>{" "}
                    <span className="text-xs text-texte-faible">({acces.compte.societe.nom})</span>{" "}
                    <Badge ton={acces.echu ? "neutre" : ton(STATUTS_ACCES, acces.statut)} petit>
                      {acces.echu ? "Échu" : libelle(STATUTS_ACCES, acces.statut)}
                    </Badge>{" "}
                    <span className="text-xs text-texte-faible">
                      {libelle(NIVEAUX_ACCES, acces.niveau)}
                      {acces.expireLe ? ` · jusqu'au ${formaterDate(acces.expireLe)}` : ""}
                      {acces.motif ? ` · « ${acces.motif} »` : ""}
                    </span>
                  </span>
                  {acces.statut === "ACCORDE" && !acces.echu ? (
                    <Revoquer id={acces.id} libelle="Y renoncer" />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Carte>
      </div>
    </>
  );
}
