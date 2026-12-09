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
import { Download, Users, Mail, Phone, ShieldOff } from "lucide-react";
import { requeteSansPage } from "@/lib/exports";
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
  SENIORITES,
  SOURCES_CONTACT,
  lireReferentiel,
} from "@/lib/referentiels";
import { cn, initiales, nomComplet } from "@/lib/utils";
import { lireVueArchives } from "@/lib/archivage";
import { LienVoirArchives } from "@/components/archivage/lien-voir-archives";
import { listerContacts } from "@/lib/services/contacts";
import { contexteLecture } from "@/lib/utilisateur-courant";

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
};

export async function ListeContacts({
  parametres,
  onglets,
}: {
  parametres: ParametresRecherche;
  onglets: ReactNode;
}) {
  const page = Math.max(1, Number(parametres.page) || 1);

  // Sans filtre explicite, seules les fiches actives sont listées.
  const vue = lireVueArchives(parametres.archives);

  // La liste vient du SERVICE, avec ses filtres et son plafond de pagination :
  // au lot 6, l'API et l'assistant IA demandent exactement la même.
  const contexte = await contexteLecture();
  const filtresContacts = {
    recherche: parametres.q,
    statut: parametres.statut,
    seniorite: parametres.seniorite,
    source: parametres.source,
    compteId: parametres.compte,
    optOutSeulement: parametres.optOut === "1",
    sansTelephone: parametres.telephone === "sans",
  };
  // Lot J : le nombre d'archivés, pour « Voir les archivés (n) ».
  const { total: archives } = await listerContacts({ vue: "archives", ...filtresContacts, page: 1, parPage: 1 }, contexte);
  const {
    lignes: contacts,
    total,
    compteFiltre,
  } = await listerContacts(
    {
      vue,
      recherche: parametres.q,
      statut: parametres.statut,
      seniorite: parametres.seniorite,
      source: parametres.source,
      compteId: parametres.compte,
      optOutSeulement: parametres.optOut === "1",
      sansTelephone: parametres.telephone === "sans",
      page,
      parPage: PAR_PAGE,
    },
    contexte,
  );

  const nombrePages = Math.max(1, Math.ceil(total / PAR_PAGE));

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Comptes & contacts"
        sousTitre={
          parametres.telephone === "sans"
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
            { parametre: "statut", libelle: "Statut", options: STATUTS_CONTACT },
            { parametre: "seniorite", libelle: "Séniorité", options: SENIORITES },
            { parametre: "source", libelle: "Source", options: SOURCES_CONTACT },
          ]}
        />
        <div className="mt-3">
          <LienVoirArchives nombre={archives} />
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
            <>
              <Tableau enCartes>
                <EnTeteTableau>
                  <tr>
                    <Th>Contact</Th>
                    <Th>Entreprise</Th>
                    <Th>Poste</Th>
                    <Th>Statut</Th>
                    <Th className="text-center">Score</Th>
                    <Th className="text-right">Coordonnées</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {contacts.map((contact) => {
                    const statut = lireReferentiel(STATUTS_CONTACT, contact.statut);
                    return (
                      <LigneTableau key={contact.id}>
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
                              ) : contact.email ? (
                                <p className="truncate text-xs text-texte-doux">
                                  {contact.email}
                                </p>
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

                        {/* --- Poste --- */}
                        <Td libelle="Poste" className="max-w-[12rem]">
                          <p className="truncate text-texte-doux">
                            {contact.intitulePoste ?? "—"}
                          </p>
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

                        {/* --- Raccourcis de contact --- */}
                        <Td libelle="Coordonnées">
                          <div className="flex items-center justify-end gap-1">
                            <LienContact
                              href={contact.email ? `mailto:${contact.email}` : null}
                              titre={contact.email ?? "Email inconnu"}
                              desactive={contact.optOut}
                            >
                              <Mail className="size-3.5" />
                            </LienContact>
                            <LienContact
                              href={
                                contact.mobile ?? contact.telephone
                                  ? `tel:${(contact.mobile ?? contact.telephone)!.replace(/\s/g, "")}`
                                  : null
                              }
                              titre={contact.mobile ?? contact.telephone ?? "Téléphone inconnu"}
                              desactive={contact.optOut}
                            >
                              <Phone className="size-3.5" />
                            </LienContact>
                            <LienContact
                              href={contact.linkedinUrl}
                              titre={contact.linkedinUrl ? "Profil LinkedIn" : "LinkedIn inconnu"}
                              externe
                            >
                              <IconeLinkedin className="size-3.5" />
                            </LienContact>
                          </div>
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

/**
 * Petite icône d'action (mail, téléphone, LinkedIn).
 * Elle se grise toute seule quand la donnée manque — ou quand le contact s'est
 * opposé au démarchage, ce qui évite un envoi par réflexe.
 */
function LienContact({
  href,
  titre,
  children,
  externe,
  desactive,
}: {
  href: string | null | undefined;
  titre: string;
  children: React.ReactNode;
  externe?: boolean;
  desactive?: boolean;
}) {
  const classes =
    "inline-flex size-7 items-center justify-center rounded-md border border-transparent transition-colors";

  if (!href || desactive) {
    return (
      <span
        title={desactive ? "Contact en opposition RGPD : ne pas démarcher" : titre}
        className={cn(classes, "cursor-not-allowed text-texte-faible/35")}
      >
        {children}
      </span>
    );
  }

  return (
    <a
      href={href}
      title={titre}
      target={externe ? "_blank" : undefined}
      rel={externe ? "noopener noreferrer" : undefined}
      className={cn(
        classes,
        "text-texte-doux hover:border-bordure hover:bg-surface-haute hover:text-marque-texte",
      )}
    >
      {children}
    </a>
  );
}
