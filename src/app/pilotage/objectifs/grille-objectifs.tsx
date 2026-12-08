"use client";

/**
 * =============================================================================
 *  La grille des objectifs (lot 10a, refondue au lot « Objectifs : cohérence »)
 * =============================================================================
 *  Une ligne par personne, une colonne par indicateur. DEPUIS LE LOT 16, un
 *  objectif est un NOMBRE ENTIER PAR MOIS : on le tape sur la vue « Mois »
 *  (ce mois, ou ce mois et les suivants jusqu'en décembre) ; le trimestre et
 *  l'année affichent la somme de leurs mois. Un stock (ETP en mission) se
 *  fixe aussi sur un trimestre ou une année. L'objectif d'une
 *  personne qui a des n-1 porte sur tout son périmètre ; sous la case, ce
 *  qu'elle en a réparti entre ses n-1 directs et SA PART — « 10 · réparti 4 ·
 *  ta part 6 ». La part se calcule, elle ne se saisit jamais.
 *
 *  Puis le suivi : ce que le périmètre a fait face à l'objectif, et ce que la
 *  personne a fait elle-même face à sa part.
 *
 *  Une case se modifie si l'on peut l'attribuer (ses n-1 directs, et soi au
 *  sommet), et s'enregistre en la quittant ; vidée, elle retire l'objectif.
 *  Ce que l'écran grise, le service le refuserait de toute façon (règle 15).
 * =============================================================================
 */

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Copy, Loader2 } from "lucide-react";
import { formaterValeurIndicateur } from "@/lib/rythme";
import { Bouton, Carte, EnTeteCarte, EtatVide, ActionEtatVide } from "@/components/ui/primitives";
import {
  INDICATEURS_OBJECTIF,
  indicateurAvecProspects,
  libelle,
  uniteObjectif,
} from "@/lib/referentiels";
import { cn } from "@/lib/utils";
import type { ObjectifsDeLaPeriode } from "@/lib/services/objectifs";
import type { ManqueAffiche } from "@/lib/manques";
import { Flottant } from "@/components/ui/flottant";
import { ListeManques } from "@/components/manques/liste-manques";
import { fixerObjectif, reconduireAnneePrecedente } from "@/app/pilotage/objectifs/actions";

type Personne = ObjectifsDeLaPeriode["personnes"][number];
type ObjectifAffiche = ObjectifsDeLaPeriode["objectifs"][number];

/** Une valeur stockée, lisible : une décimale pour les petits nombres, euros et ETP à la virgule. */
function lisible(indicateur: string, valeur: number): string {
  return formaterValeurIndicateur(uniteObjectif(indicateur), valeur);
}

/**
 * Ce qu'une case affiche à la saisie : la valeur de la période, telle qu'on
 * la retaperait. La quitter sans la changer n'enregistre rien.
 */
function versSaisie(indicateur: string, cible: number | undefined): string {
  if (cible === undefined) return "";
  const unite = uniteObjectif(indicateur);
  if (unite === "CENTIMES") return String(Math.round(cible / 100));
  const enUnites = unite === "NOMBRE" ? cible : cible / 100;
  // Des entiers depuis le lot 16 ; seuls les niveaux qualité gardent leurs centièmes.
  return enUnites.toLocaleString("fr-FR", { maximumFractionDigits: unite === "NOMBRE" ? 0 : 2, useGrouping: false });
}

