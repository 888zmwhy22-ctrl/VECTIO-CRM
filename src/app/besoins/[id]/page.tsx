/**
 * Fiche d'un besoin client : conditions, suivi des échanges et tâches.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Building2, UserRound, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { EnTetePage } from "@/components/layout/en-tete-page";
import {
  Carte,
  EnTeteCarte,
  Avatar,
  BoutonLien,
  LigneInfo,
  Vide,
} from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { JournalActivite } from "@/components/activite/journal-activite";
import { ListeTaches } from "@/components/activite/liste-taches";
import { listerOptionsUtilisateurs } from "@/lib/options-formulaire";
import { BandeauArchive } from "@/components/archivage/bandeau-archive";
import { LienArchives } from "@/components/archivage/lien-archives";
import { restaurerBesoin } from "@/app/besoins/actions";
import { ACTIF } from "@/lib/archivage";
import { infosEntite, lireEntite } from "@/lib/entite";
import { JournalModifications } from "@/components/journal/journal-modifications";
import { lireJournal } from "@/lib/services/journal";
import { suggererCandidats } from "@/lib/services/positionnements";
import { CandidatsPositionnes } from "@/app/besoins/[id]/candidats-positionnes";
import {
  STATUTS_BESOIN,
  STATUTS_BESOIN_ACTIFS,
  PRIORITES,
  SENIORITES,
  TELETRAVAIL,
  lireReferentiel,
} from "@/lib/referentiels";
import {
  formaterDate,
  formaterDateHeure,
  formaterNombre,
  initiales,
  nomComplet,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const besoin = await db.besoin.findUnique({ where: { id }, select: { titre: true } });
  return { title: besoin?.titre ?? "Besoin introuvable" };
}

export default async function FicheBesoin({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ archives?: string }>;
}) {
  const { id } = await params;

  // Échanges et tâches archivés : masqués, sauf demande explicite (?archives=tous).
  const afficherArchives = (await searchParams).archives === "tous";
  const filtreHistorique = afficherArchives ? {} : ACTIF;
  const ARCHIVES = { archiveLe: { not: null } };

  const [besoin, utilisateurs, journal, suggestions] = await Promise.all([
    db.besoin.findUnique({
      where: { id },
      include: {
        archivePar: { select: { prenom: true, nom: true } },
        _count: {
          select: { activites: { where: ARCHIVES }, taches: { where: ARCHIVES } },
        },
        compte: { select: { id: true, nom: true, secteur: true, ville: true } },
        contact: { select: { id: true, prenom: true, nom: true, intitulePoste: true } },
        proprietaire: { select: { prenom: true, nom: true } },
        positionnements: {
          where: ACTIF,
          orderBy: { modifieLe: "desc" },
          select: {
            id: true,
            etape: true,
            motifRefus: true,
            tjmVendu: true,
            demarragePrevuLe: true,
            candidat: { select: { id: true, prenom: true, nom: true, titre: true } },
          },
        },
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
    }),
    listerOptionsUtilisateurs(),
    lireJournal("BESOIN", id),
    suggererCandidats(id),
  ]);

  if (!besoin) notFound();

  const statut = lireReferentiel(STATUTS_BESOIN, besoin.statut);
  const priorite = lireReferentiel(PRIORITES, besoin.priorite);
  const seniorite = lireReferentiel(SENIORITES, besoin.seniorite);
  const teletravail = lireReferentiel(TELETRAVAIL, besoin.teletravail);
  const entiteDuBesoin = infosEntite(lireEntite(besoin.entite));

  const tachesOuvertes = besoin.taches.filter(
    (t) => t.statut === "A_FAIRE" && t.archiveLe === null,
  );

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Besoins", href: "/besoins" }, { libelle: besoin.titre }]}
        titre={besoin.titre}
        sousTitre={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge ton={statut.ton} petit title={statut.aide}>
              {statut.libelle}
            </Badge>
            <Badge ton={entiteDuBesoin.ton} petit title="Entité porteuse">
              {entiteDuBesoin.libelle}
            </Badge>
            {besoin.priorite !== "NORMALE" ? (
              <Badge ton={priorite.ton} petit>
                Priorité {priorite.libelle.toLowerCase()}
              </Badge>
            ) : null}
            <Link
              href={`/comptes/${besoin.compte.id}`}
              className="text-marque-300 transition-colors hover:text-marque-100"
            >
              {besoin.compte.nom}
            </Link>
            {besoin.nbPostes > 1 ? (
              <span className="text-texte-doux">{besoin.nbPostes} postes</span>
            ) : null}
          </span>
        }
        actions={
          // Une fiche archivée est en lecture seule : aucune action d'écriture.
          besoin.archiveLe ? undefined : (
            <BoutonLien href={`/besoins/${besoin.id}/modifier`} variante="principal">
              Modifier
            </BoutonLien>
          )
        }
      />

      {besoin.archiveLe ? (
        <div className="px-8 pt-8">
          <BandeauArchive
            archiveLe={besoin.archiveLe}
            archivePar={besoin.archivePar}
            restaurer={restaurerBesoin.bind(null, besoin.id)}
          />
        </div>
      ) : null}

      <div className="grid gap-6 p-8 lg:grid-cols-3">
        {/* ------------------------------------------------------------------ */}
        <div className="space-y-6 lg:col-span-2">
          {besoin.description ? (
            <Carte>
              <EnTeteCarte titre="Description" />
              <div className="p-5">
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                  {besoin.description}
                </p>
              </div>
            </Carte>
          ) : null}

          <CandidatsPositionnes
            besoinId={besoin.id}
            positionnements={besoin.positionnements}
            suggestions={suggestions.succes ? suggestions.donnees : []}
            // On ne staffe ni un besoin archivé, ni un besoin terminé.
            lectureSeule={besoin.archiveLe !== null || !STATUTS_BESOIN_ACTIFS.includes(besoin.statut)}
          />

          <JournalActivite
            activites={besoin.activites}
            rattachements={{ besoinId: besoin.id, compteId: besoin.compte.id }}
            utilisateurs={utilisateurs}
            nombreArchives={besoin._count.activites}
            lectureSeule={besoin.archiveLe !== null}
          />

          {besoin.notes ? (
            <Carte>
              <EnTeteCarte titre="Notes" />
              <div className="p-5">
                <p className="text-sm leading-relaxed whitespace-pre-wrap text-texte-doux">
                  {besoin.notes}
                </p>
              </div>
            </Carte>
          ) : null}

          {/* --- Journal des modifications --- */}
          <JournalModifications evenements={journal.evenements} total={journal.total} />
        </div>

        {/* ------------------------------------------------------------------ */}
        <div className="space-y-6">
          {/* --- Tâches --- */}
          <Carte>
            <EnTeteCarte
              titre="À faire"
              sousTitre={
                tachesOuvertes.length > 0
                  ? `${tachesOuvertes.length} tâche${tachesOuvertes.length > 1 ? "s" : ""} en cours`
                  : undefined
              }
              action={<LienArchives nombre={besoin._count.taches} />}
            />
            <ListeTaches
              taches={besoin.taches}
              masquerRattachement
              messageVide="Aucune tâche sur ce besoin"
            />
          </Carte>

          {/* --- Conditions --- */}
          <Carte>
            <EnTeteCarte titre="Conditions" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="TJM">
                {besoin.tjmMin || besoin.tjmMax ? (
                  <span className="font-semibold tabular-nums">
                    {besoin.tjmMin ? formaterNombre(besoin.tjmMin) : "?"} –{" "}
                    {besoin.tjmMax ? formaterNombre(besoin.tjmMax) : "?"} € / jour
                  </span>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Postes">{formaterNombre(besoin.nbPostes)}</LigneInfo>
              <LigneInfo libelle="Séniorité">
                {besoin.seniorite ? (
                  <Badge ton={seniorite.ton} petit>{seniorite.libelle}</Badge>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              <LigneInfo libelle="Compétences">
                {besoin.competences ?? <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Démarrage">
                {besoin.dateDebut ? formaterDate(besoin.dateDebut) : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Durée">
                {besoin.dureeMois ? `${besoin.dureeMois} mois` : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Lieu">{besoin.lieu ?? <Vide />}</LigneInfo>
              <LigneInfo libelle="Télétravail">
                {besoin.teletravail ? (
                  <Badge ton={teletravail.ton} petit>{teletravail.libelle}</Badge>
                ) : (
                  <Vide />
                )}
              </LigneInfo>
              {besoin.motifPerte ? (
                <LigneInfo libelle="Motif de la perte">
                  <span className="text-danger">{besoin.motifPerte}</span>
                </LigneInfo>
              ) : null}
            </div>
          </Carte>

          {/* --- Interlocuteurs --- */}
          <Carte>
            <EnTeteCarte
              titre="Interlocuteurs"
              action={
                <Link
                  href={`/contacts/nouveau?compte=${besoin.compte.id}`}
                  className="flex items-center gap-1 text-xs text-marque-300 transition-colors hover:text-marque-100"
                >
                  <Plus className="size-3" />
                  Ajouter
                </Link>
              }
            />
            <div className="space-y-2 p-5">
              <Link
                href={`/comptes/${besoin.compte.id}`}
                className="group flex items-center gap-3 rounded-lg border border-bordure bg-surface-haute px-3 py-2.5 transition-colors hover:border-bordure-forte"
              >
                <Building2 className="size-4 shrink-0 text-texte-doux" />
                <div className="min-w-0">
                  <p className="truncate text-sm text-texte transition-colors group-hover:text-marque-300">
                    {besoin.compte.nom}
                  </p>
                  <p className="truncate text-[11px] text-texte-doux">
                    {besoin.compte.secteur ?? "Secteur non renseigné"}
                  </p>
                </div>
              </Link>

              {besoin.contact ? (
                <Link
                  href={`/contacts/${besoin.contact.id}`}
                  className="group flex items-center gap-3 rounded-lg border border-bordure bg-surface-haute px-3 py-2.5 transition-colors hover:border-bordure-forte"
                >
                  <Avatar
                    texte={initiales(besoin.contact.prenom, besoin.contact.nom)}
                    taille="sm"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm text-texte transition-colors group-hover:text-marque-300">
                      {nomComplet(besoin.contact.prenom, besoin.contact.nom)}
                    </p>
                    <p className="truncate text-[11px] text-texte-doux">
                      Demandeur · {besoin.contact.intitulePoste ?? "Poste non renseigné"}
                    </p>
                  </div>
                </Link>
              ) : (
                <p className="flex items-center gap-2 px-1 text-xs text-texte-faible">
                  <UserRound className="size-3.5" />
                  Aucun demandeur identifié.
                </p>
              )}
            </div>
          </Carte>

          {/* --- Pilotage --- */}
          <Carte>
            <EnTeteCarte titre="Pilotage" />
            <div className="divide-y divide-bordure px-5 py-1">
              <LigneInfo libelle="Pilote">
                {besoin.proprietaire
                  ? nomComplet(besoin.proprietaire.prenom, besoin.proprietaire.nom)
                  : <Vide />}
              </LigneInfo>
              <LigneInfo libelle="Créé le">{formaterDateHeure(besoin.creeLe)}</LigneInfo>
              <LigneInfo libelle="Modifié le">
                {formaterDateHeure(besoin.modifieLe)}
              </LigneInfo>
            </div>
          </Carte>
        </div>
      </div>
    </>
  );
}
