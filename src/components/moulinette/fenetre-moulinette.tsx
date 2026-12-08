"use client";

/**
 * =============================================================================
 *  La fenêtre de la moulinette TJM (lot « Moulinette TJM »)
 * =============================================================================
 *  Le fichier Excel de Louis, en quatre blocs : salarié, freelance,
 *  augmentation, coût journalier → salaire. Les champs à SAISIR ont le fond
 *  « attention » — les cellules jaunes de l'Excel ; tout le reste se calcule.
 *
 *  UNE FENÊTRE, PAS UNE PAGE (décision de Louis) : ouverte depuis la bulle
 *  d'actions et ⌘K, par un événement de fenêtre, au-dessus de l'écran en
 *  cours — rien n'est rendu au-dessous, aucune saisie ne se perd (règle 30).
 *  Montée une fois dans `layout.tsx`, comme la bulle.
 *
 *  AUCUN CALCUL ICI : tout passe par `src/lib/moulinette.ts`, sur le coût de
 *  la règle 44, avec les Paramètres financiers EN VIGUEUR lus par le service.
 *  Sans paramètres, la fenêtre le dit et ne calcule rien (aucune valeur
 *  inventée).
 * =============================================================================
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Calculator, Loader2, X } from "lucide-react";
import { parametresMoulinette } from "@/app/moulinette/actions";
import { lireMontantCentimes, lireTauxCentiemes } from "@/lib/finance/valeurs";
import { euros, pourcent } from "@/lib/baremes";
import {
  augmenter,
  brutAnnuelDepuisMensuel,
  coefficientGlobal,
  coutFreelance,
  coutSalarie,
  margeBrute,
  mensuelDepuisBrutAnnuel,
  salaireDepuisCoutJournalier,
  tarifDeReference,
  variation,
  type ObjectifMarge,
  type ParametresMoulinette,
} from "@/lib/moulinette";
import { fraisParJour, montantParJour, RAISONS_COUT_INCONNU, type MontantPeriodique } from "@/lib/cout-employeur";
import { PERIODICITES_FRAIS, type PeriodiciteFrais } from "@/lib/referentiels";
import { formaterDate, cn } from "@/lib/utils";

/** L'événement que la bulle d'actions émet pour ouvrir la fenêtre. */
export const EVENEMENT_MOULINETTE = "vectio:ouvrir-moulinette";

export function ouvrirMoulinette() {
  window.dispatchEvent(new Event(EVENEMENT_MOULINETTE));
}

// -----------------------------------------------------------------------------
//  Petits outils de saisie
// -----------------------------------------------------------------------------

/** Euros tapés → centimes ; vide ou illisible → `null`. */
const montant = (texte: string) => (texte.trim() === "" ? null : lireMontantCentimes(texte));
/** Pour cent tapés → centièmes ; vide ou illisible → `null`. */
const taux = (texte: string) => (texte.trim() === "" ? null : lireTauxCentiemes(texte));
/** Un taux SIGNÉ (une baisse de TJM se tape « -5 »). */
function tauxSigne(texte: string): number | null {
  const t = texte.trim();
  if (t.startsWith("-") || t.startsWith("−")) {
    const valeur = taux(t.slice(1));
    return valeur === null ? null : -valeur;
  }
  return taux(t);
}
const versSaisie = (centiemes: number) => String(centiemes / 100).replace(".", ",");

function Saisie({
  libelle,
  valeur,
  surChangement,
  suffixe,
  aide,
}: {
  libelle: string;
  valeur: string;
  surChangement: (valeur: string) => void;
  suffixe?: string;
  aide?: string;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-texte-doux">{libelle}</span>
      <span className="flex items-center gap-1.5">
        <input
          inputMode="decimal"
          value={valeur}
          onChange={(e) => surChangement(e.target.value)}
          className="h-9 w-full min-w-0 rounded-md border border-attention/40 bg-attention-doux px-2.5 text-sm text-texte focus:border-focus focus:outline-none pointer-coarse:h-11"
        />
        {suffixe ? <span className="shrink-0 text-xs text-texte-doux">{suffixe}</span> : null}
      </span>
      {aide ? <span className="text-xs text-texte-faible">{aide}</span> : null}
    </label>
  );
}

