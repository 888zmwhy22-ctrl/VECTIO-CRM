/**
 * =============================================================================
 *  Bilans et entretiens — la liste (lot « Qualité ISO 9001 », Q3b)
 * =============================================================================
 *  Les personnes dont on tient les bilans : sa descendance et ses consultants,
 *  ou tout le monde avec `RH_ENTRETIENS`. Pour chacune : où en est son
 *  entretien de parcours, et son bilan de la campagne. Le service filtre.
 * =============================================================================
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Badge } from "@/components/ui/badge";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { adresseDossierRh } from "@/lib/entretiens-parcours";
import { STATUTS_BILAN, TYPES_ENTRETIEN_PARCOURS, lireReferentiel } from "@/lib/referentiels";
import { listerDossiersRh } from "@/lib/services/competences";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { formaterDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Bilans et entretiens" };
export const dynamic = "force-dynamic";

export default async function PageBilansEtEntretiens() {
  const contexte = await contexteLecture();
  const resultat = await listerDossiersRh(contexte);
  if (!resultat.succes) notFound();
  const lignes = resultat.donnees;

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Qualité" }, { libelle: "Bilans et entretiens" }]}
        titre="Bilans et entretiens"
        sousTitre="Bilans annuels, entretiens de parcours professionnel et formations des personnes que vous accompagnez."
        actions={
          contexte.utilisateurId ? (
            <Link href={adresseDossierRh({ genre: "UTILISATEUR", id: contexte.utilisateurId })} className="text-sm text-marque-texte hover:text-marque-texte-fort">
              Mon dossier
            </Link>
          ) : undefined
        }
      />
      <div className="p-4 sm:p-8">
        <Carte className="overflow-hidden">
          <EnTeteCarte titre="Personnes" sousTitre={`${lignes.length} · votre équipe et vos consultants salariés`} />
          {lignes.length === 0 ? (
            <EtatVide titre="Personne à accompagner" description="Votre équipe et les consultants dont vous êtes le manager apparaissent ici." rienAFaire />
          ) : (
            <Tableau>
              <EnTeteTableau>
                <tr>
                  <Th>Personne</Th>
                  <Th>Entrée</Th>
                  <Th>Prochain entretien</Th>
                  <Th>Bilan</Th>
                </tr>
              </EnTeteTableau>
              <CorpsTableau>
                {lignes.map((ligne) => (
                  <LigneTableau key={`${ligne.personne.genre}-${ligne.personne.id}`}>
                    <Td>
                      <Link href={adresseDossierRh(ligne.personne)} className="font-medium text-texte hover:text-marque-texte">
                        {ligne.nom}
                      </Link>
                      <p className="text-xs text-texte-faible">{ligne.personne.genre === "UTILISATEUR" ? "Collaborateur" : "Consultant salarié"}</p>
                    </Td>
                    <Td>{ligne.entreeLe ? formaterDate(ligne.entreeLe) : <span className="text-attention">À renseigner</span>}</Td>
                    <Td>
                      {!ligne.echeance || ligne.echeance.manque ? (
                        <span className="text-texte-faible">—</span>
                      ) : (
                        <Badge ton={ligne.echeance.enRetard ? "danger" : ligne.echeance.alerte ? "attention" : "neutre"} petit>
                          {lireReferentiel(TYPES_ENTRETIEN_PARCOURS, ligne.echeance.type).libelle.split(" ")[0]} · {formaterDate(ligne.echeance.dueLe)}
                        </Badge>
                      )}
                    </Td>
                    <Td>
                      {ligne.bilan ? (
                        <Badge ton={ligne.bilan.enRetard ? "danger" : ligne.bilan.statut ? lireReferentiel(STATUTS_BILAN, ligne.bilan.statut).ton : "attention"} petit>
                          {ligne.bilan.annee} · {ligne.bilan.statut ? lireReferentiel(STATUTS_BILAN, ligne.bilan.statut).libelle : "à ouvrir"}
                        </Badge>
                      ) : (
                        <span className="text-texte-faible">—</span>
                      )}
                    </Td>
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
