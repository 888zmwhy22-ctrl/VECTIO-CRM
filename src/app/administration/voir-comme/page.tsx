/**
 * =============================================================================
 *  Administration — Le mode « voir comme »
 * =============================================================================
 *  L'ÉCRAN EST À LA FOIS LA PORTE ET LA PREUVE. En haut, on emprunte les yeux
 *  de quelqu'un ; en bas, l'historique de toutes les fois où cela s'est
 *  produit — comme `/administration/ia` l'est pour ce qui sort vers un service
 *  d'IA (règle 23).
 *
 *  LES DEUX NE DEMANDENT PAS LE MÊME DROIT, et c'est voulu : utiliser le mode
 *  exige la permission « voir comme », consulter l'historique se contente de
 *  celle qui administre les accès. Séparer l'usage de l'audit n'a d'intérêt
 *  que si quelqu'un peut auditer sans utiliser.
 *
 *  Comme les autres écrans d'administration, la page ne décide rien : les deux
 *  services refusent, et le `notFound()` n'est qu'une politesse — l'existence
 *  de cet écran n'intéresse que ceux qui y ont droit.
 * =============================================================================
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Eye } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import { listerConsultations, listerObservables } from "@/lib/services/voir-comme";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDateHeure, formaterDuree, nomComplet } from "@/lib/utils";
import { FormulaireVoirComme } from "@/app/administration/voir-comme/formulaire-voir-comme";

export const metadata: Metadata = { title: "Voir comme" };
export const dynamic = "force-dynamic";

export default async function PageVoirComme() {
  const contexte = await contexteLecture();
  const [historique, observables] = await Promise.all([
    listerConsultations(contexte),
    listerObservables(contexte),
  ]);

  // L'historique est la lecture la plus ouverte des deux : s'il refuse, cet
  // écran n'a rien à montrer du tout.
  if (!historique.succes) notFound();

  const consultations = historique.donnees;

  return (
    <>
      <EnTetePage
        titre={
          <span className="flex items-center gap-2">
            <Eye className="size-5 text-texte-doux" />
            Voir comme
          </span>
        }
        sousTitre="Regarder le CRM avec les yeux de quelqu'un d'autre, en lecture seule, et laisser une trace de l'avoir fait."
      />

      <div className="space-y-6 px-8 py-6">
        {observables.succes ? (
          <Carte>
            <EnTeteCarte
              titre="Emprunter les yeux de quelqu'un"
              sousTitre="Rien ne peut être écrit pendant ce temps-là, et un bandeau le rappelle sur chaque écran."
            />
            <div className="border-t border-bordure">
              <FormulaireVoirComme observables={observables.donnees} />
            </div>
          </Carte>
        ) : (
          <Carte>
            <EnTeteCarte
              titre="Emprunter les yeux de quelqu'un"
              sousTitre={observables.message}
            />
          </Carte>
        )}

        <Carte>
          <EnTeteCarte
            titre="Les consultations passées"
            sousTitre="Qui a regardé qui, quand, combien de temps, et pourquoi. Rien ne s'efface ici."
          />

          {consultations.length === 0 ? (
            <div className="border-t border-bordure">
              <EtatVide
                titre="Aucune consultation"
                description="Personne n'a encore regardé le CRM avec les yeux d'un autre."
              />
            </div>
          ) : (
            <Tableau>
              <EnTeteTableau>
                <Th>Qui regardait</Th>
                <Th>Qui était regardé</Th>
                <Th>Début</Th>
                <Th>Durée</Th>
                <Th>Motif</Th>
              </EnTeteTableau>
              <CorpsTableau>
                {consultations.map((consultation) => (
                  <LigneTableau key={consultation.id}>
                    <Td>
                      {nomComplet(
                        consultation.observateur.prenom,
                        consultation.observateur.nom,
                      )}
                    </Td>
                    <Td>{nomComplet(consultation.vu.prenom, consultation.vu.nom)}</Td>
                    <Td className="whitespace-nowrap text-texte-doux">
                      {formaterDateHeure(consultation.debutLe)}
                    </Td>
                    <Td className="whitespace-nowrap">
                      {consultation.finLe === null ? (
                        /* Une consultation jamais close n'est pas une anomalie :
                           c'est un navigateur refermé sans quitter le mode. Le
                           dire vaut mieux qu'inventer une durée. */
                        <Badge ton="attention" petit title="Le mode n'a pas été quitté : navigateur fermé, ou session perdue.">
                          Jamais close
                        </Badge>
                      ) : (
                        formaterDuree(consultation.debutLe, consultation.finLe)
                      )}
                    </Td>
                    <Td className="text-texte-doux">{consultation.motif}</Td>
                  </LigneTableau>
                ))}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>
      </div>
    </>
  );
}