function Resultat({ libelle, children, fort }: { libelle: string; children: ReactNode; fort?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="text-xs text-texte-doux">{libelle}</span>
      <span className={cn("text-sm text-texte tabular-nums", fort && "font-bold")}>{children}</span>
    </div>
  );
}

function Bloc({ titre, sousTitre, children }: { titre: string; sousTitre: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-bordure bg-surface p-4">
      <h3 className="text-sm font-bold text-texte">{titre}</h3>
      <p className="mt-0.5 mb-3 text-xs text-texte-doux">{sousTitre}</p>
      {children}
    </section>
  );
}

const SUFFIXE_PERIODE: Record<PeriodiciteFrais, string> = { JOUR: "/ j", MOIS: "/ mois", AN: "/ an" };

/**
 * Un frais de la moulinette, avec sa périodicité (lot F) : par jour, par
 * mois ou par an. Le calcul le ramène au jour (`src/lib/cout-employeur.ts`).
 */
function SaisiePeriodique({
  libelle,
  valeur,
  periode,
  surChangement,
  surPeriode,
}: {
  libelle: string;
  valeur: string;
  periode: PeriodiciteFrais;
  surChangement: (valeur: string) => void;
  surPeriode: (periode: PeriodiciteFrais) => void;
}) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-end gap-2">
      <Saisie libelle={libelle} suffixe="€" valeur={valeur} surChangement={surChangement} />
      <span role="radiogroup" aria-label={`Période : ${libelle}`} className="flex overflow-hidden rounded-md border border-bordure">
        {PERIODICITES_FRAIS.map(({ valeur: choix }) => (
          <button
            key={choix}
            type="button"
            role="radio"
            aria-checked={periode === choix}
            onClick={() => surPeriode(choix)}
            className={cn("h-9 px-2.5 text-xs font-semibold pointer-coarse:h-11", periode === choix ? "bg-marque text-sur-marque" : "bg-surface text-texte-doux")}
          >
            {SUFFIXE_PERIODE[choix]}
          </button>
        ))}
      </span>
    </div>
  );
}

/** Un frais saisi, avec sa période ; vide → rien. */
function useFraisPeriodique(periodeInitiale: PeriodiciteFrais) {
  const [valeur, setValeur] = useState("");
  const [periode, setPeriode] = useState<PeriodiciteFrais>(periodeInitiale);
  const centimes = montant(valeur);
  const lu: MontantPeriodique | undefined = centimes === null ? undefined : { centimes, periodicite: periode };
  return { valeur, setValeur, periode, setPeriode, lu };
}

