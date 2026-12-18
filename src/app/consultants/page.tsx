/**
 * =============================================================================
 *  Les consultants
 * =============================================================================
 *  Qui est placé, jusqu'à quand, et qui est disponible. C'est l'écran du
 *  staffing : la colonne qui compte est « Libre le », parce que c'est elle
 *  qui dit à qui l'on peut penser pour le prochain besoin.
 *
 *  LA LISTE SUIT LA RÈGLE DU VIVIER (17/12/2026, décision de Louis) : un
 *  consultant disponible se voit de tous ; EN MISSION, seulement de ceux qui
 *  le suivent — son porteur, le porteur de sa mission, leur ligne, et les
 *  Founders. Chaque ligne dit à qui il est rattaché.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { UserCheck, UserMinus } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { Carte, EnTeteCarte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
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
import { lireEffectifConsultants, listerConsultants } from "@/lib/services/consultants";
import { lireConsultantsEnMissionAilleurs } from "@/lib/services/missions-groupe";
import { listerSocietes } from "@/lib/services/societes";
import { fichesModifiables } from "@/lib/services/perimetre";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { DeposerPiece } from "@/app/consultants/deposer-piece";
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
  searchParams: Promise<{ q?: string; disponibilite?: string; societe?: string }>;
}) {
  const parametres = await searchParams;

  // 11/12/2026 : le filtre société est FACULTATIF (règle 17 : le vivier
  // reste ouvert à tous) — il ne fait que restreindre l'affichage.
  const societes = (await listerSocietes()).filter((societe) => !societe.couvreLeGroupe);
  const contexte = await contexteLecture();
  // 17/12/2026 : la liste suit la règle du vivier — un consultant en mission
  // ne se voit que de ceux qui le suivent.
  const societe = societes.some((choix) => choix.code === parametres.societe) ? parametres.societe : null;
  // Les LIGNES suivent la visibilité ; les CHIFFRES du haut sont ceux de tout
  // le groupe, les mêmes pour tous (décision de Louis du 17/12/2026, règle 19).
  const [consultants, effectif, ailleurs] = await Promise.all([
    listerConsultants(
      { recherche: parametres.q, intercontratSeulement: parametres.disponibilite === "intercontrat", societe },
      contexte,
    ),
    lireEffectifConsultants({ societe }, contexte),
    // 18/12/2026 : un consultant en mission qu'on ne suit pas se dit « en
    // mission chez <client> (<société>) », sans fiche, sans chiffre, sans date.
    parametres.disponibilite === "intercontrat"
      ? Promise.resolve([])
      : lireConsultantsEnMissionAilleurs(contexte, { recherche: parametres.q, societe }),
  ]);

  // DÉPOSER UNE PIÈCE DEPUIS LA LIGNE (audit « moins de clics », ligne 15) :
  // seulement sur une fiche que l'on peut modifier, jamais en « voir comme ».
  const deposables = await fichesModifiables(contexte, "CANDIDAT", consultants);

  // Le taux d'intercontrat est l'indicateur que la direction regarde en
  // premier : c'est de la marge qui ne rentre pas. Il porte sur les SALARIÉS
  // (corrections terrain V1) — calculé par `lireEffectifConsultants`.
  const taux = effectif.tauxIntercontrat;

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
            {
              parametre: "societe",
              libelle: "Société",
              libelleVide: "Toutes",
              options: societes.map((societe) => ({ valeur: societe.code, libelle: societe.nom, ton: "neutre" as const })),
            },
          ]}
        />
      </EnTetePage>

      <div className="space-y-6 p-8">
        <div
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
          data-effectif-consultants={`${effectif.consultants}·${effectif.enMission}·${effectif.enIntercontrat}·${effectif.tauxIntercontrat}`}
        >
          <Indicateur
            icone={UserCheck}
            libelle="Consultants"
            valeur={effectif.consultants}
            precision={`${effectif.enMission} en mission, dans tout le groupe`}
            href="/consultants"
            ton="marque"
          />
          <Indicateur
            icone={UserMinus}
            libelle="En intercontrat"
            valeur={effectif.enIntercontrat}
            precision="salariés sans mission en cours aujourd'hui"
            href="/consultants?disponibilite=intercontrat"
            ton={effectif.enIntercontrat > 0 ? "attention" : "succes"}
          />
          <Indicateur
            icone={UserMinus}
            libelle="Taux d'intercontrat"
            valeur={taux}
            suffixe="%"
            precision="part des salariés sans mission"
            href="/consultants?disponibilite=intercontrat"
            ton={taux > 15 ? "danger" : "neutre"}
          />
        </div>

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Les consultants que vous voyez"
            sousTitre="Disponibles : tout le groupe. En mission : ceux que vous suivez, vous ou votre équipe."
          />
          {consultants.length === 0 ? (
            <EtatVide
              icone={<UserCheck className="size-5" />}
              titre="Aucun consultant"
              description="Un candidat devient consultant à son RH+ : contrat signé, salarié, freelance ou porté."
              action={
                <ActionEtatVide href="/missions">
                  Voir les missions
                </ActionEtatVide>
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
                  <Th>
                    <span className="sr-only">Pièces</span>
                  </Th>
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
                          className="font-medium text-texte transition-colors hover:text-marque-texte"
                        >
                          {nomComplet(consultant.prenom, consultant.nom)}
                        </Link>
                        <p className="text-xs text-texte-doux">
                          {consultant.titre ?? "Poste non renseigné"}
                          {consultant.seniorite ? ` · ${seniorite.libelle}` : ""}
                        </p>
                        <p className="text-xs text-texte-faible" data-societe-consultant={consultant.entite}>
                          {consultant.societe.nom}
                        </p>
                        {/* À qui il est rattaché (17/12/2026) : qui le suit, et son manager. */}
                        <p className="text-xs text-texte-doux" data-rattachement-consultant={consultant.id}>
                          {consultant.rattachement.suiviPar
                            ? `Suivi par ${consultant.rattachement.suiviPar}${
                                consultant.rattachement.manager ? ` · manager ${consultant.rattachement.manager}` : ""
                              }`
                            : "Sans porteur"}
                        </p>
                      </Td>
                      <Td libelle="Contrat" className="text-texte-doux">
                        {consultant.typeContrat ? contrat.libelle : "—"}
                        {consultant.localisation ? (
                          <p className="text-xs text-texte-faible">{consultant.localisation}</p>
                        ) : null}
                      </Td>
                      <Td libelle="Situation">
                        {consultant.situation === "EN_MISSION" ? (
                          <Badge ton="succes" petit>
                            En mission
                          </Badge>
                        ) : consultant.situation === "A_DEMARRER" ? (
                          <Badge ton="info" petit title="Une mission est prévue, elle n'a pas commencé.">
                            À démarrer
                          </Badge>
                        ) : consultant.situation === "SANS_MISSION" ? (
                          <Badge ton="neutre" petit title="Payé au TJM : sans mission, il ne coûte rien.">
                            Sans mission
                          </Badge>
                        ) : (
                          <Badge ton="attention" petit title="Salarié sans mission en cours aujourd'hui.">
                            Intercontrat
                            {consultant.intercontrat?.jours
                              ? ` · ${consultant.intercontrat.jours} j`
                              : ""}
                          </Badge>
                        )}
                        {/* D'où il vient (lot 9d, règle 32) : à qui parler
                            avant de le proposer — des noms, pas des affaires. */}
                        <p className="mt-1 text-xs text-texte-faible">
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
                        {consultant.situation === "EN_MISSION" ? (
                          (consultant.libreLe ? formaterDate(consultant.libreLe) : "fin inconnue")
                        ) : consultant.situation === "A_DEMARRER" && consultant.demarragePrevuLe ? (
                          <>
                            démarrage prévu
                            <p className="text-xs text-attention">le {formaterDate(consultant.demarragePrevuLe)}</p>
                          </>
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
                      <Td libelle="Pièces">
                        {deposables.has(consultant.id) ? (
                          <DeposerPiece consultantId={consultant.id} nom={nomComplet(consultant.prenom, consultant.nom)} />
                        ) : null}
                      </Td>
                    </LigneTableau>
                  );
                })}
              </CorpsTableau>
            </Tableau>
          )}
        </Carte>

        {ailleurs.length === 0 ? null : (
          <Carte className="overflow-hidden" data-consultants-ailleurs="">
            <EnTeteCarte
              titre="En mission ailleurs dans le groupe"
              sousTitre="Des consultants que vous ne suivez pas : où ils sont, rien de plus — ni fiche, ni chiffre, ni date."
            />
            <ul className="divide-y divide-bordure">
              {ailleurs.map((ligne, rang) => (
                <li key={rang} className="px-6 py-3 text-sm" data-consultant-ailleurs={ligne.societe}>
                  <span className="font-medium text-texte">{ligne.consultant}</span>
                  <span className="text-texte-doux">
                    {" "}
                    · en mission chez {ligne.client} ({ligne.societeNom})
                  </span>
                </li>
              ))}
            </ul>
          </Carte>
        )}
      </div>
    </>
  );
}
