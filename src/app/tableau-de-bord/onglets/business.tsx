/**
 * =============================================================================
 *  Pilotage — les trois tableaux de bord
 * =============================================================================
 *  « Mes affaires », « Mon équipe », « Direction ». Les trois affichent les
 *  MÊMES chiffres, calculés une seule fois par `services/pilotage.ts` : trois
 *  écrans qui recalculeraient chacun leur CA finiraient par en afficher trois
 *  différents.
 *
 *  CHACUN TIENT SUR UN SEUL ÉCRAN (principe 4 de la vision) : pas d'onglet,
 *  pas de défilement infini. Ce qui n'y tient pas n'y a pas sa place.
 *
 *  La vue par défaut suit le rôle ; les autres restent accessibles à qui y a
 *  droit — le périmètre fait le reste, et il est appliqué par le service.
 * =============================================================================
 */

import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import {
  AlarmClock,
  Briefcase,
  Coins,
  GitPullRequestArrow,
  Target,
  TrendingUp,
  UserMinus,
} from "lucide-react";
import Link from "next/link";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { SelecteurPortee } from "@/components/layout/selecteur-portee";
import { Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import { BarreFiltres } from "@/components/ui/barre-filtres";
import { Indicateur } from "@/components/ui/indicateur";
import { RelanceRendezVous } from "@/components/activite/relance-rendez-vous";
import { ListeTaches } from "@/components/activite/liste-taches";
import { BlocEntonnoir } from "@/components/pilotage/entonnoir";
import {
  CorpsTableau,
  EnTeteTableau,
  LigneTableau,
  Tableau,
  Td,
  Th,
} from "@/components/ui/tableau";
import {
  lireActionsDuJour,
  lireChiffres,
  lireDetailParAgence,
  lireDetailParEntite,
  lireDetailParPersonne,
  lireEntonnoir,
  SEMAINES_PAR_DEFAUT,
} from "@/lib/services/pilotage";
import { listerAgences } from "@/lib/services/agences";
import { listerPerimetre } from "@/lib/services/perimetre";
import {
  peutVoirVueDirection,
  vuePilotageAutorisee,
} from "@/lib/services/droits";
import { PARAMETRE_PORTEE, PORTEES, infosEntite, libellePortee, lirePortee } from "@/lib/entite";
import { PALIERS_ALERTE_FIN } from "@/lib/missions";
import { formaterNombre, nomComplet } from "@/lib/utils";
import { contexteLecture, utilisateurCourant } from "@/lib/utilisateur-courant";
import { FILTRES_NATURE, type EntreeReferentiel, type FiltreNature } from "@/lib/referentiels";


type Vue = "affaires" | "equipe" | "direction";

const VUES = [
  { valeur: "affaires", libelle: "Mes affaires", ton: "info" },
  { valeur: "equipe", libelle: "Mon équipe", ton: "accent" },
  { valeur: "direction", libelle: "Direction", ton: "premium" },
] as const satisfies readonly EntreeReferentiel<string>[];

const PERIODES = [
  { valeur: "4", libelle: "4 semaines", ton: "neutre" },
  { valeur: "8", libelle: "8 semaines", ton: "neutre" },
  { valeur: "13", libelle: "Un trimestre", ton: "neutre" },
  { valeur: "26", libelle: "Six mois", ton: "neutre" },
] as const satisfies readonly EntreeReferentiel<string>[];

export async function OngletBusiness({
  parametres,
  onglets,
}: {
  parametres: {
    vue?: string;
    portee?: string;
    agence?: string;
    bm?: string;
    periode?: string;
    /** Lot 10a : P+ et RDV des prospects, des clients, ou des deux. */
    nature?: string;
  };
  onglets: ReactNode;
}) {
  const [moi, contexte] = await Promise.all([utilisateurCourant(), contexteLecture()]);

  // Sans identité, il n'y a aucun périmètre et donc rien à piloter.
  if (!moi) notFound();

  const portee = lirePortee(parametres.portee, contexte.entite);
  const vueDemandee: Vue = VUES.some((entree) => entree.valeur === parametres.vue)
    ? (parametres.vue as Vue)
    : moi.habilitation.vuePilotage;

  // La regle de role vit dans la matrice, pas dans l ecran (regle 15).
  const vue: Vue = vuePilotageAutorisee(vueDemandee, contexte, moi.habilitation.vuePilotage);

  const filtres = {
    portee,
    agenceId: parametres.agence || null,
    // « Mes affaires » se restreint à soi ; les autres vues laissent le filtre
    // décider. Le service intersecte toujours avec le périmètre.
    proprietaireId: vue === "affaires" ? moi.id : parametres.bm || null,
    semaines: Number(parametres.periode) || SEMAINES_PAR_DEFAUT,
    nature: FILTRES_NATURE.some((entree) => entree.valeur === parametres.nature)
      ? (parametres.nature as FiltreNature)
      : null,
  };

  const [chiffres, entonnoir, actions, equipe, agences, parAgence, parEntite, optionsAgences] =
    await Promise.all([
      lireChiffres(filtres, contexte),
      lireEntonnoir(filtres, contexte),
      lireActionsDuJour({ ...filtres, proprietaireId: moi.id }, contexte),
      vue === "equipe" ? lireDetailParPersonne(filtres, contexte) : Promise.resolve([]),
      listerPerimetre(contexte),
      vue === "direction" ? lireDetailParAgence(filtres, contexte) : Promise.resolve([]),
      vue === "direction" ? lireDetailParEntite(filtres, contexte) : Promise.resolve([]),
      listerAgences(),
    ]);

  const vuesAutorisees = VUES.filter(
    (entree) => entree.valeur !== "direction" || peutVoirVueDirection(contexte),
  );

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Business"
        sousTitre={`${VUES.find((entree) => entree.valeur === vue)?.libelle} — ${libellePortee(portee)}.`}
        actions={
          <div className="flex items-center gap-2">
            {peutExporter(contexte) ? <BoutonsExport quoi="TABLEAU_BUSINESS" titre="Tableau de bord — Business" /> : null}
            <SelecteurPortee portee={portee} entiteActive={contexte.entite} />
          </div>
        }
      >
        <BarreFiltres
          filtres={[
            { parametre: "vue", libelle: "Vue", libelleVide: "Selon mon rôle", options: vuesAutorisees },
            { parametre: "periode", libelle: "Période", libelleVide: "8 semaines", options: PERIODES },
            {
              parametre: "nature",
              libelle: "P+ et RDV",
              libelleVide: "Prospects et clients",
              options: FILTRES_NATURE.filter((entree) => entree.valeur !== "TOUS"),
            },
            ...(vue === "affaires"
              ? []
              : [
                  {
                    parametre: "bm",
                    libelle: "Ingénieur d'affaires",
                    libelleVide: "Toute l'équipe",
                    options: equipeEnOptions(agences),
                  },
                  {
                    parametre: "agence",
                    libelle: "Agence",
                    libelleVide: "Toutes",
                    options: optionsAgences.map((agence) => ({
                      valeur: agence.id,
                      libelle: `${agence.nom} — ${infosEntite(agence.entite === "consulting" ? "consulting" : "mistral").libelle}`,
                      ton: "neutre" as const,
                    })),
                  },
                ]),
            {
              parametre: PARAMETRE_PORTEE,
              libelle: "Portée",
              libelleVide: `${infosEntite(contexte.entite).libelle} (entité active)`,
              options: PORTEES,
            },
          ]}
        />
      </EnTetePage>

      <div className="space-y-6 p-8">
        {/* ------------------------------------------------------------------ */}
        {/*  Les chiffres, communs aux trois vues                               */}
        {/* ------------------------------------------------------------------ */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Indicateur
            icone={TrendingUp}
            libelle="CA en cours"
            valeur={chiffres.caParJour}
            suffixe="€/j"
            precision={`${formaterNombre(chiffres.caAVenirParJour)} €/j à démarrer`}
            href="/missions?statut=EN_COURS"
            ton="marque"
          />
          <Indicateur
            icone={Coins}
            libelle="Marge en cours"
            valeur={chiffres.margeParJour}
            suffixe="€/j"
            precision={
              chiffres.missionsSansCout > 0
                ? `${formaterNombre(chiffres.missionsSansCout)} mission(s) au coût non renseigné`
                : "sur les missions en cours"
            }
            href="/missions?statut=EN_COURS"
            ton={chiffres.missionsSansCout > 0 ? "attention" : "premium"}
          />
          <Indicateur
            icone={Briefcase}
            libelle="Missions actives"
            valeur={chiffres.missionsEnCours}
            precision={`${formaterNombre(chiffres.missionsADemarrer)} à démarrer${
              chiffres.demarragesEnRetard > 0 ? `, dont ${chiffres.demarragesEnRetard} en retard` : ""
            }`}
            href="/missions"
            ton={chiffres.demarragesEnRetard > 0 ? "danger" : "succes"}
          />
          <Indicateur
            icone={UserMinus}
            libelle="Taux d'intercontrat"
            valeur={chiffres.tauxIntercontrat}
            suffixe="%"
            precision={`${formaterNombre(chiffres.enIntercontrat)} sur ${formaterNombre(chiffres.consultants)} consultants`}
            href="/consultants?disponibilite=intercontrat"
            ton={chiffres.tauxIntercontrat > 15 ? "danger" : "neutre"}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Indicateur
            icone={Target}
            libelle="Pipeline pondéré"
            valeur={chiffres.pipelinePondere}
            suffixe="€/j"
            precision={`${formaterNombre(chiffres.besoinsActifs)} besoin(s) actif(s)`}
            href="/besoins"
            ton="premium"
          />
          {PALIERS_ALERTE_FIN.map((palier) => (
            <Indicateur
              key={palier}
              icone={AlarmClock}
              libelle={`Fins à ${palier} jours`}
              valeur={chiffres.finsParPalier[palier] ?? 0}
              precision={
                palier === 30
                  ? "le renouvellement se joue maintenant"
                  : palier === 60
                    ? "relancer le client"
                    : "ouvrir la discussion"
              }
              href="/missions?statut=EN_COURS"
              ton={(chiffres.finsParPalier[palier] ?? 0) > 0 && palier === 30 ? "danger" : "attention"}
            />
          ))}
        </div>

        {/* ------------------------------------------------------------------ */}
        {/*  Ce qui change d'une vue à l'autre                                  */}
        {/* ------------------------------------------------------------------ */}
        {vue === "affaires" ? (
          <div className="grid gap-6 xl:grid-cols-2">
            <Carte>
              <EnTeteCarte
                titre="Mes actions du jour"
                sousTitre="Échéances du jour et retards."
              />
              <RelanceRendezVous rendezVous={actions.rendezVousAConclure} />
              <ListeTaches taches={actions.taches} messageVide="Rien à traiter aujourd'hui" />
            </Carte>

            <Carte>
              <EnTeteCarte
                titre="Mes RT en attente"
                sousTitre="Candidats présentés, sans réponse du client."
              />
              {actions.rtEnAttente.length === 0 ? (
                <EtatVide
                  icone={<GitPullRequestArrow className="size-5" />}
                  titre="Aucun RT en attente"
                  description="Présentez un candidat depuis la fiche d'un besoin."
                />
              ) : (
                <ul className="divide-y divide-bordure">
                  {actions.rtEnAttente.map((positionnement) => (
                    <li key={positionnement.id} className="flex items-center gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/candidats/${positionnement.candidat.id}`}
                          className="text-sm font-medium text-texte transition-colors hover:text-marque-texte"
                        >
                          {nomComplet(positionnement.candidat.prenom, positionnement.candidat.nom)}
                        </Link>
                        <p className="truncate text-xs text-texte-doux">
                          {positionnement.besoin.titre} · {positionnement.besoin.compte.nom}
                        </p>
                      </div>
                      <Badge ton={positionnement.joursDAttente > 14 ? "attention" : "neutre"} petit>
                        {positionnement.joursDAttente} j
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Carte>
          </div>
        ) : null}

        {vue === "equipe" ? (
          <TableauDetail
            titre="Par ingénieur d'affaires"
            sousTitre="Les mêmes chiffres, pour chaque personne de votre équipe."
            lignes={equipe.map(({ personne, chiffres: ligne }) => ({
              cle: personne.id,
              libelle: nomComplet(personne.prenom, personne.nom),
              precision: personne.agence?.nom ?? "Sans agence",
              chiffres: ligne,
            }))}
            messageVide="Personne de votre équipe ne porte de mission ni de besoin actif."
          />
        ) : null}

        {vue === "direction" ? (
          <>
            <TableauDetail
              titre="Par entité"
              sousTitre="Les deux marques du groupe, côte à côte."
              lignes={parEntite.map(({ entite, chiffres: ligne }) => ({
                cle: String(entite),
                libelle: infosEntite(entite === "consulting" ? "consulting" : "mistral").libelle,
                precision: "",
                chiffres: ligne,
              }))}
              messageVide="Aucune activité."
            />
            <TableauDetail
              titre="Par agence"
              sousTitre="La comparaison qui dit où l'effort porte."
              lignes={parAgence.map(({ agence, chiffres: ligne }) => ({
                cle: agence.id,
                libelle: agence.nom,
                precision: infosEntite(agence.entite === "consulting" ? "consulting" : "mistral")
                  .libelle,
                chiffres: ligne,
              }))}
              messageVide="Aucune agence ouverte."
            />
          </>
        ) : null}

        <BlocEntonnoir entonnoir={entonnoir} />
      </div>
    </>
  );
}

/** Les collaborateurs du périmètre, en options de filtre. */
function equipeEnOptions(
  equipe: { id: string; prenom: string; nom: string }[],
): readonly EntreeReferentiel<string>[] {
  return equipe.map((personne) => ({
    valeur: personne.id,
    libelle: nomComplet(personne.prenom, personne.nom),
    ton: "neutre" as const,
  }));
}

/** Un tableau de comparaison : une ligne par personne, agence ou entité. */
function TableauDetail({
  titre,
  sousTitre,
  lignes,
  messageVide,
}: {
  titre: string;
  sousTitre: string;
  lignes: {
    cle: string;
    libelle: string;
    precision: string;
    chiffres: Awaited<ReturnType<typeof lireChiffres>>;
  }[];
  messageVide: string;
}) {
  if (lignes.length === 0) {
    return (
      <Carte>
        <EnTeteCarte titre={titre} sousTitre={sousTitre} />
        <EtatVide titre="Rien à comparer" description={messageVide} />
      </Carte>
    );
  }

  return (
    <Carte className="overflow-hidden">
      <EnTeteCarte titre={titre} sousTitre={sousTitre} />
      <Tableau>
        <EnTeteTableau>
          <LigneTableau>
            <Th></Th>
            <Th>CA (€/j)</Th>
            <Th>Marge (€/j)</Th>
            <Th>En cours</Th>
            <Th>À démarrer</Th>
            <Th>Intercontrat</Th>
            <Th>Pipeline (€/j)</Th>
          </LigneTableau>
        </EnTeteTableau>
        <CorpsTableau>
          {lignes.map((ligne) => (
            <LigneTableau key={ligne.cle}>
              <Td>
                <p className="font-medium text-texte">{ligne.libelle}</p>
                {ligne.precision ? (
                  <p className="text-xs text-texte-doux">{ligne.precision}</p>
                ) : null}
              </Td>
              <Td className="tabular-nums">{formaterNombre(ligne.chiffres.caParJour)}</Td>
              <Td className="tabular-nums">
                {formaterNombre(ligne.chiffres.margeParJour)}
                {ligne.chiffres.missionsSansCout > 0 ? (
                  <span
                    className="ml-1 text-xs text-attention"
                    title={`${ligne.chiffres.missionsSansCout} mission(s) au coût non renseigné`}
                  >
                    ⚠
                  </span>
                ) : null}
              </Td>
              <Td className="tabular-nums">{ligne.chiffres.missionsEnCours}</Td>
              <Td className="tabular-nums">{ligne.chiffres.missionsADemarrer}</Td>
              <Td className="tabular-nums">
                {ligne.chiffres.enIntercontrat}
                <span className="ml-1 text-xs text-texte-faible">
                  ({ligne.chiffres.tauxIntercontrat} %)
                </span>
              </Td>
              <Td className="tabular-nums">{formaterNombre(ligne.chiffres.pipelinePondere)}</Td>
            </LigneTableau>
          ))}
        </CorpsTableau>
      </Tableau>
    </Carte>
  );
}