/** L'objectif de marge : en % du prix de vente, ou en € par jour. */
function SaisieObjectif({
  mode,
  valeur,
  surMode,
  surValeur,
}: {
  mode: ObjectifMarge["mode"];
  valeur: string;
  surMode: (mode: ObjectifMarge["mode"]) => void;
  surValeur: (valeur: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-texte-doux">Objectif de marge</span>
      <span className="flex items-center gap-1.5">
        <input
          inputMode="decimal"
          aria-label="Objectif de marge"
          value={valeur}
          onChange={(e) => surValeur(e.target.value)}
          className="h-9 w-full min-w-0 rounded-md border border-attention/40 bg-attention-doux px-2.5 text-sm text-texte focus:border-focus focus:outline-none pointer-coarse:h-11"
        />
        <span role="radiogroup" aria-label="Unité de l'objectif" className="flex shrink-0 overflow-hidden rounded-md border border-bordure">
          {(["POURCENT", "EUROS"] as const).map((choix) => (
            <button
              key={choix}
              type="button"
              role="radio"
              aria-checked={mode === choix}
              onClick={() => surMode(choix)}
              className={cn("h-9 px-2.5 text-xs font-semibold", mode === choix ? "bg-marque text-sur-marque" : "bg-surface text-texte-doux")}
            >
              {choix === "POURCENT" ? "%" : "€ / j"}
            </button>
          ))}
        </span>
      </span>
      <span className="text-xs text-texte-faible">{mode === "POURCENT" ? "En % du prix de vente." : "En euros de marge par jour."}</span>
    </div>
  );
}

function lireObjectif(mode: ObjectifMarge["mode"], valeur: string): ObjectifMarge | null {
  if (mode === "POURCENT") {
    const centiemes = taux(valeur);
    return centiemes === null ? null : { mode, centiemes };
  }
  const centimes = montant(valeur);
  return centimes === null ? null : { mode, centimes };
}

/** Tarif de référence et marge d'un prix de vente, pour un coût connu. */
function TarifEtMarge({ cout, objectif, prixVente }: { cout: number; objectif: ObjectifMarge | null; prixVente: number | null }) {
  const tarif = objectif ? tarifDeReference(cout, objectif) : null;
  const marge = prixVente !== null ? margeBrute(prixVente, cout) : null;
  return (
    <>
      <Resultat libelle="Tarif de référence" fort>
        {tarif !== null ? `${euros(tarif)} / j` : "—"}
      </Resultat>
      {marge ? (
        <Resultat libelle="Marge brute du prix de vente" fort>
          <span className={marge.centimes < 0 ? "text-danger" : undefined}>
            {marge.pourcentCentiemes !== null ? pourcent(marge.pourcentCentiemes) : "—"} · {euros(marge.centimes)} / j
          </span>
        </Resultat>
      ) : null}
    </>
  );
}

// -----------------------------------------------------------------------------
//  Les quatre blocs
// -----------------------------------------------------------------------------

/** Les frais que la moulinette ajoute au coût, communs au salarié et à l'inverse. */
function useFrais() {
  const formation = useFraisPeriodique("AN");
  const prime = useFraisPeriodique("AN");
  const mission = useFraisPeriodique("JOUR");
  const frais = { formation: formation.lu, primeExperience: prime.lu, fraisMission: mission.lu };
  const champs = (
    <div className="space-y-2">
      {(
        [
          ["Formation", formation],
          ["Prime d'expérience", prime],
          ["Frais de mission", mission],
        ] as const
      ).map(([libelle, f]) => (
        <SaisiePeriodique key={libelle} libelle={libelle} valeur={f.valeur} periode={f.periode} surChangement={f.setValeur} surPeriode={f.setPeriode} />
      ))}
    </div>
  );
  return { frais, champs };
}

function BlocSalarie({ parametres }: { parametres: ParametresMoulinette }) {
  const [salaire, setSalaire] = useState("");
  const [periode, setPeriode] = useState<"AN" | "MOIS">("AN");
  const [mois, setMois] = useState(versSaisie(parametres.moisDeSalaireCentiemes));
  const [modeObjectif, setModeObjectif] = useState<ObjectifMarge["mode"]>("POURCENT");
  const [objectif, setObjectif] = useState(versSaisie(parametres.objectifMargeSalarieCentiemes));
  const [prix, setPrix] = useState("");
  const { frais, champs } = useFrais();

  const saisi = montant(salaire);
  const moisCentiemes = taux(mois) ?? parametres.moisDeSalaireCentiemes;
  const brut = saisi === null ? null : periode === "AN" ? saisi : brutAnnuelDepuisMensuel(saisi, moisCentiemes);
  const cout = coutSalarie(brut, parametres, frais);

  return (
    <Bloc titre="Salarié (CDI)" sousTitre="Du salaire brut au coût journalier, au tarif de référence et à la marge.">
      <div className="space-y-3">
        <div className="grid grid-cols-[1fr_auto] items-end gap-2">
          <Saisie libelle="Salaire brut" suffixe="€" valeur={salaire} surChangement={setSalaire} />
          <span role="radiogroup" aria-label="Période du salaire" className="flex overflow-hidden rounded-md border border-bordure">
            {(["AN", "MOIS"] as const).map((choix) => (
              <button
                key={choix}
                type="button"
                role="radio"
                aria-checked={periode === choix}
                onClick={() => setPeriode(choix)}
                className={cn("h-9 px-2.5 text-xs font-semibold", periode === choix ? "bg-marque text-sur-marque" : "bg-surface text-texte-doux")}
              >
                {choix === "AN" ? "/ an" : "/ mois"}
              </button>
            ))}
          </span>
        </div>
        {periode === "MOIS" ? <Saisie libelle="Mois de salaire par an" valeur={mois} surChangement={setMois} /> : null}
        {champs}
        <div className="grid grid-cols-2 gap-2">
          <SaisieObjectif mode={modeObjectif} valeur={objectif} surMode={setModeObjectif} surValeur={setObjectif} />
          <Saisie libelle="Prix de vente" suffixe="€ / j" valeur={prix} surChangement={setPrix} />
        </div>
      </div>
      <div className="mt-3 divide-y divide-bordure border-t border-bordure">
        {brut !== null && periode === "MOIS" ? <Resultat libelle="Brut annuel">{euros(brut)}</Resultat> : null}
        {cout.connu ? (
          <>
            <Resultat libelle="Coût journalier" fort>
              {euros(cout.centimes)} / j
            </Resultat>
            <TarifEtMarge cout={cout.centimes} objectif={lireObjectif(modeObjectif, objectif)} prixVente={montant(prix)} />
          </>
        ) : (
          <p className="py-2 text-xs text-texte-doux">{saisi === null ? "Saisissez un salaire." : RAISONS_COUT_INCONNU[cout.raison]}</p>
        )}
      </div>
    </Bloc>
  );
}

function BlocFreelance({ parametres }: { parametres: ParametresMoulinette }) {
  const [tjm, setTjm] = useState("");
  const mission = useFraisPeriodique("JOUR");
  const [modeObjectif, setModeObjectif] = useState<ObjectifMarge["mode"]>("POURCENT");
  const [objectif, setObjectif] = useState(versSaisie(parametres.objectifMargeFreelanceCentiemes));
  const [prix, setPrix] = useState("");
  // Un frais au mois ou à l'an se ramène au jour par les jours facturables.
  const missionParJour = mission.lu ? montantParJour(mission.lu, parametres.joursFacturablesParAn) : 0;
  const cout = coutFreelance(montant(tjm), missionParJour ?? 0);

  return (
    <Bloc titre="Freelance, portage" sousTitre="Le coût est le TJM d'achat : ni charges, ni structure.">
      <div className="space-y-3">
        <Saisie libelle="TJM d'achat" suffixe="€ / j" valeur={tjm} surChangement={setTjm} />
        <SaisiePeriodique libelle="Frais de mission" valeur={mission.valeur} periode={mission.periode} surChangement={mission.setValeur} surPeriode={mission.setPeriode} />
        <div className="grid grid-cols-2 gap-2">
          <SaisieObjectif mode={modeObjectif} valeur={objectif} surMode={setModeObjectif} surValeur={setObjectif} />
          <Saisie libelle="Prix de vente" suffixe="€ / j" valeur={prix} surChangement={setPrix} />
        </div>
      </div>
      <div className="mt-3 divide-y divide-bordure border-t border-bordure">
        {mission.lu && mission.periode !== "JOUR" && missionParJour !== null ? (
          <Resultat libelle="Frais de mission ramenés au jour">{euros(missionParJour)} / j</Resultat>
        ) : null}
        {cout.connu ? (
          <>
            <Resultat libelle="Coût journalier" fort>
              {euros(cout.centimes)} / j
            </Resultat>
            <TarifEtMarge cout={cout.centimes} objectif={lireObjectif(modeObjectif, objectif)} prixVente={montant(prix)} />
          </>
        ) : (
          <p className="py-2 text-xs text-texte-doux">Saisissez un TJM d&apos;achat.</p>
        )}
      </div>
    </Bloc>
  );
}

function BlocAugmentation() {
  const [tjm, setTjm] = useState("");
  const [hausse, setHausse] = useState("");
  const [ancien, setAncien] = useState("");
  const [nouveau, setNouveau] = useState("");
  const tjmLu = montant(tjm);
  const hausseLue = tauxSigne(hausse);
  const augmente = tjmLu !== null && hausseLue !== null ? augmenter(tjmLu, hausseLue) : null;
  const ancienLu = montant(ancien);
  const nouveauLu = montant(nouveau);
  const ecart = ancienLu !== null && nouveauLu !== null ? variation(ancienLu, nouveauLu) : null;

  return (
    <Bloc titre="Augmentation" sousTitre="Appliquer un pourcentage à un TJM, ou mesurer l'écart entre deux.">
      <div className="grid grid-cols-2 gap-2">
        <Saisie libelle="TJM actuel" suffixe="€ / j" valeur={tjm} surChangement={setTjm} />
        <Saisie libelle="Hausse" suffixe="%" valeur={hausse} surChangement={setHausse} aide="« -5 » pour une baisse." />
      </div>
      <div className="mt-2 divide-y divide-bordure border-t border-bordure">
        <Resultat libelle="Nouveau TJM" fort>
          {augmente ? `${euros(augmente.nouveauCentimes)} (${augmente.ecartCentimes >= 0 ? "+" : ""}${euros(augmente.ecartCentimes)})` : "—"}
        </Resultat>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Saisie libelle="Ancien TJM" suffixe="€ / j" valeur={ancien} surChangement={setAncien} />
        <Saisie libelle="Nouveau TJM" suffixe="€ / j" valeur={nouveau} surChangement={setNouveau} />
      </div>
      <div className="mt-2 divide-y divide-bordure border-t border-bordure">
        <Resultat libelle="Variation" fort>
          {ecart !== null ? `${ecart > 0 ? "+" : ""}${pourcent(ecart)}` : "—"}
        </Resultat>
      </div>
    </Bloc>
  );
}

function BlocInverse({ parametres }: { parametres: ParametresMoulinette }) {
  const [cjm, setCjm] = useState("");
  const { frais, champs } = useFrais();
  const cjmLu = montant(cjm);
  const brut = cjmLu === null ? null : salaireDepuisCoutJournalier(cjmLu, parametres, frais);
  const mensuel = brut === null ? null : mensuelDepuisBrutAnnuel(brut, parametres.moisDeSalaireCentiemes);

  return (
    <Bloc titre="Coût journalier → salaire" sousTitre="L'exact inverse du coût d'un salarié : quel brut pour ce coût par jour ?">
      <div className="space-y-3">
        <Saisie libelle="Coût journalier visé (CJM)" suffixe="€ / j" valeur={cjm} surChangement={setCjm} />
        {champs}
      </div>
      <div className="mt-3 divide-y divide-bordure border-t border-bordure">
        {brut !== null ? (
          <>
            <Resultat libelle="Salaire brut annuel" fort>
              {euros(brut)}
            </Resultat>
            {mensuel !== null ? (
              <Resultat libelle={`Brut mensuel (sur ${versSaisie(parametres.moisDeSalaireCentiemes)} mois)`}>{euros(mensuel)}</Resultat>
            ) : null}
          </>
        ) : (
          <p className="py-2 text-xs text-texte-doux">
            {cjmLu === null ? "Saisissez un coût journalier." : "Les frais seuls dépassent déjà ce coût : aucun salaire ne le donne."}
          </p>
        )}
      </div>
    </Bloc>
  );
}

/** La ligne qui dit avec quels paramètres on calcule — l'Excel les montrait en tête. */
export function LigneParametres({ parametres }: { parametres: ParametresMoulinette }) {
  // Tickets, transport, mutuelle et frais ajoutés « par jour » (lot F).
  const fraisJour = fraisParJour(parametres);
  const ajoutes = (parametres.fraisAjoutes ?? []).filter((frais) => frais.periodicite !== "JOUR");
  return (
    <p className="text-xs leading-relaxed text-texte-doux">
      Taux de charge {((10_000 + parametres.tauxChargesCentiemes) / 10_000).toLocaleString("fr-FR", { maximumFractionDigits: 4 })} · structure +{pourcent(parametres.tauxStructureCentiemes)} du coût
      chargé (coefficient {coefficientGlobal(parametres).toLocaleString("fr-FR", { maximumFractionDigits: 4 })}) · {parametres.joursFacturablesParAn} jours facturables · frais {euros(fraisJour)} / j
      {parametres.transportCentimesParMois > 0 ? ` · transport ${euros(parametres.transportCentimesParMois)} / mois` : ""}
      {ajoutes.map((frais) => ` · ${frais.libelle.toLowerCase()} ${euros(frais.centimes)} ${SUFFIXE_PERIODE[frais.periodicite]}`).join("")} · paramètres
      du {formaterDate(parametres.dateEffet)}.
    </p>
  );
}

// -----------------------------------------------------------------------------
//  La fenêtre
// -----------------------------------------------------------------------------

type Etat =
  | { phase: "chargement" }
  | { phase: "fermee"; message: string }
  | { phase: "prete"; parametres: ParametresMoulinette | null };

export function FenetreMoulinette({ actif }: { actif: boolean }) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const [ouverte, setOuverte] = useState(false);
  const [etat, setEtat] = useState<Etat>({ phase: "chargement" });
  // Chaque ouverture repart d'une fenêtre vierge : les blocs se remontent.
  const [ouverture, setOuverture] = useState(0);

  useEffect(() => {
    if (!actif) return;
    function ouvrir() {
      setOuverte(true);
      setOuverture((n) => n + 1);
      setEtat({ phase: "chargement" });
      parametresMoulinette().then((lu) =>
        setEtat(lu.ouverte ? { phase: "prete", parametres: lu.parametres } : { phase: "fermee", message: lu.message }),
      );
    }
    window.addEventListener(EVENEMENT_MOULINETTE, ouvrir);
    return () => window.removeEventListener(EVENEMENT_MOULINETTE, ouvrir);
  }, [actif]);

  useEffect(() => {
    if (ouverte && !dialogue.current?.open) dialogue.current?.showModal();
  }, [ouverte]);

  if (!actif || !ouverte) return null;

  function fermer() {
    dialogue.current?.close();
    setOuverte(false);
  }

  return (
    <dialog
      ref={dialogue}
      aria-label="Moulinette TJM"
      onCancel={(evenement) => {
        evenement.preventDefault();
        fermer();
      }}
      className="m-auto w-[min(64rem,calc(100vw-2rem))] rounded-2xl border border-bordure-forte bg-surface-basse p-0 text-texte backdrop:bg-fond/80 backdrop:backdrop-blur-sm"
    >
      <div className="flex max-h-[88vh] flex-col">
        <header className="flex shrink-0 items-start gap-3 border-b border-bordure px-5 py-4">
          <Calculator aria-hidden className="mt-0.5 size-5 shrink-0 text-marque-texte" />
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-texte">Moulinette TJM</h2>
            {etat.phase === "prete" && etat.parametres ? <LigneParametres parametres={etat.parametres} /> : null}
          </div>
          <button type="button" onClick={fermer} aria-label="Fermer la moulinette" className="rounded-md p-1.5 text-texte-doux hover:bg-survol">
            <X className="size-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {etat.phase === "chargement" ? (
            <p className="flex items-center gap-2 text-sm text-texte-doux">
              <Loader2 aria-hidden className="size-4 animate-spin" /> Lecture des paramètres financiers…
            </p>
          ) : etat.phase === "fermee" ? (
            <p className="text-sm text-texte-doux">{etat.message}</p>
          ) : !etat.parametres ? (
            <p className="text-sm text-texte-doux">
              Aucun paramètre financier en vigueur : la moulinette ne calcule rien tant qu&apos;un Founder ne les a pas saisis
              (Administration › Paramètres financiers).
            </p>
          ) : (
            <div key={ouverture} className="grid gap-4 lg:grid-cols-2">
              <BlocSalarie parametres={etat.parametres} />
              <BlocFreelance parametres={etat.parametres} />
              <BlocAugmentation />
              <BlocInverse parametres={etat.parametres} />
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
