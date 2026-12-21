/**
 * =============================================================================
 *  Liste des contacts — onglet « Contacts » de Comptes & contacts (lot 10h)
 * =============================================================================
 *  Écran de travail quotidien du commercial. Ancienne adresse `/contacts`,
 *  qui redirige ici (`/comptes?onglet=contacts`). Tous les filtres transitent par
 *  l'URL (voir `BarreFiltres`), ce qui rend chaque vue partageable par simple
 *  copier-coller du lien.
 * =============================================================================
 */

import { peutExporter } from "@/lib/services/exports";
import Link from "next/link";
import { Download, Users, ShieldOff } from "lucide-react";
import { requeteSansPage } from "@/lib/exports";
import { peutRepartirLesListes } from "@/lib/services/listes-par-bm";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import type { ReactNode } from "react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, Avatar, EtatVide, BoutonLien, ActionEtatVide } from "@/components/ui/primitives";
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
import {
  STATUTS_CONTACT,
  STATUTS_CONTACT_PROPOSES,
  SENIORITES,
  SOURCES_CONTACT,
  lireReferentiel,
} from "@/lib/referentiels";
import { cn, initiales, nomComplet } from "@/lib/utils";
import { filtresContactsDeLAdresse, parametresDeVue, societeDuFiltre, TOUTES_LES_SOCIETES } from "@/lib/filtres-contacts";
import { listerVuesArchivees, listerVuesContacts, peutGererLesVues } from "@/lib/services/vues-contacts";
import { VuesContacts } from "@/app/comptes/vues-contacts";
import { lireChoixSocietesContact } from "@/lib/services/societes";
import { SocietesContact } from "@/components/contacts/societes-contact";
import { SelecteurSegmente } from "@/components/ui/carte-chiffre";
import { LienVoirArchives } from "@/components/archivage/lien-voir-archives";
import { listerContacts } from "@/lib/services/contacts";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { fichesModifiables } from "@/lib/services/perimetre";
import { DemanderAcces } from "@/components/acces/demander-acces";
import { listerListesModifiables } from "@/lib/services/listes";
import { BoutonRelancer } from "@/components/contacts/bouton-relancer";
import {
  BarreSelectionContacts,
  CaseContact,
  CaseToutLaPage,
  FournisseurSelectionContacts,
} from "@/app/comptes/selection-contacts";
import { CelluleSurPlace } from "@/components/ui/cellule-sur-place";
import { Coordonnee } from "@/app/listes/[id]/coordonnee";
import { Information } from "@/app/listes/[id]/information";
import { modifierChampContactSurPlace } from "@/app/contacts/actions";
import { ListeDepuisSelection } from "@/app/prospection/liste-depuis-selection";
import { AjoutDepuisLaBase } from "@/app/prospection/ajout-depuis-la-base";
import { DEPARTEMENTS, REGIONS } from "@/lib/regions";

const PAR_PAGE = 25;

type ParametresRecherche = {
  onglet?: string;
  q?: string;
  statut?: string;
  seniorite?: string;
  source?: string;
  compte?: string;
  optOut?: string;
  telephone?: string;
  archives?: string;
  page?: string;
  /** « Ajouter depuis la base » : la liste existante à remplir (11/12/2026). */
  ajouterA?: string;
  /** La société des contacts (11/12/2026) : un code, « toutes », sinon l'active. */
  societe?: string;
  /** La région du compte (21/12/2026), la règle du Mode appel. */
  region?: string;
};

