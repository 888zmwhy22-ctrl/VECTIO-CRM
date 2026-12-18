/**
 * =============================================================================
 *  Comptes & contacts (lot 10h)
 * =============================================================================
 *  UNE PAGE, DEUX ONGLETS : les comptes (les entreprises) et les contacts (les
 *  personnes), plus le filtre « Ouverts récemment » qui remplace l'ancienne
 *  page des ouvertures. Chaque onglet a son adresse (`?onglet=contacts`), et
 *  seul celui qu'on regarde est lu en base.
 * =============================================================================
 */

import { fichesModifiables } from "@/lib/services/perimetre";
import { CelluleSurPlace } from "@/components/ui/cellule-sur-place";
import { SelecteurRapide } from "@/components/ui/selecteur-rapide";
import { modifierChampCompte } from "@/app/comptes/actions";
import { peutExporter } from "@/lib/services/exports";
import Link from "next/link";
import { Building2, Download, Globe, Network, PartyPopper } from "lucide-react";
import { requeteSansPage } from "@/lib/exports";
import type { Metadata } from "next";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { ActionPrincipale, Carte, Avatar, EtatVide, BoutonLien, ActionEtatVide } from "@/components/ui/primitives";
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
import { lireVueArchives } from "@/lib/archivage";
import { LienVoirArchives } from "@/components/archivage/lien-voir-archives";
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
import { peutRepartirLesListes } from "@/lib/services/listes-par-bm";
import { OngletsPage } from "@/components/ui/onglets-page";
import { ListeContacts } from "@/app/comptes/liste-contacts";
import { OuverturesRecentes } from "@/app/comptes/ouvertures-recentes";
import { PLACEHOLDER_RECHERCHE_COMBINEE, RechercheCombinee } from "@/app/comptes/recherche-combinee";
import { rechercherComptesEtContacts } from "@/lib/services/recherche-comptes-contacts";

export async function generateMetadata({ searchParams }: { searchParams: Promise<ParametresRecherche> }): Promise<Metadata> {
  return { title: (await searchParams).onglet === "contacts" ? "Contacts" : "Comptes" };
}
export const dynamic = "force-dynamic";

const PAR_PAGE = 25;

type ParametresRecherche = {
  onglet?: string;
  filtre?: string;
  q?: string;
  statut?: string;
  type?: string;
  archives?: string;
  page?: string;
};

