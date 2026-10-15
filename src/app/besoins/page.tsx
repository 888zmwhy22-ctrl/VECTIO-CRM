/**
 * =============================================================================
 *  Pipeline des besoins clients
 * =============================================================================
 *  Vue en colonnes par statut : c'est la lecture qui répond le plus vite à
 *  « où en est-on ? ». Le total de TJM par colonne donne l'ordre de grandeur
 *  du volume d'affaires en jeu à chaque étape.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { Target, Users, MapPin, CalendarDays } from "lucide-react";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EtatVide, BoutonLien } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import {
  STATUTS_BESOIN,
  PRIORITES,
  SENIORITES,
  lireReferentiel,
} from "@/lib/referentiels";
import { cn, contientTexte, formaterDate, formaterNombre } from "@/lib/utils";
import { ACTIF, FILTRE_ARCHIVES, filtreArchives, lireVueArchives } from "@/lib/archivage";
import {
  PARAMETRE_PORTEE,
  PORTEES,
  PORTEE_GROUPE,
  filtreBesoinsParPortee,
  infosEntite,
  libellePortee,
  lirePortee,
  lireEntite,
} from "@/lib/entite";
import { entiteActive } from "@/lib/utilisateur-courant";

export const metadata: Metadata = { title: "Besoins" };
export const dynamic = "force-dynamic";

type ParametresRecherche = {
  q?: string;
  statut?: string;
  priorite?: string;
  seniorite?: string;
  archives?: string;
  portee?: string;
};

export default async function PageBesoins({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;

  // Sans filtre explicite, seuls les besoins actifs alimentent le pipeline.
  const vue = lireVueArchives(parametres.archives);
  // Sans portée explicite, seuls les besoins de l'entité active sont listés.
  const entite = await entiteActive();
  const portee = lirePortee(parametres.portee, entite);
  const filtre: Prisma.BesoinWhereInput = {
    ...filtreArchives(vue),
    ...filtreBesoinsParPortee(portee),
  };

  if (parametres.q) {
    filtre.OR = [
      { titre: contientTexte(parametres.q) },
      { competences: contientTexte(parametres.q) },
      { description: contientTexte(parametres.q) },
      { compte: { is: { nom: contientTexte(parametres.q) } } },
    ];
  }
  if (parametres.statut) filtre.statut = parametres.statut;
  if (parametres.priorite) filtre.priorite = parametres.priorite;
  if (parametres.seniorite) filtre.seniorite = parametres.seniorite;

  const besoins = await db.besoin.findMany({
    where: filtre,
    orderBy: [{ priorite: "desc" }, { modifieLe: "desc" }],
    include: {
      compte: { select: { id: true, nom: true } },
      contact: { select: { id: true, prenom: true, nom: true } },
      _count: { select: { taches: { where: ACTIF }, activites: { where: ACTIF } } },
    },
  });

  return (
    <>
      <EnTetePage
        titre="Besoins clients"
        sousTitre={`Ce que vos clients cherchent, et où en est chaque dossier — ${libellePortee(portee)}.`}
        actions={
          <BoutonLien href="/besoins/nouveau" variante="principal">
            Nouveau besoin
          </BoutonLien>
        }
      >
        <BarreFiltres
          placeholderRecherche="Rechercher un besoin, une compétence, une entreprise…"
          filtres={[
            { parametre: "statut", libelle: "Statut", options: STATUTS_BESOIN },
            { parametre: "priorite", libelle: "Priorité", options: PRIORITES },
            { parametre: "seniorite", libelle: "Séniorité", options: SENIORITES },
            {
              parametre: PARAMETRE_PORTEE,
              libelle: "Portée",
              libelleVide: `${infosEntite(entite).libelle} (entité active)`,
              options: PORTEES,
            },
            FILTRE_ARCHIVES,
          ]}
        />
      </EnTetePage>

      <div className="p-8">
        {besoins.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<Target className="size-5" />}
              titre={vue === "archives" ? "Aucun besoin archivé" : "Aucun besoin enregistré"}
              description="Dès qu'un client exprime une recherche de profil, enregistrez-la ici : c'est ce qui relie votre prospection à votre recrutement."
              action={
                <BoutonLien href="/besoins/nouveau" variante="principal" taille="sm">
                  Créer un besoin
                </BoutonLien>
              }
            />
          </Carte>
        ) : (
          /* Le pipeline défile horizontalement si l'écran est trop étroit,
             plutôt que d'écraser les colonnes jusqu'à les rendre illisibles. */
          <div className="flex gap-4 overflow-x-auto pb-4">
            {STATUTS_BESOIN.map((statut) => {
              const colonne = besoins.filter((b) => b.statut === statut.valeur);

              // Valeur indicative de la colonne : somme des TJM hauts × postes.
              const volume = colonne.reduce(
                (total, b) => total + (b.tjmMax ?? b.tjmMin ?? 0) * b.nbPostes,
                0,
              );

              return (
                <section
                  key={statut.valeur}
                  className="flex w-[300px] shrink-0 flex-col rounded-xl border border-bordure bg-surface"
                >
                  <header className="border-b border-bordure px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <Badge ton={statut.ton} petit title={statut.aide}>
                          {statut.libelle}
                        </Badge>
                        <span className="text-xs text-texte-doux tabular-nums">
                          {colonne.length}
                        </span>
                      </span>
                      {volume > 0 ? (
                        <span
                          title="Somme des TJM hauts × nombre de postes"
                          className="text-[11px] text-texte-faible tabular-nums"
                        >
                          {formaterNombre(volume)} €/j
                        </span>
                      ) : null}
                    </div>
                  </header>

                  <div className="flex-1 space-y-2 p-2.5">
                    {colonne.length === 0 ? (
                      <p className="px-2 py-6 text-center text-xs text-texte-faible">
                        Aucun besoin
                      </p>
                    ) : (
                      colonne.map((besoin) => {
                        const priorite = lireReferentiel(PRIORITES, besoin.priorite);
                        const seniorite = lireReferentiel(SENIORITES, besoin.seniorite);

                        return (
                          <Link
                            key={besoin.id}
                            href={`/besoins/${besoin.id}`}
                            className="block rounded-lg border border-bordure bg-surface-haute p-3 transition-colors hover:border-bordure-forte"
                          >
                            <p className="text-sm font-medium text-texte">
                              {besoin.titre}
                            </p>
                            {/* En vue groupe, chaque carte dit à quelle entité
                                elle appartient : c'est toute l'information
                                que cette vue ajoute. */}
                            {portee === PORTEE_GROUPE ? (
                              <Badge
                                ton={infosEntite(lireEntite(besoin.entite)).ton}
                                petit
                                className="mt-1 mr-1"
                              >
                                {infosEntite(lireEntite(besoin.entite)).baseline}
                              </Badge>
                            ) : null}
                            {besoin.archiveLe ? (
                              <Badge ton="attention" petit className="mt-1">
                                Archivé
                              </Badge>
                            ) : null}
                            <p className="mt-1 truncate text-xs text-texte-doux">
                              {besoin.compte.nom}
                            </p>

                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                              {besoin.priorite !== "NORMALE" ? (
                                <Badge ton={priorite.ton} petit>
                                  {priorite.libelle}
                                </Badge>
                              ) : null}
                              {besoin.seniorite ? (
                                <Badge ton={seniorite.ton} petit>
                                  {seniorite.libelle}
                                </Badge>
                              ) : null}
                              {besoin.nbPostes > 1 ? (
                                <span className="inline-flex items-center gap-0.5 text-[11px] text-texte-doux">
                                  <Users className="size-3" />
                                  {besoin.nbPostes}
                                </span>
                              ) : null}
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-texte-faible">
                              {besoin.tjmMin || besoin.tjmMax ? (
                                <span className="tabular-nums">
                                  {besoin.tjmMin ?? "?"}–{besoin.tjmMax ?? "?"} €/j
                                </span>
                              ) : null}
                              {besoin.lieu ? (
                                <span className="inline-flex items-center gap-0.5">
                                  <MapPin className="size-3" />
                                  {besoin.lieu}
                                </span>
                              ) : null}
                              {besoin.dateDebut ? (
                                <span className="inline-flex items-center gap-0.5">
                                  <CalendarDays className="size-3" />
                                  {formaterDate(besoin.dateDebut)}
                                </span>
                              ) : null}
                            </div>

                            {besoin._count.taches > 0 ? (
                              <p
                                className={cn(
                                  "mt-2 border-t border-bordure pt-2 text-[11px]",
                                  "text-texte-faible",
                                )}
                              >
                                {besoin._count.taches} tâche
                                {besoin._count.taches > 1 ? "s" : ""} ·{" "}
                                {besoin._count.activites} échange
                                {besoin._count.activites > 1 ? "s" : ""}
                              </p>
                            ) : null}
                          </Link>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
