"use client";

/**
 * =============================================================================
 *  Objectifs en cascade : le bandeau de société et « Mon périmètre »
 *  (décision de Louis du 09/12/2026)
 * =============================================================================
 *  EN HAUT, l'entonnoir de la société, dans le MÊME sens que le tableau
 *  (10/12/2026) : R+ → RT → CV envoyés → Besoins → RDV → P+ → Calls. Chaque étape : l'objectif en gros, une barre (vert, orange,
 *  rouge) et « 1 240 faits · 62 % ». Le taux est sur la flèche, qui POINTE VERS R+
 *  (← , 23/12/2026) : l'activité remonte vers le résultat, R+ ne fabrique pas
 *  les RT. Un Founder
 *  change d'un clic le taux ET le grand chiffre de chaque carte, pour toutes
 *  les sociétés (10/12/2026) : on tape, Entrée, et les étapes proposées
 *  suivent ; pour les autres, le bandeau est en lecture seule.
 *
 *  EN DESSOUS, « Mon périmètre » : ma part perso, une ligne par N-1, et le
 *  « Total du périmètre » — leur SOMME AUTOMATIQUE, en lecture seule
 *  (décision de Louis du 23/12/2026) : on construit de bas en haut, le total
 *  remonte seul. Une cible venue d'en haut se pose sur la SOCIÉTÉ (bandeau),
 *  qui dit « N non répartis » quand ses têtes ne la couvrent pas. Le R+ se
 *  tape ; les autres colonnes sont PROPOSÉES (en gris) jusqu'à ce qu'on les
 *  tape (en noir). Chaque case dit « fait / objectif ». Un N-1 qui a lui-même
 *  une équipe montre sa propre somme : on la change en ouvrant sa ligne.
 *
 *  Ce que l'écran grise, le service le refuserait de toute façon (règle 15).
 * =============================================================================
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, Loader2, Pencil } from "lucide-react";
import { Carte } from "@/components/ui/primitives";
import { CADRE_CARTE_CHIFFRE } from "@/components/ui/carte-chiffre";
import { TRANSITION_ENTRE } from "@/lib/objectifs-cascade";
import { cn } from "@/lib/utils";
import type { CascadeDeLaPeriode, CaseCascade } from "@/lib/services/objectifs-cascade";
import type { EtatRepartition } from "@/lib/objectifs-cascade";
import {
  fixerObjectif,
  fixerObjectifSociete,
  fixerPartPerso,
  fixerTauxEntonnoir,
} from "@/app/pilotage/objectifs/actions";

type Bandeau = CascadeDeLaPeriode["bandeaux"][number];
type Tableau = NonNullable<CascadeDeLaPeriode["tableau"]>;

const nombre = (n: number) => n.toLocaleString("fr-FR");
const enPourcentage = (pourMille: number) =>
  (pourMille / 10).toLocaleString("fr-FR", { maximumFractionDigits: 1 });

/**
 * Le taux MESURÉ sous le taux cible (23/12/2026) : lu dans les taux de la
 * société (`services/taux-entonnoir.ts`, six derniers mois clos), jamais
 * recompté. Vert s'il tient la cible, rouge sinon — MAIS SEULEMENT quand la
 * cible est SAISIE. Rabattue sur le réel ou sur le défaut, il n'y a pas de
 * cible à battre : le réel s'affiche en ton neutre, un vert serait trompeur.
 * « — » quand il n'y a pas assez de faits pour une mesure, jamais un zéro.
 */
function TauxReel({
  cible,
  reel,
  source,
  transition,
}: {
  cible: number;
  reel: number | null;
  source: "SAISI" | "REEL" | "DEFAUT";
  transition: string;
}) {
  if (reel === null) {
    return (
      <span className="text-texte-faible tabular-nums" data-taux-reel={transition} data-ton-reel="aucun" title="Pas assez de faits sur les six derniers mois clos">
        réel —
      </span>
    );
  }
  const ton = source !== "SAISI" ? "neutre" : reel >= cible ? "tenu" : "sous";
  return (
    <span
      className={cn(
        "tabular-nums",
        ton === "neutre" ? "text-texte-doux" : cn("font-semibold", ton === "tenu" ? "text-equilibre" : "text-danger"),
      )}
      data-taux-reel={transition}
      data-ton-reel={ton}
      data-source-cible={source}
      title={ton === "neutre" ? "Taux réel des six derniers mois clos — aucune cible saisie à battre" : "Taux réel des six derniers mois clos"}
    >
      réel {enPourcentage(reel)} %
    </span>
  );
}

