/**
 * =============================================================================
 *  Liste des candidats — le vivier
 * =============================================================================
 *  Même mécanique que la liste des contacts : tous les filtres passent par
 *  l'URL, donc toute vue se partage par copier-coller du lien. La recherche
 *  porte aussi sur les compétences, pour répondre d'un coup à « qui fait du
 *  Spark ? ».
 * =============================================================================
 */

import Link from "next/link";
import { addDays } from "date-fns";
import { ShieldOff, UserSearch } from "lucide-react";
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
  ETAPES_RECRUTEMENT,
  ETAPES_RECRUTEMENT_EN_USAGE,
  SENIORITES,
  SOURCES_CANDIDAT,
  STATUTS_CANDIDAT,
  TYPES_CONTRAT,
  libelle,
  lireReferentiel,
  type EntreeReferentiel,
} from "@/lib/referentiels";
import { etatConservation, filtreEcheanceAvant, PREAVIS_CONSERVATION_JOURS } from "@/lib/conservation";
import { cn, contientTexte, formaterDate, initiales, nomComplet } from "@/lib/utils";
import { FILTRE_ARCHIVES, filtreArchives, lireVueArchives } from "@/lib/archivage";

export const metadata: Metadata = { title: "Candidats" };
export const dynamic = "force-dynamic";

const PAR_PAGE = 25;

/** Filtres propres au vivier, qui ne sont pas des référentiels du modèle. */
const DISPONIBILITES = [
  { valeur: "30", libelle: "Disponible sous 30 jours", ton: "succes" },
  { valeur: "90", libelle: "Disponible sous 3 mois", ton: "info" },
] as const satisfies readonly EntreeReferentiel<string>[];

const CONSERVATION = [
  { valeur: "echue", libelle: "Conservation échue", ton: "danger" },
  { valeur: "bientot", libelle: `Échéance sous ${PREAVIS_CONSERVATION_JOURS} jours`, ton: "attention" },
] as const satisfies readonly EntreeReferentiel<string>[];

type ParametresRecherche = {
  q?: string;
  etape?: string;
  statut?: string;
  seniorite?: string;
  typeContrat?: string;
  source?: string;
  dispo?: string;
  conservation?: string;
  archives?: string;
  page?: string;
};

