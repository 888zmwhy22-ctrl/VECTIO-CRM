/**
 * La recherche des documents rangés sur les fiches (lot 11a, étape 3). Un
 * formulaire GET : les critères voyagent dans l'adresse, qu'on peut garder
 * ou partager — le service relit le périmètre de qui l'ouvre, de sorte
 * qu'une adresse partagée ne montre à chacun que ce qu'il voit.
 */

import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { ListeChoix, type OptionChoix } from "@/components/ui/liste-choix";
import { Bouton, Carte, Champ, EnTeteCarte } from "@/components/ui/primitives";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { DEPARTS_CONSERVATION, type EcheanceConservation } from "@/lib/plan-classement";
import { lireReferentiel, libelle, STATUTS_DOCUMENT, TYPES_DOCUMENT } from "@/lib/referentiels";
import { PLAFOND_RECHERCHE, type ResultatRecherche } from "@/lib/services/bibliotheque";
import { formaterDate } from "@/lib/utils";
import { BoutonStatut } from "./statut-document";

export type CriteresRecherche = {
  texte: string;
  processus: string;
  type: string;
  societe: string;
  statut: string;
  du: string;
  au: string;
};

function Conservation({ echeance }: { echeance: EcheanceConservation }) {
  if (echeance.etat === "A_FIXER") return <span className="text-texte-faible">durée à fixer</span>;
  if (echeance.etat === "EN_ATTENTE") {
    const depart = DEPARTS_CONSERVATION.find((d) => d.valeur === echeance.depart)?.libelle ?? echeance.depart;
    return <span className="text-texte-doux">compte à partir de {depart}</span>;
  }
  return echeance.depassee ? (
    <Badge petit ton="attention" title="Échéance dépassée : un administrateur décide (rien ne s'efface tout seul).">
      échue le {formaterDate(echeance.le)}
    </Badge>
  ) : (
    <span className="text-texte-doux">jusqu&apos;au {formaterDate(echeance.le)}</span>
  );
}

export function RechercheDocuments({
  criteres,
  options,
  resultat,
}: {
  criteres: CriteresRecherche;
  options: { processus: OptionChoix[]; societes: OptionChoix[] };
  resultat: ResultatRecherche | { erreur: string };
}) {
  const types = TYPES_DOCUMENT.map((t) => ({ valeur: t.valeur, libelle: t.libelle }));
  const statuts = STATUTS_DOCUMENT.map((s) => ({ valeur: s.valeur, libelle: s.libelle }));
  return (
    <Carte>
      <EnTeteCarte
        titre="Rechercher un document"
        sousTitre="Ce qui est rangé sur les fiches que vous voyez : ce qui ne vous est pas ouvert n'apparaît pas. Référence (« C-0142 »), nom de fichier, code de modèle ou chemin."
      />
      <form method="get" action="/bibliotheque" className="grid gap-3 border-b border-bordure px-5 py-4 sm:grid-cols-4">
        <Champ name="texte" defaultValue={criteres.texte} placeholder="C-0142, contrat, PTF-COM-01…" aria-label="Texte recherché" className="sm:col-span-2" />
        <ListeChoix id="rd-processus" name="processus" aria-label="Processus" options={options.processus} libelleVide="Tous les processus" valeurInitiale={criteres.processus} />
        <ListeChoix id="rd-type" name="type" aria-label="Type" options={types} libelleVide="Tous les types" valeurInitiale={criteres.type} />
        <ListeChoix id="rd-societe" name="societe" aria-label="Société" options={options.societes} libelleVide="Toutes les sociétés" valeurInitiale={criteres.societe} />
        <ListeChoix id="rd-statut" name="statut" aria-label="Statut" options={statuts} libelleVide="Tous les statuts" valeurInitiale={criteres.statut} />
        <Champ type="date" name="du" defaultValue={criteres.du} aria-label="Déposé depuis le" />
        <Champ type="date" name="au" defaultValue={criteres.au} aria-label="Déposé jusqu'au" />
        <div className="flex items-center gap-3 sm:col-span-4">
          <Bouton type="submit" taille="sm">
            Rechercher
          </Bouton>
          <Link href="/bibliotheque" className="text-xs text-texte-doux hover:text-texte">
            Effacer les critères
          </Link>
        </div>
      </form>

      {"erreur" in resultat ? (
        <p role="alert" className="px-5 py-4 text-sm text-danger">
          {resultat.erreur}
        </p>
      ) : resultat.documents.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux" data-recherche-documents="vide">
          Aucun document ne correspond, parmi ceux que vous voyez.
        </p>
      ) : (
        <div className="px-2 py-2" data-recherche-documents={resultat.documents.length}>
          {resultat.tronque ? (
            <p className="px-3 py-2 text-xs text-attention">
              Plus de {PLAFOND_RECHERCHE} documents correspondent : seuls les plus récents sont montrés. Affinez les critères.
            </p>
          ) : null}
          <Tableau enCartes>
            <EnTeteTableau>
              <tr>
                <Th>Fiche</Th>
                <Th>Document</Th>
                <Th>Classement</Th>
                <Th>Statut</Th>
                <Th>Déposé le</Th>
                <Th>Conservation</Th>
              </tr>
            </EnTeteTableau>
            <CorpsTableau>
              {resultat.documents.map((document) => {
                const statut = document.statut ? lireReferentiel(STATUTS_DOCUMENT, document.statut) : null;
                return (
                  <LigneTableau key={document.id} data-document={document.id}>
                    <Td libelle="Fiche">
                      <Link href={`/candidats/${document.fiche.id}`} className="text-marque-texte hover:text-marque-texte-fort">
                        <span className="font-mono">{document.fiche.reference}</span> · {document.fiche.nom}
                      </Link>
                    </Td>
                    <Td libelle="Document">
                      <a href={`/documents/${document.id}`} className="text-marque-texte hover:text-marque-texte-fort">
                        {libelle(TYPES_DOCUMENT, document.type)}
                      </a>
                      <span className="block text-xs text-texte-doux">
                        {document.nomFichier}
                        {document.modele ? ` · ${document.modele}` : ""}
                      </span>
                    </Td>
                    <Td libelle="Classement" className="text-xs text-texte-doux">
                      {document.cheminClassement ?? "rangé avant le plan de classement"}
                    </Td>
                    <Td libelle="Statut">
                      {statut ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <Badge petit ton={statut.ton} title={statut.aide}>
                            {statut.libelle}
                          </Badge>
                          {document.statut === "BROUILLON" || document.statut === "ENVOYE" ? (
                            <BoutonStatut documentId={document.id} statut={document.statut} />
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-xs text-texte-faible">—</span>
                      )}
                    </Td>
                    <Td libelle="Déposé le" className="text-xs">
                      {formaterDate(document.deposeLe)}
                    </Td>
                    <Td libelle="Conservation" className="text-xs">
                      <Conservation echeance={document.conservation} />
                    </Td>
                  </LigneTableau>
                );
              })}
            </CorpsTableau>
          </Tableau>
        </div>
      )}
    </Carte>
  );
}
