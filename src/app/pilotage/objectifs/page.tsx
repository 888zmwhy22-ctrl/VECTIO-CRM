/**
 * =============================================================================
 *  Fixer les objectifs (lot 10a)
 * =============================================================================
 *  Une période (semaine ou mois), et pour soi et toute sa descendance les
 *  objectifs PERSONNELS et d'ÉQUIPE, indicateur par indicateur. On n'écrit
 *  que dans les cases qu'on a le droit de fixer — ses n-1 directs, et soi
 *  si l'on n'a pas de responsable — ; le reste se lit, avec qui l'a fixé.
 *
 *  L'alerte de cohérence s'affiche sur la ligne d'équipe : la somme des
 *  objectifs personnels de l'équipe n'atteint pas l'objectif de l'équipe.
 *  Calculée à l'affichage, comme toutes les alertes (règle 20).
 * =============================================================================
 */

import { BoutonsExport } from "@/components/exports/boutons-export";
import { peutExporter } from "@/lib/services/exports";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EnTetePage } from "@/components/layout/en-tete-page";
import { OngletsPage } from "@/components/ui/onglets-page";
import { BoutonLien } from "@/components/ui/primitives";
import { SelecteurSegmente } from "@/components/ui/carte-chiffre";
import { lireObjectifs } from "@/lib/services/objectifs";
import { lireCascade } from "@/lib/services/objectifs-cascade";
import { estIndicateurQualite } from "@/lib/referentiels";
import { EcranCascade } from "@/app/pilotage/objectifs/cascade-objectifs";
import { clePeriode, periodeSuivante } from "@/lib/periodes";
import { contexteLecture } from "@/lib/utilisateur-courant";
import { PERIODICITES_OBJECTIF, type PeriodiciteObjectif } from "@/lib/referentiels";
import { GrilleObjectifs } from "@/app/pilotage/objectifs/grille-objectifs";

export const metadata: Metadata = { title: "Objectifs" };
export const dynamic = "force-dynamic";