export async function ListeContacts({
  parametres,
  onglets,
}: {
  parametres: ParametresRecherche;
  onglets: ReactNode;
}) {
  const page = Math.max(1, Number(parametres.page) || 1);

  // Les filtres de l'adresse, lus comme l'export et « Nouvelle liste avec ces
  // filtres » les lisent (`filtresContactsDeLAdresse`). Sans filtre explicite,
  // seules les fiches actives sont listées.
  const contexte = await contexteLecture();
  const { vue, ...filtresContacts } = filtresContactsDeLAdresse(parametres);
  // Lot J : le nombre d'archivés, pour « Voir les archivés (n) ».
  const { total: archives } = await listerContacts({ vue: "archives", ...filtresContacts, page: 1, parPage: 1 }, contexte);
  // La liste vient du SERVICE, avec ses filtres et son plafond de pagination.
  const {
    lignes: contacts,
    total,
    compteFiltre,
  } = await listerContacts({ vue, ...filtresContacts, page, parPage: PAR_PAGE }, contexte);

  const nombrePages = Math.max(1, Math.ceil(total / PAR_PAGE));

  // LA SOCIÉTÉ DES CONTACTS (11/12/2026) : la société active par défaut,
  // « Les deux » d'un clic. Lue sur la LIAISON du contact, pas sur son compte.
  const choixSocietes = await lireChoixSocietesContact(contexte);
  const societeFiltree = societeDuFiltre(parametres.societe, contexte.entite) ?? TOUTES_LES_SOCIETES;
  const adresseSociete = (code: string) => {
    const requete = new URLSearchParams(requeteSansPage(parametres));
    requete.set("onglet", "contacts");
    requete.set("societe", code);
    return `/comptes?${requete.toString()}`;
  };
  const segmentsSociete = [
    ...choixSocietes.map((societe) => ({
      cle: societe.code,
      libelle: societe.nom,
      href: adresseSociete(societe.code),
      actif: societeFiltree === societe.code,
    })),
    {
      cle: TOUTES_LES_SOCIETES,
      libelle: choixSocietes.length === 2 ? "Les deux" : "Toutes",
      href: adresseSociete(TOUTES_LES_SOCIETES),
      actif: societeFiltree === TOUTES_LES_SOCIETES,
    },
  ];

  // Édition sur place (10/12/2026) : une case ne s'ouvre que pour qui peut
  // modifier la fiche, jamais en « voir comme » ni sur une fiche archivée.
  // Le service revérifie tout (règle 15).
  // `fichesModifiables` est la décision du service, contacts libres compris.
  const modifiables = await fichesModifiables(contexte, "CONTACT", contacts);
  const modifiable = (contact: (typeof contacts)[number]) => !contact.archiveLe && !contact.grise && modifiables.has(contact.id);
  // « Ajouter à une liste » (10/12/2026) : les listes où l'on peut ajouter ;
  // aucune en « voir comme », et les cases ne s'affichent pas.
  const listesModifiables = await listerListesModifiables(contexte);
  const selectionPossible = listesModifiables.length > 0;
  // « Ajouter depuis la base » : seulement vers une liste qu'on peut modifier
  // (jamais en « voir comme », où `listerListesModifiables` est vide). Une
  // liste inconnue ou interdite est ignorée : la page reste la page.
  // Les VUES PARTAGÉES (14/12/2026) : ouvrir une vue remplit l'adresse, et
  // la liste reste celle du service, dans le périmètre de qui regarde.
  const parametresCourants = parametresDeVue(filtresContactsDeLAdresse(parametres));
  const vuesPartagees = (await listerVuesContacts(contexte)).map((vue) => ({
    id: vue.id,
    nom: vue.nom,
    href: `/comptes?onglet=contacts${vue.parametres ? `&${vue.parametres}` : ""}`,
    active: vue.parametres === parametresCourants,
  }));
  const vuesArchivees = await listerVuesArchivees(contexte);
  const listeCible = parametres.ajouterA ? (listesModifiables.find((liste) => liste.id === parametres.ajouterA) ?? null) : null;

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Comptes & contacts"
        sousTitre={
          listeCible
            ? `Filtrez les contacts à ajouter à la liste « ${listeCible.nom} », puis ajoutez-les d'un clic.`
            : parametres.telephone === "sans"
            ? "Contacts sans téléphone : ajoutez un numéro pour pouvoir les appeler depuis le Mode appel."
            : compteFiltre
              ? `Contacts rattachés à ${compteFiltre.nom}.`
              : "Toutes les personnes identifiées chez vos prospects et clients."
        }
        actions={
          <>
{peutExporter(contexte) ? (
              <BoutonLien href={`/exports/contacts?${requeteSansPage(parametres)}`} prefetch={false}>
                <Download aria-hidden className="size-4" />
                Excel
              </BoutonLien>
            ) : null}
            {/* Lot 18 : la base de prospection a quitté le menu ; les listes
                de prospection se créent et s'ouvrent d'ici et du Mode appel. */}
            <BoutonLien href="/listes">Listes</BoutonLien>
            <BoutonLien href="/listes/nouveau">Nouvelle liste</BoutonLien>
            {/* Lot « Listes par BM » (16/12/2026) : les Founders répartissent
                les contacts filtrés entre BM. Le service revérifie tout. */}
            {peutRepartirLesListes(contexte) && !contexte.observateur ? (
              <BoutonLien href={`/listes/repartir?${requeteSansPage(parametres)}`} data-repartir-entre-bm="">
                Répartir entre BM
              </BoutonLien>
            ) : null}
            <BoutonLien href="/import">Importer</BoutonLien>
            <BoutonLien href="/contacts/nouveau" variante="principal">
              Nouveau contact
            </BoutonLien>
          </>
        }
      >
        <BarreFiltres
          placeholderRecherche="Rechercher un nom, un email, un poste, une entreprise…"
          filtres={[
            { parametre: "statut", libelle: "Statut", options: STATUTS_CONTACT_PROPOSES },
            { parametre: "seniorite", libelle: "Séniorité", options: SENIORITES },
            { parametre: "source", libelle: "Source", options: SOURCES_CONTACT },
            { parametre: "region", libelle: "Région", options: REGIONS.map((region) => ({ ...region, ton: "neutre" as const })) },
            // 21/12/2026 (lot « Territoires ») : le département du CONTACT —
            // son code postal, sinon le siège de son compte. S'ajoute à la région.
            {
              parametre: "dep",
              libelle: "Département",
              multiple: true,
              options: DEPARTEMENTS.map((departement) => ({ ...departement, ton: "neutre" as const })),
            },
          ]}
        />
        <VuesContacts
          vues={vuesPartagees}
          archivees={vuesArchivees}
          peutGerer={peutGererLesVues(contexte)}
          parametresCourants={parametresCourants}
        />
        <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <SelecteurSegmente libelle="Société des contacts" options={segmentsSociete} data-filtre-societe-contacts="" />
            <LienVoirArchives nombre={archives} />
          </div>
          {/* « Nouvelle liste avec ces filtres » (11/12/2026) : les filtres de
              l'onglet deviennent une liste figée. Ni en « voir comme », ni
              sans identité : le service refuse de toute façon (règle 15). */}
          {contexte.observateur || !contexte.utilisateurId ? null : listeCible ? (
            <AjoutDepuisLaBase liste={listeCible} requete={requeteSansPage(parametres)} nombre={total} />
          ) : (
            <ListeDepuisSelection requete={requeteSansPage(parametres)} depuis="contacts" />
          )}
        </div>
      </EnTetePage>

      <div className="p-8">
        <Carte className="overflow-hidden">
          {contacts.length === 0 ? (
            <EtatVide
              icone={<Users className="size-5" />}
              titre="Aucun contact ne correspond"
              description={
                total === 0 && !parametres.q && vue === "actifs"
                  ? "Votre base est vide. Importez un fichier Evaboot ou FullEnrich pour démarrer."
                  : "Essayez d'élargir votre recherche ou de réinitialiser les filtres."
              }
              action={
                <ActionEtatVide href="/import">
                  Importer un fichier
                </ActionEtatVide>
              }
            />
          ) : (
            <FournisseurSelectionContacts>
              <Tableau enCartes>
                <EnTeteTableau>
                  <tr>
                    {selectionPossible ? (
                      <Th className="w-8">
                        <CaseToutLaPage ids={contacts.filter((c) => !c.optOut && !c.archiveLe).map((c) => c.id)} />
                      </Th>
                    ) : null}
                    <Th>Contact</Th>
                    <Th>Entreprise</Th>
                    <Th>Sociétés</Th>
                    <Th>Poste</Th>
                    <Th>Téléphone</Th>
                    <Th>Email</Th>
                    <Th>Information</Th>
                    <Th>Statut</Th>
                    <Th className="text-center">Score</Th>
                    <Th>
                      <span className="sr-only">Relancer</span>
                    </Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {contacts.map((contact) => {
                    const statut = lireReferentiel(STATUTS_CONTACT, contact.statut);
                    const nom = nomComplet(contact.prenom, contact.nom);
                    const peutEcrire = modifiable(contact);
                    const champ = (cle: string) => modifierChampContactSurPlace.bind(null, contact.id, cle);
                    return (
                      <LigneTableau
                        key={contact.id}
                        // 18/12/2026 : le contact d'un collègue, montré GRISÉ —
                        // coordonnées vidées par le service, qui le suit, et
                        // « Demander l'accès » à son compte.
                        className={contact.grise ? "bg-fond text-texte-doux" : undefined}
                        data-grise={contact.grise ? "oui" : undefined}
                        data-ligne-contact={contact.id}
                      >
                        {selectionPossible ? (
                          <Td>
                            {/* Un contact opposé ou archivé n'entre dans aucune liste (règle 4). */}
                            {!contact.optOut && !contact.archiveLe && !contact.grise ? <CaseContact id={contact.id} nom={nom} /> : null}
                          </Td>
                        ) : null}
                        {/* --- Identité --- */}
                        <Td className="max-w-[17rem]">
                          <Link
                            href={`/contacts/${contact.id}`}
                            className="group flex items-center gap-3"
                          >
                            <Avatar texte={initiales(contact.prenom, contact.nom)} />
                            <div className="min-w-0">
                              <p
                                className={cn(
                                  "truncate font-medium transition-colors group-hover:text-marque-texte",
                                  // Un contact en opposition RGPD est barré :
                                  // le signal doit être impossible à manquer.
                                  contact.optOut
                                    ? "text-texte-faible line-through"
                                    : "text-texte",
                                )}
                              >
                                {nomComplet(contact.prenom, contact.nom)}
                              </p>
                              {contact.optOut ? (
                                <span className="mt-0.5 inline-flex items-center gap-1 text-xs text-danger">
                                  <ShieldOff className="size-3" />
                                  Opposition au démarchage
                                </span>
                              ) : null}
                            </div>
                          </Link>
                        </Td>

                        {/* --- Entreprise --- */}
                        <Td libelle="Entreprise">
                          {contact.compte ? (
                            <Link
                              href={`/comptes/${contact.compte.id}`}
                              className="text-texte-doux transition-colors hover:text-marque-texte"
                            >
                              {contact.compte.nom}
                            </Link>
                          ) : (
                            <span className="text-texte-faible">Non rattaché</span>
                          )}
                        </Td>

                        {/* --- Sociétés (11/12/2026) : une ou plusieurs,
                            modifiables sur place comme la fiche. --- */}
                        <Td libelle="Sociétés">
                          <SocietesContact
                            contactId={contact.id}
                            societes={contact.societes.map((societe) => societe.societeCode)}
                            choix={choixSocietes}
                            modifiable={peutEcrire}
                            libelle={`Sociétés de ${nom}`}
                            compact
                          />
                        </Td>

                        {/* --- Poste --- */}
                        <Td libelle="Poste" className="max-w-[12rem]">
                          <CelluleSurPlace
                            valeur={contact.intitulePoste}
                            libelle={`Poste de ${nom}`}
                            modifiable={peutEcrire}
                            enregistrer={champ("intitulePoste")}
                          />
                        </Td>

                        {/* --- Téléphone, email, information : modifiables sur
                            place (10/12/2026). Un contact opposé garde ses
                            coordonnées lisibles mais sans lien d'appel. --- */}
                        <Td libelle="Téléphone" className="max-w-[11rem] text-xs">
                          {contact.grise ? (
                            <span className="flex flex-col gap-1" data-suivi-par>
                              <span>Suivi par {contact.suiviPar ?? "—"}</span>
                              {contact.compte ? (
                                <DemanderAcces compteId={contact.compte.id} phrase={`Suivi par ${contact.suiviPar ?? "—"}`} compact />
                              ) : null}
                            </span>
                          ) : (
                          <div className="flex min-w-0 flex-col gap-0.5">
                            {contact.telephone || !contact.mobile ? (
                              <CelluleSurPlace
                                valeur={contact.telephone}
                                genre="telephone"
                                libelle={`Téléphone de ${nom}`}
                                modifiable={peutEcrire}
                                affichage={contact.telephone && !contact.optOut ? <Coordonnee valeur={contact.telephone} genre="telephone" nom={nom} /> : undefined}
                                enregistrer={champ("telephone")}
                              />
                            ) : null}
                            {contact.mobile ? (
                              <CelluleSurPlace
                                valeur={contact.mobile}
                                genre="telephone"
                                libelle={`Mobile de ${nom}`}
                                modifiable={peutEcrire}
                                affichage={contact.optOut ? undefined : <Coordonnee valeur={contact.mobile} genre="mobile" nom={nom} />}
                                enregistrer={champ("mobile")}
                              />
                            ) : null}
                          </div>
                          )}
                        </Td>

                        <Td libelle="Email" className="max-w-[13rem] text-xs">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <CelluleSurPlace
                              valeur={contact.email}
                              genre="email"
                              libelle={`Email de ${nom}`}
                              modifiable={peutEcrire}
                              affichage={contact.email && !contact.optOut ? <Coordonnee valeur={contact.email} genre="email" nom={nom} /> : undefined}
                              enregistrer={champ("email")}
                            />
                            {contact.linkedinUrl ? (
                              <a
                                href={contact.linkedinUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={`Profil LinkedIn de ${nom}`}
                                className="shrink-0 text-texte-faible transition-colors hover:text-marque-texte"
                              >
                                <IconeLinkedin className="size-3.5" />
                              </a>
                            ) : null}
                          </div>
                        </Td>

                        <Td libelle="Information" className="max-w-[16rem]">
                          <Information
                            valeurInitiale={contact.notes}
                            nom={nom}
                            modifiable={peutEcrire}
                            enregistrer={champ("notes")}
                          />
                        </Td>

                        {/* --- Statut --- */}
                        <Td libelle="Statut">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <Badge ton={statut.ton} petit title={statut.aide}>
                              {statut.libelle}
                            </Badge>
                            {contact.archiveLe ? (
                              <Badge ton="attention" petit>
                                Archivé
                              </Badge>
                            ) : null}
                          </span>
                        </Td>

                        {/* --- Score ICP --- */}
                        <Td libelle="Score" className="text-center">
                          {contact.scoreIcp === null ? (
                            <span className="text-texte-faible">—</span>
                          ) : (
                            <span
                              title="Score de correspondance avec le profil client idéal"
                              className={cn(
                                "inline-block min-w-9 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                                contact.scoreIcp >= 80
                                  ? "bg-succes-doux text-succes"
                                  : contact.scoreIcp >= 60
                                    ? "bg-attention-doux text-attention"
                                    : "bg-survol text-texte-doux",
                              )}
                            >
                              {contact.scoreIcp}
                            </span>
                          )}
                        </Td>

                        {/* --- Relancer en un clic (J+7 ouvrés, 9 h) --- */}
                        <Td libelle="Relance">
                          {peutEcrire && !contact.optOut ? <BoutonRelancer contactId={contact.id} nom={nom} compact /> : null}
                        </Td>
                      </LigneTableau>
                    );
                  })}
                </CorpsTableau>
              </Tableau>

              {selectionPossible ? <BarreSelectionContacts listes={listesModifiables} /> : null}

              <Pagination
                page={page}
                nombrePages={nombrePages}
                total={total}
                parPage={PAR_PAGE}
                parametres={parametres}
              />
            </FournisseurSelectionContacts>
          )}
        </Carte>
      </div>
    </>
  );
}
