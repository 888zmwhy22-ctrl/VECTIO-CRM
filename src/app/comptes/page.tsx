/**
 * =============================================================================
 *  Liste des comptes (entreprises)
 * =============================================================================
 */

import Link from "next/link";
import { Building2, Globe, Network } from "lucide-react";
import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, Avatar, EtatVide, BoutonLien } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { Pagination } from "@/components/ui/pagination";
import {
  Tableau,
  EnTeteTableau,
  CorpsTableau,
  LigneTableau,
  Th,
  Td,
} from "@/components/ui/tableau";
import { STATUTS_COMPTE, TYPES_COMPTE, lireReferentiel } from "@/lib/referentiels";
import { domaineLisible, formaterNombre } from "@/lib/utils";
import { FILTRE_ARCHIVES, lireVueArchives } from "@/lib/archivage";
import { listerComptes } from "@/lib/services/comptes";
import { DemanderAcces } from "@/components/acces/demander-acces";
import { listerCollaborateursAQuiAttribuer } from "@/lib/services/perimetre";
import { peutReattribuer } from "@/lib/services/droits";
import {
  BarreSelection,
  CaseCompte,
  FournisseurSelection,
} from "@/app/comptes/selection";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Comptes" };
export const dynamic = "force-dynamic";

const PAR_PAGE = 25;

type ParametresRecherche = {
  q?: string;
  statut?: string;
  type?: string;
  archives?: string;
  page?: string;
};

