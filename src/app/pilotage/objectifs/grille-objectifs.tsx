"use client";

/**
 * =============================================================================
 *  La grille des objectifs (lot 10a)
 * =============================================================================
 *  Une ligne par personne et par niveau (personnel, puis équipe pour qui a des
 *  n-1), une colonne par indicateur. Une case se modifie si l'on peut la
 *  fixer, et s'enregistre en la quittant ; vidée, elle retire l'objectif.
 *
 *  Ce que l'écran grise, le service le refuserait de toute façon (règle 15) :
 *  il ne fait que ne pas offrir ce qui serait refusé.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Copy, Loader2 } from "lucide-react";
import { Bouton, Carte, EnTeteCarte, EtatVide } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/badge";
import {
  INDICATEURS_OBJECTIF,
  indicateurAuMoisSeulement,
  indicateurAvecProspects,
  indicateurEnMontant,
  libelle,
} from "@/lib/referentiels";
import { cn, formaterNombre } from "@/lib/utils";
import type { ObjectifsDeLaPeriode } from "@/lib/services/objectifs";
import { copierPeriodePrecedente, fixerObjectif } from "@/app/pilotage/objectifs/actions";

type Niveau = "PERSONNEL" | "EQUIPE";

/** Ce qu'une case affiche : un nombre, ou des euros pour un montant stocké en centimes. */
function versSaisie(indicateur: string, cible: number | undefined): string {
  if (cible === undefined) return "";
  return indicateurEnMontant(indicateur) ? String(Math.round(cible / 100)) : String(cible);
}