export function GrilleObjectifs({ donnees }: { donnees: ObjectifsDeLaPeriode }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);
  // « 8 » sur mai vaut aussi pour juin… décembre : le raccourci « même valeur
  // chaque mois », sans douze cases à remplir.
  const [jusquEnDecembre, setJusquEnDecembre] = useState(false);

  const indicateurs = INDICATEURS_OBJECTIF.filter((indicateur) => donnees.indicateurs.includes(indicateur.valeur));
  // RECONDUIRE n'a de sens que sur une période encore vide : une année déjà
  // garnie ne se reconduit pas, elle se modifie case par case.
  const peutCopier = donnees.objectifs.length === 0 && donnees.personnes.some((personne) => personne.peutFixer);

  function copier() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await reconduireAnneePrecedente(donnees.annee);
      setMessage(
        resultat.succes
          ? { ton: "succes", texte: resultat.message ?? "Copié." }
          : { ton: "danger", texte: resultat.message },
      );
      router.refresh();
    });
  }

  if (donnees.personnes.length === 0) {
    return (
      <Carte>
        <EtatVide titre="Personne à afficher" description="Connectez-vous pour voir vos objectifs." action={<ActionEtatVide href="/connexion">Se connecter</ActionEtatVide>} />
      </Carte>
    );
  }

  return (
    <Carte>
      <EnTeteCarte
        titre={`Objectifs — ${donnees.libelle}`}
        sousTitre={
          donnees.periodicite === "SEMAINE"
            ? "Un nombre entier pour la semaine, indépendant du mois. Sans saisie, la case propose l'objectif du mois ÷ ses semaines, arrondi au-dessus : tapez une autre valeur pour la remplacer. Le mois ne change pas."
            : donnees.periodicite === "MOIS"
            ? "Un nombre entier par mois. Le trimestre et l'année en sont la somme. Qui a des n-1 porte l'objectif de tout son périmètre et garde le reste : sa part. Une case vidée retire l'objectif ; tout se lit au journal."
            : "La somme des mois de la période. Les objectifs se tapent sur la vue « Mois » ; seul un niveau (ETP en mission) se fixe ici, le même pour chaque mois."
        }
        action={
          peutCopier ? (
            <Bouton type="button" taille="sm" disabled={enCours} onClick={copier}>
              {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Copy className="size-3.5" />}
              Reconduire {donnees.annee - 1} sur {donnees.annee}
            </Bouton>
          ) : undefined
        }
      />

      {donnees.close ? (
        <p role="status" className="border-b border-bordure px-5 py-2.5 text-xs text-texte-doux">
          {donnees.close} Ouvrez la période en cours ou une période à venir pour changer un objectif.
        </p>
      ) : null}

      {donnees.periodicite === "MOIS" && donnees.saisissables.length > 0 ? (
        <label className="flex cursor-pointer items-center gap-2 border-b border-bordure px-5 py-2.5 text-xs text-texte-doux">
          <input
            type="checkbox"
            checked={jusquEnDecembre}
            onChange={(evenement) => setJusquEnDecembre(evenement.target.checked)}
            className="size-3.5 accent-marque"
          />
          Appliquer aussi chaque valeur tapée aux mois suivants, jusqu&apos;en décembre
        </label>
      ) : null}

      {message ? (
        <p
          role={message.ton === "danger" ? "alert" : "status"}
          className={cn(
            "border-b border-bordure px-5 py-2.5 text-xs",
            message.ton === "danger" ? "text-danger" : "text-succes",
          )}
        >
          {message.texte}
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b border-bordure">
              <th className="sticky left-0 bg-surface px-4 py-2 text-left text-xs font-medium tracking-wide text-texte-faible uppercase">
                Personne
              </th>
              {indicateurs.map((indicateur) => (
                <th
                  key={indicateur.valeur}
                  title={"aide" in indicateur ? indicateur.aide : undefined}
                  className="px-2 py-2 text-right text-xs font-medium tracking-wide text-texte-faible uppercase"
                >
                  {indicateur.libelle}
                  {indicateur.unite === "CENTIMES" ? " (€)" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-bordure">
            {donnees.personnes.map((personne) => (
              <tr key={personne.id}>
                <td
                  className="sticky left-0 bg-surface px-4 py-2 align-top whitespace-nowrap"
                  style={{ paddingLeft: `${16 + personne.profondeur * 16}px` }}
                >
                  <span className="font-medium text-texte">{personne.nom}</span>
                  <span className="block text-xs text-texte-faible">
                    {personne.aDesN1 ? `Périmètre de ${personne.tailleEquipe} pers.` : "Objectif personnel"}
                    {personne.intitulePoste ? ` · ${personne.intitulePoste}` : ""}
                  </span>
                </td>
                {indicateurs.map((indicateur) => (
                  <CaseObjectif
                    key={indicateur.valeur}
                    donnees={donnees}
                    personne={personne}
                    indicateur={indicateur.valeur}
                    jusquEnDecembre={jusquEnDecembre}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {donnees.alertes.length > 0 ? (
        <div className="border-t border-bordure px-5 py-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-danger">
            <AlertTriangle className="size-3.5" />
            Plus a été attribué aux n-1 que l&apos;objectif reçu
          </p>
          <ul className="space-y-1 text-xs text-texte-doux">
            {donnees.alertes.map((alerte) => {
              const personne = donnees.personnes.find((p) => p.id === alerte.utilisateurId);
              return (
                <li key={`${alerte.utilisateurId}-${alerte.indicateur}`}>
                  {personne?.nom ?? "—"} · {libelle(INDICATEURS_OBJECTIF, alerte.indicateur)} : objectif{" "}
                  {lisible(alerte.indicateur, alerte.cible)}, réparti {lisible(alerte.indicateur, alerte.reparti)} — part
                  négative de {lisible(alerte.indicateur, -alerte.part)}.
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </Carte>
  );
}

function CaseObjectif({
  donnees,
  personne,
  indicateur,
  jusquEnDecembre,
}: {
  donnees: ObjectifsDeLaPeriode;
  personne: Personne;
  indicateur: string;
  jusquEnDecembre: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const objectif: ObjectifAffiche | undefined = donnees.objectifs.find(
    (o) => o.utilisateurId === personne.id && o.indicateur === indicateur,
  );
  const initiale = versSaisie(indicateur, objectif?.cible);
  const [valeur, setValeur] = useState(initiale);
  const [prospects, setProspects] = useState(objectif?.prospectsSeulement ?? false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [avertissement, setAvertissement] = useState<string | null>(null);
  // Le serveur a pu changer la case (copie de la période précédente) : on
  // suit sa valeur — ajustement PENDANT le rendu, motif officiel de React
  // (piège connu, `SelecteurRapide`).
  const [suivie, setSuivie] = useState(initiale);
  if (initiale !== suivie) {
    setSuivie(initiale);
    setValeur(initiale);
    setProspects(objectif?.prospectsSeulement ?? false);
  }

  function enregistrer(cible: string, prospectsSeulement: boolean) {
    if (cible === initiale && prospectsSeulement === (objectif?.prospectsSeulement ?? false)) return;
    setErreur(null);
    demarrer(async () => {
      const resultat = await fixerObjectif({
        utilisateurId: personne.id,
        periodicite: donnees.periodicite,
        debutPeriode: donnees.debutPeriode,
        indicateur,
        prospectsSeulement,
        cible,
        jusquALaFinDeLAnnee: jusquEnDecembre,
      });
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      // Un succès peut porter un avertissement (objectif d'ETP sous le niveau
      // actuel, lot « Variable ») : il s'affiche à la place de l'erreur.
      setAvertissement(resultat.message ?? null);
      router.refresh();
    });
  }

  const negative = objectif !== undefined && objectif.depasse;

  return (
    <td
      className="px-1.5 py-1.5 text-right align-top"
      title={objectif?.fixePar ? `Fixé par ${objectif.fixePar}` : undefined}
      // La valeur EXACTE de la case, pour `npm run test:ecrans` : les mois
      // affichés doivent retomber sur l'année affichée.
      data-objectif={objectif ? `${personne.id}|${indicateur}` : undefined}
      data-valeur={objectif ? objectif.cible : undefined}
    >
      {personne.peutFixer && donnees.saisissables.includes(indicateur) ? (
        <input
          type="text"
          inputMode="numeric"
          aria-label={`${libelle(INDICATEURS_OBJECTIF, indicateur)} — ${personne.nom}`}
          value={valeur}
          disabled={enCours}
          onChange={(evenement) => setValeur(evenement.target.value)}
          onBlur={() => enregistrer(valeur, prospects)}
          onKeyDown={(evenement) => {
            if (evenement.key === "Enter") (evenement.target as HTMLInputElement).blur();
          }}
          className={cn(
            "h-8 w-20 rounded-md border bg-surface-haute px-2 text-right text-sm tabular-nums text-texte outline-none focus:border-marque",
            negative || erreur ? "border-danger" : "border-bordure",
            objectif?.proposee && valeur === initiale ? "italic text-texte-doux" : null,
          )}
        />
      ) : (
        <span className="tabular-nums text-texte">
          {objectif ? lisible(indicateur, objectif.cible) : <span className="text-texte-faible">·</span>}
        </span>
      )}

      {personne.peutFixer && donnees.saisissables.includes(indicateur) && indicateurAvecProspects(indicateur) ? (
        <label className="mt-0.5 flex cursor-pointer items-center justify-end gap-1 text-xs text-texte-faible">
          <input
            type="checkbox"
            checked={prospects}
            disabled={enCours}
            onChange={(evenement) => {
              setProspects(evenement.target.checked);
              if (valeur.trim() !== "") enregistrer(valeur, evenement.target.checked);
            }}
            className="size-3 accent-marque"
          />
          prospects
        </label>
      ) : objectif?.prospectsSeulement ? (
        <span className="block text-xs text-texte-faible">prospects</span>
      ) : null}

      {/* « 10 · réparti 4 · ta part 6 » : la part se calcule. */}
      {objectif && objectif.aDesN1 ? (
        <span className={cn("block text-xs whitespace-nowrap tabular-nums", negative ? "text-danger" : "text-texte-doux")}>
          réparti {lisible(indicateur, objectif.reparti)} · part {lisible(indicateur, objectif.part)}
          {objectif.nonComparables > 0 ? ` (${objectif.nonComparables} non comparable${objectif.nonComparables > 1 ? "s" : ""})` : ""}
        </span>
      ) : null}

      {/* Lot C : une semaine sans objectif saisi montre une proposition, modifiable. */}
      {objectif?.proposee ? (
        <span className="block text-xs whitespace-nowrap text-texte-faible" data-objectif-propose>
          proposé : mois ÷ semaines
        </span>
      ) : null}

      {/* D'où vient la valeur, quand elle est dérivée (décision A). */}
      {objectif?.explication ? (
        <span className="block w-44 text-xs text-texte-faible">{objectif.explication}</span>
      ) : null}

      {/* Le suivi : le périmètre face à l'objectif, soi face à sa part. */}
      {objectif && objectif.realise.perimetre !== null ? (
        <span className="block text-xs whitespace-nowrap text-texte-faible tabular-nums">
          {objectif.aDesN1
            ? `fait ${lisible(indicateur, objectif.realise.perimetre)}${objectif.realise.personnel !== null ? ` · toi ${lisible(indicateur, objectif.realise.personnel)}` : ""}`
            : `fait ${lisible(indicateur, objectif.realise.perimetre)}`}
        </span>
      ) : null}
      {/* Une marge réelle incalculable n'a PAS de chiffre (décision D). */}
      {objectif?.realise.note ? (
        objectif.manquesMarge.length > 0 ? (
          <CoutsManquants note={objectif.realise.note} manques={objectif.manquesMarge} />
        ) : (
          <span className="block w-44 text-xs text-texte-faible">{objectif.realise.note}</span>
        )
      ) : null}

      {indicateur === "ETP" && personne.etp?.personnel ? <DetailEtp personne={personne} /> : null}

      {erreur ? (
        <span role="alert" className="mt-0.5 block max-w-[10rem] text-xs text-danger">
          {erreur}
        </span>
      ) : null}
      {avertissement && !erreur ? (
        <span role="status" className="mt-0.5 block max-w-[10rem] text-xs text-attention">
          {avertissement}
        </span>
      ) : null}
    </td>
  );
}

/**
 * Les ETP actuels, même sans objectif : la croissance nette de la période
 * (D+ moins fins de mission) et le détail salariés / freelances.
 */
function DetailEtp({ personne }: { personne: Personne }) {
  const etp = personne.aDesN1 ? personne.etp!.perimetre : personne.etp!.personnel;
  const ent = (centiemes: number) => (centiemes / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  const net = etp.demarrages - etp.fins;
  return (
    <span className="block text-xs whitespace-nowrap text-texte-faible tabular-nums">
      {ent(etp.etpCentiemes)} ETP · {net >= 0 ? "+" : ""}
      {net} ({etp.demarrages} D+, {etp.fins} fin{etp.fins > 1 ? "s" : ""})
      <span className="block">
        {ent(etp.salariesCentiemes)} sal. · {ent(etp.freelancesCentiemes)} free.
        {etp.nonPrecisesCentiemes > 0 ? ` · ${ent(etp.nonPrecisesCentiemes)} ?` : ""}
      </span>
    </span>
  );
}

/**
 * « Coûts non renseignés » (lot « Blocages d'administration ») : la note
 * s'ouvre sur la liste des coûts qui manquent, chacun menant à la fiche du
 * consultant où il se saisit — ou disant à qui le demander.
 */
function CoutsManquants({ note, manques }: { note: string; manques: ManqueAffiche[] }) {
  const bouton = useRef<HTMLButtonElement>(null);
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button
        ref={bouton}
        type="button"
        onClick={() => setOuvert(!ouvert)}
        aria-expanded={ouvert}
        className="block w-44 text-left text-xs text-attention underline decoration-dotted underline-offset-2"
      >
        {note} · {manques.length} à saisir
      </button>
      {ouvert ? (
        <Flottant ancre={bouton} largeurDuBouton={false} surFermeture={() => setOuvert(false)} className="w-[24rem] overflow-y-auto rounded-lg border border-bordure bg-surface p-2 shadow-lg">
          <ListeManques titre="Coûts à renseigner :" manques={manques} cleAction="marge-reelle" surLeve={() => undefined} />
        </Flottant>
      ) : null}
    </>
  );
}
