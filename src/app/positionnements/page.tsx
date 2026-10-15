/**
 * =============================================================================
 *  Mes RT en cours
 * =============================================================================
 *  L'écran du matin de qui staffe : les candidats présentés au client (RT)
 *  dont on attend la réponse — R+ ou refus. « Les miens » = ceux que je suis,
 *  ET ceux posés sur les besoins dont je suis responsable. Les R+ et refus
 *  restent consultables par le filtre « Étape ».
 *
 *  Comme tout écran portant sur des besoins, il suit la portée d'entité
 *  (règle 11) : l'entité active par défaut, le groupe sur demande.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { GitPullRequestArrow } from "lucide-react";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { SelecteurPortee } from "@/components/layout/selecteur-portee";
import { Carte, EnTeteCarte, EtatVide, BoutonLien } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import {
  Tableau,
  EnTeteTableau,
  CorpsTableau,
  LigneTableau,
  Th,
  Td,
} from "@/components/ui/tableau";
import { ACTIF } from "@/lib/archivage";
import { filtreBesoinsParPortee, lirePortee } from "@/lib/entite";
import { ETAPES_POSITIONNEMENT, type EntreeReferentiel } from "@/lib/referentiels";
import { entiteActive, utilisateurCourant } from "@/lib/utilisateur-courant";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";

export const metadata: Metadata = { title: "Positionnements" };
export const dynamic = "force-dynamic";

const RESPONSABLES = [
  { valeur: "tous", libelle: "Toute l'équipe", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export default async function PagePositionnements({
  searchParams,
}: {
  searchParams: Promise<{ responsable?: string; etape?: string; portee?: string }>;
}) {
  const parametres = await searchParams;
  const [moi, entite] = await Promise.all([utilisateurCourant(), entiteActive()]);
  const portee = lirePortee(parametres.portee, entite);
  const tous = parametres.responsable === "tous";

  const conditions: Prisma.PositionnementWhereInput[] = [
    ACTIF,
    // Par défaut, les RT qui attendent la réponse du client.
    { etape: parametres.etape || "RT" },
    { besoin: { is: { ...ACTIF, ...filtreBesoinsParPortee(portee) } } },
  ];
  if (!tous && moi) {
    conditions.push({ OR: [{ proprietaireId: moi.id }, { besoin: { is: { proprietaireId: moi.id } } }] });
  }

  const positionnements = await db.positionnement.findMany({
    where: { AND: conditions },
    orderBy: { modifieLe: "desc" },
    include: {
      candidat: { select: { id: true, prenom: true, nom: true, titre: true } },
      besoin: { select: { id: true, titre: true, compte: { select: { nom: true } } } },
      proprietaire: { select: { prenom: true, nom: true } },
    },
  });

  return (
    <>
      <EnTetePage
        titre={tous ? "RT en cours" : "Mes RT en cours"}
        sousTitre={
          tous
            ? "Les candidats présentés sur les besoins de la portée choisie, en attente du client."
            : "Les candidats que vous avez présentés, et ceux présentés sur vos besoins."
        }
        actions={<SelecteurPortee portee={portee} entiteActive={entite} />}
      >
        <BarreFiltres
          filtres={[
            {
              parametre: "responsable",
              libelle: "Responsable",
              libelleVide: "Les miens",
              options: RESPONSABLES,
            },
            { parametre: "etape", libelle: "Étape", libelleVide: "RT", options: ETAPES_POSITIONNEMENT },
          ]}
        />
      </EnTetePage>

      <div className="space-y-6 p-8">
        {positionnements.length === 0 ? (
          <Carte>
            <EtatVide
              icone={<GitPullRequestArrow className="size-5" />}
              titre="Aucun RT en attente"
              description="Présentez un candidat depuis la fiche d'un besoin : la section « Candidats suggérés » propose ceux qui correspondent."
              action={
                <BoutonLien href="/besoins" variante="principal" taille="sm">
                  Voir les besoins
                </BoutonLien>
              }
            />
          </Carte>
        ) : (
          ETAPES_POSITIONNEMENT.map((etape) => {
            const dansEtape = positionnements.filter((p) => p.etape === etape.valeur);
            if (dansEtape.length === 0) return null;
            return (
              <Carte key={etape.valeur} className="overflow-hidden">
                <EnTeteCarte
                  titre={
                    <span className="flex items-center gap-2">
                      <Badge ton={etape.ton} title={etape.aide}>
                        {etape.libelle}
                      </Badge>
                      <span className="text-sm text-texte-doux tabular-nums">{dansEtape.length}</span>
                    </span>
                  }
                />
                <Tableau>
                  <EnTeteTableau>
                    <tr>
                      <Th>Candidat</Th>
                      <Th>Besoin</Th>
                      <Th>TJM vendu</Th>
                      <Th>Suivi par</Th>
                      <Th>Présenté le</Th>
                    </tr>
                  </EnTeteTableau>
                  <CorpsTableau>
                    {dansEtape.map((positionnement) => (
                      <LigneTableau key={positionnement.id}>
                        <Td>
                          <Link
                            href={`/candidats/${positionnement.candidat.id}`}
                            className="font-medium text-texte transition-colors hover:text-marque-300"
                          >
                            {nomComplet(positionnement.candidat.prenom, positionnement.candidat.nom)}
                          </Link>
                          {positionnement.candidat.titre ? (
                            <p className="text-xs text-texte-doux">{positionnement.candidat.titre}</p>
                          ) : null}
                        </Td>
                        <Td>
                          <Link
                            href={`/besoins/${positionnement.besoin.id}`}
                            className="text-texte transition-colors hover:text-marque-300"
                          >
                            {positionnement.besoin.titre}
                          </Link>
                          <p className="text-xs text-texte-doux">{positionnement.besoin.compte.nom}</p>
                        </Td>
                        <Td className="text-texte-doux tabular-nums">
                          {positionnement.tjmVendu ? `${formaterNombre(positionnement.tjmVendu)} €` : "—"}
                        </Td>
                        <Td className="text-texte-doux">
                          {positionnement.proprietaire
                            ? nomComplet(positionnement.proprietaire.prenom, positionnement.proprietaire.nom)
                            : "—"}
                        </Td>
                        <Td className="whitespace-nowrap text-texte-doux">
                          {formaterDate(positionnement.creeLe)}
                        </Td>
                      </LigneTableau>
                    ))}
                  </CorpsTableau>
                </Tableau>
              </Carte>
            );
          })
        )}
      </div>
    </>
  );
}
