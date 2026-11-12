"use client";

/**
 * =============================================================================
 *  La grille des objectifs (lot 10a, corrigé le 12/11/2026)
 * =============================================================================
 *  Une ligne par personne, une colonne par indicateur. L'objectif d'une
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

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Copy, Loader2 } from "lucide-react";
import { Bouton, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import {
  INDICATEURS_OBJECTIF,
  indicateurAvecProspects,
  libelle,
  uniteObjectif,
} from "@/lib/referentiels";
import { cn, formaterNombre } from "@/lib/utils";
import type { ObjectifsDeLaPeriode } from "@/lib/services/objectifs";
import { copierPeriodePrecedente, fixerObjectif } from "@/app/pilotage/objectifs/actions";

type Personne = ObjectifsDeLaPeriode["personnes"][number];
type ObjectifAffiche = ObjectifsDeLaPeriode["objectifs"][number];

/** Une valeur stockée, lisible : euros et ETP repassent par la virgule. */
function lisible(indicateur: string, valeur: number): string {
  const unite = uniteObjectif(indicateur);
  if (unite === "NOMBRE") return formaterNombre(valeur);
  const enUnites = valeur / 100;
  return unite === "CENTIMES"
    ? `${formaterNombre(Math.round(enUnites))} €`
    : enUnites.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

/** Ce qu'une case affiche à la saisie. */
function versSaisie(indicateur: string, cible: number | undefined): string {
  if (cible === undefined) return "";
  const unite = uniteObjectif(indicateur);
  if (unite === "NOMBRE") return String(cible);
  if (unite === "CENTIMES") return String(Math.round(cible / 100));
  return (cible / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

export function GrilleObjectifs({ donnees }: { donnees: ObjectifsDeLaPeriode }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  const indicateurs = INDICATEURS_OBJECTIF.filter((indicateur) => donnees.indicateurs.includes(indicateur.valeur));
  const peutCopier = donnees.personnes.some((personne) => personne.peutFixer);

  function copier() {
    setMessage(null);
    demarrer(async () => {
      const resultat = await copierPeriodePrecedente(donnees.periodicite, donnees.debutPeriode);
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
        <EtatVide titre="Personne à afficher" description="Connectez-vous pour voir vos objectifs." />
      </Carte>
    );
  }

  return (
    <Carte>
      <EnTeteCarte
        titre={`Objectifs — ${donnees.libelle}`}
        sousTitre="Qui a des n-1 porte l'objectif de tout son périmètre, le répartit entre ses n-1 directs, et garde le reste : sa part. Une case vidée retire l'objectif ; tout se lit au journal."
        action={
          peutCopier ? (
            <Bouton type="button" taille="sm" disabled={enCours} onClick={copier}>
              {enCours ? <Loader2 className="size-3.5 animate-spin" /> : <Copy className="size-3.5" />}
              Copier la période précédente
            </Bouton>
          ) : undefined
        }
      />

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
              <th className="sticky left-0 bg-surface px-4 py-2 text-left text-[11px] font-medium tracking-wide text-texte-faible uppercase">
                Personne
              </th>
              {indicateurs.map((indicateur) => (
                <th
                  key={indicateur.valeur}
                  title={"aide" in indicateur ? indicateur.aide : undefined}
                  className="px-2 py-2 text-right text-[11px] font-medium tracking-wide text-texte-faible uppercase"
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
                  <span className="block text-[11px] text-texte-faible">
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
}: {
  donnees: ObjectifsDeLaPeriode;
  personne: Personne;
  indicateur: string;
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
      });
      if (!resultat.succes) {
        setErreur(resultat.message);
        return;
      }
      router.refresh();
    });
  }

  const negative = objectif !== undefined && objectif.part < 0;

  return (
    <td className="px-1.5 py-1.5 text-right align-top" title={objectif?.fixePar ? `Fixé par ${objectif.fixePar}` : undefined}>
      {personne.peutFixer ? (
        <input
          type="text"
          inputMode="decimal"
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
          )}
        />
      ) : (
        <span className="tabular-nums text-texte">
          {objectif ? lisible(indicateur, objectif.cible) : <span className="text-texte-faible">·</span>}
        </span>
      )}

      {personne.peutFixer && indicateurAvecProspects(indicateur) ? (
        <label className="mt-0.5 flex cursor-pointer items-center justify-end gap-1 text-[10px] text-texte-faible">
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
        <span className="block text-[10px] text-texte-faible">prospects</span>
      ) : null}

      {/* « 10 · réparti 4 · ta part 6 » : la part se calcule. */}
      {objectif && objectif.aDesN1 ? (
        <span className={cn("block text-[10px] whitespace-nowrap tabular-nums", negative ? "text-danger" : "text-texte-doux")}>
          réparti {lisible(indicateur, objectif.reparti)} · part {lisible(indicateur, objectif.part)}
          {objectif.nonComparables > 0 ? ` (${objectif.nonComparables} non comparable${objectif.nonComparables > 1 ? "s" : ""})` : ""}
        </span>
      ) : null}

      {/* Le suivi : le périmètre face à l'objectif, soi face à sa part. */}
      {objectif && objectif.realise.personnel !== null ? (
        <span className="block text-[10px] whitespace-nowrap text-texte-faible tabular-nums">
          {objectif.aDesN1
            ? `fait ${lisible(indicateur, objectif.realise.perimetre ?? 0)} · toi ${lisible(indicateur, objectif.realise.personnel)}`
            : `fait ${lisible(indicateur, objectif.realise.personnel)}`}
        </span>
      ) : null}

      {indicateur === "ETP" && personne.etp ? <DetailEtp personne={personne} /> : null}

      {erreur ? (
        <span role="alert" className="mt-0.5 block max-w-[10rem] text-[10px] text-danger">
          {erreur}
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
    <span className="block text-[10px] whitespace-nowrap text-texte-faible tabular-nums">
      {ent(etp.etpCentiemes)} ETP · {net >= 0 ? "+" : ""}
      {net} ({etp.demarrages} D+, {etp.fins} fin{etp.fins > 1 ? "s" : ""})
      <span className="block">
        {ent(etp.salariesCentiemes)} sal. · {ent(etp.freelancesCentiemes)} free.
        {etp.nonPrecisesCentiemes > 0 ? ` · ${ent(etp.nonPrecisesCentiemes)} ?` : ""}
      </span>
    </span>
  );
}
