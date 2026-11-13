"use client";

/**
 * =============================================================================
 *  La grille d'activité (lot 10b)
 * =============================================================================
 *  Quatre semaines passées, la semaine en cours, huit à venir ; une ligne par
 *  personne et par indicateur. Une case passée se colore selon la part de
 *  l'objectif de la personne ; une case à venir montre ce qui est DÉJÀ
 *  planifié (rendez-vous pris, démarrages prévus). Tout cela arrive calculé
 *  du service : la grille n'en juge rien.
 *
 *  Un clic ouvre le détail de la case (date, compte, contact), demandé au
 *  serveur à ce moment-là — et refusé par le service pour qui n'est pas dans
 *  l'équipe, même si l'on fabriquait la demande à la main.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EtatCase } from "@/lib/rythme";
import { ETATS_POINT_HEBDO, type EtatPointHebdo } from "@/lib/referentiels";
import { Badge } from "@/components/ui/badge";
import type { TableauDeBord } from "@/lib/services/tableau-de-bord";
import {
  lireCase,
  type DetailCase,
} from "@/app/tableau-de-bord/actions";

type Grille = TableauDeBord["grille"];

const CLASSES_CASE: Record<EtatCase, string> = {
  ATTEINT: "bg-case-atteint text-texte font-semibold",
  EN_VOIE: "bg-case-en-voie text-texte",
  EN_RETARD: "bg-case-en-retard text-texte",
  NEUTRE: "bg-surface-haute text-texte-doux",
  PLANIFIE: "bg-marque/10 text-marque-texte border-marque",
};

const LIBELLES_ETAT: Record<EtatCase, string> = {
  ATTEINT: "objectif atteint",
  EN_VOIE: "en bonne voie",
  EN_RETARD: "en retard",
  NEUTRE: "sans objectif",
  PLANIFIE: "déjà planifié",
};

/** « 67 % » : effectués ÷ planifiés, arrondi à l'unité. */
function pourcent(taux: number): string {
  return `${Math.round(taux * 100)} %`;
}

const DATE = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
});

type Selection = { personneId: string; indicateur: string; semaine: string };

/** L'adresse du point hebdo d'une personne pour une semaine (lot 10f). */
function adressePoint(personneId: string, semaine: string) {
  return `/pilotage/point-hebdo?personne=${encodeURIComponent(personneId)}&semaine=${semaine}`;
}

