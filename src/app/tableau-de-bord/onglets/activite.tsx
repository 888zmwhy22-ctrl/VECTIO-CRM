/**
 * =============================================================================
 *  Onglet « Tableau de bord » du tableau de bord (« Activité & objectifs » jusqu'au 07/12/2026) (lot 10b, maquette
 *  TableauDeBord.dc.html ; onglet depuis le lot 10h)
 * =============================================================================
 *  Moi et mon équipe, en cascade : les jauges des objectifs de la période,
 *  puis la grille d'activité. Un BM sans équipe ne voit que lui.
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
import { lireTableauDeBord, type Jauge } from "@/lib/services/tableau-de-bord";
import { lireEtatsDesPoints } from "@/lib/services/points-hebdo";
import { aLaPermission } from "@/lib/services/droits";
import { semaineEcoulee } from "@/lib/point-hebdo";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { MARCHES_BUSINESS, MARCHES_RECRUTEMENT, tauxEntreMarches, type MarcheAvecTaux } from "@/lib/taux-transformation";
import { Indicateur } from "@/components/ui/indicateur";
import { lireChiffres } from "@/lib/services/pilotage";
import { lireTableauRecrutement, JOURS_RECENTS } from "@/lib/services/tableau-recrutement";
import { formaterNombre } from "@/lib/utils";
import { AlarmClock, Briefcase, ChevronRight, CalendarCheck, ShieldAlert, UserMinus, UserPlus, Users } from "lucide-react";

/** Un paramètre d'adresse peut arriver plusieurs fois : on garde le premier, sciemment. */
function premier(valeur: string | string[] | undefined): string | undefined {
  return Array.isArray(valeur) ? valeur[0] : valeur;
}

