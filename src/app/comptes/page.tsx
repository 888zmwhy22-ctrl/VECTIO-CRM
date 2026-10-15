/**
 * =============================================================================
 *  Liste des comptes (entreprises)
 * =============================================================================
 */

import Link from "next/link";
import { Building2, Globe, Network } from "lucide-react";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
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
import { contientTexte, domaineLisible, formaterNombre } from "@/lib/utils";
import { ACTIF, FILTRE_ARCHIVES, filtreArchives, lireVueArchives } from "@/lib/archivage";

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
  const filtre: Prisma.CompteWhereInput = { ...filtreArchives(vue) };

  if (parametres.q) {
    filtre.OR = [
      { nom: contientTexte(parametres.q) },
      { secteur: contientTexte(parametres.q) },
      { ville: contientTexte(parametres.q) },
      { siren: contientTexte(parametres.q) },
    ];
  }
  if (parametres.statut) filtre.statut = parametres.statut;
  if (parametres.type) filtre.typeCompte = parametres.type;

  const [total, comptes] = await Promise.all([
    db.compte.count({ where: filtre }),
    db.compte.findMany({
      where: filtre,
      orderBy: [{ modifieLe: "desc" }],
      skip: (page - 1) * PAR_PAGE,
      take: PAR_PAGE,
      include: {
        // Les compteurs ne comptent que l'actif : une entreprise dont tous les
        // contacts sont archivés ne doit pas afficher « 12 contacts ».
        _count: {
          select: { contacts: { where: ACTIF }, filiales: { where: ACTIF } },
        },
        compteParent: { select: { id: true, nom: true } },
      },
    }),
  ]);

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

      <div className="p-8">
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
            <>
              <Tableau>
                <EnTeteTableau>
                  <tr>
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

                        <Td className="max-w-[200px]">
                          <p className="truncate text-texte-doux">
                            {compte.secteur ?? "—"}
                          </p>
                        </Td>

                        <Td>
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

                        <Td>
                          <Badge ton={type.ton} petit title={type.aide}>
                            {type.libelle}
                          </Badge>
                        </Td>

                        <Td>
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

                        <Td className="text-right">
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

              <Pagination
                page={page}
                nombrePages={nombrePages}
                total={total}
                parPage={PAR_PAGE}
                parametres={parametres}
              />
            </>
          )}
        </Carte>
      </div>
    </>
  );
}
