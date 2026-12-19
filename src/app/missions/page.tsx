/**
 * =============================================================================
 *  Les missions
 * =============================================================================
 *  Une liste plutôt qu'un pipeline en colonnes : une mission ne « progresse »
 *  pas d'une étape à l'autre comme un besoin, elle dure. Ce qui compte, c'est
 *  QUAND elle finit — d'où le tri par échéance et la colonne qui la signale.
 *
 *  Cloisonnée par périmètre (règle 17) : le service ne renvoie que les
 *  missions de l'équipe de qui regarde. Depuis le 18/12/2026, les missions
 *  en cours de TOUT le groupe se comptent par société, et celles qu'on ne
 *  suit pas se lisent en ligne résumée, sans lien (`lireMissionsDuGroupe`).
 * =============================================================================
 */

import Link from "next/link";
import type { Metadata } from "next";
import { Briefcase, Building2, CalendarClock, Network } from "lucide-react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { SelecteurPortee } from "@/components/layout/selecteur-portee";
import { Carte, EnTeteCarte, EtatVide, BoutonLien, ActionEtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { Indicateur } from "@/components/ui/indicateur";
import { CarteChiffre } from "@/components/ui/carte-chiffre";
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
import { listerMissions } from "@/lib/services/missions";
import { lireAlertes } from "@/lib/services/alertes";
import { BlocAlertes } from "@/components/mission/bloc-alertes";
import { MissionsDuGroupeCarte } from "@/components/mission/missions-du-groupe";
import { lireMissionsDuGroupe } from "@/lib/services/missions-groupe";
import { PARAMETRE_PORTEE, PORTEES, infosEntite, libellePortee, lirePortee } from "@/lib/entite";
import { STATUTS_MISSION, lireReferentiel } from "@/lib/referentiels";
import { formaterDate, formaterNombre, nomComplet } from "@/lib/utils";
import { contexteLecture, entiteActive } from "@/lib/utilisateur-courant";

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

  const [missions, alertes, archivees, groupe] = await Promise.all([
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
    // 18/12/2026 : l'EXISTENCE des missions des autres sociétés, en résumé —
    // un calcul à part, qui ne lit ni chiffre ni date (règles 19 et 55).
    lireMissionsDuGroupe(contexte, { recherche: parametres.q }),
  ]);

  const enCours = missions.filter((mission) => mission.statut === "EN_COURS");
  const aDemarrer = missions.filter((mission) => mission.statut === "A_DEMARRER");
  // AUCUN CHIFFRE FINANCIER sur les missions, Founders compris (décision de
  // Louis du 10/12/2026) : ni chiffre d'affaires ni marge, en tuile comme sur
  // une ligne. La finance vit dans Finance et Direction, nulle part ailleurs.
  // Restent le nombre de missions et le TJM vendu de chacune.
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
        {/* EN TÊTE, D'UN COUP D'ŒIL (décision de Louis du 19/12/2026) : ses
            missions, puis celles du GROUPE et de CHAQUE société — pour tout le
            monde, quelle que soit l'habilitation ou l'entité. Le comptage
            était au bas de la page, sous l'état vide « Aucune mission » : un
            BM sans mission à lui ne le voyait pas sans faire défiler. Des
            nombres seulement : le détail reste cloisonné (règle 19), et le
            résumé des missions qu'on ne suit pas reste plus bas. */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" data-compteurs-missions="">
          <Indicateur
            icone={Briefcase}
            libelle="Missions en cours"
            valeur={enCours.length}
            precision={`dans votre suivi · ${formaterNombre(aDemarrer.length)} à démarrer`}
            href={`/missions?statut=EN_COURS${suffixePortee}`}
            ton="succes"
          />
          <Indicateur
            icone={CalendarClock}
            libelle="À démarrer"
            valeur={aDemarrer.length}
            precision="R+ signés, D+ à venir"
            href={`/missions?statut=A_DEMARRER${suffixePortee}`}
            ton="marque"
          />
          {groupe.parSociete.length === 0 ? null : (
            <>
              <CarteChiffre
                href="#missions-du-groupe"
                icone={Network}
                ton="premium"
                libelle="Tout le groupe"
                valeur={formaterNombre(groupe.groupe.missions)}
                precision={`en cours · ${formaterNombre(groupe.groupe.consultants)} consultant${groupe.groupe.consultants > 1 ? "s" : ""}`}
                data-compteur-missions="groupe"
                data-compteur-valeur={groupe.groupe.missions}
              />
              {groupe.parSociete.map((ligne) => (
                <CarteChiffre
                  key={ligne.societe}
                  href="#missions-du-groupe"
                  icone={Building2}
                  ton="neutre"
                  libelle={ligne.societeNom}
                  valeur={formaterNombre(ligne.missions)}
                  precision={`en cours · ${formaterNombre(ligne.consultants)} consultant${ligne.consultants > 1 ? "s" : ""}`}
                  data-compteur-missions={ligne.societe}
                  data-compteur-valeur={ligne.missions}
                />
              ))}
            </>
          )}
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
                  <Th>TJM vendu</Th>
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
                      <Td libelle="TJM vendu" className="whitespace-nowrap tabular-nums">
                        {mission.tjmVendu === null ? (
                          <p className="text-xs text-texte-faible">réservé à sa société</p>
                        ) : (
                          <span className="text-texte">{formaterNombre(mission.tjmVendu)} €</span>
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

        {/* POUR TOUT LE MONDE, QUEL QUE SOIT LE FILTRE (correctif du 19/12/2026) :
            la carte ne disparaît plus sous un filtre de statut ou de portée.
            Elle dit toujours la même chose — les missions EN COURS du groupe —,
            et son titre le dit. */}
        <MissionsDuGroupeCarte groupe={groupe} />
      </div>
    </>
  );
}