export default async function PageComptes({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;
  const page = Math.max(1, Number(parametres.page) || 1);

  // Sans filtre explicite, seules les fiches actives sont listées.
  const vue = lireVueArchives(parametres.archives);

  // La liste vient du SERVICE : au lot 6, l'API et l'assistant IA demandent la
  // même liste, avec les mêmes filtres et le même plafond de pagination. Une
  // requête écrite ici en serait une seconde définition.
  const contexte = await contexteLecture();
  const peutAttribuer = peutReattribuer(contexte);

  const [{ lignes: comptes, total, ailleurs }, collaborateurs] = await Promise.all([
    listerComptes(
      {
        vue,
        recherche: parametres.q,
        statut: parametres.statut,
        typeCompte: parametres.type,
        page,
        parPage: PAR_PAGE,
      },
      contexte,
    ),
    // On n'interroge pas la base pour une liste qu'on n'affichera pas.
    peutAttribuer ? listerCollaborateursAQuiAttribuer(contexte) : Promise.resolve([]),
  ]);

  /**
   * ON NE COCHE PAS CE QU'ON NE PEUT PAS ATTRIBUER. Les fiches ARCHIVÉES sont
   * en lecture seule (règle 8), et le service les refuse : offrir leur case
   * ferait échouer toute une sélection pour une ligne qu'on avait oubliée.
   */
  const selectionnable = peutAttribuer && collaborateurs.length > 0;

  const nombrePages = Math.max(1, Math.ceil(total / PAR_PAGE));

  return (
    <>
      <EnTetePage
        titre="Comptes"
        sousTitre="Les entreprises que vous adressez : prospects, clients et partenaires."
        actions={
          <BoutonLien href="/comptes/nouveau" variante="principal">
            Nouveau compte
          </BoutonLien>
        }
      >
        <BarreFiltres
          placeholderRecherche="Rechercher une entreprise, un secteur, une ville, un SIREN…"
          filtres={[
            { parametre: "statut", libelle: "Statut", options: STATUTS_COMPTE },
            { parametre: "type", libelle: "Type", options: TYPES_COMPTE },
            FILTRE_ARCHIVES,
          ]}
        />
      </EnTetePage>

      <div className="space-y-4 p-8">
        {/* Lot 9d (règle 32) : ce que la recherche a trouvé dans une AUTRE
            société, réduit à ce qu'on peut en dire — et un bouton pour en
            demander l'accès, plutôt que d'ouvrir une seconde fiche. */}
        {ailleurs.length > 0 ? (
          <section aria-label="Comptes déjà ouverts dans une autre société" className="space-y-2">
            {ailleurs.map((compte) => (
              <DemanderAcces
                key={compte.id}
                compteId={compte.id}
                phrase={`« ${compte.nom} » — ${compte.phrase}`}
              />
            ))}
          </section>
        ) : null}
        <Carte className="overflow-hidden">
          {comptes.length === 0 ? (
            <EtatVide
              icone={<Building2 className="size-5" />}
              titre="Aucun compte ne correspond"
              description={
                total === 0 && !parametres.q && vue === "actifs"
                  ? "Créez votre premier compte, ou importez un fichier : les entreprises y sont créées automatiquement."
                  : "Essayez d'élargir votre recherche ou de réinitialiser les filtres."
              }
              action={
                <BoutonLien href="/comptes/nouveau" variante="principal" taille="sm">
                  Créer un compte
                </BoutonLien>
              }
            />
          ) : (
            <FournisseurSelection>
              {/* `enCartes` : 1 028 px de tableau sur un écran de 375 se lisent
                  une colonne à la fois. En cartes, chaque entreprise tient
                  dans un bloc et chaque valeur porte le nom de sa colonne. */}
              <Tableau enCartes>
                <EnTeteTableau>
                  <tr>
                    {selectionnable ? (
                      <Th className="w-10">
                        <span className="sr-only">Sélection</span>
                      </Th>
                    ) : null}
                    <Th>Entreprise</Th>
                    <Th>Secteur</Th>
                    <Th>Localisation</Th>
                    <Th>Type</Th>
                    <Th>Statut</Th>
                    <Th className="text-right">Contacts</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {comptes.map((compte) => {
                    const statut = lireReferentiel(STATUTS_COMPTE, compte.statut);
                    const type = lireReferentiel(TYPES_COMPTE, compte.typeCompte);

                    return (
                      <LigneTableau key={compte.id}>
                        {selectionnable ? (
                          <Td className="w-10">
                            {compte.archiveLe ? null : (
                              <CaseCompte id={compte.id} nom={compte.nom} />
                            )}
                          </Td>
                        ) : null}
                        <Td>
                          <Link
                            href={`/comptes/${compte.id}`}
                            className="group flex items-center gap-3"
                          >
                            <Avatar texte={compte.nom.slice(0, 2).toUpperCase()} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-texte transition-colors group-hover:text-marque-300">
                                {compte.nom}
                              </p>
                              <div className="flex items-center gap-2.5 text-xs text-texte-doux">
                                {/* Rattachement à une maison-mère : information
                                    structurante, on l'affiche dès la liste. */}
                                {compte.compteParent ? (
                                  <span
                                    className="flex items-center gap-1"
                                    title={`Filiale de ${compte.compteParent.nom}`}
                                  >
                                    <Network className="size-3" />
                                    <span className="truncate">
                                      {compte.compteParent.nom}
                                    </span>
                                  </span>
                                ) : null}
                                {compte._count.filiales > 0 ? (
                                  <span title="Nombre de filiales rattachées">
                                    {compte._count.filiales} filiale
                                    {compte._count.filiales > 1 ? "s" : ""}
                                  </span>
                                ) : null}
                                {compte.siteWeb ? (
                                  <span className="flex items-center gap-1">
                                    <Globe className="size-3" />
                                    {domaineLisible(compte.siteWeb)}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </Link>
                        </Td>

                        <Td libelle="Secteur" className="max-w-[200px]">
                          <p className="truncate text-texte-doux">
                            {compte.secteur ?? "—"}
                          </p>
                        </Td>

                        <Td libelle="Localisation">
                          <p className="text-texte-doux">
                            {compte.ville ?? "—"}
                            {compte.codePostal ? (
                              <span className="text-texte-faible">
                                {" "}
                                ({compte.codePostal})
                              </span>
                            ) : null}
                          </p>
                        </Td>

                        <Td libelle="Type">
                          <Badge ton={type.ton} petit title={type.aide}>
                            {type.libelle}
                          </Badge>
                        </Td>

                        <Td libelle="Statut">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <Badge ton={statut.ton} petit title={statut.aide}>
                              {statut.libelle}
                            </Badge>
                            {compte.archiveLe ? (
                              <Badge ton="attention" petit>
                                Archivé
                              </Badge>
                            ) : null}
                          </span>
                        </Td>

                        <Td libelle="Contacts" className="text-right">
                          {compte._count.contacts === 0 ? (
                            <span className="text-texte-faible">—</span>
                          ) : (
                            <Link
                              href={`/contacts?compte=${compte.id}`}
                              className="text-texte-doux transition-colors hover:text-marque-300"
                            >
                              {formaterNombre(compte._count.contacts)}
                            </Link>
                          )}
                        </Td>
                      </LigneTableau>
                    );
                  })}
                </CorpsTableau>
              </Tableau>

              {/* La barre n'apparaît qu'une fois une ligne cochée, et elle est
                  collée EN BAS : on coche en descendant la liste, et une barre
                  en tête obligerait à remonter pour valider. */}
              {selectionnable ? (
                <BarreSelection collaborateurs={collaborateurs} />
              ) : null}

              <Pagination
                page={page}
                nombrePages={nombrePages}
                total={total}
                parPage={PAR_PAGE}
                parametres={parametres}
              />
            </FournisseurSelection>
          )}
        </Carte>
      </div>
    </>
  );
}
