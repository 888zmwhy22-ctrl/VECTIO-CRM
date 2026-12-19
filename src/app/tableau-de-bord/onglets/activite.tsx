/**
 * =============================================================================
 *  Onglet « Tableau de bord » du tableau de bord (« Activité & objectifs » jusqu'au 07/12/2026) (lot 10b, maquette
 *  TableauDeBord.dc.html ; onglet depuis le lot 10h)
 * =============================================================================
 *  PAR PERSONNE depuis le 09/12/2026 (demande de Louis) : sous les mêmes
 *  filtres, le bloc « Business » puis le bloc « Recrutement », en cartes
 *  (anneau, « 3 sur 5 », courbe, taux depuis l'étape précédente) ; puis
 *  « Mon équipe », une ligne par personne et le total. Un BM sans équipe ne
 *  voit que lui ; « Moi » ne compte que ce que J'AI fait.
 *
 *  LE POSITIF EST MIS EN AVANT AUTANT QUE LES RETARDS : chaque jauge porte
 *  un petit mot (« Objectif atteint, bravo », « Dans les clous », « À
 *  rattraper »), et la grille colore l'atteint aussi franchement que le
 *  retard.
 *
 *  TOUT VIENT DE `lireTableauDeBord` (`src/lib/services/tableau-de-bord.ts`),
 *  qui ne compte rien lui-même : les chiffres sortent des services qui les
 *  calculent pour tout le CRM (règle 21). L'écran affiche, et se met à jour
 *  en direct quand une activité bouge — sans recharger la page.
 * =============================================================================
 */