export function GrilleObjectifs({ donnees }: { donnees: ObjectifsDeLaPeriode }) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ton: "succes" | "danger"; texte: string } | null>(null);

  const indicateurs = INDICATEURS_OBJECTIF.filter(
    (indicateur) => donnees.periodicite === "MOIS" || !indicateurAuMoisSeulement(indicateur.valeur),
  );
  const peutCopier = donnees.personnes.some((personne) => personne.peutFixer.PERSONNEL || personne.peutFixer.EQUIPE);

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
        sousTitre="Personnel : sa propre production. Équipe : lui et tous ses n-1, en cascade. Une case vidée retire l'objectif ; rien ne s'efface, tout se lit au journal."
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
                  className="px-2 py-2 text-right text-[11px] font-medium tracking-wide text-texte-faible uppercase"
                >
                  {indicateur.libelle}
                  {"montant" in indicateur && indicateur.montant ? " (€)" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-bordure">
            {donnees.personnes.flatMap((personne) => {
              const niveaux: Niveau[] = personne.aDesN1 ? ["PERSONNEL", "EQUIPE"] : ["PERSONNEL"];
              return niveaux.map((niveau) => (
                <tr key={`${personne.id}-${niveau}`} className={cn(niveau === "EQUIPE" && "bg-surface-basse")}>
                  <td
                    className="sticky left-0 bg-inherit px-4 py-2 whitespace-nowrap"
                    style={{ paddingLeft: `${16 + personne.profondeur * 16}px` }}
                  >
                    {niveau === "PERSONNEL" ? (
                      <span className="font-medium text-texte">{personne.nom}</span>
                    ) : (
                      <span className="flex items-center gap-2 text-texte-doux">
                        <Badge ton="premium" petit>
                          Équipe
                        </Badge>
                        <span className="text-xs">{personne.tailleEquipe} pers.</span>
                      </span>
                    )}
                    {niveau === "PERSONNEL" && personne.intitulePoste ? (
                      <span className="block text-[11px] text-texte-faible">{personne.intitulePoste}</span>
                    ) : null}
                  </td>
                  {indicateurs.map((indicateur) => (
                    <CaseObjectif
                      key={indicateur.valeur}
                      donnees={donnees}
                      utilisateurId={personne.id}
                      niveau={niveau}
                      indicateur={indicateur.valeur}
                      modifiable={personne.peutFixer[niveau]}
                    />
                  ))}
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>

      {donnees.alertes.length > 0 ? (
        <div className="border-t border-bordure px-5 py-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-attention">
            <AlertTriangle className="size-3.5" />
            Objectifs d&apos;équipe non couverts par les objectifs personnels
          </p>
          <ul className="space-y-1 text-xs text-texte-doux">
            {donnees.alertes.map((alerte) => {
              const personne = donnees.personnes.find((p) => p.id === alerte.utilisateurId);
              const enEuros = indicateurEnMontant(alerte.indicateur);
              const montrer = (valeur: number) =>
                enEuros ? `${formaterNombre(Math.round(valeur / 100))} €` : formaterNombre(valeur);
              return (
                <li key={`${alerte.utilisateurId}-${alerte.indicateur}`}>
                  Équipe de {personne?.nom ?? "—"} · {libelle(INDICATEURS_OBJECTIF, alerte.indicateur)} : objectif{" "}
                  {montrer(alerte.cibleEquipe)}, somme des objectifs personnels {montrer(alerte.sommePersonnels)}
                  {alerte.sansObjectif > 0
                    ? ` — ${alerte.sansObjectif} personne${alerte.sansObjectif > 1 ? "s" : ""} sans objectif personnel`
                    : ""}
                  .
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
  utilisateurId,
  niveau,
  indicateur,
  modifiable,
}: {
  donnees: ObjectifsDeLaPeriode;
  utilisateurId: string;
  niveau: Niveau;
  indicateur: string;
  modifiable: boolean;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const objectif = donnees.objectifs.find(
    (o) => o.utilisateurId === utilisateurId && o.niveau === niveau && o.indicateur === indicateur,
  );
  const initiale = versSaisie(indicateur, objectif?.cible);
  const [valeur, setValeur] = useState(initiale);
  const [prospects, setProspects] = useState(objectif?.prospectsSeulement ?? false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Le serveur a pu changer la case (copie de la période précédente) : on
  // suit sa valeur tant qu'on n'est pas en train d'écrire — ajustement PENDANT
  // le rendu, motif officiel de React (piège connu, `SelecteurRapide`).
  const [suivie, setSuivie] = useState(initiale);
  if (initiale !== suivie) {
    setSuivie(initiale);
    setValeur(initiale);
    setProspects(objectif?.prospectsSeulement ?? false);
  }

  const alerte =
    niveau === "EQUIPE" &&
    donnees.alertes.some((a) => a.utilisateurId === utilisateurId && a.indicateur === indicateur);

  function enregistrer(cible: string, prospectsSeulement: boolean) {
    if (cible === initiale && prospectsSeulement === (objectif?.prospectsSeulement ?? false)) return;
    setErreur(null);
    demarrer(async () => {
      const resultat = await fixerObjectif({
        utilisateurId,
        niveau,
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

  if (!modifiable) {
    return (
      <td
        className={cn("px-2 py-2 text-right tabular-nums", alerte ? "text-attention" : "text-texte-doux")}
        title={objectif?.fixePar ? `Fixé par ${objectif.fixePar}` : undefined}
      >
        {initiale === "" ? <span className="text-texte-faible">·</span> : formaterNombre(Number(initiale))}
        {objectif?.prospectsSeulement ? <span className="block text-[10px] text-texte-faible">prospects</span> : null}
      </td>
    );
  }

  return (
    <td className="px-1.5 py-1.5 text-right align-top">
      <input
        type="text"
        inputMode="numeric"
        aria-label={`${libelle(INDICATEURS_OBJECTIF, indicateur)} — ${niveau === "EQUIPE" ? "équipe" : "personnel"}`}
        value={valeur}
        disabled={enCours}
        onChange={(evenement) => setValeur(evenement.target.value)}
        onBlur={() => enregistrer(valeur, prospects)}
        onKeyDown={(evenement) => {
          if (evenement.key === "Enter") (evenement.target as HTMLInputElement).blur();
        }}
        title={objectif?.fixePar ? `Fixé par ${objectif.fixePar}` : undefined}
        className={cn(
          "h-8 w-20 rounded-md border bg-surface-haute px-2 text-right text-sm tabular-nums text-texte outline-none focus:border-marque",
          alerte ? "border-attention" : "border-bordure",
          erreur && "border-danger",
        )}
      />
      {indicateurAvecProspects(indicateur) ? (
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
      ) : null}
      {erreur ? (
        <span role="alert" className="mt-0.5 block max-w-[10rem] text-[10px] text-danger">
          {erreur}
        </span>
      ) : null}
    </td>
  );
}
