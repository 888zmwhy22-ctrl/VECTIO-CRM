/**
 * =============================================================================
 *  Les missions
 * =============================================================================
 *  Une liste plutôt qu'un pipeline en colonnes : une mission ne « progresse »
 *  pas d'une étape à l'autre comme un besoin, elle dure. Ce qui compte, c'est
 *  QUAND elle finit — d'où le tri par échéance et la colonne qui la signale.
 *
 *  Cloisonnée par périmètre (règle 17) : le service ne renvoie que les
 *  missions de l'équipe de qui regarde.
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { Briefcase, Coins, TrendingUp } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { SelecteurPortee } from "@/components/layout/selecteur-portee";
import { Carte, EnTeteCarte, EtatVide, BoutonLien, ActionEtatVide } from "@/components/ui/primitives";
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
import { lireVueArchives } from "@/lib/archivage";
import { LienVoirArchives } from "@/components/archivage/lien-voir-archives";
import { cumulerMarges } from "@/lib/missions";
import { listerMissions } from "@/lib/services/missions";
import { lireAlertes } from "@/lib/services/alertes";
import { BlocAlertes } from "@/components/mission/bloc-alertes";
import { PARAMETRE_PORTEE, PORTEES, infosEntite, libellePortee, lirePortee } from "@/lib/entite";
import { STATUTS_MISSION, lireReferentiel } from "@/lib/referentiels";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { contexteLecture, entiteActive } from "@/lib/utilisateur-courant";
import { voitLaFinanceDesMissions } from "@/lib/services/visibilite";

export const metadata: Metadata = { title: "Missions" };
export const dynamic = "force-dynamic";

type ParametresRecherche = {
  q?: string;
  statut?: string;
  archives?: string;
  portee?: string;
};

export default async function PageMissions({
  searchParams,
}: {
  searchParams: Promise<ParametresRecherche>;
}) {
  const parametres = await searchParams;
  const [entite, contexte] = await Promise.all([entiteActive(), contexteLecture()]);
  const portee = lirePortee(parametres.portee, entite);

  const [missions, alertes, archivees] = await Promise.all([
    listerMissions(
      {
        portee,
        vue: lireVueArchives(parametres.archives),
        recherche: parametres.q,
        statut: parametres.statut,
      },
      contexte,
    ),
    lireAlertes({ portee }, contexte),
    // Lot J : le nombre d'archivées, pour « Voir les archivés (n) ».
    listerMissions({ portee, vue: "archives", recherche: parametres.q, statut: parametres.statut }, contexte),
  ]);

  const enCours = missions.filter((mission) => mission.statut === "EN_COURS");
  const aDemarrer = missions.filter((mission) => mission.statut === "A_DEMARRER");
  // Les missions vues par un accès partagé n'entrent pas dans les totaux :
  // leurs chiffres appartiennent à leur société (règle 32), et les compter
  // « au coût non renseigné » ferait réclamer une saisie qui n'est pas la nôtre.
  const cumul = cumulerMarges(enCours.filter((mission) => !mission.financeMasquee));
  // Le bandeau de CA et de marge est la finance des missions : aux Founders
  // (08/12/2026). Le service masque déjà les montants ; l'écran retire les tuiles.
  const financeVisible = voitLaFinanceDesMissions(contexte);
  // Les liens des tuiles gardent la portée choisie ici.
  const suffixePortee = parametres.portee ? `&${PARAMETRE_PORTEE}=${portee}` : "";

  return (
    <>
      <EnTetePage
        titre="Missions"
        sousTitre={`Vos consultants en mission et ceux qui démarrent — ${libellePortee(portee)}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Lot S1 : les consultants quittent le menu court ; ils s'ouvrent d'ici. */}
            <BoutonLien href="/consultants" taille="sm">
              Consultants
            </BoutonLien>
            <SelecteurPortee portee={portee} entiteActive={entite} />
          </div>
        }
      >
        <BarreFiltres
          placeholderRecherche="Rechercher un consultant, un client, un besoin…"
          filtres={[
            { parametre: "statut", libelle: "Statut", options: STATUTS_MISSION },
            {
              parametre: PARAMETRE_PORTEE,
              libelle: "Portée",
              libelleVide: `${infosEntite(entite).libelle} (entité active)`,
              options: PORTEES,
            },
          ]}
        />
        <div className="mt-3">
          <LienVoirArchives nombre={archivees.length} />
        </div>
      </EnTetePage>

      <div className="space-y-6 p-8">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Indicateur
            icone={Briefcase}
            libelle="Missions en cours"
            valeur={enCours.length}
            precision={`${formaterNombre(aDemarrer.length)} à démarrer`}
            href={`/missions?statut=EN_COURS${suffixePortee}`}
            ton="succes"
          />
          {financeVisible ? (
            <>
          <Indicateur
            icone={TrendingUp}
            libelle="Chiffre d'affaires"
            valeur={cumul.tjmVendu}
            suffixe="€/j"
            precision="somme des TJM vendus, missions en cours"
            href={`/missions?statut=EN_COURS${suffixePortee}`}
            ton="marque"
          />
          <Indicateur
            icone={Coins}
            libelle="Marge"
            valeur={cumul.marge}
            suffixe="€/j"
            // Les missions au coût non renseigné sont COMPTÉES À PART, jamais
            // à zéro : un total qui les inclurait serait flatteur et faux.
            precision={
              cumul.sansCout > 0
                ? `${formaterNombre(cumul.sansCout)} mission(s) au coût non renseigné`
                : "sur toutes les missions en cours"
            }
            href={`/missions?statut=EN_COURS${suffixePortee}`}
            ton={cumul.sansCout > 0 ? "attention" : "premium"}
          />
            </>
          ) : null}
        </div>

        <BlocAlertes alertes={alertes} />

        <Carte className="overflow-hidden">
          <EnTeteCarte
            titre="Toutes les missions"
            sousTitre="De l'échéance la plus proche à la plus lointaine : c'est la fin qui appelle une action."
          />
          {missions.length === 0 ? (
            <EtatVide
              icone={<Briefcase className="size-5" />}
              titre="Aucune mission"
              description="Une mission naît d'un R+ sur un besoin : présentez un candidat, puis enregistrez la réponse du client."
              action={
                <ActionEtatVide href="/besoins">
                  Voir les besoins
                </ActionEtatVide>
              }
            />
          ) : (
            <Tableau enCartes>
              <EnTeteTableau>
                <LigneTableau>
                  {/* Lot E (décision de Louis du 08/12/2026) : le besoin, le démarrage, puis le consultant. */}
                  <Th>Besoin</Th>
                  <Th>Démarrage</Th>
                  <Th>Consultant</Th>
                  <Th>Client</Th>
                  <Th>Statut</Th>
                  <Th>{financeVisible ? "TJM / marge" : "TJM vendu"}</Th>
                  <Th>Fin</Th>
                  <Th>Porteur</Th>
                </LigneTableau>
              </EnTeteTableau>
              <CorpsTableau>
                {missions.map((mission) => {
                  const statut = lireReferentiel(STATUTS_MISSION, mission.statut);
                  const entiteMission = infosEntite(
                    mission.entite === "consulting" ? "consulting" : "mistral",
                  );
                  return (
                    <LigneTableau
                      key={mission.id}
                      className={mission.archiveLe ? "opacity-60" : undefined}
                    >
                      <Td>
                        <Link
                          href={`/missions/${mission.id}`}
                          className="font-medium text-texte transition-colors hover:text-marque-texte"
                        >
                          {mission.besoin?.titre ?? "Mission sans besoin"}
                        </Link>
                      </Td>
                      <Td libelle="Démarrage" className="whitespace-nowrap text-texte-doux">
                        {formaterDate(mission.demarrageReelLe ?? mission.demarragePrevuLe)}
                        {mission.demarrageReelLe ? null : <p className="text-xs text-texte-faible">prévu</p>}
                      </Td>
                      <Td libelle="Consultant">
                        {/* La fiche consultant s'ouvre quel que soit le statut de la personne. */}
                        <Link
                          href={`/consultants/${mission.candidat.id}`}
                          className="text-texte transition-colors hover:text-marque-texte"
                        >
                          {nomComplet(mission.candidat.prenom, mission.candidat.nom)}
                        </Link>
                        {mission.candidat.titre ? (
                          <p className="text-xs text-texte-doux">{mission.candidat.titre}</p>
                        ) : null}
                      </Td>
                      <Td libelle="Client">
                        <Link
                          href={`/comptes/${mission.compte.id}`}
                          className="text-texte transition-colors hover:text-marque-texte"
                        >
                          {mission.compte.nom}
                        </Link>
                        <p className="text-xs text-texte-faible">{entiteMission.libelle}</p>
                      </Td>
                      <Td libelle="Statut">
                        <Badge ton={statut.ton} petit title={statut.aide}>
                          {statut.libelle}
                        </Badge>
                      </Td>
                      <Td libelle={financeVisible ? "TJM / marge" : "TJM vendu"} className="whitespace-nowrap tabular-nums">
                        {mission.tjmVendu === null ? (
                          <p className="text-xs text-texte-faible">réservé à sa société</p>
                        ) : (
                          <>
                            <span className="text-texte">{formaterNombre(mission.tjmVendu)} €</span>
                            {mission.marge ? (
                              <p className="text-xs text-texte-doux">
                                {mission.marge.coutInconnu
                                  ? "coût non renseigné"
                                  : `marge ${formaterNombre(mission.marge.parJour ?? 0)} € · ${mission.marge.pourcent}%`}
                              </p>
                            ) : null}
                          </>
                        )}
                      </Td>
                      <Td libelle="Fin" className="whitespace-nowrap text-texte-doux">
                        {mission.finQuiFaitFoi ? formaterDate(mission.finQuiFaitFoi) : "—"}
                        {mission.renouvellements.length > 0 ? (
                          <p className="text-xs text-texte-faible">
                            {mission.renouvellements.length} avenant(s)
                          </p>
                        ) : null}
                      </Td>
                      <Td libelle="Porteur" className="text-texte-doux">
                        {mission.proprietaire
                          ? nomComplet(mission.proprietaire.prenom, mission.proprietaire.nom)
                          : "—"}
                      </Td>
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