export default async function PageCandidats({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;
  const page = Math.max(1, Number(parametres.page) || 1);
  const maintenant = new Date();

  const vue = lireVueArchives(parametres.archives);
  const conditions: Prisma.CandidatWhereInput[] = [filtreArchives(vue)];

  if (parametres.q) {
    conditions.push({
      OR: [
        { prenom: contientTexte(parametres.q) },
        { nom: contientTexte(parametres.q) },
        { email: contientTexte(parametres.q) },
        { titre: contientTexte(parametres.q) },
        { competences: contientTexte(parametres.q) },
      ],
    });
  }
  if (parametres.etape) conditions.push({ etape: parametres.etape });
  if (parametres.statut) conditions.push({ statut: parametres.statut });
  if (parametres.seniorite) conditions.push({ seniorite: parametres.seniorite });
  if (parametres.typeContrat) conditions.push({ typeContrat: parametres.typeContrat });
  if (parametres.source) conditions.push({ source: parametres.source });
  if (parametres.dispo === "30" || parametres.dispo === "90") {
    conditions.push({
      disponibleLe: { lte: addDays(maintenant, Number(parametres.dispo)) },
      optOut: false,
    });
  }
  if (parametres.conservation === "echue") conditions.push(filtreEcheanceAvant(maintenant));
  if (parametres.conservation === "bientot") {
    conditions.push(filtreEcheanceAvant(addDays(maintenant, PREAVIS_CONSERVATION_JOURS)));
  }

  const filtre: Prisma.CandidatWhereInput = { AND: conditions };

  const [total, candidats] = await Promise.all([
    db.candidat.count({ where: filtre }),
    db.candidat.findMany({
      where: filtre,
      orderBy: [{ modifieLe: "desc" }],
      skip: (page - 1) * PAR_PAGE,
      take: PAR_PAGE,
      include: { proprietaire: { select: { prenom: true, nom: true } } },
    }),
  ]);

  const nombrePages = Math.max(1, Math.ceil(total / PAR_PAGE));

  return (
    <>
      <EnTetePage
        titre="Candidats"
        sousTitre="Le vivier du groupe : chaque personne sourcée, et où elle en est."
        actions={
          <>
            <BoutonLien href="/candidats/pipeline">Vue pipeline</BoutonLien>
            <BoutonLien href="/import?objet=CANDIDAT">Importer</BoutonLien>
            <BoutonLien href="/candidats/nouveau" variante="principal">
              Nouveau candidat
            </BoutonLien>
          </>
        }
      >
        <BarreFiltres
          placeholderRecherche="Rechercher un nom, un email, un poste, une compétence…"
          filtres={[
            { parametre: "etape", libelle: "Étape", options: ETAPES_RECRUTEMENT_EN_USAGE },
            { parametre: "statut", libelle: "Statut", options: STATUTS_CANDIDAT },
            { parametre: "seniorite", libelle: "Séniorité", options: SENIORITES },
            { parametre: "typeContrat", libelle: "Contrat", options: TYPES_CONTRAT },
            { parametre: "dispo", libelle: "Disponibilité", options: DISPONIBILITES },
            { parametre: "source", libelle: "Source", options: SOURCES_CANDIDAT },
            { parametre: "conservation", libelle: "RGPD", options: CONSERVATION },
            FILTRE_ARCHIVES,
          ]}
        />
      </EnTetePage>

      <div className="p-8">
        <Carte className="overflow-hidden">
          {candidats.length === 0 ? (
            <EtatVide
              icone={<UserSearch className="size-5" />}
              titre="Aucun candidat ne correspond"
              description={
                total === 0 && !parametres.q && vue === "actifs"
                  ? "Le vivier est vide. Saisissez un premier candidat, ou importez votre fichier de suivi."
                  : "Essayez d'élargir votre recherche ou de réinitialiser les filtres."
              }
              action={
                <BoutonLien href="/candidats/nouveau" variante="principal" taille="sm">
                  Nouveau candidat
                </BoutonLien>
              }
            />
          ) : (
            <>
              <Tableau>
                <EnTeteTableau>
                  <tr>
                    <Th>Candidat</Th>
                    <Th>Compétences</Th>
                    <Th>Séniorité</Th>
                    <Th>Disponible</Th>
                    <Th>Où il en est</Th>
                    <Th>Suivi par</Th>
                  </tr>
                </EnTeteTableau>
                <CorpsTableau>
                  {candidats.map((candidat) => {
                    const statut = lireReferentiel(STATUTS_CANDIDAT, candidat.statut);
                    const seniorite = lireReferentiel(SENIORITES, candidat.seniorite);
                    const conservation = etatConservation(candidat, maintenant);
                    return (
                      <LigneTableau key={candidat.id}>
                        <Td>
                          <Link
                            href={`/candidats/${candidat.id}`}
                            className="group flex items-center gap-3"
                          >
                            <Avatar texte={initiales(candidat.prenom, candidat.nom)} />
                            <div className="min-w-0">
                              <p
                                className={cn(
                                  "truncate font-medium transition-colors group-hover:text-marque-300",
                                  candidat.optOut ? "text-texte-faible line-through" : "text-texte",
                                )}
                              >
                                {nomComplet(candidat.prenom, candidat.nom)}
                              </p>
                              {candidat.optOut ? (
                                <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-danger">
                                  <ShieldOff className="size-3" />
                                  Opposé au démarchage
                                </span>
                              ) : (
                                <p className="truncate text-xs text-texte-doux">
                                  {candidat.titre ?? candidat.email ?? "—"}
                                </p>
                              )}
                            </div>
                          </Link>
                        </Td>
                        <Td className="max-w-[280px]">
                          <p className="truncate text-texte-doux">{candidat.competences ?? "—"}</p>
                        </Td>
                        <Td>
                          {candidat.seniorite ? (
                            <Badge ton={seniorite.ton} petit>
                              {seniorite.libelle}
                            </Badge>
                          ) : (
                            <span className="text-texte-faible">—</span>
                          )}
                        </Td>
                        <Td className="whitespace-nowrap text-texte-doux">
                          {candidat.disponibleLe ? formaterDate(candidat.disponibleLe) : "—"}
                        </Td>
                        <Td>
                          <span className="flex flex-wrap items-center gap-1.5">
                            <Badge ton={lireReferentiel(ETAPES_RECRUTEMENT, candidat.etape).ton} petit>
                              {libelle(ETAPES_RECRUTEMENT, candidat.etape)}
                            </Badge>
                            {candidat.statut !== "EN_PROCESS" ? (
                              <Badge ton={statut.ton} petit title={statut.aide}>
                                {statut.libelle}
                              </Badge>
                            ) : null}
                            {candidat.anonymiseLe ? (
                              <Badge ton="neutre" petit>
                                Anonymisé
                              </Badge>
                            ) : null}
                            {candidat.archiveLe ? (
                              <Badge ton="attention" petit>
                                Archivé
                              </Badge>
                            ) : null}
                            {conservation === "ECHUE" ? (
                              <Badge ton="danger" petit title="Échéance RGPD dépassée : à traiter">
                                Conservation échue
                              </Badge>
                            ) : null}
                          </span>
                        </Td>
                        <Td className="text-texte-doux">
                          {candidat.proprietaire
                            ? nomComplet(candidat.proprietaire.prenom, candidat.proprietaire.nom)
                            : "—"}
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