export default async function PageObjectifs({
  searchParams,
}: {
  searchParams: Promise<{ periodicite?: string; debut?: string; personne?: string; societe?: string }>;
}) {
  const parametres = await searchParams;
  // Lot C : la semaine a de nouveau ses objectifs, indépendants du mois.
  const periodicite: PeriodiciteObjectif = PERIODICITES_OBJECTIF.some((entree) => entree.valeur === parametres.periodicite)
    ? (parametres.periodicite as PeriodiciteObjectif)
    : "MOIS";
  // Une date quelconque se ramène au début de SA période : un lien vers le
  // « 12 novembre » ouvre la semaine ou le mois qui le contient.
  const debutDemande = parametres.debut && /^\d{4}-\d{2}-\d{2}$/.test(parametres.debut)
    ? clePeriode(new Date(`${parametres.debut}T12:00:00`), periodicite)
    : clePeriode(new Date(), periodicite);

  const contexte = await contexteLecture();
  const [resultat, cascade] = await Promise.all([
    lireObjectifs({ periodicite, debutPeriode: debutDemande }, contexte),
    lireCascade(
      { periodicite, debutPeriode: debutDemande, personne: parametres.personne ?? null, societe: parametres.societe ?? null },
      contexte,
    ),
  ]);
  if (!resultat.succes || !cascade.succes) notFound();
  // « Autres objectifs » (décision de Louis du 09/12/2026) : l'ETP en
  // mission et les objectifs qualité, comme avant. Les colonnes de
  // l'entonnoir sont dans la cascade ; le D+ n'est plus à l'écran (ses
  // valeurs restent en base et se lisent toujours ailleurs).
  const autres = (indicateur: string) => indicateur === "ETP" || estIndicateurQualite(indicateur);
  const donnees = {
    ...resultat.donnees,
    indicateurs: resultat.donnees.indicateurs.filter(autres),
    saisissables: resultat.donnees.saisissables.filter(autres),
    objectifs: resultat.donnees.objectifs.filter((o) => autres(o.indicateur)),
    alertes: resultat.donnees.alertes.filter((o) => autres(o.indicateur)),
  };

  const suite = [
    parametres.personne ? `&personne=${encodeURIComponent(parametres.personne)}` : "",
    parametres.societe ? `&societe=${encodeURIComponent(parametres.societe)}` : "",
  ].join("");
  const lien = (p: PeriodiciteObjectif, debut: string) => `/pilotage/objectifs?periodicite=${p}&debut=${debut}${suite}`;
  const lienSociete = (code: string | null) =>
    `/pilotage/objectifs?periodicite=${periodicite}&debut=${donnees.debutPeriode}${
      parametres.personne ? `&personne=${encodeURIComponent(parametres.personne)}` : ""
    }${code ? `&societe=${code}` : ""}`;
  const base = `/pilotage/objectifs?periodicite=${periodicite}&debut=${donnees.debutPeriode}${
    parametres.societe ? `&societe=${encodeURIComponent(parametres.societe)}` : ""
  }`;
  const maintenant = { SEMAINE: "Cette semaine", MOIS: "Ce mois-ci", TRIMESTRE: "Ce trimestre", ANNEE: "Cette année" };

  return (
    <>
      <EnTetePage
        filAriane={[{ libelle: "Tableau de bord", href: "/tableau-de-bord" }, { libelle: "Objectifs" }]}
        // 21/12/2026 : le point hebdo, à côté des objectifs qu'il compare. Même
        // adresse que ⌘K et la bulle : la page ouvre le point à remplir de la
        // personne connectée. Aucune entrée de menu (règle 34).
        onglets={
          <OngletsPage
            libelle="Objectifs"
            actif="objectifs"
            onglets={[
              { cle: "objectifs", libelle: "Objectifs", href: "/pilotage/objectifs" },
              { cle: "point-hebdo", libelle: "Mon point hebdo", href: "/pilotage/point-hebdo" },
            ]}
          />
        }
        titre="Objectifs"
        sousTitre={`${donnees.libelle} — l'objectif de chaque société, puis celui de votre périmètre et sa répartition.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {peutExporter(contexte) ? <BoutonsExport quoi="OBJECTIFS" titre={`Objectifs — ${donnees.libelle}`} /> : null}
            <BoutonLien href={lien(periodicite, donnees.precedente)} taille="sm" aria-label="Période précédente">
              ←
            </BoutonLien>
            <BoutonLien href={lien(periodicite, clePeriode(new Date(), periodicite))} taille="sm">
              {maintenant[periodicite]}
            </BoutonLien>
            <BoutonLien href={lien(periodicite, periodeSuivante(donnees.debutPeriode, periodicite))} taille="sm" aria-label="Période suivante">
              →
            </BoutonLien>
          </div>
        }
      />

      <div className="space-y-6 p-4 sm:p-8">
        {/* Le sélecteur de période (10/12/2026) : un clic recalcule objectifs ET faits. */}
        <div className="flex flex-wrap items-center gap-3">
          <SelecteurSegmente
            libelle="Période"
            data-periodicite={periodicite}
            options={PERIODICITES_OBJECTIF.map((entree) => ({
              cle: entree.valeur,
              libelle: entree.libelle,
              href: lien(entree.valeur, clePeriode(new Date(), entree.valeur)),
              actif: entree.valeur === periodicite,
            }))}
          />
          {cascade.donnees.societes.length > 1 ? (
            <SelecteurSegmente
              libelle="Société"
              options={[
                { cle: "toutes", libelle: "Toutes les sociétés", href: lienSociete(null), actif: !cascade.donnees.societeFiltree },
                ...cascade.donnees.societes.map((societe) => ({
                  cle: societe.code,
                  libelle: societe.nom,
                  href: lienSociete(societe.code),
                  actif: cascade.donnees.societeFiltree === societe.code,
                })),
              ]}
            />
          ) : null}
        </div>
        <EcranCascade donnees={cascade.donnees} base={base} />
        <section aria-labelledby="autres-objectifs" className="space-y-3">
          <h2 id="autres-objectifs" className="text-base font-semibold text-texte">
            Autres objectifs
          </h2>
          <GrilleObjectifs donnees={donnees} />
        </section>
      </div>
    </>
  );
}
