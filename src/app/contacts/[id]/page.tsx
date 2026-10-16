/**
 * =============================================================================
 *  Fiche contact
 * =============================================================================
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Mail,
  Phone,
  Smartphone,
  Building2,
  ShieldOff,
  ArrowUpRight,
  CornerDownRight,
  UserRound,
} from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import {
  Carte,
  EnTeteCarte,
  Avatar,
  BoutonLien,
  LigneInfo,
  Vide,
  EtatVide,
} from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { IconeLinkedin } from "@/components/ui/icone-linkedin";
import { SelecteurStatut } from "@/app/contacts/[id]/selecteur-statut";
import { GestionListes } from "@/app/contacts/[id]/gestion-listes";
import { JournalActivite } from "@/components/activite/journal-activite";
import { ListeTaches } from "@/components/activite/liste-taches";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { BandeauArchive } from "@/components/archivage/bandeau-archive";
import { LienArchives } from "@/components/archivage/lien-archives";
import { restaurerContact } from "@/app/contacts/actions";
import { ACTIF } from "@/lib/archivage";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { lireJournal } from "@/lib/services/journal";
import {
  SENIORITES,
  SOURCES_CONTACT,
  STATUTS_COMPTE,
  lireReferentiel,
} from "@/lib/referentiels";
import { formaterDate, formaterDateHeure, initiales, nomComplet } from "@/lib/utils";
import { contexteLecture } from "@/lib/utilisateur-courant";

export const dynamic = "force-dynamic";

/**
 * Chargement de la fiche. Les échanges et tâches archivés ne sont inclus que
 * sur demande (`?archives=tous`) ; l'équipe ne montre que les personnes
 * actives — un collaborateur archivé se retrouve dans la liste des contacts,
 * filtre « Archives ».
 */