const FOND_TON = {
  succes: "bg-succes",
  alerte: "bg-attention",
  danger: "bg-danger",
  neutre: "bg-bordure-forte",
} as const;

/** Une barre d'avancement : vert dès l'objectif, orange dès 70 %, rouge en dessous. */
function Barre({ fait, objectif, ton }: { fait: number; objectif: number | null; ton: keyof typeof FOND_TON }) {
  const largeur = objectif && objectif > 0 ? Math.min(100, Math.round((fait / objectif) * 100)) : 0;
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-piste" aria-hidden>
      <span className={cn("block h-full rounded-full", FOND_TON[ton])} style={{ width: `${largeur}%` }} />
    </span>
  );
}

/**
 * Une valeur modifiable d'un clic : le texte, puis une petite case qui
 * s'enregistre en la quittant. Vidée, la valeur redevient une proposition.
 */
function ValeurModifiable({
  valeur,
  proposee,
  libelle,
  enregistrer,
  className,
  suffixe,
  grand = false,
}: {
  valeur: string;
  proposee: boolean;
  libelle: string;
  enregistrer: (texte: string) => Promise<string | null>;
  className?: string;
  suffixe?: string;
  /** Le grand chiffre d'une carte : on clique dessus, on tape à sa taille. */
  grand?: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [texte, setTexte] = useState(proposee ? "" : valeur);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  function valider() {
    if (texte === (proposee ? "" : valeur)) {
      setOuvert(false);
      return;
    }
    demarrer(async () => {
      const refus = await enregistrer(texte.trim());
      setErreur(refus);
      if (!refus) setOuvert(false);
    });
  }

  if (!ouvert && grand) {
    return (
      <button
        type="button"
        onClick={() => {
          setTexte(proposee ? "" : valeur);
          setOuvert(true);
        }}
        aria-label={`Modifier : ${libelle}`}
        title={proposee ? "Proposé par les taux — cliquer pour saisir" : "Cliquer pour modifier"}
        data-grand-chiffre-modifiable
        className={cn(
          "group relative -mx-1.5 inline-block rounded-lg px-1.5 py-0.5 text-left whitespace-nowrap tabular-nums transition-colors hover:bg-survol focus-visible:bg-survol",
          proposee ? "text-texte-doux" : "text-texte",
          className,
        )}
      >
        {valeur === "" ? "—" : valeur}
        {/* Le crayon ne prend aucune place : le chiffre garde toute la largeur de la carte. */}
        <Pencil
          className="absolute -top-1 -right-1 size-3.5 rounded-sm bg-surface text-texte-faible opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          aria-hidden
        />
      </button>
    );
  }
  if (!ouvert) {
    return (
      <button
        type="button"
        onClick={() => {
          setTexte(proposee ? "" : valeur);
          setOuvert(true);
        }}
        aria-label={`Modifier : ${libelle}`}
        className={cn(
          "rounded px-1 tabular-nums underline decoration-dotted underline-offset-4 hover:bg-survol",
          proposee ? "text-texte-doux italic" : "text-texte",
          className,
        )}
      >
        {valeur === "" ? "—" : valeur}
        {suffixe}
      </button>
    );
  }
  return (
    <span className={cn("inline-flex flex-col", grand ? "w-full items-start" : "items-end")}>
      <span className={cn("inline-flex items-center gap-1", grand && "w-full")}>
        <input
          autoFocus
          type="text"
          inputMode="decimal"
          aria-label={libelle}
          value={texte}
          placeholder={proposee ? valeur : ""}
          disabled={enCours}
          onChange={(evenement) => setTexte(evenement.target.value)}
          onBlur={valider}
          onKeyDown={(evenement) => {
            if (evenement.key === "Enter") (evenement.target as HTMLInputElement).blur();
            if (evenement.key === "Escape") setOuvert(false);
          }}
          className={cn(
            grand
              ? "h-11 w-full min-w-0 rounded-lg border bg-surface-haute px-2 text-left tabular-nums text-texte outline-none focus:border-marque"
              : "h-8 w-20 rounded-md border bg-surface-haute px-2 text-right text-sm tabular-nums text-texte outline-none focus:border-marque",
            erreur ? "border-danger" : "border-bordure",
          )}
        />
        {enCours ? <Loader2 className="size-3.5 animate-spin text-texte-faible" /> : null}
      </span>
      {grand && !erreur ? (
        <span className="mt-1 text-xs font-normal tracking-normal text-texte-faible">Entrée pour enregistrer</span>
      ) : null}
      {erreur ? (
        <span role="alert" className={cn("mt-0.5 max-w-48 text-xs font-normal tracking-normal text-danger", grand ? "text-left" : "text-right")}>
          {erreur}
        </span>
      ) : null}
    </span>
  );
}

// -----------------------------------------------------------------------------
//  Le bandeau d'une société
// -----------------------------------------------------------------------------

export function BandeauSociete({
  bandeau,
  debutPeriode,
  periodicite,
  jusquEnDecembre,
  echelle,
}: {
  bandeau: Bandeau;
  debutPeriode: string;
  periodicite: string;
  jusquEnDecembre: boolean;
  echelle: CascadeDeLaPeriode["echelle"];
}) {
  const router = useRouter();
  const tauxVers = (colonne: string) => {
    const transition = TRANSITION_ENTRE[colonne as keyof typeof TRANSITION_ENTRE];
    return transition ? (bandeau.taux.find((t) => t.transition === transition) ?? null) : null;
  };

  const enregistrerObjectif = (colonne: string) => async (texte: string) => {
    const resultat = await fixerObjectifSociete({
      societe: bandeau.code,
      debutPeriode,
      // L'objectif de la période AFFICHÉE : semaine, mois, trimestre ou année.
      periodicite,
      indicateur: colonne,
      cible: texte.replace(/\s/g, ""),
      jusquALaFinDeLAnnee: periodicite === "MOIS" && jusquEnDecembre,
    });
    if (!resultat.succes) return resultat.message;
    router.refresh();
    return null;
  };
  const enregistrerTaux = (transition: string) => async (texte: string) => {
    // Taux à double sens (23/12/2026) : la période affichée part avec le taux,
    // pour que la valeur aval tapée de cette période se re-déduise.
    const resultat = await fixerTauxEntonnoir({
      societe: bandeau.code,
      transition,
      pourcentage: texte.replace("%", ""),
      periodicite,
      debutPeriode,
    });
    if (!resultat.succes) return resultat.message;
    router.refresh();
    return null;
  };
  const libelleSource = { SAISI: "taux saisi", REEL: "taux réel des six derniers mois", DEFAUT: "taux par défaut" } as const;

  return (
    <section data-bandeau-societe={bandeau.code} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-sm font-semibold tracking-wide text-texte uppercase">{bandeau.nom}</h2>
          {/* L'échelle des chiffres, en clair (23/12/2026). */}
          <span className="rounded-full bg-survol px-2.5 py-0.5 text-xs font-medium text-texte" data-periodicite-affichee={echelle.periodicite}>
            {echelle.titre}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-texte-doux">
          {bandeau.repartition?.phrase ? (
            <span
              className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium text-texte", classeBadge(bandeau.repartition.etat))}
              data-repartition-societe={bandeau.repartition.etat.etat}
            >
              {bandeau.repartition.phrase}
            </span>
          ) : null}
          {bandeau.semaine ? (
            <span data-cette-semaine>
              Cette semaine :{" "}
              <strong className="text-texte tabular-nums">{bandeau.semaine.rPlus ?? "—"}</strong> R+ ·{" "}
              <strong className="text-texte tabular-nums">{bandeau.semaine.calls === null ? "—" : nombre(bandeau.semaine.calls)}</strong> calls
            </span>
          ) : null}
        </div>
      </div>
      <ol className="flex flex-wrap items-stretch gap-1.5 xl:flex-nowrap">
        {bandeau.etapes.map((etape, rang) => {
          const taux = rang > 0 ? tauxVers(etape.colonne) : null;
          return (
            <li key={etape.colonne} className="flex min-w-36 flex-1 items-stretch gap-1.5">
              {taux ? (
                <span
                  className="flex w-16 shrink-0 flex-col items-center justify-center gap-0.5 text-xs whitespace-nowrap text-texte-doux"
                  title={`${taux.libelle} · ${libelleSource[taux.source]}`}
                  data-fleche={taux.transition}
                  data-pour-mille={taux.pourMille}
                  data-source-taux={taux.source}
                  data-sens-fleche="vers-r-plus"
                >
                  {/* La pointe va vers R+ : l'activité (à droite) remonte vers le
                      résultat (à gauche). Seul le glyphe : le taux, son calcul et
                      la paire d'étapes qu'il porte ne changent pas. */}
                  <ArrowLeft className="size-3.5 text-texte-faible" aria-hidden />
                  {bandeau.modifiable ? (
                    <ValeurModifiable
                      valeur={enPourcentage(taux.pourMille)}
                      proposee={taux.source !== "SAISI"}
                      libelle={`Taux ${taux.libelle} — ${bandeau.nom}`}
                      suffixe=" %"
                      enregistrer={enregistrerTaux(taux.transition)}
                      className="text-xs"
                    />
                  ) : (
                    <span className="tabular-nums" data-taux={taux.transition}>
                      {enPourcentage(taux.pourMille)} %
                    </span>
                  )}
                  <TauxReel cible={taux.pourMille} reel={taux.reelPourMille} source={taux.source} transition={taux.transition} />
                </span>
              ) : null}
              <div className={cn(CADRE_CARTE_CHIFFRE, "flex min-w-0 flex-1 flex-col gap-2 p-4")} data-etape={etape.colonne}>
                <span className="label-vectio">{etape.libelle}</span>
                <span
                  className="text-chiffre leading-none font-extrabold tracking-tight"
                  data-objectif-societe={etape.colonne}
                  data-valeur-societe={etape.objectif ?? undefined}
                  data-proposee-societe={etape.proposee || etape.objectif === null ? "oui" : "non"}
                >
                  {bandeau.modifiable ? (
                    <ValeurModifiable
                      grand
                      valeur={etape.objectif === null ? "" : nombre(etape.objectif)}
                      proposee={etape.proposee || etape.objectif === null}
                      libelle={`Objectif ${etape.libelle} — ${bandeau.nom}`}
                      enregistrer={enregistrerObjectif(etape.colonne)}
                    />
                  ) : (
                    <span className={cn("tabular-nums", etape.proposee ? "text-texte-doux" : "text-texte")}>
                      {etape.objectif === null ? "—" : nombre(etape.objectif)}
                    </span>
                  )}
                </span>
                <Barre fait={etape.fait} objectif={etape.objectif} ton={etape.ton} />
                <span className="text-xs text-texte-doux tabular-nums" data-fait-societe={etape.colonne}>
                  {nombre(etape.fait)} fait{etape.fait > 1 ? "s" : ""}
                  {etape.pourcentage !== null ? ` · ${etape.pourcentage} %` : ""}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function classeBadge(etat: EtatRepartition): string {
  switch (etat.etat) {
    case "NON_REPARTI":
      return "bg-attention-doux";
    case "AU_DESSUS":
      return "bg-marque-doux";
    case "TOUT_REPARTI":
      return "bg-succes-doux";
    default:
      return "";
  }
}

// -----------------------------------------------------------------------------
//  « Mon périmètre »
// -----------------------------------------------------------------------------

export function TableauPerimetre({
  donnees,
  tableau,
  lienPersonne,
  jusquEnDecembre,
}: {
  donnees: CascadeDeLaPeriode;
  tableau: Tableau;
  lienPersonne: (id: string) => string;
  jusquEnDecembre: boolean;
}) {
  const router = useRouter();
  const { colonnes } = donnees;
  const titulaire = tableau.titulaire;
  const sansEquipe = tableau.perso === null;

  const enregistrerPerimetre = (utilisateurId: string, indicateur: string) => async (texte: string) => {
    const resultat = await fixerObjectif({
      utilisateurId,
      periodicite: donnees.periodicite,
      debutPeriode: donnees.debutPeriode,
      indicateur,
      prospectsSeulement: false,
      cible: texte.replace(/\s/g, ""),
      jusquALaFinDeLAnnee: jusquEnDecembre,
    });
    if (!resultat.succes) return resultat.message;
    router.refresh();
    return null;
  };
  const enregistrerPerso = (indicateur: string) => async (texte: string) => {
    const resultat = await fixerPartPerso({
      // La part perso du titulaire affiché : la sienne, ou — Founders — celle d'un autre.
      utilisateurId: titulaire.id,
      periodicite: donnees.periodicite,
      debutPeriode: donnees.debutPeriode,
      indicateur,
      cible: texte.replace(/\s/g, ""),
      jusquALaFinDeLAnnee: jusquEnDecembre,
    });
    if (!resultat.succes) return resultat.message;
    router.refresh();
    return null;
  };

  /** Le contenu d'une case : « fait / objectif », puis une barre fine. */
  const contenuCase = (
    cellule: CaseCascade,
    libelle: string,
    enregistrer: ((texte: string) => Promise<string | null>) | null,
    cle: string,
  ) => (
    <div
      className="flex flex-col items-end"
      data-proposee={cellule.proposee ? "oui" : "non"}
      // La valeur EXACTE de la case, pour `npm run test:ecrans` : les mois
      // affichés retombent sur l'année, le total sur la somme de ses lignes.
      data-objectif={cellule.valeur === null ? undefined : cle}
      data-valeur={cellule.valeur === null ? undefined : cellule.valeur}
    >
      <span className="inline-flex items-baseline justify-end gap-1 tabular-nums">
        <span className={cn("font-semibold", cellule.valeur === null ? "text-texte-faible" : "text-texte")}>{nombre(cellule.fait)}</span>
        <span className="text-texte-faible">/</span>
        {enregistrer && cellule.modifiable ? (
          <ValeurModifiable
            valeur={cellule.valeur === null ? "" : nombre(cellule.valeur)}
            proposee={cellule.proposee || cellule.valeur === null}
            libelle={libelle}
            enregistrer={enregistrer}
          />
        ) : (
          <span className={cn(cellule.proposee || cellule.valeur === null ? "text-texte-doux italic" : "text-texte-doux")}>
            {cellule.valeur === null ? "—" : nombre(cellule.valeur)}
          </span>
        )}
      </span>
      <span className="mt-1.5 block w-16">
        <Barre fait={cellule.fait} objectif={cellule.valeur} ton={cellule.ton} />
      </span>
    </div>
  );
  const caseObjectif = (...args: Parameters<typeof contenuCase>) => (
    <td key={args[3]} className="px-3 py-3 text-right align-middle">
      {contenuCase(...args)}
    </td>
  );

  /** Une personne : ses initiales dans une pastille, son nom, rien d'autre. */
  const personne = (nom: string, lien?: string, moi = false) => (
    <span className="flex min-w-0 items-center gap-2.5">
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
          moi ? "bg-marque text-sur-marque" : "bg-survol text-texte-doux",
        )}
        aria-hidden
      >
        {initiales(nom)}
      </span>
      {lien ? (
        <Link href={lien} className="group flex min-w-0 items-center gap-1 font-medium text-texte hover:text-marque-texte">
          <span className="truncate">{nom}</span>
          <ChevronRight className="size-3.5 shrink-0 text-texte-faible group-hover:text-marque-texte" aria-hidden />
        </Link>
      ) : (
        <span className="truncate font-medium text-texte">{nom}</span>
      )}
    </span>
  );

  const titre = titulaire.estMoi ? "Mon périmètre" : `Périmètre de ${titulaire.nom}`;
  const ligneDe = "border-b border-bordure/70";
  return (
    <Carte className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bordure px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-texte">{titre}</h2>
          {/* L'échelle des chiffres, en clair (23/12/2026) : sans elle, une année
              qui n'a d'objectif qu'en décembre se lisait comme un mois. */}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-texte-doux">
            <span className="rounded-full bg-survol px-2.5 py-0.5 font-medium text-texte" data-periodicite-affichee={donnees.echelle.periodicite}>
              {donnees.echelle.titre}
            </span>
            {donnees.echelle.somme ? <span data-somme-des-mois>{donnees.echelle.somme}</span> : null}
            <span>· fait / objectif</span>
          </p>
        </div>
        {tableau.retour ? (
          <Link href={lienPersonne(tableau.retour)} className="text-sm text-marque-texte hover:underline">
            ← Remonter d&apos;un niveau
          </Link>
        ) : null}
      </div>
      <div>
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-bordure bg-surface-basse">
              <th className="w-56 px-5 py-2.5 text-left">
                <span className="label-vectio">Personne</span>
              </th>
              {colonnes.map((c) => (
                <th key={c.colonne} className="px-3 py-2.5 text-right">
                  <span className="label-vectio">{c.libelle}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sansEquipe ? (
              // Sans N-1 : une seule ligne, la sienne — son objectif EST sa part.
              <tr className={ligneDe} data-ligne="perimetre">
                <th scope="row" className="px-5 py-3 text-left font-normal">
                  {personne(titulaire.nom, undefined, titulaire.estMoi)}
                </th>
                {colonnes.map((c) =>
                  caseObjectif(tableau.perimetre[c.colonne], `${c.libelle} — ${titre}`, enregistrerPerimetre(titulaire.id, c.colonne), `perimetre|${c.colonne}`),
                )}
              </tr>
            ) : (
              <>
                <tr className={ligneDe} data-ligne="perso">
                  <th scope="row" className="px-5 py-3 text-left font-normal">
                    {personne(titulaire.nom, undefined, titulaire.estMoi)}
                  </th>
                  {colonnes.map((c) =>
                    caseObjectif(tableau.perso![c.colonne], `Part perso ${c.libelle}`, enregistrerPerso(c.colonne), `perso|${c.colonne}`),
                  )}
                </tr>
                {tableau.n1.map((ligne) => (
                  <tr key={ligne.id} className={cn(ligneDe, "hover:bg-survol/50")} data-ligne={`n1|${ligne.id}`}>
                    <th scope="row" className="px-5 py-3 text-left font-normal">
                      {personne(ligne.nom, ligne.aDesN1 ? lienPersonne(ligne.id) : undefined)}
                      {ligne.aDesN1 ? (
                        <span className="ml-9 mt-0.5 block text-xs text-texte-doux" data-somme-equipe>
                          Somme de son équipe
                        </span>
                      ) : null}
                    </th>
                    {colonnes.map((c) =>
                      caseObjectif(ligne.cases[c.colonne], `${c.libelle} — ${ligne.nom}`, enregistrerPerimetre(ligne.id, c.colonne), `${ligne.id}|${c.colonne}`),
                    )}
                  </tr>
                ))}
                {/* Le pied : la SOMME AUTOMATIQUE des lignes au-dessus (23/12/2026),
                    en lecture seule — calculée par le service, jamais tapée. */}
                <tr className="bg-surface-basse" data-ligne="total">
                  <th scope="row" className="px-5 py-3 text-left font-semibold text-texte">
                    Total du périmètre
                    <span className="mt-0.5 block text-xs font-normal text-texte-doux">Somme automatique des lignes</span>
                  </th>
                  {colonnes.map((c) => {
                    const total = tableau.total![c.colonne];
                    return (
                      <td key={c.colonne} className="px-3 py-3 text-right align-middle">
                        {contenuCase(tableau.perimetre[c.colonne], `${c.libelle} — ${titre}`, null, `perimetre|${c.colonne}`)}
                        <span
                          className="sr-only"
                          data-total={c.colonne}
                          data-somme={total.somme}
                          data-lecture-seule="oui"
                        >
                          Somme automatique
                        </span>
                      </td>
                    );
                  })}
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </Carte>
  );
}

/** Les initiales d'un nom : « Louis Dubarry » → « LD ». */
function initiales(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot[0]!.toUpperCase())
    .join("");
}

/**
 * L'écran entier : la case « jusqu'en décembre » (vue Mois), les bandeaux de
 * société, puis « Mon périmètre ».
 */
export function EcranCascade({ donnees, base }: { donnees: CascadeDeLaPeriode; base: string }) {
  const [jusquEnDecembre, setJusquEnDecembre] = useState(false);
  const lienPersonne = (id: string) => `${base}&personne=${id}`;
  return (
    <div className="space-y-6">
      {donnees.close ? (
        <p role="status" className="text-sm text-texte-doux">
          Période passée : ses objectifs ne changent plus.
        </p>
      ) : null}
      {donnees.periodicite === "MOIS" && donnees.saisissable ? (
        <label className="flex cursor-pointer items-center gap-2 text-sm text-texte-doux">
          <input
            type="checkbox"
            checked={jusquEnDecembre}
            onChange={(evenement) => setJusquEnDecembre(evenement.target.checked)}
            className="size-4 accent-marque"
          />
          Appliquer aussi chaque valeur tapée aux mois suivants, jusqu&apos;en décembre
        </label>
      ) : null}
      {(donnees.periodicite === "TRIMESTRE" || donnees.periodicite === "ANNEE") && donnees.saisissable ? (
        // 18/12/2026 : ce que fait une valeur tapée à cette échelle.
        <p className="text-sm text-texte-doux" data-aide-division>
          Une valeur tapée ici se relit telle quelle : ce que les mois passés ou déjà fixés comptent est retiré, et le
          reste se répartit dans les mois en cours et à venir. Un mois fixé pour lui-même ne change pas.
        </p>
      ) : null}
      {donnees.bandeaux.map((bandeau) => (
        <BandeauSociete
          key={bandeau.code}
          bandeau={bandeau}
          debutPeriode={donnees.debutPeriode}
          periodicite={donnees.periodicite}
          jusquEnDecembre={jusquEnDecembre}
          echelle={donnees.echelle}
        />
      ))}
      {donnees.tableau ? (
        <TableauPerimetre donnees={donnees} tableau={donnees.tableau} lienPersonne={lienPersonne} jusquEnDecembre={jusquEnDecembre} />
      ) : null}
    </div>
  );
}
