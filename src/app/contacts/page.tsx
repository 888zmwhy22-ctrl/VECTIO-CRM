/**
 * =============================================================================
 *  Liste des contacts
 * =============================================================================
 *  Écran de travail quotidien du commercial. Tous les filtres transitent par
 *  l'URL (voir `BarreFiltres`), ce qui rend chaque vue partageable par simple
 *  copier-coller du lien.
 * =============================================================================
 */

import Link from "next/link";
import { Users, Mail, Phone, ShieldOff } from "lucide-react";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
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
import {
  STATUTS_CONTACT,
  SENIORITES,
  SOURCES_CONTACT,
  lireReferentiel,
} from "@/lib/referentiels";
import { cn, initiales, nomComplet } from "@/lib/utils";
import { FILTRE_ARCHIVES, filtreArchives, lireVueArchives } from "@/lib/archivage";

export const metadata: Metadata = { title: "Contacts" };
export const dynamic = "force-dynamic";

const PAR_PAGE = 25;

type ParametresRecherche = {
  q?: string;
  statut?: string;
  seniorite?: string;
  source?: string;
  compte?: string;
  optOut?: string;
  archives?: string;
  page?: string;
};

export default async function PageContacts({
  searchParams,
}: {
  // Depuis Next.js 15, `searchParams` est une promesse : cela permet au serveur
  // de commencer à rendre la page avant même de connaître les paramètres.
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;
  const page = Math.max(1, Number(parametres.page) || 1);

  // ---------------------------------------------------------------------------
  //  Construction du filtre SQL
  // ---------------------------------------------------------------------------
  // Sans filtre explicite, seules les fiches actives sont listées.
  const vue = lireVueArchives(parametres.archives);
  const filtre: Prisma.ContactWhereInput = { ...filtreArchives(vue) };

  if (parametres.q) {
    // NOTE SQLITE → POSTGRESQL : sous SQLite, `contains` s'appuie sur LIKE, qui
    // est déjà insensible à la casse pour les caractères ASCII. Lors de la
    // migration vers PostgreSQL, il faudra ajouter `mode: "insensitive"` à
    // chacune de ces clauses pour conserver le même comportement.
    filtre.OR = [
      { prenom: { contains: parametres.q } },
      { nom: { contains: parametres.q } },
      { email: { contains: parametres.q } },
      { intitulePoste: { contains: parametres.q } },
      { compte: { is: { nom: { contains: parametres.q } } } },
    ];
  }

  if (parametres.statut) filtre.statut = parametres.statut;
  if (parametres.seniorite) filtre.seniorite = parametres.seniorite;
  if (parametres.source) filtre.source = parametres.source;
  if (parametres.compte) filtre.compteId = parametres.compte;
  if (parametres.optOut === "1") filtre.optOut = true;

  const [total, contacts, compteFiltre] = await Promise.all([
    db.contact.count({ where: filtre }),
    db.contact.findMany({
      where: filtre,
      // Tri : les pistes les plus récemment modifiées d'abord, car ce sont
      // celles sur lesquelles il se passe quelque chose.
      orderBy: [{ modifieLe: "desc" }],
      skip: (page - 1) * PAR_PAGE,
      take: PAR_PAGE,
      include: { compte: { select: { id: true, nom: true } } },
    }),
    parametres.compte
      ? db.compte.findUnique({
          where: { id: parametres.compte },
          select: { nom: true },
        })
      : null,
  ]);

  const nombrePages = Math.max(1, Math.ceil(total / PAR_PAGE));

  return (
    <>
      <EnTetePage
        titre="Contacts"
        sousTitre={
          compteFiltre
            ? `Contacts rattachés à ${compteFiltre.nom}.`
            : "Toutes les personnes identifiées chez vos prospects et clients."
        }
        actions={
          <>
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
            FILTRE_ARCHIVES,
          ]}
        />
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
                <BoutonLien href="/import" variante="principal" taille="sm">
                  Importer un fichier
                </BoutonLien>
              }
            />
          ) : (
            <>
              <Tableau>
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
                        <Td>
                          <Link
                            href={`/contacts/${contact.id}`}
                            className="group flex items-center gap-3"
                          >
                            <Avatar texte={initiales(contact.prenom, contact.nom)} />
                            <div className="min-w-0">
                              <p
                                className={cn(
                                  "truncate font-medium transition-colors group-hover:text-marque-300",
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
                                <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-danger">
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
                        <Td>
                          {contact.compte ? (
                            <Link
                              href={`/comptes/${contact.compte.id}`}
                              className="text-texte-doux transition-colors hover:text-marque-300"
                            >
                              {contact.compte.nom}
                            </Link>
                          ) : (
                            <span className="text-texte-faible">Non rattaché</span>
                          )}
                        </Td>

                        {/* --- Poste --- */}
                        <Td className="max-w-[240px]">
                          <p className="truncate text-texte-doux">
                            {contact.intitulePoste ?? "—"}
                          </p>
                        </Td>

                        {/* --- Statut --- */}
                        <Td>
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
                        <Td className="text-center">
                          {contact.scoreIcp === null ? (
                            <span className="text-texte-faible">—</span>
                          ) : (
                            <span
                              title="Score de correspondance avec le profil client idéal"
                              className={cn(
                                "inline-block min-w-9 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                                contact.scoreIcp >= 80
                                  ? "bg-succes/12 text-succes"
                                  : contact.scoreIcp >= 60
                                    ? "bg-attention/12 text-attention"
                                    : "bg-white/5 text-texte-doux",
                              )}
                            >
                              {contact.scoreIcp}
                            </span>
                          )}
                        </Td>

                        {/* --- Raccourcis de contact --- */}
                        <Td>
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
        "text-texte-doux hover:border-bordure hover:bg-surface-haute hover:text-marque-300",
      )}
    >
      {children}
    </a>
  );
}
