"use client";

/**
 * =============================================================================
 *  Objectifs en cascade : le bandeau de société et « Mon périmètre »
 *  (décision de Louis du 09/12/2026)
 * =============================================================================
 *  EN HAUT, l'entonnoir de la société : Calls → RDV → Besoins → CV envoyés →
 *  RT → R+. Chaque étape : l'objectif en gros, une barre (vert, orange,
 *  rouge) et « 1 240 faits · 62 % ». Le taux est sur la flèche ; un Founder
 *  le change d'un clic, et les objectifs proposés suivent.
 *
 *  EN DESSOUS, « Mon périmètre » : l'objectif de mon périmètre, ma part perso,
 *  une ligne par N-1 et le total réparti. Le R+ se tape ; les autres colonnes
 *  sont PROPOSÉES (en gris) jusqu'à ce qu'on les tape (en noir). Chaque case
 *  dit « fait / objectif ». Rien ne bloque : le total dit « non répartis » ou
 *  « au-dessus de l'objectif », et l'on enregistre quand même.
 *
 *  Ce que l'écran grise, le service le refuserait de toute façon (règle 15).
 * =============================================================================
 */

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { Carte, EnTeteCarte } from "@/components/ui/primitives";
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
}: {
  valeur: string;
  proposee: boolean;
  libelle: string;
  enregistrer: (texte: string) => Promise<string | null>;
  className?: string;
  suffixe?: string;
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
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex items-center gap-1">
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
            "h-8 w-20 rounded-md border bg-surface-haute px-2 text-right text-sm tabular-nums text-texte outline-none focus:border-marque",
            erreur ? "border-danger" : "border-bordure",
          )}
        />
        {enCours ? <Loader2 className="size-3.5 animate-spin text-texte-faible" /> : null}
      </span>
      {erreur ? (
        <span role="alert" className="mt-0.5 max-w-48 text-right text-xs text-danger">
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
  jusquEnDecembre,
}: {
  bandeau: Bandeau;
  debutPeriode: string;
  jusquEnDecembre: boolean;
}) {
  const router = useRouter();
  const tauxDe = (de: string, vers: string) => bandeau.taux.find((t) => t.de === de && t.vers === vers) ?? null;
  const rdvDepuisPPlus = bandeau.taux.find((t) => t.transition === "P_PLUS_RDV")!;

  const enregistrerObjectif = (colonne: string) => async (texte: string) => {
    const resultat = await fixerObjectifSociete({
      societe: bandeau.code,
      debutPeriode,
      indicateur: colonne,
      cible: texte.replace(/\s/g, ""),
      jusquALaFinDeLAnnee: jusquEnDecembre,
    });
    if (!resultat.succes) return resultat.message;
    router.refresh();
    return null;
  };
  const enregistrerTaux = (transition: string) => async (texte: string) => {
    const resultat = await fixerTauxEntonnoir({ societe: bandeau.code, transition, pourcentage: texte.replace("%", "") });
    if (!resultat.succes) return resultat.message;
    router.refresh();
    return null;
  };
  const libelleSource = { SAISI: "taux saisi", REEL: "taux réel des six derniers mois", DEFAUT: "taux par défaut" } as const;

  return (
    <Carte>
      <div data-bandeau-societe={bandeau.code}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-bordure px-5 py-3">
        <h2 className="text-base font-semibold text-texte">{bandeau.nom}</h2>
        <p className="text-sm text-texte-doux">
          {bandeau.repartition?.phrase ? (
            <span
              className={cn(
                "mr-3 rounded-full px-2 py-0.5 text-xs font-medium text-texte",
                classeBadge(bandeau.repartition.etat),
              )}
            >
              {bandeau.repartition.phrase}
            </span>
          ) : null}
          {bandeau.semaine ? (
            <>
              Cette semaine :{" "}
              <strong className="text-texte tabular-nums">{bandeau.semaine.rPlus ?? "—"}</strong> R+ ·{" "}
              <strong className="text-texte tabular-nums">{bandeau.semaine.calls === null ? "—" : nombre(bandeau.semaine.calls)}</strong>{" "}
              calls
            </>
          ) : null}
        </p>
      </div>
      <ol className="flex flex-wrap items-stretch gap-1 px-3 py-4 lg:flex-nowrap">
        {bandeau.etapes.map((etape, rang) => {
          const precedente = rang > 0 ? bandeau.etapes[rang - 1] : null;
          const taux = precedente ? tauxDe(precedente.colonne, etape.colonne) : null;
          return (
            <li key={etape.colonne} className="flex min-w-0 flex-1 items-stretch gap-1">
              {taux ? (
                <span className="flex shrink-0 flex-col items-center justify-center px-1 text-xs text-texte-doux" title={libelleSource[taux.source]}>
                  <ArrowRight className="size-4 text-texte-faible" />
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
                </span>
              ) : null}
              <div className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg bg-surface-basse px-3 py-2.5" data-etape={etape.colonne}>
                <span className="text-xs font-medium tracking-wide text-texte-faible uppercase">{etape.libelle}</span>
                <span className="text-chiffre leading-none font-extrabold">
                  {bandeau.modifiable ? (
                    <ValeurModifiable
                      valeur={etape.objectif === null ? "" : nombre(etape.objectif)}
                      proposee={etape.proposee || etape.objectif === null}
                      libelle={`Objectif ${etape.libelle} — ${bandeau.nom}`}
                      enregistrer={enregistrerObjectif(etape.colonne)}
                    />
                  ) : (
                    <span className={cn("tabular-nums", etape.proposee ? "text-texte-doux" : "text-texte")} data-objectif-societe={etape.colonne}>
                      {etape.objectif === null ? "—" : nombre(etape.objectif)}
                    </span>
                  )}
                </span>
                <Barre fait={etape.fait} objectif={etape.objectif} ton={etape.ton} />
                <span className="text-xs text-texte-doux tabular-nums">
                  {nombre(etape.fait)} fait{etape.fait > 1 ? "s" : ""}
                  {etape.pourcentage !== null ? ` · ${etape.pourcentage} %` : ""}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="border-t border-bordure px-5 py-2 text-xs text-texte-doux" title={libelleSource[rdvDepuisPPlus.source]}>
        P+ tenus en RDV :{" "}
        {bandeau.modifiable ? (
          <ValeurModifiable
            valeur={enPourcentage(rdvDepuisPPlus.pourMille)}
            proposee={rdvDepuisPPlus.source !== "SAISI"}
            libelle={`Taux P+ → RDV — ${bandeau.nom}`}
            suffixe=" %"
            enregistrer={enregistrerTaux("P_PLUS_RDV")}
            className="text-xs"
          />
        ) : (
          <span className="tabular-nums">{enPourcentage(rdvDepuisPPlus.pourMille)} %</span>
        )}
      </p>
      </div>
    </Carte>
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

  const caseObjectif = (
    cellule: CaseCascade,
    libelle: string,
    enregistrer: ((texte: string) => Promise<string | null>) | null,
    cle: string,
  ) => (
    <td
      key={cle}
      className="px-2 py-2 text-right align-top"
      data-proposee={cellule.proposee ? "oui" : "non"}
      // La valeur EXACTE de la case, pour `npm run test:ecrans` : les mois
      // affichés retombent sur l'année, le total réparti sur ses lignes.
      data-objectif={cellule.valeur === null ? undefined : cle}
      data-valeur={cellule.valeur === null ? undefined : cellule.valeur}
    >
      <span className="inline-flex items-baseline justify-end gap-1 tabular-nums">
        <span className={cn(cellule.valeur === null ? "text-texte-faible" : "text-texte")}>{nombre(cellule.fait)}</span>
        <span className="text-texte-faible">/</span>
        {enregistrer && cellule.modifiable ? (
          <ValeurModifiable
            valeur={cellule.valeur === null ? "" : nombre(cellule.valeur)}
            proposee={cellule.proposee || cellule.valeur === null}
            libelle={libelle}
            enregistrer={enregistrer}
          />
        ) : (
          <span className={cn(cellule.proposee || cellule.valeur === null ? "text-texte-doux italic" : "text-texte")}>
            {cellule.valeur === null ? "—" : nombre(cellule.valeur)}
          </span>
        )}
      </span>
      <span className="mt-1 block">
        <Barre fait={cellule.fait} objectif={cellule.valeur} ton={cellule.ton} />
      </span>
    </td>
  );

  const titre = titulaire.estMoi ? "Mon périmètre" : `Périmètre de ${titulaire.nom}`;
  return (
    <Carte>
      <EnTeteCarte
        titre={titre}
        sousTitre={
          sansEquipe
            ? tableau.responsable
              ? `Votre objectif est fixé par ${tableau.responsable}. Chaque case : fait / objectif.`
              : "Chaque case : fait / objectif."
            : "Votre part perso et ce que vous confiez à chacun. Chaque case : fait / objectif. Les R+ se tapent, le reste est proposé en gris jusqu'à ce que vous le tapiez."
        }
        action={
          tableau.retour ? (
            <Link href={lienPersonne(tableau.retour)} className="text-sm text-marque-texte hover:underline">
              ← Remonter d&apos;un niveau
            </Link>
          ) : undefined
        }
      />
      <div>
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className="border-b border-bordure">
              <th className="w-56 px-4 py-2 text-left text-xs font-medium tracking-wide text-texte-faible uppercase" />
              {colonnes.map((c) => (
                <th key={c.colonne} className="px-2 py-2 text-right text-xs font-medium tracking-wide text-texte-faible uppercase">
                  {c.libelle}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-bordure">
            <tr className="bg-surface-basse" data-ligne="perimetre">
              <th scope="row" className="px-4 py-2 text-left align-top font-semibold text-texte">
                {sansEquipe ? (titulaire.estMoi ? "Mon objectif" : `Objectif de ${titulaire.nom}`) : titulaire.estMoi ? "Objectif de mon périmètre" : "Objectif du périmètre"}
              </th>
              {colonnes.map((c) =>
                caseObjectif(
                  tableau.perimetre[c.colonne],
                  `${c.libelle} — ${titre}`,
                  enregistrerPerimetre(titulaire.id, c.colonne),
                  `perimetre|${c.colonne}`,
                ),
              )}
            </tr>
            {tableau.perso ? (
              <tr data-ligne="perso">
                <th scope="row" className="px-4 py-2 text-left align-top font-medium text-texte">
                  {titulaire.estMoi ? "Ma part perso" : `Part perso de ${titulaire.nom}`}
                </th>
                {colonnes.map((c) =>
                  caseObjectif(tableau.perso![c.colonne], `Part perso ${c.libelle}`, enregistrerPerso(c.colonne), `perso|${c.colonne}`),
                )}
              </tr>
            ) : null}
            {tableau.n1.map((ligne) => (
              <tr key={ligne.id} data-ligne={`n1|${ligne.id}`}>
                <th scope="row" className="px-4 py-2 text-left align-top font-medium">
                  <Link href={lienPersonne(ligne.id)} className="text-marque-texte hover:underline">
                    {ligne.nom}
                  </Link>
                  <span className="block text-xs font-normal text-texte-doux">
                    {ligne.tailleEquipe > 1 ? `Équipe de ${ligne.tailleEquipe}` : "Seul"}
                  </span>
                </th>
                {colonnes.map((c) =>
                  caseObjectif(ligne.cases[c.colonne], `${c.libelle} — ${ligne.nom}`, enregistrerPerimetre(ligne.id, c.colonne), `${ligne.id}|${c.colonne}`),
                )}
              </tr>
            ))}
            {tableau.total ? (
              <tr className="border-t-2 border-bordure-forte" data-ligne="total">
                <th scope="row" className="px-4 py-2 text-left align-top font-semibold text-texte">
                  Total réparti
                </th>
                {colonnes.map((c) => {
                  const total = tableau.total![c.colonne];
                  return (
                    <td
                      key={c.colonne}
                      className="px-2 py-2 text-right align-top"
                      data-total={c.colonne}
                      data-somme={total.valeur}
                      data-etat={total.etat.etat}
                    >
                      <span className="tabular-nums text-texte">{nombre(total.valeur)}</span>
                      {total.phrase ? (
                        <span className={cn("mt-1 block rounded-md px-1.5 py-0.5 text-xs text-texte", classeBadge(total.etat))}>
                          {total.phrase}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </Carte>
  );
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
      {donnees.bandeaux.map((bandeau) => (
        <BandeauSociete key={bandeau.code} bandeau={bandeau} debutPeriode={donnees.debutPeriode} jusquEnDecembre={jusquEnDecembre} />
      ))}
      {donnees.tableau ? (
        <TableauPerimetre donnees={donnees} tableau={donnees.tableau} lienPersonne={lienPersonne} jusquEnDecembre={jusquEnDecembre} />
      ) : null}
    </div>
  );
}