async function chargerContact(id: string, afficherArchives: boolean) {
  const filtreHistorique = afficherArchives ? {} : ACTIF;
  const ARCHIVES = { archiveLe: { not: null } };

  return db.contact.findUnique({
    where: { id },
    include: {
      archivePar: { select: { prenom: true, nom: true } },
      _count: {
        select: { activites: { where: ARCHIVES }, taches: { where: ARCHIVES } },
      },
      compte: { select: { id: true, nom: true, statut: true, secteur: true, ville: true } },
      manager: {
        select: { id: true, prenom: true, nom: true, intitulePoste: true },
      },
      equipe: {
        where: ACTIF,
        select: { id: true, prenom: true, nom: true, intitulePoste: true },
        orderBy: { nom: "asc" },
      },
      proprietaire: { select: { prenom: true, nom: true } },
      importBatch: { select: { id: true, nomFichier: true, creeLe: true } },
      tags: { include: { tag: true } },
      listes: { include: { liste: { select: { id: true, nom: true, couleur: true } } } },
      activites: {
        where: filtreHistorique,
        orderBy: { dateActivite: "desc" },
        include: {
          auteur: { select: { prenom: true, nom: true } },
          contact: { select: { id: true, prenom: true, nom: true } },
          besoin: { select: { id: true, titre: true } },
        },
      },
      taches: {
        where: filtreHistorique,
        orderBy: [{ statut: "asc" }, { echeanceLe: "asc" }],
        include: {
          contact: { select: { id: true, prenom: true, nom: true } },
          compte: { select: { id: true, nom: true } },
          besoin: { select: { id: true, titre: true } },
          assigneA: { select: { prenom: true, nom: true } },
        },
      },
    },
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const contact = await db.contact.findUnique({
    where: { id },
    select: { prenom: true, nom: true },
  });
  return { title: contact ? nomComplet(contact.prenom, contact.nom) : "Contact introuvable" };
}

export default async function FicheContact({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ archives?: string }>;
}) {
  const { id } = await params;
  const afficherArchives = (await searchParams).archives === "tous";

  const contexte = await contexteLecture();
  const [contact, toutesLesListes, utilisateurs, journal] = await Promise.all([
    chargerContact(id, afficherArchives),
    db.liste.findMany({
      orderBy: { nom: "asc" },
      select: { id: true, nom: true, couleur: true },
    }),
    listerOptionsUtilisateurs(),
    lireJournal("CONTACT", id, contexte),
  ]);

  // `notFound()` affiche la page 404 de Next.js. Indispensable : sans lui, un
  // identifiant erroné provoquerait un plantage sur `contact.prenom`.
  if (!contact) notFound();

  const seniorite = lireReferentiel(SENIORITES, contact.seniorite);
  const source = lireReferentiel(SOURCES_CONTACT, contact.source);

  return (
    <>
      <EnTetePage
        filAriane={[
          { libelle: "Contacts", href: "/contacts" },
          { libelle: nomComplet(contact.prenom, contact.nom) },
        ]}
        titre={
          <span className="flex items-center gap-3">
            <Avatar texte={initiales(contact.prenom, contact.nom)} taille="lg" />
            <span className={contact.optOut ? "line-through opacity-60" : undefined}>
              {nomComplet(contact.prenom, contact.nom)}
            </span>
          </span>
        }
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {contact.intitulePoste ?? "Poste non renseigné"}
            {contact.compte ? (
              <>
                <span className="text-texte-faible">·</span>
                <Link
                  href={`/comptes/${contact.compte.id}`}
                  className="text-marque-300 transition-colors hover:text-marque-100"
                >
                  {contact.compte.nom}
                </Link>
              </>
            ) : null}
          </span>
        }
        actions={
          // Une fiche archivée est en lecture seule : aucune action d'écriture.
          contact.archiveLe ? undefined : (
            <>
              <SelecteurStatut contactId={contact.id} statutInitial={contact.statut} />
              <BoutonLien href={`/contacts/${contact.id}/modifier`} variante="principal">
                Modifier
              </BoutonLien>
            </>
          )
        }
      />

      <div className="p-8">
        {contact.archiveLe ? (
          <BandeauArchive
            className="mb-6"
            archiveLe={contact.archiveLe}
            archivePar={contact.archivePar}
            restaurer={restaurerContact.bind(null, contact.id)}
          />
        ) : null}

        {/* ------------------------------------------------------------------ */}
        {/*  Avertissement RGPD, en tête et impossible à manquer                */}
        {/* ------------------------------------------------------------------ */}
        {contact.optOut ? (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/10 px-5 py-4"
          >
            <ShieldOff className="mt-0.5 size-5 shrink-0 text-danger" />
            <div>
              <p className="text-sm font-semibold text-danger">
                Cette personne s&apos;est opposée au démarchage
              </p>
              <p className="mt-1 text-xs leading-relaxed text-texte-doux">
                Opposition enregistrée le {formaterDate(contact.optOutLe)}. Aucun email
                ni appel de prospection ne doit lui être adressé, et elle est exclue
                automatiquement de toutes les listes de campagne.
              </p>
            </div>
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* ---------------------------------------------------------------- */}
          {/*  Colonne principale                                              */}
          {/* ---------------------------------------------------------------- */}
          <div className="space-y-6 lg:col-span-2">
            {/* --- Coordonnées --- */}
            <Carte>
              <EnTeteCarte titre="Coordonnées" />
              <div className="grid gap-2 p-5 sm:grid-cols-2">
                <BlocContact
                  icone={<Mail className="size-4" />}
                  libelle="Email professionnel"
                  valeur={contact.email}
                  href={contact.email ? `mailto:${contact.email}` : null}
                  bloque={contact.optOut}
                />
                <BlocContact
                  icone={<Mail className="size-4" />}
                  libelle="Email secondaire"
                  valeur={contact.emailPerso}
                  href={contact.emailPerso ? `mailto:${contact.emailPerso}` : null}
                  bloque={contact.optOut}
                />
                <BlocContact
                  icone={<Phone className="size-4" />}
                  libelle="Téléphone fixe"
                  valeur={contact.telephone}
                  href={contact.telephone ? `tel:${contact.telephone.replace(/\s/g, "")}` : null}
                  bloque={contact.optOut}
                />
                <BlocContact
                  icone={<Smartphone className="size-4" />}
                  libelle="Mobile"
                  valeur={contact.mobile}
                  href={contact.mobile ? `tel:${contact.mobile.replace(/\s/g, "")}` : null}
                  bloque={contact.optOut}
                />
                <BlocContact
                  icone={<IconeLinkedin className="size-4" />}
                  libelle="LinkedIn"
                  valeur={contact.linkedinUrl ? "Voir le profil" : null}
                  href={contact.linkedinUrl}
                  externe
                />
              </div>
            </Carte>

            {/* --- Organigramme --- */}
            <Carte>
              <EnTeteCarte
                titre="Position hiérarchique"
                sousTitre="Reconstituée à partir du champ « Reporte à » de chaque contact"
              />
              <div className="p-5">
                {!contact.manager && contact.equipe.length === 0 ? (
                  <EtatVide
                    icone={<UserRound className="size-5" />}
                    titre="Aucun lien hiérarchique renseigné"
                    description="Renseignez le champ « Reporte à » pour commencer à cartographier la ligne de décision chez ce client."
                  />
                ) : (
                  <div className="space-y-1">
                    {/* Niveau supérieur */}
                    {contact.manager ? (
                      <NoeudOrganigramme
                        id={contact.manager.id}
                        nom={nomComplet(contact.manager.prenom, contact.manager.nom)}
                        poste={contact.manager.intitulePoste}
                        role="Manager"
                        niveau={0}
                      />
                    ) : null}

                    {/* La personne courante */}
                    <NoeudOrganigramme
                      nom={nomComplet(contact.prenom, contact.nom)}
                      poste={contact.intitulePoste}
                      role="Ce contact"
                      niveau={contact.manager ? 1 : 0}
                      courant
                    />

                    {/* Subordonnés directs */}
                    {contact.equipe.map((membre) => (
                      <NoeudOrganigramme
                        key={membre.id}
                        id={membre.id}
                        nom={nomComplet(membre.prenom, membre.nom)}
                        poste={membre.intitulePoste}
                        role="Reporte à ce contact"
                        niveau={(contact.manager ? 1 : 0) + 1}
                      />
                    ))}
                  </div>
                )}
              </div>
            </Carte>

            {/* --- Journal des échanges --- */}
            <JournalActivite
              activites={contact.activites}
              rattachements={{
                contactId: contact.id,
                compteId: contact.compte?.id,
              }}
              utilisateurs={utilisateurs}
              nombreArchives={contact._count.activites}
              lectureSeule={contact.archiveLe !== null}
            />

            {/* --- Notes --- */}
            <Carte>
              <EnTeteCarte titre="Notes" />
              <div className="p-5">
                {contact.notes ? (
                  // `whitespace-pre-wrap` conserve les retours à la ligne saisis
                  // dans le champ, qui seraient sinon écrasés par le HTML.
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                    {contact.notes}
                  </p>
                ) : (
                  <p className="text-sm text-texte-faible">Aucune note pour l&apos;instant.</p>
                )}
              </div>
            </Carte>

            {/* --- Journal des modifications --- */}
            <JournalModifications evenements={journal.evenements} total={journal.total} />
          </div>

          {/* ---------------------------------------------------------------- */}
          {/*  Colonne latérale                                                */}
          {/* ---------------------------------------------------------------- */}
          <div className="space-y-6">
            {/* --- Tâches --- */}
            <Carte>
              <EnTeteCarte
                titre="À faire"
                sousTitre="Programmez une relance en consignant un échange."
                action={<LienArchives nombre={contact._count.taches} />}
              />
              <ListeTaches
                taches={contact.taches}
                masquerRattachement
                messageVide="Aucune relance programmée"
              />
            </Carte>

            {/* --- Entreprise --- */}
            <Carte>
              <EnTeteCarte titre="Entreprise" />
              <div className="p-5">
                {contact.compte ? (
                  <Link
                    href={`/comptes/${contact.compte.id}`}
                    className="group flex items-start gap-3"
                  >
                    <Avatar texte={contact.compte.nom.slice(0, 2).toUpperCase()} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-texte transition-colors group-hover:text-marque-300">
                        {contact.compte.nom}
                      </p>
                      <p className="truncate text-xs text-texte-doux">
                        {contact.compte.secteur ?? "Secteur non renseigné"}
                        {contact.compte.ville ? ` · ${contact.compte.ville}` : ""}
                      </p>
                      <Badge
                        ton={lireReferentiel(STATUTS_COMPTE, contact.compte.statut).ton}
                        petit
                        className="mt-2"
                      >
                        {lireReferentiel(STATUTS_COMPTE, contact.compte.statut).libelle}
                      </Badge>
                    </div>
                  </Link>
                ) : (
                  <EtatVide
                    icone={<Building2 className="size-5" />}
                    titre="Non rattaché"
                    description="Rattachez ce contact à une entreprise pour l'intégrer aux organigrammes."
                  />
                )}
              </div>
            </Carte>

            {/* --- Qualification --- */}
            <Carte>
              <EnTeteCarte titre="Qualification" />
              <div className="divide-y divide-bordure px-5 py-1">
                <LigneInfo libelle="Séniorité">
                  {contact.seniorite ? (
                    <Badge ton={seniorite.ton} petit>{seniorite.libelle}</Badge>
                  ) : (
                    <Vide />
                  )}
                </LigneInfo>
                <LigneInfo libelle="Département">
                  {contact.departement ?? <Vide />}
                </LigneInfo>
                <LigneInfo libelle="Score ICP">
                  {contact.scoreIcp === null ? (
                    <Vide />
                  ) : (
                    <span className="font-semibold tabular-nums">{contact.scoreIcp} / 100</span>
                  )}
                </LigneInfo>
                <LigneInfo libelle="Propriétaire">
                  {contact.proprietaire
                    ? nomComplet(contact.proprietaire.prenom, contact.proprietaire.nom)
                    : <Vide />}
                </LigneInfo>
              </div>
            </Carte>

            {/* --- Étiquettes --- */}
            {contact.tags.length > 0 ? (
              <Carte>
                <EnTeteCarte titre="Étiquettes" />
                <div className="space-y-4 p-5">
                  {contact.tags.length > 0 ? (
                    <div>
                      <p className="label-vectio mb-2">Étiquettes</p>
                      <div className="flex flex-wrap gap-1.5">
                        {contact.tags.map(({ tag }) => (
                          <span
                            key={tag.id}
                            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs"
                            style={{
                              // Couleur libre choisie par l'utilisateur : elle ne
                              // peut pas venir d'un jeton de charte, d'où le style
                              // en ligne, limité à ce cas précis.
                              borderColor: `${tag.couleur}55`,
                              backgroundColor: `${tag.couleur}1a`,
                              color: tag.couleur,
                            }}
                          >
                            {tag.nom}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                </div>
              </Carte>
            ) : null}

            {/* --- Listes de prospection, modifiables directement --- */}
            <Carte>
              <EnTeteCarte
                titre="Listes de prospection"
                sousTitre="Cochez pour ajouter ou retirer ce contact."
                action={
                  <Link
                    href="/listes/nouveau"
                    className="text-xs text-marque-300 transition-colors hover:text-marque-100"
                  >
                    Nouvelle liste
                  </Link>
                }
              />
              <div className="p-5">
                <GestionListes
                  contactId={contact.id}
                  optOut={contact.optOut}
                  archive={contact.archiveLe !== null}
                  listes={toutesLesListes.map((liste) => ({
                    ...liste,
                    present: contact.listes.some((l) => l.listeId === liste.id),
                  }))}
                />
              </div>
            </Carte>

            {/* --- Traçabilité RGPD --- */}
            <Carte>
              <EnTeteCarte
                titre="Origine de la donnée"
                sousTitre="Informations exigées par le RGPD"
              />
              <div className="divide-y divide-bordure px-5 py-1">
                <LigneInfo libelle="Source">
                  <Badge ton={source.ton} petit title={source.aide}>
                    {source.libelle}
                  </Badge>
                </LigneInfo>
                <LigneInfo libelle="Collectée le">
                  {formaterDate(contact.dateCollecte)}
                </LigneInfo>
                {contact.importBatch ? (
                  <LigneInfo libelle="Fichier d'origine">
                    <Link
                      href={`/import/${contact.importBatch.id}`}
                      className="text-marque-300 transition-colors hover:text-marque-100"
                    >
                      {contact.importBatch.nomFichier}
                    </Link>
                  </LigneInfo>
                ) : null}
                <LigneInfo libelle="Créée le">
                  {formaterDateHeure(contact.creeLe)}
                </LigneInfo>
                <LigneInfo libelle="Modifiée le">
                  {formaterDateHeure(contact.modifieLe)}
                </LigneInfo>
              </div>
            </Carte>
          </div>
        </div>
      </div>
    </>
  );
}

// -----------------------------------------------------------------------------
//  Composants locaux
// -----------------------------------------------------------------------------

/** Ligne de coordonnée cliquable (mail, téléphone, LinkedIn). */
function BlocContact({
  icone,
  libelle,
  valeur,
  href,
  externe,
  bloque,
}: {
  icone: React.ReactNode;
  libelle: string;
  valeur: string | null;
  href?: string | null;
  externe?: boolean;
  bloque?: boolean;
}) {
  const contenu = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-bordure bg-surface-haute text-texte-doux">
        {icone}
      </span>
      <span className="min-w-0">
        <span className="block text-[11px] text-texte-faible">{libelle}</span>
        <span className="block truncate text-sm text-texte">
          {valeur ?? <span className="text-texte-faible">Non renseigné</span>}
        </span>
      </span>
      {href && !bloque ? (
        <ArrowUpRight className="ml-auto size-3.5 shrink-0 text-texte-faible opacity-0 transition-opacity group-hover:opacity-100" />
      ) : null}
    </>
  );

  if (!valeur || !href || bloque) {
    return (
      <div
        title={bloque ? "Contact en opposition RGPD : ne pas démarcher" : undefined}
        className="flex items-center gap-3 rounded-lg px-2 py-2 opacity-60"
      >
        {contenu}
      </div>
    );
  }

  return (
    <a
      href={href}
      target={externe ? "_blank" : undefined}
      rel={externe ? "noopener noreferrer" : undefined}
      className="group flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-white/[0.04]"
    >
      {contenu}
    </a>
  );
}

/**
 * Nœud de l'organigramme. Le décalage horizontal encode le niveau hiérarchique,
 * ce qui rend la lecture immédiate sans avoir à dessiner un vrai arbre.
 */
function NoeudOrganigramme({
  id,
  nom,
  poste,
  role,
  niveau,
  courant,
}: {
  id?: string;
  nom: string;
  poste?: string | null;
  role: string;
  niveau: number;
  courant?: boolean;
}) {
  const contenu = (
    <div
      className={
        courant
          ? "flex items-center gap-3 rounded-lg border border-marque/35 bg-marque/10 px-3 py-2.5"
          : "flex items-center gap-3 rounded-lg border border-bordure bg-surface-haute px-3 py-2.5 transition-colors hover:border-bordure-forte"
      }
    >
      <Avatar texte={initiales(...nom.split(" "))} taille="sm" />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm ${courant ? "font-semibold text-texte" : "text-texte"}`}>
          {nom}
        </p>
        <p className="truncate text-xs text-texte-doux">{poste ?? "Poste non renseigné"}</p>
      </div>
      <span className="label-vectio shrink-0 text-[9px]">{role}</span>
    </div>
  );

  return (
    <div className="flex items-center gap-1" style={{ paddingLeft: `${niveau * 24}px` }}>
      {niveau > 0 ? (
        <CornerDownRight className="size-3.5 shrink-0 text-texte-faible" />
      ) : null}
      <div className="min-w-0 flex-1">
        {id ? (
          <Link href={`/contacts/${id}`} className="block">
            {contenu}
          </Link>
        ) : (
          contenu
        )}
      </div>
    </div>
  );
}