import { tonDuTauxIntercontrat } from "@/lib/intercontrat";
import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import type { ReactNode } from "react";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { BandeauChallenge } from "@/components/challenges/bandeau-challenge";
import { BoutonLien, Carte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import { JaugeRonde } from "@/components/pilotage/jauge-ronde";
import { RafraichissementEnDirect } from "@/components/pilotage/rafraichissement-en-direct";
import { FiltresTableauDeBord } from "@/app/tableau-de-bord/filtres";
import { GrilleActivite } from "@/app/tableau-de-bord/grille-activite";
import { formaterValeurIndicateur } from "@/lib/rythme";
import {
  COLONNES_BUSINESS,
  COLONNES_EQUIPE_BUSINESS,
  COLONNES_RECRUTEMENT,
  EQUIPE_TOUTE,
  INDICATEURS_AVEC_DETAIL,
  lireTableauDeBord,
  PREFIXE_PERSONNE_SEULE,
  type Jauge,
} from "@/lib/services/tableau-de-bord";
import { BoutonDetail, FournisseurDetail, type DemandeDetail } from "@/app/tableau-de-bord/detail-tableau";
import { TableauMonEquipe } from "@/app/tableau-de-bord/mon-equipe";
import { lireEtatsDesPoints } from "@/lib/services/points-hebdo";
import { aLaPermission } from "@/lib/services/droits";
import { semaineEcoulee } from "@/lib/point-hebdo";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { MARCHES_BUSINESS, tauxEntreMarches } from "@/lib/taux-transformation";
import { Indicateur } from "@/components/ui/indicateur";
import { lireChiffres } from "@/lib/services/pilotage";
import { formaterNombre } from "@/lib/utils";
import Link from "next/link";
import { TableauSuiviCandidats } from "@/components/recrutement/tableau-suivi-candidats";
import { listerSuiviCandidats } from "@/lib/services/candidats";
import { libelleDeSource, lireSourcesCandidat } from "@/lib/services/sources-candidat";
import { ligneDeSuivi } from "@/lib/suivi-candidats";

/** Le tableau de bord montre les premières lignes du suivi ; la page, tout. */
const LIGNES_SUIVI_TABLEAU_DE_BORD = 15;
import { AlarmClock, Briefcase, CalendarCheck, UserMinus } from "lucide-react";

/** Un paramètre d'adresse peut arriver plusieurs fois : on garde le premier, sciemment. */
function premier(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

function detailsDe(jauge: Jauge) {
  const lignes: string[] = [];
  const lire = (valeur: number) => formaterValeurIndicateur(jauge.unite, valeur);
  if (jauge.dontProspects !== null) lignes.push(`dont ${jauge.dontProspects} prospect${jauge.dontProspects > 1 ? "s" : ""}`);
  if (jauge.reparti !== null && jauge.part !== null) {
    // Objectifs en cascade (09/12/2026) : plus de « réparti · ta part »,
    // que personne ne comprenait. Ma part perso, et ce que j'en ai fait.
    lignes.push(
      jauge.realisePersonnel !== null
        ? `ma part perso : ${lire(jauge.realisePersonnel)} / ${lire(jauge.part)}`
        : `ma part perso : ${lire(jauge.part)}`,
    );
  }
  if (jauge.etp) {
    const net = jauge.etp.demarrages - jauge.etp.fins;
    lignes.push(
      `salariés ${lire(jauge.etp.salariesCentiemes)} · freelances ${lire(jauge.etp.freelancesCentiemes)}${
        jauge.etp.nonPrecisesCentiemes > 0 ? ` · non précisés ${lire(jauge.etp.nonPrecisesCentiemes)}` : ""
      }`,
    );
    lignes.push(
      `croissance nette ${net >= 0 ? "+" : ""}${net} (${jauge.etp.demarrages} D+, ${jauge.etp.fins} fin${jauge.etp.fins > 1 ? "s" : ""})`,
    );
  }
  if (jauge.resteDuMois !== null && jauge.moisDeReference) {
    lignes.push(`reste à faire en ${jauge.moisDeReference} : ${lire(jauge.resteDuMois)}`);
  }
  if (jauge.explication) lignes.push(jauge.explication);
  if (jauge.note) lignes.push(jauge.note);
  if (jauge.fixePar) lignes.push(`fixé par ${jauge.fixePar}`);
  return lignes.length > 0 ? lignes.map((ligne) => <p key={ligne}>{ligne}</p>) : null;
}

export async function OngletActivite({
  parametres,
  onglets,
}: {
  parametres: Record<string, string | string[] | undefined>;
  onglets: ReactNode;
}) {
  const contexte = await contexteLecture();
  const peutGererChallenges = aLaPermission(contexte, "GERER_CHALLENGES");
  const resultat = await lireTableauDeBord(
    {
      periodicite: premier(parametres.periodicite) || null,
      debutPeriode: premier(parametres.debut) || null,
      equipe: premier(parametres.equipe) || null,
      portee: premier(parametres.portee) || null,
    },
    contexte,
  );

  if (!resultat.succes) {
    return (
      <>
        <EnTetePage onglets={onglets} titre="Tableau de bord" />
        <div className="p-4 sm:p-8">
          <EtatVide titre="Tableau de bord indisponible" description={resultat.message} rienAFaire />
        </div>
      </>
    );
  }

  const tableau = resultat.donnees;
  if (!tableau) {
    return (
      <>
        <EnTetePage onglets={onglets} titre="Tableau de bord" />
        <div className="p-4 sm:p-8">
          <EtatVide titre="Personne n'est connecté" description="Le tableau de bord apparaît dès que vous êtes identifié." action={<ActionEtatVide href="/connexion">Se connecter</ActionEtatVide>} />
        </div>
      </>
    );
  }

  // LOT 10f — l'état du point hebdo de chacun pour la semaine écoulée : la
  // pastille devant chaque nom de la grille. Le service ne rend que les
  // personnes dont je fais partie de la ligne.
  const semainePoint = semaineEcoulee(new Date());

  // LES CHIFFRES DE L'ÉQUIPE (missions, intercontrat, besoins actifs) : pour
  // qui a une équipe et `PLACEMENT_VOIR`, par le service qui les calcule.
  const voitEquipe = tableau.enEquipe && aLaPermission(contexte, "PLACEMENT_VOIR");
  // LE BLOC RECRUTEMENT (09/12/2026) : `RECRUTEMENT_VOIR`, que portent les
  // trois habilitations livrées. Ses chiffres viennent du MÊME appel que les
  // jauges business — mêmes personnes, même période, même société.
  const voitRecrutement = aLaPermission(contexte, "RECRUTEMENT_VOIR");
  // Les deux lectures ne dépendent que du tableau : elles partent ensemble
  // (11/12/2026, temps de rendu).
  const [etatsPoints, chiffresEquipe, suiviCandidats, sourcesCandidat] = await Promise.all([
    lireEtatsDesPoints(
      contexte,
      tableau.grille.personnes.map((personne) => personne.id),
      semainePoint,
    ),
    voitEquipe ? lireChiffres({ portee: tableau.portee }, contexte) : Promise.resolve(null),
    // LE SUIVI DES CANDIDATS (19/12/2026, retours de Sophie) : les candidats
    // en process, dernier entretien le plus récent d'abord ; le tableau
    // entier est « Voir tout le suivi ». Même vivier que la liste (règle 17).
    voitRecrutement
      ? listerSuiviCandidats(
          // Les candidats SUIVIS par les personnes du tableau (le filtre
          // « équipe ») : le tableau de bord ne nomme personne hors de sa
          // cascade (contrôle 54) ; la page entière montre tout le vivier.
          { statut: "EN_PROCESS", parPage: LIGNES_SUIVI_TABLEAU_DE_BORD, proprietaireIds: tableau.grille.personnes.map((personne) => personne.id) },
          contexte,
        )
      : Promise.resolve(null),
    voitRecrutement ? lireSourcesCandidat() : Promise.resolve([]),
  ]);

  // Les taux de transformation : les volumes des cartes, rien n'est
  // recompté ici, le calcul du taux est pur (`tauxEntreMarches`).
  const realiseDe = (indicateur: string) => tableau.jauges.find((jauge) => jauge.indicateur === indicateur)?.realise ?? null;
  const tauxBusiness = new Map(
    tauxEntreMarches(
      MARCHES_BUSINESS.map((marche) => ({ valeur: marche.valeur, libelle: marche.libelle, nombre: realiseDe(marche.valeur) })),
    ).map((marche, index) => [marche.valeur, { taux: marche.taux, depuis: index > 0 ? MARCHES_BUSINESS[index - 1].libelle : null }]),
  );
  const tauxRecrutement = new Map(
    tauxEntreMarches(
      tableau.recrutement.map((jauge) => ({ valeur: jauge.indicateur, libelle: jauge.libelle, nombre: jauge.realise })),
    ).map((marche, index) => [
      marche.valeur,
      { taux: marche.taux, depuis: index > 0 ? tableau.recrutement[index - 1].libelle : null },
    ]),
  );
  // Le bloc Business : l'activité du mois puis les ETP, dans l'ordre décidé
  // par Louis, et les autres objectifs fixés (cold calls, croissance) à la suite.
  const ordreBusiness = COLONNES_BUSINESS.map((colonne) => colonne.indicateur);
  const jaugesBusiness = [
    ...ordreBusiness.flatMap((indicateur) => tableau.jauges.filter((jauge) => jauge.indicateur === indicateur)),
    ...tableau.jauges.filter((jauge) => !ordreBusiness.includes(jauge.indicateur)),
  ];

  // Un clic sur une ligne de « Mon équipe » : le tableau de bord de cette
  // personne SEULE, mêmes période et société.
  const adresseDe = (equipe: string) => {
    const suite = new URLSearchParams({ onglet: "activite" });
    for (const cle of ["periodicite", "debut", "portee"]) {
      const valeur = premier(parametres[cle]);
      if (valeur) suite.set(cle, valeur);
    }
    suite.set("equipe", equipe);
    return `/tableau-de-bord?${suite.toString()}`;
  };

  const quiEtQuoi = tableau.enEquipe
    ? tableau.racine.id === contexte.utilisateurId
      ? "Moi et mon équipe, en cascade"
      : `${tableau.racine.nom} et son équipe`
    : tableau.equipe === "moi" && tableau.tailleEquipe === 1
      ? "Moi seul"
      : tableau.racine.nom;

  const grilleActivite = (
    <Carte aria-label="Grille d'activité" className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h2 className="text-sm font-semibold text-texte">Grille d&apos;activité</h2>
        <span className="text-xs text-texte-doux">
          4 semaines passées · cette semaine · 8 semaines à venir — le réalisé face à l’objectif de chaque semaine (saisi, ou proposé depuis le mois)
        </span>
        <div className="flex flex-wrap gap-3 text-xs text-texte-doux sm:ml-auto">
          <Legende classe="border border-marque bg-marque/10">déjà planifié</Legende>
        </div>
      </div>
      <GrilleActivite
        grille={tableau.grille}
        portee={tableau.portee}
        pointsHebdo={{ semaine: semainePoint, etats: etatsPoints }}
      />
    </Carte>
  );

  return (
    <>
      <EnTetePage
        onglets={onglets}
        titre="Tableau de bord"
        sousTitre={`${quiEtQuoi} · ${tableau.libellePeriode}`}
        actions={
          <div className="flex items-center gap-2">
            {peutExporter(contexte) ? <BoutonsExport quoi="TABLEAU_ACTIVITE" titre="Tableau de bord" /> : null}
            {peutGererChallenges ? (
              // Depuis le lot 10h, les challenges ont leur liste et leur entrée de menu.
              <BoutonLien href="/challenges" variante="secondaire">
                Challenge
              </BoutonLien>
            ) : null}
            {tableau.peutFixer ? (
              <BoutonLien
                href={
                  // Une semaine n'a pas d'objectif (lot 16) : on ouvre son mois.
                  tableau.periodicite === "SEMAINE"
                    ? `/pilotage/objectifs?periodicite=MOIS&debut=${tableau.debutPeriode.slice(0, 8)}01`
                    : `/pilotage/objectifs?periodicite=${tableau.periodicite}&debut=${tableau.debutPeriode}`
                }
                variante="principal"
              >
                Fixer les objectifs
              </BoutonLien>
            ) : null}
          </div>
        }
      />

      <FournisseurDetail
        filtres={{
          periodicite: tableau.periodicite,
          debutPeriode: tableau.debutPeriode,
          equipe: tableau.equipe,
          portee: tableau.portee,
        }}
      >
      <div className="space-y-6 p-4 sm:p-8">
        <BandeauChallenge />
        <FiltresTableauDeBord
          periodicite={tableau.periodicite}
          libellePeriode={tableau.libellePeriode}
          precedente={tableau.precedente}
          suivante={tableau.suivante}
          equipe={tableau.equipe}
          portee={tableau.portee}
          equipes={tableau.options.equipes}
          portees={tableau.options.portees}
        />

        <Carte aria-label="Business" data-bloc-tableau="business" className="p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-texte">
              Business · {tableau.libellePeriode.toLowerCase()}
            </h2>
            <RafraichissementEnDirect />
          </div>
          <GrilleDeJauges>
            {jaugesBusiness.map((jauge) => (
              <CarteJauge
                key={jauge.indicateur + jauge.libelle}
                jauge={jauge}
                taux={tauxBusiness.get(jauge.indicateur) ?? null}
                details={detailsDe(jauge)}
                demande={
                  INDICATEURS_AVEC_DETAIL.includes(jauge.indicateur)
                    ? {
                        bloc: "BUSINESS",
                        indicateur: jauge.indicateur,
                        prospectsSeulement: jauge.prospectsSeulement,
                        titre: jauge.libelle,
                      }
                    : null
                }
              />
            ))}
          </GrilleDeJauges>
          {tableau.peutFixer && jaugesBusiness.every((jauge) => jauge.cible === null) ? (
            <p className="mt-3 text-xs text-texte-doux">
              Aucun objectif fixé pour cette période : « Fixer les objectifs » permet d&apos;en poser.
            </p>
          ) : null}
        </Carte>

        {/* « Par origine » et « Par source » ont rejoint Indicateurs qualité (10/12/2026). */}

        {voitRecrutement ? (
          <Carte aria-label="Recrutement" data-bloc-tableau="recrutement" className="p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-texte">
                Recrutement · {tableau.libellePeriode.toLowerCase()}
              </h2>
              <span className="text-xs text-texte-doux">
                Sourcés (« Sourcé par »), entretiens menés, puis étapes des candidats suivis
                {tableau.seul || !tableau.enEquipe ? "" : " par l'équipe"} · pas d&apos;objectif de recrutement à ce jour
              </span>
            </div>
            <GrilleDeJauges>
              {tableau.recrutement.map((jauge) => (
                <CarteJauge
                  key={jauge.indicateur}
                  jauge={jauge}
                  taux={tauxRecrutement.get(jauge.indicateur) ?? null}
                  demande={{ bloc: "RECRUTEMENT", indicateur: jauge.indicateur, titre: jauge.libelle }}
                />
              ))}
            </GrilleDeJauges>
          </Carte>
        ) : null}

        {suiviCandidats && !suiviCandidats.tropNombreux ? (
          <TableauSuiviCandidats
            titre="Suivi des candidats en process"
            lignes={suiviCandidats.lignes.map((ligne) => {
              const affichee = ligneDeSuivi(ligne, (code) => libelleDeSource(code, sourcesCandidat));
              // « Rencontré par » : seulement une personne du tableau.
              const duTableau = new Set(tableau.grille.personnes.map((personne) => personne.id));
              return affichee.dernierEntretien && !duTableau.has(ligne.dernierEntretien?.parId ?? "")
                ? { ...affichee, dernierEntretien: { ...affichee.dernierEntretien, par: null } }
                : affichee;
            })}
            total={suiviCandidats.total}
            voirTout="/candidats/suivi"
          />
        ) : suiviCandidats ? (
          <p className="text-sm text-texte-doux">
            <Link href="/candidats/suivi" className="font-semibold text-marque-texte hover:underline" data-suivi-voir-tout="">
              Voir le suivi des candidats
            </Link>
          </p>
        ) : null}

        {tableau.equipeTableau ? (
          <TableauMonEquipe
            lignes={tableau.equipeTableau.lignes.map((ligne) => ({
              ...ligne,
              href: adresseDe(`${PREFIXE_PERSONNE_SEULE}${ligne.id}`),
            }))}
            total={tableau.equipeTableau.total}
            colonnesBusiness={COLONNES_EQUIPE_BUSINESS}
            colonnesRecrutement={COLONNES_RECRUTEMENT}
            avecRecrutement={voitRecrutement}
            selection={tableau.seul ? tableau.racine.id : null}
            adresseEquipe={adresseDe(EQUIPE_TOUTE)}
          />
        ) : null}

        {chiffresEquipe ? (
          <section aria-label="Mon équipe" data-tableau-unique="equipe" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Indicateur
              icone={Briefcase}
              libelle="Missions en cours"
              valeur={chiffresEquipe.missionsEnCours}
              precision={chiffresEquipe.demarragesEnRetard > 0 ? `dont ${chiffresEquipe.demarragesEnRetard} démarrage(s) en retard` : "dans le périmètre"}
              href="/missions"
              ton={chiffresEquipe.demarragesEnRetard > 0 ? "danger" : "succes"}
            />
            <Indicateur
              icone={AlarmClock}
              libelle="À démarrer"
              valeur={chiffresEquipe.missionsADemarrer}
              precision="R+ signés, D+ à venir"
              href="/missions"
              ton="marque"
            />
            <Indicateur
              icone={UserMinus}
              libelle="Intercontrat"
              valeur={chiffresEquipe.enIntercontrat}
              // 19/12/2026 : le même calcul que la carte Consultants (règle 21) —
              // le taux porte sur les SALARIÉS, et le texte le dit.
              precision={`${chiffresEquipe.tauxIntercontrat} % des ${formaterNombre(chiffresEquipe.salaries)} salariés`}
              href="/consultants?disponibilite=intercontrat"
              ton={tonDuTauxIntercontrat(chiffresEquipe.tauxIntercontrat)}
            />
            <Indicateur
              icone={CalendarCheck}
              libelle="Besoins actifs"
              valeur={chiffresEquipe.besoinsActifs}
              precision="à staffer ou en cours"
              href="/besoins"
              ton="premium"
            />
          </section>
        ) : null}

        {/* Pourquoi on perd des candidats : les « no go » des entretiens
            menés par les personnes affichées, sur la période. */}
        {voitRecrutement && tableau.motifsNoGo.motifs.length > 0 ? (
          <Carte aria-label="Pourquoi on perd des candidats" data-tableau-unique="no-go" className="p-4 sm:p-5">
            <h2 className="mb-3 text-sm font-semibold text-texte">
              Pourquoi on perd des candidats · {formaterNombre(tableau.motifsNoGo.total)} « no go »
            </h2>
            <ul className="space-y-2">
              {tableau.motifsNoGo.motifs.map((motif) => (
                <li key={motif.valeur} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-texte">{motif.libelle}</span>
                  <span className="text-texte-doux tabular-nums">
                    {formaterNombre(motif.nombre)} · {motif.part} %
                  </span>
                </li>
              ))}
            </ul>
          </Carte>
        ) : null}

        <details>
          <summary className="cursor-pointer text-sm font-semibold text-marque-texte hover:underline">
            Détail par semaine
          </summary>
          <div className="mt-3">{grilleActivite}</div>
        </details>
      </div>
      </FournisseurDetail>
    </>
  );
}

/** La grille des cartes : huit cartes tiennent sur deux lignes dès 1 280 px. */
function GrilleDeJauges({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">{children}</div>;
}

/**
 * Une carte d'indicateur, dans le style des objectifs : l'anneau, « 3 sur 5 »
 * quand un objectif existe, la courbe du cumul, et la part de l'étape
 * précédente retrouvée ici.
 */
function CarteJauge({
  jauge,
  taux,
  details,
  demande,
}: {
  jauge: Jauge;
  taux: { taux: number | null; depuis: string | null } | null;
  details?: ReactNode;
  /** 09/12/2026 : un clic ouvre le détail dans le tiroir. */
  demande?: DemandeDetail | null;
}) {
  const carte = (
      <JaugeRonde
        libelle={jauge.libelle}
        // Une marge réelle incalculable n'affiche PAS de chiffre.
        valeur={jauge.realise !== null ? formaterValeurIndicateur(jauge.unite, jauge.realise, true) : "—"}
        sur={jauge.cible !== null ? `sur ${formaterValeurIndicateur(jauge.unite, jauge.cible, true)}` : null}
        ratio={
          jauge.realise === null
            ? null
            : jauge.cible !== null && jauge.cible > 0
              ? jauge.realise / jauge.cible
              : jauge.cible === 0
                ? 1
                : null
        }
        cible={jauge.cible}
        serie={jauge.serie}
        mot={jauge.mot}
        details={
          taux?.depuis || details ? (
            <>
              {taux?.depuis ? (
                <p data-taux={taux.taux ?? ""}>
                  {taux.taux !== null ? `${taux.taux} %` : "—"} des {taux.depuis}
                </p>
              ) : null}
              {details}
            </>
          ) : null
        }
      />
  );
  return (
    <div data-indicateur={jauge.indicateur} data-realise={jauge.realise ?? ""} data-cible={jauge.cible ?? ""}>
      {demande ? (
        <BoutonDetail demande={demande} libelle={`${jauge.libelle} : ${jauge.realise ?? "—"}, voir le détail`}>
          {carte}
        </BoutonDetail>
      ) : (
        carte
      )}
    </div>
  );
}

function Legende({ classe, children }: { classe: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={`size-2.5 rounded-sm ${classe}`} />
      {children}
    </span>
  );
}
