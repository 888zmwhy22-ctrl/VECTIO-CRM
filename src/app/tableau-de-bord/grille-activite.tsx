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
 *  Un clic ouvre le détail de la case (date, compte, contact) dans le tiroir
 *  de droite (09/12/2026), demandé au serveur à ce moment-là — et refusé par le service pour qui n'est pas dans
 *  l'équipe, même si l'on fabriquait la demande à la main.
 * =============================================================================
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { TiroirDetail } from "@/components/pilotage/tiroir-detail";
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

/**
 * Le DÉGRADÉ (23/12/2026) : cinq fonds du rouge au vert, décidés par
 * `etatCase` — la grille n'en juge rien. Le texte garde son jeton (règle 1).
 */
const CLASSES_CASE: Record<EtatCase, string> = {
  ATTEINT: "bg-case-atteint text-texte font-semibold",
  PRESQUE: "bg-case-presque text-texte",
  A_MI_CHEMIN: "bg-case-mi-chemin text-texte",
  EN_RETARD: "bg-case-en-retard text-texte",
  TRES_EN_RETARD: "bg-case-tres-en-retard text-texte",
  NEUTRE: "bg-surface-haute text-texte-doux",
  PLANIFIE: "bg-marque/10 text-marque-texte border-marque",
};

const LIBELLES_ETAT: Record<EtatCase, string> = {
  ATTEINT: "objectif atteint ou dans le rythme",
  PRESQUE: "de 75 à 100 % de l'attendu",
  A_MI_CHEMIN: "de 50 à 75 % de l'attendu",
  EN_RETARD: "de 25 à 50 % de l'attendu",
  TRES_EN_RETARD: "moins de 25 % de l'attendu",
  NEUTRE: "sans objectif",
  PLANIFIE: "déjà planifié",
};

/** « 67 % » : effectués ÷ planifiés, arrondi à l'unité. */
function pourcent(taux: number): string {
  return `${Math.round(taux * 100)} %`;
}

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
    setDetail(null);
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
                    // Une case à venir qui a un objectif se colore même à zéro :
                    // elle dit l'agenda à remplir (23/12/2026).
                    const vide =
                      cellule.valeur === null ||
                      (semaine.aVenir && cellule.valeur === 0 && cellule.etat === "NEUTRE");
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
                          data-etat-case={cellule.etat}
                          data-indicateur-case={ligne.indicateur}
                          data-semaine-case={semaine.cle}
                          data-personne-case={personne.id}
                          data-objectif-case={cellule.objectif ?? undefined}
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
                              : cellule.objectif !== null
                                ? `Objectif ${cellule.objectif.toLocaleString("fr-FR")}${cellule.objectifDerive ? " (dérivé du mois)" : ""} — ${LIBELLES_ETAT[cellule.etat]}`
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

      {/* 09/12/2026 : le détail s'ouvre dans le tiroir, à droite, par-dessus
          la page — plus de bloc « Détail de la case » en bas. */}
      <TiroirDetail
        contenu={
          selection && personneChoisie && ligneChoisie && caseChoisie && semaineChoisie
            ? (() => {
                const titre = `${ligneChoisie.libelle} · ${personneChoisie.nom}`;
                const sousTitre = [
                  `${semaineChoisie.libelle}${semaineChoisie.aVenir ? " (à venir)" : ""}`,
                  `${caseChoisie.valeur ?? 0} ${semaineChoisie.aVenir ? "planifié(s)" : "réalisé(s)"}`,
                  caseChoisie.objectif !== null
                    ? `objectif ${caseChoisie.objectif.toLocaleString("fr-FR")}${caseChoisie.objectifDerive ? " (dérivé du mois)" : ""}`
                    : null,
                  caseChoisie.tauxTransformation !== null
                    ? `taux de transformation ${pourcent(caseChoisie.tauxTransformation)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                if (enCours || !detail) return { etat: "chargement" as const, titre, sousTitre };
                if (!detail.succes) return { etat: "erreur" as const, titre, message: detail.message };
                return {
                  etat: "pret" as const,
                  titre,
                  sousTitre,
                  total: detail.lignes.length,
                  lignes: detail.lignes.map((ligne) => ({
                    date: ligne.date,
                    qui: null,
                    quoi: [ligne.compte, ligne.contact].filter(Boolean).join(" — ") || "—",
                    precision: ligne.precision,
                    lien: ligne.lien,
                  })),
                  pointHebdo:
                    !semaineChoisie.aVenir && pointsHebdo.etats[selection.personneId]
                      ? { href: adressePoint(selection.personneId, selection.semaine), libelle: semaineChoisie.libelle }
                      : null,
                };
              })()
            : null
        }
        surFermeture={() => {
          setSelection(null);
          setDetail(null);
        }}
      />
    </div>
  );
}
