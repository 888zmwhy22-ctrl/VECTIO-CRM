/**
 * =============================================================================
 *  Les consultants
 * =============================================================================
 *  Qui est placé, jusqu'à quand, et qui est disponible. C'est l'écran du
 *  staffing : la colonne qui compte est « Libre le », parce que c'est elle
 *  qui dit à qui l'on peut penser pour le prochain besoin.
 *
 *  LISTE NON CLOISONNÉE, à dessein : savoir qu'un consultant est pris n'est
 *  pas une information commerciale, c'est ce qui empêche de le proposer deux
 *  fois. Le détail de ses missions, lui, suit le périmètre (règle 17).
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { UserCheck, UserMinus } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide, BoutonLien } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { Indicateur } from "@/components/ui/indicateur";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import { listerConsultants } from "@/lib/services/consultants";
import { SENIORITES, TYPES_CONTRAT, lireReferentiel } from "@/lib/referentiels";
import { formaterDate, nomComplet } from "@/lib/utils";
import type { EntreeReferentiel } from "@/lib/referentiels";

export const metadata: Metadata = { title: "Consultants" };
export const dynamic = "force-dynamic";

const DISPONIBILITE = [
  { valeur: "intercontrat", libelle: "En intercontrat seulement", ton: "attention" },
] as const satisfies readonly EntreeReferentiel<string>[];

export default async function PageConsultants({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; disponibilite?: string }>;
}) {
  const parametres = await searchParams;

  const consultants = await listerConsultants({
    recherche: parametres.q,
    intercontratSeulement: parametres.disponibilite === "intercontrat",
  });

  const enIntercontrat = consultants.filter((consultant) => !consultant.occupe);
  // Le taux d'intercontrat est l'indicateur que la direction regarde en
  // premier : c'est de la marge qui ne rentre pas.
  const taux =
    consultants.length === 0
      ? 0
      : Math.round((enIntercontrat.length / consultants.length) * 100);

  return (
    <>
      <EnTetePage
        titre="Consultants"
        sousTitre="Qui est placé, jusqu'à quand, et qui est disponible."
      >
        <BarreFiltres
          placeholderRecherche="Rechercher un consultant, un poste, une compétence…"
          filtres={[
            {
              parametre: "disponibilite",
              libelle: "Disponibilité",
              libelleVide: "Tous",
              options: DISPONIBILITE,
            },
          ]}
        />
      </EnTetePage>

      <div className="space-y-6 p-8">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Indicateur
            icone={UserCheck}
            libelle="Consultants"
            valeur={consultants.length}
            precision={`${consultants.length - enIntercontrat.length} en mission`}
            href="/consultants"
            ton="marque"
          />
          <Indicateur
            icone={UserMinus}
            libelle="En intercontrat"
            valeur={enIntercontrat.length}
            precision="sans mission en cours aujourd'hui"
            href="/consultants?disponibilite=intercontrat"
            ton={enIntercontrat.length > 0 ? "attention" : "succes"}
          />
          <Indicateur
            icone={UserMinus}
            libelle="Taux d'intercontrat"
            valeur={taux}
            suffixe="%"
            precision="part des consultants sans mission"
            href="/consultants?disponibilite=intercontrat"
            ton={taux > 15 ? "danger" : "neutre"}
          />
        </div>

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Tout le monde"
            sousTitre="Un consultant reste consultant entre deux missions."
          />
          {consultants.length === 0 ? (
            <EtatVide
              icone={<UserCheck className="size-5" />}
              titre="Aucun consultant"
              description="Un candidat devient consultant à son premier D+ : enregistrez le démarrage d'une mission."
              action={
                <BoutonLien href="/missions" variante="principal" taille="sm">
                  Voir les missions
                </BoutonLien>
              }
            />
          ) : (
            <Tableau enCartes>
              <EnTeteTableau>
                <LigneTableau>
                  <Th>Consultant</Th>
                  <Th>Contrat</Th>
                  <Th>Situation</Th>
                  <Th>Libre le</Th>
                  <Th>Missions</Th>
                </LigneTableau>
              </EnTeteTableau>
              <CorpsTableau>
                {consultants.map((consultant) => {
                  const seniorite = lireReferentiel(SENIORITES, consultant.seniorite);
                  const contrat = lireReferentiel(TYPES_CONTRAT, consultant.typeContrat);
                  return (
                    <LigneTableau key={consultant.id}>
                      <Td>
                        <Link
                          href={`/consultants/${consultant.id}`}
                          className="font-medium text-texte transition-colors hover:text-marque-300"
                        >
                          {nomComplet(consultant.prenom, consultant.nom)}
                        </Link>
                        <p className="text-xs text-texte-doux">
                          {consultant.titre ?? "Poste non renseigné"}
                          {consultant.seniorite ? ` · ${seniorite.libelle}` : ""}
                        </p>
                      </Td>
                      <Td libelle="Contrat" className="text-texte-doux">
                        {consultant.typeContrat ? contrat.libelle : "—"}
                        {consultant.localisation ? (
                          <p className="text-xs text-texte-faible">{consultant.localisation}</p>
                        ) : null}
                      </Td>
                      <Td libelle="Situation">
                        {consultant.occupe ? (
                          <Badge ton="succes" petit>
                            En mission
                          </Badge>
                        ) : (
                          <Badge ton="attention" petit title="Sans mission en cours aujourd'hui.">
                            Intercontrat
                            {consultant.intercontrat?.jours
                              ? ` · ${consultant.intercontrat.jours} j`
                              : ""}
                          </Badge>
                        )}
                        {/* D'où il vient (lot 9d, règle 32) : à qui parler
                            avant de le proposer — des noms, pas des affaires. */}
                        <p className="mt-1 text-[11px] text-texte-faible">
                          {consultant.placePar
                            ? `placé par ${consultant.placePar} (${consultant.placeChez})`
                            : consultant.intercontratChez
                              ? `intercontrat chez ${consultant.intercontratChez.societe}${
                                  consultant.intercontratChez.porteur ? `, ${consultant.intercontratChez.porteur}` : ""
                                }`
                              : consultant.sourcePar
                                ? `sourcé par ${consultant.sourcePar}`
                                : null}
                        </p>
                      </Td>
                      <Td libelle="Libre le" className="whitespace-nowrap text-texte-doux">
                        {consultant.occupe ? (
                          (consultant.libreLe ? formaterDate(consultant.libreLe) : "fin inconnue")
                        ) : consultant.prisLe ? (
                          <>
                            disponible
                            <p className="text-xs text-attention">
                              puis pris le {formaterDate(consultant.prisLe)}
                            </p>
                          </>
                        ) : (
                          "disponible"
                        )}
                      </Td>
                      <Td libelle="Missions" className="text-texte-doux tabular-nums">{consultant.nbMissions}</Td>
                    </LigneTableau>
                  );
                })}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>
      </div>
    </>
  );
}