function detailsDe(jauge: Jauge) {
  const lignes: string[] = [];
  const lire = (valeur: number) => formaterValeurIndicateur(jauge.unite, valeur);
  if (jauge.dontProspects !== null) lignes.push(`dont ${jauge.dontProspects} prospect${jauge.dontProspects > 1 ? "s" : ""}`);
  if (jauge.reparti !== null && jauge.part !== null) {
    lignes.push(
      `réparti ${lire(jauge.reparti)} · ta part ${lire(jauge.part)}${
        jauge.realisePersonnel !== null ? ` (toi : ${lire(jauge.realisePersonnel)})` : ""
      }`,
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
  const etatsPoints = await lireEtatsDesPoints(
    contexte,
    tableau.grille.personnes.map((personne) => personne.id),
    semainePoint,
  );

  // LOT S6 (« Simplification »), PERMANENT DEPUIS LE LOT E : UN tableau de
  // bord. Les onglets Business et Recrutement sont supprimés ; leurs chiffres
  // se lisent ici — par les MÊMES services (règle 21), et seulement pour qui
  // les voyait : une équipe et `PLACEMENT_VOIR`, ou `RECRUTEMENT_VOIR`.
  const voitEquipe = tableau.enEquipe && aLaPermission(contexte, "PLACEMENT_VOIR");
  const voitRecrutement = aLaPermission(contexte, "RECRUTEMENT_VOIR");
  const [chiffresEquipe, recrutement] = await Promise.all([
    voitEquipe ? lireChiffres({ portee: tableau.portee }, contexte) : Promise.resolve(null),
    voitRecrutement ? lireTableauRecrutement({ portee: tableau.portee }) : Promise.resolve(null),
  ]);

  // LOT E : les taux de transformation. Les volumes sont ceux des jauges de
  // la période (business) et de l'entonnoir du recrutement : rien n'est
  // recompté ici, le calcul du taux est pur (`tauxEntreMarches`).
  const realiseDe = (indicateur: string) => tableau.jauges.find((jauge) => jauge.indicateur === indicateur)?.realise ?? null;
  const tauxBusiness = tauxEntreMarches(
    MARCHES_BUSINESS.map((marche) => ({ valeur: marche.valeur, libelle: marche.libelle, nombre: realiseDe(marche.valeur) })),
  );
  const tauxRecrutement = recrutement
    ? tauxEntreMarches(
        MARCHES_RECRUTEMENT.map((etape) => {
          const marche = recrutement.entonnoir.find((m) => m.etape === etape);
          return { valeur: etape, libelle: marche?.libelle ?? etape, nombre: marche?.atteinte ?? null };
        }),
      )
    : null;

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

        <Carte aria-label="Objectifs de la période" className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-texte">
              Objectifs · {tableau.libellePeriode.toLowerCase()}
              {tableau.enEquipe ? " · équipe" : ""}
            </h2>
            <RafraichissementEnDirect />
          </div>
          {tableau.jauges.length === 0 ? (
            <p className="text-sm text-texte-doux">
              {tableau.periodicite === "SEMAINE" ? "Aucun objectif fixé pour ce mois." : "Aucun objectif fixé pour cette période."}
              {tableau.peutFixer ? " Le bouton « Fixer les objectifs » permet d'en poser." : ""}
            </p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-3">
              {tableau.jauges.map((jauge) => (
                <JaugeRonde
                  key={jauge.indicateur + jauge.libelle}
                  libelle={jauge.libelle}
                  // Une marge réelle incalculable n'affiche PAS de chiffre :
                  // « coûts non renseignés », et la jauge reste vide.
                  valeur={jauge.realise !== null ? formaterValeurIndicateur(jauge.unite, jauge.realise, true) : "—"}
                  sur={
                    jauge.cible !== null
                      ? `sur ${formaterValeurIndicateur(jauge.unite, jauge.cible, true)}`
                      : jauge.resteDuMois !== null
                        ? // Lot 16 : une semaine n'a pas d'objectif — ce qui reste à faire sur le mois.
                          `reste à faire en ${jauge.moisDeReference} : ${formaterValeurIndicateur(jauge.unite, jauge.resteDuMois, true)}`
                        : null
                  }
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
                  details={detailsDe(jauge)}
                />
              ))}
            </div>
          )}
        </Carte>

        <Carte aria-label="Taux de transformation" data-taux-transformation className="p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-texte">Taux de transformation · {tableau.libellePeriode.toLowerCase()}</h2>
            <span className="text-xs text-texte-doux">Part de l&apos;étape précédente, sur la même période (peut dépasser 100 %)</span>
          </div>
          <FileDeTaux marches={tauxBusiness} />
          {tauxRecrutement ? (
            <div className="mt-4 border-t border-bordure pt-4">
              <p className="mb-2 text-xs font-semibold tracking-wider text-texte-doux uppercase">
                Recrutement · candidats ayant atteint chaque étape
              </p>
              <FileDeTaux marches={tauxRecrutement} />
            </div>
          ) : null}
        </Carte>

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
              precision={`sur ${formaterNombre(chiffresEquipe.consultants)} consultants`}
              href="/consultants?disponibilite=intercontrat"
              ton={chiffresEquipe.tauxIntercontrat > 15 ? "danger" : "neutre"}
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

        {recrutement ? (
          <section aria-label="Recrutement" data-tableau-unique="recrutement" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Indicateur
              icone={Users}
              libelle="En process"
              valeur={recrutement.indicateurs.enProcess}
              precision="Candidats suivis activement"
              href="/candidats?affichage=colonnes"
              ton="marque"
            />
            <Indicateur
              icone={UserPlus}
              libelle="Sourcés"
              valeur={recrutement.indicateurs.sources30j}
              precision={`Nouveaux candidats sur ${JOURS_RECENTS} jours`}
              href="/candidats"
              ton="premium"
            />
            <Indicateur
              icone={CalendarCheck}
              libelle="R+ récents"
              valeur={recrutement.indicateurs.rPlus30j}
              precision={`sur ${JOURS_RECENTS} jours · ${formaterNombre(recrutement.indicateurs.rtEnCours)} RT en cours`}
              href="/besoins"
              ton="succes"
            />
            {/* Les titres de séjour qui expirent : une alerte, plus une liste. */}
            <Indicateur
              icone={ShieldAlert}
              libelle="Titres de séjour à renouveler"
              valeur={recrutement.titresSejour.length}
              precision="dans les 60 jours (ou expirés)"
              href="/candidats"
              ton={recrutement.titresSejour.length > 0 ? "danger" : "neutre"}
            />
          </section>
        ) : null}

        {/* LOT E : les statistiques du recrutement reviennent — pourquoi on
            perd des candidats, depuis l'onglet Recrutement supprimé. */}
        {recrutement && recrutement.motifsNoGo.length > 0 ? (
          <Carte aria-label="Pourquoi on perd des candidats" data-tableau-unique="no-go" className="p-4 sm:p-5">
            <h2 className="mb-3 text-sm font-semibold text-texte">
              Pourquoi on perd des candidats · {formaterNombre(recrutement.totalNoGo)} « no go »
            </h2>
            <ul className="space-y-2">
              {recrutement.motifsNoGo.map((motif) => (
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
    </>
  );
}

/** Les marches et, entre deux, la part qui passe à la suivante. */
function FileDeTaux({ marches }: { marches: readonly MarcheAvecTaux[] }) {
  return (
    <ol className="flex flex-wrap items-stretch gap-1.5">
      {marches.map((marche, index) => (
        <li key={marche.valeur} className="flex items-center gap-1.5" data-marche={marche.valeur}>
          {index > 0 ? (
            <span className="flex flex-col items-center px-1 text-xs text-texte-doux" data-taux={marche.taux ?? ""}>
              <ChevronRight aria-hidden className="size-3.5" />
              {marche.taux !== null ? `${marche.taux} %` : "—"}
            </span>
          ) : null}
          <span className="flex min-w-[4.5rem] flex-col items-center rounded-lg border border-bordure bg-surface-haute px-3 py-2">
            <span className="text-xs text-texte-doux">{marche.libelle}</span>
            <span className="text-lg font-extrabold text-texte tabular-nums">
              {marche.nombre !== null ? formaterNombre(marche.nombre) : "—"}
            </span>
          </span>
        </li>
      ))}
    </ol>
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