export default async function PageComptes({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche & Record<string, string | undefined>>;
}) {
  const parametres = await searchParams;
  const onglet = parametres.onglet === "contacts" ? "contacts" : "comptes";
  const ongletsAvec = (actif: string) => (
    <OngletsPage
      libelle="Comptes & contacts"
      actif={actif}
      onglets={[
        { cle: "comptes", libelle: "Comptes", href: "/comptes" },
        { cle: "contacts", libelle: "Contacts", href: "/comptes?onglet=contacts" },
      ]}
    />
  );
  const onglets = ongletsAvec(onglet);
  if (onglet === "contacts") return <ListeContacts parametres={parametres} onglets={onglets} />;
  if (parametres.filtre === "ouverts") return <OuverturesRecentes parametres={parametres} onglets={onglets} />;

  // UNE RECHERCHE, DEUX SECTIONS (16/12/2026, décision de Louis) : la
  // recherche du haut, remplie, montre les comptes ET les contacts. Un onglet
  // CHOISI (« Voir les N comptes », un filtre de statut ou de type, les
  // archives) garde sa liste filtrée, avec sa pagination. Vide : les onglets.
  const rechercheCombinee =
    !parametres.onglet && !parametres.statut && !parametres.type && !parametres.archives
      ? await rechercherComptesEtContacts(parametres.q, await contexteLecture())
      : null;
  // Ni l'un ni l'autre onglet : la recherche montre les deux.
  if (rechercheCombinee) return <RechercheCombinee resultat={rechercheCombinee} onglets={ongletsAvec("recherche")} />;

  const page = Math.max(1, Number(parametres.page) || 1);

  // Sans filtre explicite, seules les fiches actives sont listées.
  const vue = lireVueArchives(parametres.archives);

  // La liste vient du SERVICE : au lot 6, l'API et l'assistant IA demandent la
  // même liste, avec les mêmes filtres et le même plafond de pagination. Une
  // requête écrite ici en serait une seconde définition.
  const contexte = await contexteLecture();
  const peutAttribuer = peutReattribuer(contexte);

  const [{ lignes: comptes, total, ailleurs }, collaborateurs, { total: archives }] = await Promise.all([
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
    // Lot J : le nombre d'archivés, pour « Voir les archivés (n) ».
    listerComptes(
      { vue: "archives", recherche: parametres.q, statut: parametres.statut, typeCompte: parametres.type, page: 1, parPage: 1 },
      contexte,
    ),
  ]);

  /**
   * ON NE COCHE PAS CE QU'ON NE PEUT PAS ATTRIBUER. Les fiches ARCHIVÉES sont
   * en lecture seule (règle 8), et le service les refuse : offrir leur case
   * ferait échouer toute une sélection pour une ligne qu'on avait oubliée.
   */
  const selectionnable = peutAttribuer && collaborateurs.length > 0;
  // ÉDITION SUR PLACE (10/12/2026) : statut, type et secteur dans la case, par
  // `modifierChampCompte` (donc `modifierCompte` : mêmes validations, mêmes
  // droits, même journal). Rien en « voir comme » ni sur un compte archivé.
  // Le porteur ne se modifie jamais ici : il a son geste (« Attribuer »).
  const comptesModifiables = new Set(
    [...(await fichesModifiables(contexte, "COMPTE", comptes))].filter(
      (id) => {
        const compte = comptes.find((ligne) => ligne.id === id);
        return !compte?.archiveLe && !compte?.grise;
      },
    ),
  );

  const nombrePages = Math.max(1, Math.ceil(total / PAR_PAGE));

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Comptes & contacts"
        sousTitre="Les entreprises que vous adressez : prospects, clients et partenaires."
        actions={
          <>
            {peutExporter(contexte) ? (
              <BoutonLien href={`/exports/comptes?${requeteSansPage(parametres)}`} prefetch={false}>
                <Download aria-hidden className="size-4" />
                Excel
              </BoutonLien>
            ) : null}
            {/* 16/12/2026 : qui porte quels comptes, et la réattribution en masse (Founders). */}
            {peutRepartirLesListes(contexte) && !contexte.observateur ? (
              <BoutonLien href="/comptes/porteurs" data-porteurs-comptes="">
                Porteurs des comptes
              </BoutonLien>
            ) : null}
            <ActionPrincipale href="/comptes/nouveau">
              Nouveau compte
            </ActionPrincipale>
          </>
        }
      >
        <BarreFiltres
          // Sans onglet choisi, ce champ cherche aussi les contacts (16/12/2026).
          placeholderRecherche={
            parametres.onglet ? "Rechercher une entreprise, un secteur, une ville, un SIREN…" : PLACEHOLDER_RECHERCHE_COMBINEE
          }
          filtres={[
            { parametre: "statut", libelle: "Statut", options: STATUTS_COMPTE },
            { parametre: "type", libelle: "Type", options: TYPES_COMPTE },
          ]}
        />
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <Link
            href="/comptes?filtre=ouverts"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-bordure bg-surface px-3 text-texte-doux transition-colors hover:text-texte"
          >
            <PartyPopper className="size-4" /> Ouverts récemment
          </Link>
          <LienVoirArchives nombre={archives} />
        </div>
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
                <ActionEtatVide href="/comptes/nouveau">
                  Créer un compte
                </ActionEtatVide>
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
                      <LigneTableau
                        key={compte.id}
                        // 18/12/2026 : le compte d'un collègue, montré GRISÉ — qui
                        // le suit, et « Demander l'accès ». Ni sélection, ni
                        // modification sur place.
                        className={compte.grise ? "bg-fond text-texte-doux" : undefined}
                        data-grise={compte.grise ? "oui" : undefined}
                        data-ligne-compte={compte.id}
                      >
                        {selectionnable ? (
                          <Td className="w-10">
                            {compte.archiveLe || compte.grise ? null : (
                              <CaseCompte id={compte.id} nom={compte.nom} />
                            )}
                          </Td>
                        ) : null}
                        <Td className="max-w-[16rem]">
                          <Link
                            href={`/comptes/${compte.id}`}
                            className="group flex items-center gap-3"
                          >
                            <Avatar texte={compte.nom.slice(0, 2).toUpperCase()} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-texte transition-colors group-hover:text-marque-texte">
                                {compte.nom}
                              </p>
                              {/* Lot 10h : les détails passent à la ligne plutôt
                                  que d'élargir la colonne — le texte à 15 px
                                  faisait déborder le tableau à 1 280 px. */}
                              <div className="flex flex-wrap items-center gap-x-2.5 text-xs text-texte-doux">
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

                        <Td libelle="Secteur" className="max-w-[9rem] text-texte-doux">
                          <CelluleSurPlace
                            valeur={compte.secteur}
                            libelle={`Secteur de ${compte.nom}`}
                            modifiable={comptesModifiables.has(compte.id)}
                            enregistrer={modifierChampCompte.bind(null, compte.id, "secteur")}
                          />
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
                          {comptesModifiables.has(compte.id) ? (
                            <SelecteurRapide
                              valeurInitiale={compte.typeCompte}
                              options={TYPES_COMPTE}
                              libelle={`Type de ${compte.nom}`}
                              enregistrer={modifierChampCompte.bind(null, compte.id, "typeCompte")}
                              largeur="w-[10rem]"
                              aligne="debut"
                            />
                          ) : (
                            <Badge ton={type.ton} petit title={type.aide}>
                              {type.libelle}
                            </Badge>
                          )}
                        </Td>

                        <Td libelle="Statut">
                          <span className="flex flex-wrap items-center gap-1.5">
                            {comptesModifiables.has(compte.id) ? (
                              <SelecteurRapide
                                valeurInitiale={compte.statut}
                                options={STATUTS_COMPTE}
                                libelle={`Statut de ${compte.nom}`}
                                enregistrer={modifierChampCompte.bind(null, compte.id, "statut")}
                                largeur="w-[10rem]"
                                aligne="debut"
                              />
                            ) : (
                              <Badge ton={statut.ton} petit title={statut.aide}>
                                {statut.libelle}
                              </Badge>
                            )}
                            {compte.archiveLe ? (
                              <Badge ton="attention" petit>
                                Archivé
                              </Badge>
                            ) : null}
                            {compte.grise ? (
                              <span className="flex flex-wrap items-center gap-1.5" data-suivi-par>
                                <span className="text-xs">Suivi par {compte.suiviPar ?? "—"}</span>
                                <DemanderAcces compteId={compte.id} phrase={`Suivi par ${compte.suiviPar ?? "—"}`} compact />
                              </span>
                            ) : null}
                          </span>
                        </Td>

                        <Td libelle="Contacts" className="text-right">
                          {compte._count.contacts === 0 ? (
                            <span className="text-texte-faible">—</span>
                          ) : (
                            <Link
                              href={`/comptes?onglet=contacts&compte=${compte.id}`}
                              className="text-texte-doux transition-colors hover:text-marque-texte"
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