export function GrilleActivite({
  grille,
  portee,
  pointsHebdo,
}: {
  grille: Grille;
  portee: string;
  /** L'état du point de la semaine écoulée, pour chaque personne de ma ligne. */
  pointsHebdo: { semaine: string; etats: Record<string, EtatPointHebdo> };
}) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [detail, setDetail] = useState<DetailCase | null>(null);
  const [enCours, demarrer] = useTransition();

  function choisir(nouvelle: Selection) {
    setSelection(nouvelle);
    demarrer(async () => {
      setDetail(await lireCase({ ...nouvelle, portee }));
    });
  }

  const colonnes = `minmax(8.5rem, 10rem) repeat(${grille.semaines.length}, minmax(2.25rem, 1fr))`;
  const personneChoisie = grille.personnes.find(
    (p) => p.id === selection?.personneId,
  );
  const ligneChoisie = personneChoisie?.lignes.find(
    (l) => l.indicateur === selection?.indicateur,
  );
  const indexSemaine = grille.semaines.findIndex(
    (s) => s.cle === selection?.semaine,
  );
  const caseChoisie =
    ligneChoisie && indexSemaine >= 0 ? ligneChoisie.cases[indexSemaine] : null;
  const semaineChoisie =
    indexSemaine >= 0 ? grille.semaines[indexSemaine] : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <div
          role="table"
          aria-label="Grille d'activité"
          className="min-w-[44rem]"
        >
          <div
            role="row"
            className="grid gap-1 pb-1"
            style={{ gridTemplateColumns: colonnes }}
          >
            <span role="columnheader" />
            {grille.semaines.map((semaine) => (
              <span
                key={semaine.cle}
                role="columnheader"
                className={cn(
                  "flex flex-col items-center rounded-md py-1 text-xs leading-tight",
                  semaine.courante
                    ? "bg-marque text-sur-marque font-semibold"
                    : semaine.aVenir
                      ? "text-marque-texte"
                      : "text-texte-doux",
                )}
              >
                <span className="opacity-80">{semaine.mois}</span>
                <span className="font-semibold">{semaine.libelle}</span>
              </span>
            ))}
          </div>

          {grille.personnes.map((personne) => (
            <div
              key={personne.id}
              role="rowgroup"
              className="border-t border-bordure pt-2 pb-3"
            >
              <div
                className="mb-1.5 flex flex-wrap items-baseline gap-x-2"
                style={{ paddingLeft: `${personne.profondeur * 0.75}rem` }}
              >
                <span className="text-sm font-semibold text-texte">
                  {personne.nom}
                </span>
                {personne.poste ? (
                  <span className="text-xs text-texte-doux">
                    {personne.poste}
                  </span>
                ) : null}
                {personne.responsable && personne.profondeur > 0 ? (
                  <span className="text-xs text-texte-faible">
                    · n-1 de {personne.responsable}
                  </span>
                ) : null}
                {pointsHebdo.etats[personne.id] ? (
                  <Link
                    href={adressePoint(personne.id, pointsHebdo.semaine)}
                    className="inline-flex items-center gap-1.5 text-xs text-texte-doux hover:text-marque-texte"
                  >
                    · Point hebdo
                    <Badge
                      petit
                      ton={ETATS_POINT_HEBDO.find((e) => e.valeur === pointsHebdo.etats[personne.id])?.ton ?? "neutre"}
                    >
                      {ETATS_POINT_HEBDO.find((e) => e.valeur === pointsHebdo.etats[personne.id])?.libelle}
                    </Badge>
                  </Link>
                ) : null}
              </div>
              {personne.lignes.map((ligne) => (
                <div
                  key={ligne.indicateur}
                  role="row"
                  className="grid gap-1 py-0.5"
                  style={{ gridTemplateColumns: colonnes }}
                >
                  <span
                    role="rowheader"
                    className="truncate self-center text-xs text-texte-doux"
                  >
                    {ligne.libelle}
                  </span>
                  {ligne.cases.map((cellule, index) => {
                    const semaine = grille.semaines[index];
                    const choisie =
                      selection?.personneId === personne.id &&
                      selection.indicateur === ligne.indicateur &&
                      selection.semaine === semaine.cle;
                    const vide =
                      cellule.valeur === null ||
                      (semaine.aVenir && cellule.valeur === 0);
                    return (
                      <span key={semaine.cle} role="cell" className="flex">
                        <button
                          type="button"
                          disabled={cellule.valeur === null}
                          onClick={() =>
                            choisir({
                              personneId: personne.id,
                              indicateur: ligne.indicateur,
                              semaine: semaine.cle,
                            })
                          }
                          aria-pressed={choisie}
                          aria-label={`${personne.nom}, ${ligne.libelle}, ${semaine.libelle} : ${
                            cellule.valeur ?? "rien"
                          }${cellule.objectif !== null ? `, objectif ${cellule.objectif}` : ""}, ${LIBELLES_ETAT[cellule.etat]}${
                            cellule.tauxTransformation !== null
                              ? `, ${pourcent(cellule.tauxTransformation)} des RDV planifiés`
                              : ""
                          }`}
                          title={
                            cellule.tauxTransformation !== null
                              ? `Taux de transformation : ${pourcent(cellule.tauxTransformation)}`
                              : undefined
                          }
                          className={cn(
                            "h-7 w-full rounded-md border text-xs tabular-nums transition-colors",
                            vide && semaine.aVenir
                              ? "border-bordure bg-transparent text-texte-faible"
                              : cn(
                                  "border-transparent",
                                  CLASSES_CASE[cellule.etat],
                                ),
                            choisie && "border-texte ring-1 ring-texte",
                            cellule.valeur === null
                              ? "cursor-default"
                              : "hover:brightness-125",
                          )}
                        >
                          {vide && semaine.aVenir ? "" : (cellule.valeur ?? "")}
                        </button>
                      </span>
                    );
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div
        aria-live="polite"
        className="flex flex-col gap-3 rounded-lg border border-bordure bg-surface-basse p-4 sm:flex-row sm:items-start"
      >
        <div className="flex min-w-0 flex-col gap-0.5 sm:w-64 sm:shrink-0">
          <span className="text-xs font-semibold tracking-wider text-texte-doux uppercase">
            Détail de la case
          </span>
          {selection &&
          personneChoisie &&
          ligneChoisie &&
          caseChoisie &&
          semaineChoisie ? (
            <>
              <span className="text-sm font-semibold text-texte">
                {personneChoisie.nom} · {ligneChoisie.libelle}
              </span>
              <span className="text-xs text-texte-doux">
                {semaineChoisie.libelle}
                {semaineChoisie.aVenir ? " (à venir)" : ""} ·{" "}
                {caseChoisie.valeur ?? 0}{" "}
                {semaineChoisie.aVenir ? "planifié(s)" : "réalisé(s)"}
                {caseChoisie.objectif !== null
                  ? ` · objectif ${caseChoisie.objectif.toLocaleString("fr-FR")}${
                      caseChoisie.objectifDerive ? " (dérivé du mois)" : ""
                    }`
                  : ""}
                {caseChoisie.tauxTransformation !== null
                  ? ` · taux de transformation ${pourcent(caseChoisie.tauxTransformation)}`
                  : ""}
              </span>
            </>
          ) : (
            <span className="text-sm text-texte-doux">
              Cliquez une case pour voir ce qu&apos;elle compte.
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {enCours ? (
            <Loader2
              aria-hidden
              className="size-4 animate-spin text-marque-texte"
            />
          ) : detail && !detail.succes ? (
            <span role="alert" className="text-sm text-danger">
              {detail.message}
            </span>
          ) : detail && detail.succes ? (
            detail.lignes.length === 0 ? (
              <span className="text-sm text-texte-doux">
                Rien à montrer pour cette case.
              </span>
            ) : (
              detail.lignes.map((ligne, index) => (
                <Link
                  key={`${ligne.lien}-${index}`}
                  href={ligne.lien}
                  className="flex gap-3 text-sm hover:text-marque-texte"
                >
                  <span className="w-12 shrink-0 text-texte-doux tabular-nums">
                    {DATE.format(new Date(ligne.date))}
                  </span>
                  <span className="min-w-0 truncate text-texte">
                    {[ligne.compte, ligne.contact, ligne.precision]
                      .filter(Boolean)
                      .join(" — ")}
                  </span>
                </Link>
              ))
            )
          ) : null}
        </div>
        {selection && semaineChoisie && !semaineChoisie.aVenir && pointsHebdo.etats[selection.personneId] ? (
          <Link
            href={adressePoint(selection.personneId, selection.semaine)}
            className="shrink-0 rounded-lg border border-bordure px-3 py-1.5 text-xs text-texte hover:border-marque hover:text-marque-texte"
          >
            Ouvrir le point hebdo · {semaineChoisie.libelle}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
