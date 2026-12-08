/**
 * TOUS LES CONTACTS DU COMPTE ET DE SES ENTITÉS, EN UN TABLEAU (lot E,
 * décision de Louis du 08/12/2026) : entité, direction, poste et « reporte
 * à », pour lire la carte ligne à ligne. Rien n'est relu ni filtré ici : ce
 * sont les personnes que `lireCartographie` a déjà jugées visibles (règle 17),
 * et un supérieur hors périmètre ne se nomme pas.
 */

import Link from "next/link";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { CorpsTableau, EnTeteTableau, LigneTableau, Tableau, Td, Th } from "@/components/ui/tableau";
import { FAMILLES_DIRECTION, libelle } from "@/lib/referentiels";
import { formaterNombre } from "@/lib/utils";
import type { Cartographie } from "@/lib/services/intelligence-compte";

export function TableauContacts({ carte }: { carte: Cartographie }) {
  const lignes = carte.comptes.flatMap((compte) =>
    compte.directions.flatMap((direction) =>
      direction.personnes.map((personne) => ({ compte, famille: direction.famille, personne })),
    ),
  );
  return (
    <Carte data-tableau-contacts>
      <EnTeteCarte
        titre={`Tous les contacts (${formaterNombre(lignes.length)})`}
        sousTitre={
          carte.contactsHorsPerimetre > 0
            ? `Par entité et par direction · ${formaterNombre(carte.contactsHorsPerimetre)} suivi(s) par une autre équipe, non affiché(s)`
            : "Par entité et par direction"
        }
      />
      {lignes.length === 0 ? (
        <p className="px-5 py-4 text-sm text-texte-doux">Aucun contact visible sur ce compte ni ses entités.</p>
      ) : (
        <Tableau enCartes>
          <EnTeteTableau>
            <LigneTableau>
              <Th>Entité</Th>
              <Th>Direction</Th>
              <Th>Nom</Th>
              <Th>Poste</Th>
              <Th>Reporte à</Th>
            </LigneTableau>
          </EnTeteTableau>
          <CorpsTableau>
            {lignes.map(({ compte, famille, personne }) => (
              <LigneTableau key={personne.id} data-contact={personne.id}>
                <Td libelle="Entité">
                  {compte.courant ? (
                    compte.nom
                  ) : (
                    <Link href={`/comptes/${compte.id}`} className="text-marque-texte hover:underline">
                      {compte.nom}
                    </Link>
                  )}
                </Td>
                <Td libelle="Direction" className="text-texte-doux">
                  {famille ? libelle(FAMILLES_DIRECTION, famille) : "Non précisée"}
                  {famille && personne.familleDeduite ? <span className="text-xs text-texte-faible"> (déduite)</span> : null}
                </Td>
                <Td libelle="Nom">
                  <Link href={`/contacts/${personne.id}`} className="font-medium text-texte hover:text-marque-texte">
                    {personne.nom}
                  </Link>
                  {personne.optOut ? (
                    <Badge ton="danger" petit className="ml-1.5">
                      Opposé
                    </Badge>
                  ) : null}
                </Td>
                <Td libelle="Poste" className="text-texte-doux">
                  {personne.poste ?? "—"}
                </Td>
                <Td libelle="Reporte à" className="text-texte-doux">
                  {personne.reporteA === null ? (
                    "—"
                  ) : personne.reporteA === "HORS_PERIMETRE" ? (
                    <span className="text-texte-faible">un contact suivi par une autre équipe</span>
                  ) : (
                    <Link href={`/contacts/${personne.reporteA.id}`} className="hover:text-marque-texte">
                      {personne.reporteA.nom}
                    </Link>
                  )}
                </Td>
              </LigneTableau>
            ))}
          </CorpsTableau>
        </Tableau>
      )}
    </Carte>
  );
}
